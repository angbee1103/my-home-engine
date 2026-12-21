import "server-only";
import { createHash, createHmac } from "node:crypto";

/**
 * 저장소(R2 · S3 꼴)의 서명 — AWS Signature Version 4(D10-B5).
 *
 * - 라이브러리를 쓰지 않고 node:crypto로 직접 계산해요(Vercel 서버에서 무겁지 않게 · 바깥 묶음 없이).
 *   맞는지는 AWS가 공개한 정답 예시로 시험해요(tests/unit/server-sigv4.test.ts).
 * - 서명은 서버 안에서 계산만으로 끝나요(R2에 묻지 않음 — D8 18장 G 1번). 그래서 주소를 만드는 일은 가벼워요.
 * - 잠깐 쓰는 주소(presign)는 "서명한 때"(date)를 부르는 쪽이 정해요 — 같은 시간 창 안에서는 같은 주소가 나오게(실험 19 · R9).
 * - 비밀 열쇠는 이 파일 밖으로 나가지 않아요(주소에는 열쇠 번호와 서명만 실려요).
 */

export type Creds = { accessKeyId: string; secretAccessKey: string; region: string; service: string };

const ALGO = "AWS4-HMAC-SHA256";
export const UNSIGNED = "UNSIGNED-PAYLOAD";

/** RFC 3986 — 글자 · 숫자 · - . _ ~ 말고는 전부 %XX(S3 규칙) */
export function rfc3986(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** 저장소 안의 자리(키) → 주소의 길(조각마다 인코딩 · '/'는 그대로) */
export function encodePath(path: string): string {
  return path
    .split("/")
    .map((seg) => rfc3986(seg))
    .join("/");
}

/** 20130524T000000Z 꼴 */
export function amzDate(d: Date): string {
  return d.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

export const sha256Hex = (data: string | Uint8Array): string => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string): Buffer => createHmac("sha256", key).update(data, "utf8").digest();

function signingKey(c: Creds, day: string): Buffer {
  return hmac(hmac(hmac(hmac(`AWS4${c.secretAccessKey}`, day), c.region), c.service), "aws4_request");
}

function canonicalQuery(params: [string, string][]): string {
  return params
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

function canonicalHeaders(headers: Record<string, string>): { text: string; names: string } {
  const entries = Object.entries(headers)
    .map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, " ")] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { text: entries.map(([k, v]) => `${k}:${v}\n`).join(""), names: entries.map(([k]) => k).join(";") };
}

type Signed = { signature: string; signedHeaders: string; scope: string; amz: string };

function sign(c: Creds, method: string, path: string, query: [string, string][], headers: Record<string, string>, payloadHash: string, date: Date): Signed {
  const amz = amzDate(date);
  const day = amz.slice(0, 8);
  const scope = `${day}/${c.region}/${c.service}/aws4_request`;
  const h = canonicalHeaders(headers);
  const canonical = [method, path, canonicalQuery(query), h.text, h.names, payloadHash].join("\n");
  const toSign = [ALGO, amz, scope, sha256Hex(canonical)].join("\n");
  const signature = createHmac("sha256", signingKey(c, day)).update(toSign, "utf8").digest("hex");
  return { signature, signedHeaders: h.names, scope, amz };
}

/**
 * 잠깐 쓰는 주소(쿼리에 서명).
 * - base = "https://호스트" · path = "/통/자리"(인코딩 전) · expires = 초(1 ~ 604800)
 * - headers = 서명에 묶을 머리말(host는 저절로 더해요). 주소를 쓰는 쪽은 이 머리말을 **같은 값으로** 보내야 해요
 *   (예: 올리기 주소의 content-type · content-length — X1-74).
 */
