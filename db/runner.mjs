/**
 * DB 변경 실행기 — 빠진 변경만 번호 차례로 적용해요(CLAUDE.md 9장 "버전 표" · 실험 1).
 *
 * - 변경 파일: db/migrations/NNNN_이름.sql (번호는 네 자리 · 빠진 번호 · 겹친 번호가 있으면 멈춰요).
 * - 변경 하나 = 거래(트랜잭션) 하나. 중간에 틀리면 그 변경은 통째로 없던 일이 되고, 뒤의 변경은 하지 않아요.
 * - 두 빌드가 같은 때에 돌아도 한 번만 적용돼요(거래 안에서 잠금을 잡고, 잡은 뒤에 한 번 더 확인).
 *   세션에 남는 잠금을 쓰지 않아서 풀러의 거래 모드(6543) · 세션 모드(5432) 어느 주소로도 돌아요.
 * - 이미 적용한 변경 파일의 내용이 달라졌으면 멈춰요(적용한 변경은 고치지 않고 새 번호를 더해요).
 * - 비밀 값(주소 · 비밀번호)은 어디에도 찍지 않아요.
 */

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TLS_VERIFY_CODES } from "./ca.mjs";

const FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;
/** 변경을 적용하는 동안 잡는 잠금의 번호(이 엔진만 쓰는 임의의 수) */
const LOCK_KEY = 2026120901;

export class MigrateError extends Error {
  /** @param {string} code @param {string} text */
  constructor(code, text) {
    super(text);
    this.name = "MigrateError";
    this.code = code;
  }
}

/** 변경 파일 목록(번호 차례) — 이름 · 번호가 어긋나면 멈춰요 */
export function listMigrations(dir) {
  const names = readdirSync(dir).filter((n) => n.endsWith(".sql")).sort();
  const out = [];
  for (const n of names) {
    const m = FILE.exec(n);
    if (!m) throw new MigrateError("bad_name", `변경 파일 이름이 규칙과 달라요(NNNN_이름.sql · 영어 소문자 · 숫자 · 밑줄): ${n}`);
    const text = readFileSync(join(dir, n), "utf8").replace(/\r\n/g, "\n");
    out.push({ id: Number(m[1]), name: m[2], file: n, text, checksum: createHash("sha256").update(text).digest("hex") });
  }
  out.forEach((mig, i) => {
    if (mig.id !== i + 1) throw new MigrateError("bad_order", `변경 번호가 1부터 차례로 이어지지 않아요: ${mig.file} 자리에는 ${String(i + 1).padStart(4, "0")}번이 와야 해요`);
  });
  return out;
}

async function appliedRows(sql) {
  // 표가 있나는 목록 표를 직접 물어요(to_regclass는 이 연결이 기억해 둔 "없음"을 다시 안 볼 때가 있어서 — 둘이 동시에 돌 때
  // 먼저 끝난 빌드가 만든 방을 못 보고 0001을 다시 돌다 멈췄어요 · 2026-12-10 시험에서 찾음)
  const [{ reg }] = await sql`
    select exists (
      select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'app' and c.relname = 'schema_migrations'
    ) as reg`;
  if (!reg) return [];
  return sql`select id, name, checksum from app.schema_migrations order by id`;
}

/**
 * 빠진 변경을 차례로 적용해요.
 * @param {import("postgres").Sql} sql
 * @param {{ dir: string, engine: string, log?: (line: string) => void }} opt
 * @returns {Promise<{ applied: number[], already: number[], latest: number }>}
 */
