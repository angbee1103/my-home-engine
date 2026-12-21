import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { inject } from "vitest";
import { enterViewerScope } from "@/lib/server/handle";

export const ROOT = join(import.meta.dirname, "..", "..");
export const MIGRATIONS = join(ROOT, "db/migrations");

/** 시험용 DB에 잇기(서버와 같은 설정 — 미리 준비해 두는 물음 끔) */
export function connect(max = 4): Sql {
  return postgres(inject("dbUrl"), { max, prepare: false, onnotice: () => {} });
}

/** 빈 DB를 하나 더 만들어 그 안에서 해 보기(변경 실행기 시험용). 새로 만들 수 없는 곳(Supabase 묶음)이면 null */
export async function withScratchDb<T>(fn: (sql: Sql, url: string) => Promise<T>): Promise<T | null> {
  const admin = inject("adminUrl");
  if (!admin) return null;
  const name = `v2s_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const root = postgres(admin, { max: 1, onnotice: () => {} });
  await root.unsafe(`create database ${name}`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const sql = postgres(u.toString(), { max: 6, prepare: false, onnotice: () => {} });
  try {
    await sql.unsafe(readFileSync(join(ROOT, "db/support/local-shim.sql"), "utf8"));
    return await fn(sql, u.toString());
  } finally {
    await sql.end();
    await root.unsafe(`drop database if exists ${name} with (force)`);
    await root.end();
  }
}

/** 한 번 해 보고 없던 일로 — 시험이 DB에 흔적을 남기지 않게 */
export async function rolledBack<T>(sql: Sql, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
  const KEEP = Symbol("rollback");
  let out!: T;
  try {
    await sql.begin(async (tx) => {
      out = await fn(tx);
      throw KEEP;
    });
  } catch (e) {
    if (e !== KEEP) throw e;
  }
  return out;
}

export type OutsideRole = "anon" | "authenticated" | "service_role";
export type Probe = { kind: "rows"; rows: readonly Record<string, unknown>[] } | { kind: "denied"; code: string };

/**
 * "그 사람으로 표를 직접 읽어 보는" 도구(D7 2장 2번 ① · 실험 28).
 *
 * Supabase의 자료 길(Data API)이 하는 것과 같은 일을 DB 안에서 해요: 바깥 역할로 갈아입고(`set local role`),
 * 로그인 표시의 내용(claims)을 설정 값으로 넣은 뒤 물음을 던져요. 끝나면 없던 일로 돌려요.
 * 답은 둘 중 하나: 줄이 나옴(rows — 0줄 포함) / 거절(denied — 권한 없음).
 */
export async function asOutside(sql: Sql, role: OutsideRole, claims: Record<string, unknown> | null, ask: (tx: TransactionSql) => Promise<readonly Record<string, unknown>[]>): Promise<Probe> {
  const KEEP = Symbol("rollback");
  let rows: readonly Record<string, unknown>[] = [];
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe(`set local role ${role}`); // 역할 이름은 위 형(셋 중 하나)으로만 들어와요
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims ?? { role })}, true)`;
      rows = await ask(tx);
      throw KEEP;
    });
  } catch (e) {
    if (e === KEEP) return { kind: "rows", rows };
    const code = (e as { code?: string }).code ?? "";
    // 42501 = 권한 없음 · 3F000 / 42P01 = 방 · 표가 "없는 것처럼" 보임(들어올 수 없는 방)
    if (code === "42501") return { kind: "denied", code };
    throw e;
  }
  return { kind: "rows", rows };
}

/**
 * "서버가 그 사람으로 내려가서 읽을 때"를 그대로 해 보는 도구(D10 B1 · 정답지의 via inner).
 *
 * 문 틀(lib/server/handle.ts의 enterViewerScope)이 하는 것과 같은 일을 해요: 지금 보는 사람의 번호를 거래에 넣고
 * 안쪽 읽기 역할로 갈아입은 뒤 물음을 던져요. 끝나면 없던 일로 돌려요.
 * `before`는 갈아입기 **전에**(서버 모습으로) 할 일이에요 — 맡기기 스위치를 바꿔 보거나 주인 줄을 지워 보는 것(없던 일로 돌아가요).
 */
export async function asReader(
  sql: Sql,
  viewerId: string | null,
  ask: (tx: TransactionSql) => Promise<readonly Record<string, unknown>[]>,
  before?: (tx: TransactionSql) => Promise<unknown>,
): Promise<Probe> {
  const KEEP = Symbol("rollback");
  let rows: readonly Record<string, unknown>[] = [];
  try {
    await sql.begin(async (tx) => {
      if (before) await before(tx);
      await enterViewerScope(tx, viewerId, true);
      rows = await ask(tx);
      throw KEEP;
    });
  } catch (e) {
    if (e === KEEP) return { kind: "rows", rows };
    const code = (e as { code?: string }).code ?? "";
    if (code === "42501") return { kind: "denied", code };
    throw e;
  }
  return { kind: "rows", rows };
}
