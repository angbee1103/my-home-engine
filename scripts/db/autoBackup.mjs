/**
 * 업데이트 직전 자동 백업(백엔드 B15 · CLAUDE.md 9장 "업데이트 직전 자동 백업" · R12 · X1-09).
 *
 * 빌드가 **새 DB 변경을 적용하기 바로 전에** 지금 홈의 자료 묶음(db/snapshot.mjs — 백업 파일 · 주마다 자동 백업과 같은 함수)을
 * 눌러 담아 사진 저장소의 비공개 통 `auto-backup/<번호>.json.gz`에 둬요. 변경을 다 적용한 뒤 목록(app.auto_backups)에 한 줄 적어요
 * (그 표가 이번 변경으로 처음 생길 수도 있어서 — 0015). 적지 못한 파일은 날마다 도는 일이 2시간 뒤 지워요.
 *
 * - 새 변경이 없으면 · 아직 설치 전(주인 없음)이면 아무것도 안 해요.
 * - 사진 저장소 값이 없거나 올리기에 실패하면 **빌드를 멈춰요**(백업 없이 DB를 바꾸지 않아요). 멈춘 까닭을 쉬운 말로 찍어요.
 * - 이 파일은 TS를 못 읽는 변경 실행기에서 돌아서 저장소에 보내는 서명(SigV4)을 여기에 짧게 따로 둬요
 *   (lib/server/storage/sigv4.ts와 같은 셈 — 시험 tests/unit/update-backup.test.ts가 두 서명이 같은지 봐요).
 * - 기록에는 주소 · 열쇠 · 통 이름을 찍지 않아요.
 */

import { createHash, createHmac, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { canonical, takeSnapshot } from "../../db/snapshot.mjs";

const ALGO = "AWS4-HMAC-SHA256";
const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data, "utf8").digest();
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const amzDate = (d) => d.toISOString().replace(/[:-]|\.\d{3}/g, "");

/** 서버가 저장소에 바로 보내는 요청의 머리말(lib/server/storage/sigv4.ts signHeaders와 같은 셈) */
export function signRequest(creds, { method, base, path, headers = {}, payloadHash, date }) {
  const u = new URL(base);
  const encPath = path
    .split("/")
    .map((seg) => rfc3986(seg))
    .join("/");
  const amz = amzDate(date);
  const day = amz.slice(0, 8);
  const all = { ...headers, host: u.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amz };
  const entries = Object.entries(all)
    .map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, " ")])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const names = entries.map(([k]) => k).join(";");
  const canon = [method, encPath, "", entries.map(([k, v]) => `${k}:${v}\n`).join(""), names, payloadHash].join("\n");
  const scope = `${day}/${creds.region}/${creds.service}/aws4_request`;
  const toSign = [ALGO, amz, scope, sha256Hex(canon)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${creds.secretAccessKey}`, day), creds.region), creds.service), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign, "utf8").digest("hex");
  const out = { ...all, authorization: `${ALGO} Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${names}, Signature=${signature}` };
  delete out.host;
  return { url: `${u.origin}${encPath}`, headers: out };
}

/** 사진 저장소 값(lib/server/env.ts의 r2Env와 같은 이름) — 모자라면 null */
export function r2FromEnv(env) {
  const v = (n) => (env[n] ?? "").trim();
  const account = v("R2_ACCOUNT_ID");
  const endpoint = v("R2_ENDPOINT") || (/^[a-f0-9]{32}$/.test(account) ? `https://${account}.r2.cloudflarestorage.com` : "");
  const accessKeyId = v("R2_ACCESS_KEY_ID");
  const secretAccessKey = v("R2_SECRET_ACCESS_KEY");
  const bucket = v("R2_BUCKET_PRIVATE");
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { endpoint, bucket, creds: { accessKeyId, secretAccessKey, region: v("R2_REGION") || "auto", service: "s3" } };
}

