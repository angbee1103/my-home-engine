import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { applyMigrations } from "../../db/runner.mjs";
import { seedDb } from "../seed/seedDb";

/**
 * DB 시험의 준비(실험 28) — 시험을 돌릴 때마다:
 *   빈 DB를 새로 만들고 → (그냥 PostgreSQL이면) Supabase를 닮게 하는 준비 파일 → 변경 전부 적용 → 시험 자료.
 * 변경이 처음부터 끝까지 도는지도 여기서 같이 봐요(25 문서 7장 3번). 끝나면 그 DB를 지워요.
 *
 * 환경 값(시험에서만 · 진짜 홈 · 시험용 홈의 주소를 넣지 않아요):
 *   TEST_DATABASE_URL   DB를 새로 만들 수 있는 주소(자동 시험의 PostgreSQL · 작업 공간의 임시 DB)
 *   TEST_DATABASE_MODE  inplace면 새로 만들지 않고 그 DB에 그대로(자동 시험의 Supabase 묶음 — 이미 Supabase 모양이라 준비 파일도 안 써요)
 */
declare module "vitest" {
  export interface ProvidedContext {
    dbUrl: string;
    /** 새 DB를 더 만들 수 있는 주소(inplace면 null — 그 시험은 건너뛰어요) */
    adminUrl: string | null;
  }
}

const ROOT = join(import.meta.dirname, "..", "..");
const SAFE_HOST = /^(localhost|127\.0\.0\.1|postgres|db)$/;

export default async function setup(project: TestProject) {
  const admin = process.env.TEST_DATABASE_URL;
  if (!admin) throw new Error("TEST_DATABASE_URL이 없어요 — `npm run test:db`로 돌려 주세요(작업 공간에서는 임시 DB를 띄워 줘요).");
  // 시험은 표를 만들고 지워요. 바깥 DB(시험용 홈 · 진짜 홈)에 돌리지 못하게 이 컴퓨터의 DB만 받아요.
  if (!SAFE_HOST.test(new URL(admin).hostname)) throw new Error("TEST_DATABASE_URL은 이 컴퓨터(또는 자동 시험 안)의 DB여야 해요.");

  const inplace = process.env.TEST_DATABASE_MODE === "inplace";
  let dbUrl = admin;
  let name: string | null = null;
  if (!inplace) {
    name = `v2t_${process.pid}_${Date.now().toString(36)}`;
    const root = postgres(admin, { max: 1, onnotice: () => {} });
    await root.unsafe(`create database ${name}`);
    await root.end();
    const u = new URL(admin);
    u.pathname = `/${name}`;
    dbUrl = u.toString();
    const fresh = postgres(dbUrl, { max: 1, onnotice: () => {} });
    await fresh.unsafe(readFileSync(join(ROOT, "db/support/local-shim.sql"), "utf8"));
    await fresh.end();
  }

  const sql = postgres(dbUrl, { max: 1, prepare: false, onnotice: () => {} });
  await applyMigrations(sql, { dir: join(ROOT, "db/migrations"), engine: "test" });
  // 시험 자료: 가짜 자료의 처음 모습 + 정답지의 사람들(D7 3장) — tests/seed/seedDb.ts
  await seedDb(sql);
  await sql.end();

  project.provide("dbUrl", dbUrl);
  project.provide("adminUrl", inplace ? null : admin);

  return async () => {
    if (!name) return;
    const root = postgres(admin, { max: 1, onnotice: () => {} });
    await root.unsafe(`drop database if exists ${name} with (force)`);
    await root.end();
  };
}