export function presignUrl(c: Creds, opt: { method: "GET" | "PUT" | "HEAD" | "DELETE"; base: string; path: string; date: Date; expires: number; headers?: Record<string, string> }): string {
  const base = new URL(opt.base);
  const path = encodePath(opt.path);
  const headers: Record<string, string> = { host: base.host, ...(opt.headers ?? {}) };
  const names = canonicalHeaders(headers).names;
  const amz = amzDate(opt.date);
  const scope = `${amz.slice(0, 8)}/${c.region}/${c.service}/aws4_request`;
  const query: [string, string][] = [
    ["X-Amz-Algorithm", ALGO],
    ["X-Amz-Credential", `${c.accessKeyId}/${scope}`],
    ["X-Amz-Date", amz],
    ["X-Amz-Expires", String(Math.max(1, Math.min(604_800, Math.floor(opt.expires))))],
    ["X-Amz-SignedHeaders", names],
  ];
  const s = sign(c, opt.method, path, query, headers, UNSIGNED, opt.date);
  return `${base.origin}${path}?${canonicalQuery(query)}&X-Amz-Signature=${s.signature}`;
}

/**
 * 서버가 저장소에 바로 보내는 요청의 머리말(Authorization).
 * payloadHash = 몸의 sha256(hex) 또는 UNSIGNED. 돌려주는 머리말을 그대로 붙여 보내요.
 */
export function signHeaders(
  c: Creds,
  opt: { method: string; base: string; path: string; query?: [string, string][]; headers?: Record<string, string>; payloadHash: string; date: Date },
): { url: string; headers: Record<string, string> } {
  const base = new URL(opt.base);
  const path = encodePath(opt.path);
  const query = opt.query ?? [];
  const amz = amzDate(opt.date);
  const headers: Record<string, string> = { ...(opt.headers ?? {}), host: base.host, "x-amz-content-sha256": opt.payloadHash, "x-amz-date": amz };
  const s = sign(c, opt.method, path, query, headers, opt.payloadHash, opt.date);
  const out: Record<string, string> = { ...headers, authorization: `${ALGO} Credential=${c.accessKeyId}/${s.scope}, SignedHeaders=${s.signedHeaders}, Signature=${s.signature}` };
  delete out.host; // fetch가 붙여요
  const qs = canonicalQuery(query);
  return { url: `${base.origin}${path}${qs ? `?${qs}` : ""}`, headers: out };
}

/**
 * (시험 · 시험용 저장소만) 잠깐 쓰는 주소가 맞는지 · 끝났는지 봐요 — 저장소가 하는 확인을 흉내 내요.
 * 진짜 R2에서는 R2가 해요. 이 함수는 tests/db의 메모리 저장소가 써요.
 */
export function verifyPresigned(c: Creds, opt: { method: string; url: string; headers: Record<string, string>; now: Date }): "ok" | "expired" | "bad" {
  let u: URL;
  try {
    u = new URL(opt.url);
  } catch {
    return "bad";
  }
  const q = u.searchParams;
  const sig = q.get("X-Amz-Signature");
  const amz = q.get("X-Amz-Date");
  const exp = Number(q.get("X-Amz-Expires"));
  const names = q.get("X-Amz-SignedHeaders");
  const cred = q.get("X-Amz-Credential");
  if (!sig || !amz || !names || !cred || !Number.isFinite(exp) || !/^\d{8}T\d{6}Z$/.test(amz)) return "bad";
  if (cred.split("/")[0] !== c.accessKeyId) return "bad";
  const date = new Date(`${amz.slice(0, 4)}-${amz.slice(4, 6)}-${amz.slice(6, 8)}T${amz.slice(9, 11)}:${amz.slice(11, 13)}:${amz.slice(13, 15)}Z`);
  const query = [...q.entries()].filter(([k]) => k !== "X-Amz-Signature");
  const lower = Object.fromEntries(Object.entries(opt.headers).map(([k, v]) => [k.toLowerCase(), v]));
  lower.host = u.host;
  const headers: Record<string, string> = {};
  for (const n of names.split(";")) {
    const v = lower[n];
    if (v === undefined) return "bad";
    headers[n] = v;
  }
  const s = sign(c, opt.method, u.pathname, query, headers, UNSIGNED, date);
  if (s.signature !== sig) return "bad";
  if (opt.now.getTime() < date.getTime() - 15 * 60_000) return "bad";
  if (opt.now.getTime() > date.getTime() + exp * 1000) return "expired";
  return "ok";
}
