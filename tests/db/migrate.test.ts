import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MigrateError, applyMigrations, diagnoseUrl, listMigrations } from "../../db/runner.mjs";
import { MIGRATIONS, connect, withScratchDb } from "./helpers";

/**
 * 변경 실행기(실험 1 · CLAUDE.md 9장): 빠진 변경만 차례로 · 여러 번 돌려도 같은 결과 · 둘이 같이 돌아도 한 번 ·
 * 적용한 변경을 고치면 멈춤.
 */
describe("DB 변경 실행기", () => {
  it("빈 DB에 처음부터 끝까지 적용되고, 다시 돌리면 할 일이 없어요", async () => {
    const all = listMigrations(MIGRATIONS);
    const done = await withScratchDb(async (sql) => {
      const first = await applyMigrations(sql, { dir: MIGRATIONS, engine: "t" });
      expect(first.applied).toEqual(all.map((m) => m.id));
      const again = await applyMigrations(sql, { dir: MIGRATIONS, engine: "t" });
      expect(again.applied).toEqual([]);
      const rows = await sql`select id, name from app.schema_migrations order by id`;
      expect(rows.map((r) => r.id)).toEqual(all.map((m) => m.id));
      return true;
    });
    if (done === null) return; // 새 DB를 못 만드는 곳(Supabase 묶음)에서는 준비 단계가 같은 일을 이미 했어요
  });

  it("변경 파일은 기록 없이 한 번 더 그대로 돌려도 오류가 없어요(여러 번 돌려도 같은 결과)", async () => {
    const sql = connect(1);
    try {
      for (const m of listMigrations(MIGRATIONS)) {
        await sql.begin(async (tx) => {
          await tx.unsafe(m.text);
        });
      }
      const rows = await sql`select count(*)::int as n from app.schema_migrations`;
      expect(rows[0]?.n).toBe(listMigrations(MIGRATIONS).length);
    } finally {
      await sql.end();
    }
  });

  it("두 빌드가 같은 때에 돌아도 변경은 한 번씩만 적용돼요", async () => {
    await withScratchDb(async (sql) => {
      const [a, b] = await Promise.all([applyMigrations(sql, { dir: MIGRATIONS, engine: "a" }), applyMigrations(sql, { dir: MIGRATIONS, engine: "b" })]);
      const total = listMigrations(MIGRATIONS).length;
      expect(a.applied.length + b.applied.length).toBe(total);
      const rows = await sql`select count(*)::int as n from app.schema_migrations`;
      expect(rows[0]?.n).toBe(total);
    });
  });

  it("이미 적용한 변경 파일이 바뀌었으면 멈춰요 · DB가 코드보다 앞서 있어도 멈춰요", async () => {
    await withScratchDb(async (sql) => {
      await applyMigrations(sql, { dir: MIGRATIONS, engine: "t" });
      await sql`update app.schema_migrations set checksum = 'x' where id = 1`;
      await expect(applyMigrations(sql, { dir: MIGRATIONS, engine: "t" })).rejects.toMatchObject({ code: "changed" });
      await sql`update app.schema_migrations set checksum = ${listMigrations(MIGRATIONS)[0]!.checksum} where id = 1`;
      await sql`insert into app.schema_migrations (id, name, checksum, engine) values (9999, 'future', 'x', 't')`;
      await expect(applyMigrations(sql, { dir: MIGRATIONS, engine: "t" })).rejects.toMatchObject({ code: "db_ahead" });
    });
  });

  it("중간에 틀린 변경은 통째로 없던 일이 되고, 번호 기록도 안 남아요", async () => {
    await withScratchDb(async (sql) => {
      const dir = mkdtempSync(join(tmpdir(), "v2mig-"));
      for (const m of listMigrations(MIGRATIONS)) writeFileSync(join(dir, m.file), m.text);
      const n = listMigrations(MIGRATIONS).length + 1;
      const file = `${String(n).padStart(4, "0")}_broken.sql`;
      writeFileSync(join(dir, file), "create table app.half_done (n int); alter table app.half_done enable row level security; select 1/0;");
      await expect(applyMigrations(sql, { dir, engine: "t" })).rejects.toBeTruthy();
      const found = await sql`select to_regclass('app.half_done')::text as reg`;
      expect(found[0]?.reg).toBeNull();
      const rows = await sql`select max(id)::int as top from app.schema_migrations`;
      expect(rows[0]?.top).toBe(n - 1);
    });
  });

  it("변경 파일의 이름 · 번호가 어긋나면 멈춰요", () => {
    const dir = mkdtempSync(join(tmpdir(), "v2mig-"));
    writeFileSync(join(dir, "0001_a.sql"), "select 1;");
    writeFileSync(join(dir, "0003_c.sql"), "select 1;");
    expect(() => listMigrations(dir)).toThrowError(MigrateError);
    const dir2 = mkdtempSync(join(tmpdir(), "v2mig-"));
    writeFileSync(join(dir2, "1_Bad Name.sql"), "select 1;");
    expect(() => listMigrations(dir2)).toThrowError(MigrateError);
  });

  it("DB 주소의 모양을 닿기 전에 알아봐요(값은 찍지 않고 까닭만)", () => {
    expect(diagnoseUrl(undefined).kind).toBe("none");
    expect(diagnoseUrl("postgresql://postgres.abcd:[YOUR-PASSWORD]@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres").ok).toBe(false);
    expect(diagnoseUrl("postgresql://postgres.abcd:pw@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres")).toMatchObject({ ok: true, kind: "pooler_tx" });
    expect(diagnoseUrl("postgresql://postgres.abcd:pw@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres")).toMatchObject({ ok: true, kind: "pooler_session" });
    expect(diagnoseUrl("postgresql://postgres:pw@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres").ok).toBe(false);
    expect(diagnoseUrl("postgresql://postgres:pw@db.abcd.supabase.co:5432/postgres")).toMatchObject({ ok: false, kind: "direct" });
    expect(diagnoseUrl("postgresql://postgres.abcd:@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres").ok).toBe(false);
    expect(diagnoseUrl("\"postgresql://x\"").ok).toBe(false);
    expect(diagnoseUrl("https://abcd.supabase.co").ok).toBe(false);
    const notes = diagnoseUrl("postgresql://postgres.abcd:sEcr3t@aws-0-ap-northeast-2.pooler.supabase.com:7000/postgres").notes.join(" ");
    expect(notes).not.toContain("sEcr3t");
  });
});