async function send(r2, method, key, body, extra = {}, fetchImpl = fetch) {
  const payloadHash = body ? sha256Hex(body) : sha256Hex("");
  const headers = body ? { "content-type": "application/gzip", "content-md5": createHash("md5").update(body).digest("base64"), ...extra } : extra;
  const { url, headers: h } = signRequest(r2.creds, { method, base: r2.endpoint, path: `/${r2.bucket}/${key}`, headers, payloadHash, date: new Date() });
  const res = await fetchImpl(url, { method, headers: h, body, redirect: "error" });
  await res.body?.cancel().catch(() => undefined);
  return res.status;
}

/** 아직 적용하지 않은 변경이 있나(변경 번호 표가 없으면 = 빈 DB) */
export async function pendingIds(sql, all) {
  const [t] = await sql`select to_regclass('app.schema_migrations') as t`;
  if (!t?.t) return all.map((m) => m.id);
  const have = new Set((await sql`select id from app.schema_migrations`).map((r) => Number(r.id)));
  return all.filter((m) => !have.has(Number(m.id))).map((m) => m.id);
}

/** 설치가 끝난 홈인가(주인 줄이 있음) */
export async function installedHome(sql) {
  const [t] = await sql`select to_regclass('app.members') as t`;
  if (!t?.t) return false;
  const [r] = await sql`select 1 as ok from app.members where role = 'owner' limit 1`;
  return !!r;
}

/**
 * 업데이트 직전 백업을 만들어 저장소에 올려요. 돌려주는 값은 변경을 다 적용한 뒤 recordUpdateBackup에 넘겨요.
 * 실패하면 Error(쉬운 말)를 던져요 — 빌드가 멈춰요.
 */
export async function takeUpdateBackup(sql, env, { engine, fetchImpl = fetch, now = new Date() }) {
  const r2 = r2FromEnv(env);
  if (!r2) throw new Error("업데이트 직전 백업을 둘 사진 저장소 값(R2_ACCOUNT_ID · R2_ACCESS_KEY_ID · R2_SECRET_ACCESS_KEY · R2_BUCKET_PRIVATE)이 비어 있어요");
  let snap;
  await sql.begin("isolation level repeatable read read only", async (tx) => {
    snap = await takeSnapshot(tx);
  });
  const madeAt = now.toISOString();
  const sha = sha256Hex(canonical(snap.data));
  const body = gzipSync(Buffer.from(JSON.stringify({ v: 1, kind: "before_update", made_at: madeAt, home_id: snap.home_id, engine, sha, data: snap.data }), "utf8"), { level: 6 });
  const id = randomBytes(15).toString("base64url");
  const key = `auto-backup/${id}.json.gz`;
  let status = 0;
  try {
    status = await send(r2, "PUT", key, body, {}, fetchImpl);
  } catch {
    status = -1;
  }
  if (status < 200 || status >= 300) throw new Error(`업데이트 직전 백업을 사진 저장소에 올리지 못했어요(상태 ${status === -1 ? "닿지 못함" : status}) — 저장소 값 · 인증서 대기를 봐 주세요`);
  return { id, key, made_at: madeAt, bytes: body.byteLength, sha, engine, r2 };
}

/** 변경을 다 적용한 뒤: 목록에 한 줄 + 업데이트 직전 백업은 keep개만 남기고 지움(목록 · 저장소) */
export async function recordUpdateBackup(sql, made, { keep, fetchImpl = fetch }) {
  await sql`insert into app.auto_backups (id, kind, at, bytes, sha, engine) values (${made.id}, 'before_update', ${made.made_at}::timestamptz, ${made.bytes}, ${made.sha}, ${made.engine})`;
  const old = await sql`select id from app.auto_backups where kind = 'before_update' order by at desc, id offset ${keep}`;
  const ids = old.map((r) => r.id);
  if (!ids.length) return 0;
  await sql`delete from app.auto_backups where id = any(${ids})`;
  for (const id of ids) await send(made.r2, "DELETE", `auto-backup/${id}.json.gz`, null, {}, fetchImpl).catch(() => undefined);
  return ids.length;
}