export async function applyMigrations(sql, opt) {
  const log = opt.log ?? (() => {});
  const migs = listMigrations(opt.dir);
  const before = await appliedRows(sql);
  const seen = new Map(before.map((r) => [r.id, r]));

  // 이미 적용한 변경이 파일과 같은지(고쳤으면 멈춤) · DB가 코드보다 앞서 있지 않은지
  for (const row of before) {
    const mig = migs.find((m) => m.id === row.id);
    if (!mig) throw new MigrateError("db_ahead", `DB에는 ${row.id}번 변경이 적용돼 있는데 이 코드에는 그 파일이 없어요(더 새 코드로 만든 DB에 옛 코드를 올린 것 같아요)`);
    if (mig.checksum !== row.checksum) throw new MigrateError("changed", `이미 적용한 변경 파일이 바뀌었어요: ${mig.file} — 적용한 변경은 고치지 않고 새 번호의 파일을 더해요`);
  }

  const applied = [];
  const already = before.map((r) => r.id);
  for (const mig of migs) {
    if (seen.has(mig.id)) continue;
    const did = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK_KEY})`;
      // 잠금을 기다리는 사이 다른 빌드가 먼저 적용했는지 한 번 더 봐요
      const now = await appliedRows(tx);
      const other = now.find((r) => r.id === mig.id);
      if (other) {
        if (other.checksum !== mig.checksum) throw new MigrateError("changed", `다른 빌드가 방금 적용한 ${mig.file}의 내용이 이 코드와 달라요`);
        return false;
      }
      await tx.unsafe(mig.text);
      await tx`insert into app.schema_migrations (id, name, checksum, engine) values (${mig.id}, ${mig.name}, ${mig.checksum}, ${opt.engine})`;
      return true;
    });
    if (did) {
      applied.push(mig.id);
      log(`변경 ${String(mig.id).padStart(4, "0")} (${mig.name}) 적용했어요`);
    } else {
      already.push(mig.id);
      log(`변경 ${String(mig.id).padStart(4, "0")} (${mig.name})은 다른 빌드가 방금 적용했어요`);
    }
  }
  return { applied, already, latest: migs.length };
}

/**
 * DB 주소의 모양을 봐요(닿기 전에 · 값은 찍지 않아요). D8 7-2 "주소의 모양 — 어느 값이 틀렸는지".
 * @param {string | undefined} raw
 * @returns {{ ok: boolean, kind: "pooler_tx" | "pooler_session" | "direct" | "local" | "other" | "none", notes: string[] }}
 */
export function diagnoseUrl(raw) {
  if (!raw || !raw.trim()) return { ok: false, kind: "none", notes: ["값이 비어 있어요"] };
  const value = raw.trim();
  if (/\[YOUR[-_ ]?PASSWORD\]/i.test(value)) return { ok: false, kind: "other", notes: ["비밀번호 자리에 [YOUR-PASSWORD] 글자가 그대로 있어요 — DB 비밀번호로 바꿔 넣어야 해요"] };
  let u;
  try {
    u = new URL(value);
  } catch {
    return { ok: false, kind: "other", notes: ["주소 모양이 아니에요(postgresql:// 로 시작하는 한 줄이어야 해요 · 앞뒤 따옴표나 빈칸이 없는지 봐 주세요 · 비밀번호에 @ : / # ? 같은 글자가 있으면 주소가 깨져요)"] };
  }
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") return { ok: false, kind: "other", notes: ["postgresql:// 로 시작해야 해요"] };
  const notes = [];
  const host = u.hostname;
  const port = u.port || "5432";
  let kind = "other";
  let bad = false;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") kind = "local";
  else if (host.endsWith(".pooler.supabase.com")) {
    kind = port === "6543" ? "pooler_tx" : "pooler_session";
    if (port !== "6543" && port !== "5432") {
      notes.push(`포트가 ${port}예요 — 풀러 주소는 6543(거래 모드)이나 5432(세션 모드)여야 해요`);
      bad = true;
    }
    if (!u.username.includes(".")) {
      notes.push("풀러 주소의 사용자 이름은 postgres.<프로젝트 번호> 모양이어야 해요");
      bad = true;
    }
  } else if (/^db\..+\.supabase\.co$/.test(host)) {
    kind = "direct";
    notes.push("직접 연결 주소(db.….supabase.co)예요 — Vercel에서는 닿지 않아요(IPv6 전용). Connect 창의 Session pooler / Transaction pooler 주소를 넣어 주세요");
    bad = true;
  }
  if (kind !== "local") {
    if (!u.password) {
      notes.push("비밀번호가 비어 있어요");
      bad = true;
    }
    if (!u.username) {
      notes.push("사용자 이름이 비어 있어요");
      bad = true;
    }
  }
  return { ok: !bad, kind, notes };
}

/** 닿지 못했을 때 — 오류 글을 그대로 찍지 않고(주소가 섞여 있을 수 있어요) 까닭만 쉬운 말로 */
export function explainConnectError(err) {
  const code = /** @type {{ code?: string }} */ (err)?.code ?? "";
  const msg = String(/** @type {{ message?: string }} */ (err)?.message ?? "");
  if (code === "28P01" || /password authentication failed/i.test(msg)) return "비밀번호가 틀렸어요(28P01)";
  if (code === "ENOTFOUND") return "주소의 서버 이름을 찾지 못했어요(ENOTFOUND) — 주소를 다시 복사해 주세요";
  if (code === "ENETUNREACH" || code === "EHOSTUNREACH") return "그 주소로 가는 길이 없어요 — 직접 연결 주소(IPv6)를 넣은 것 같아요. 풀러 주소를 넣어 주세요";
  if (code === "ECONNREFUSED") return "서버가 연결을 받지 않았어요(ECONNREFUSED) — 포트 번호를 봐 주세요";
  if (code === "CONNECT_TIMEOUT" || code === "ETIMEDOUT") return "기다려도 답이 없어요 — DB가 쉬는 중(일시정지)일 수 있어요. Supabase 화면에서 프로젝트를 깨워 주세요";
  if (/tenant or user not found/i.test(msg)) return "풀러가 프로젝트를 찾지 못했어요 — 사용자 이름(postgres.<프로젝트 번호>)이나 지역 주소가 달라요";
  if (code === "3D000") return "그 이름의 DB가 없어요(3D000) — 주소 끝은 /postgres 여야 해요";
  // 인증서 확인(db/ca.mjs)에서 난 오류 — 주소 · 비밀번호 문제가 아니라 "상대가 진짜 DB인지"를 확인하지 못한 것
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return `DB의 인증서에 적힌 서버 이름이 주소와 달라요(${code}) — 주소의 서버 이름을 Supabase의 Connect 창에서 다시 복사해 주세요. 맞는데도 이러면 엔진 쪽 문제예요(알려 주세요)`;
  if (TLS_VERIFY_CODES.includes(code)) return `DB의 인증서를 확인하지 못했어요(${code}) — DB 쪽 인증서가 바뀌었을 수 있어요. 엔진을 가장 새 판으로 올려 주세요(값을 고칠 것은 없어요 · 지금 홈과 DB는 그대로예요)`;
  return `알 수 없는 까닭(${code || "코드 없음"})`;
}
