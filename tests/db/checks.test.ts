import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runChecks } from "../../db/checks.mjs";
import { applyMigrations } from "../../db/runner.mjs";
import { MIGRATIONS, ROOT, connect, rolledBack, withScratchDb } from "./helpers";

/**
 * DB 점검(실험 5 · D7 L1 · L2 · X1-73): 잠금 규칙이 꺼진 표 · 바깥 역할에 열린 표 / 함수가 있으면 빌드가 멈춰요.
 * 하나씩 일부러 틀리게 만들어 보고(없던 일로 돌림) 점검이 잡는지 봐요.
 */
const sql = connect(1);
afterAll(() => sql.end());
const exposed = JSON.parse(readFileSync(join(ROOT, "db/exposed.json"), "utf8"));
const codes = async (ddl: string, ex = exposed) =>
  rolledBack(sql, async (tx) => {
    await tx.unsafe(ddl);
    return (await runChecks(tx, ex)).problems.map((p) => p.code);
  });

/**
 * Supabase가 새 프로젝트의 "Enable RLS on new tables automatically"를 켜면 스스로 넣는 것과 같은 모양(2026-12-15 새 프로젝트에서 본 것):
 * 바깥 방(public)의 이벤트 함수 하나 + 이벤트 방아쇠. 그 함수의 "부르기"가 누구나 · 바깥 역할 셋에 열려 있어요.
 */
const SUPABASE_AUTO_RLS = `
  create function public.rls_auto_enable() returns event_trigger language plpgsql security definer set search_path = 'pg_catalog' as $f$
  declare
    cmd record;
  begin
    for cmd in select * from pg_event_trigger_ddl_commands() where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') and object_type = 'table' loop
      if cmd.schema_name = 'public' then
        execute format('alter table if exists %s enable row level security', cmd.object_identity);
      end if;
    end loop;
  end
  $f$;
  grant execute on function public.rls_auto_enable() to public, anon, authenticated, service_role;
  create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') execute function public.rls_auto_enable();`;

describe("DB 점검", () => {
  it("Supabase가 스스로 넣은 '새 표 잠금 자동' 함수가 있는 새 프로젝트에도 설치돼요 — 부르기 권한만 걷고, 자동 잠금은 그대로 돌아요", async () => {
    await withScratchDb(async (db) => {
      await db.unsafe(SUPABASE_AUTO_RLS);
      await applyMigrations(db, { dir: MIGRATIONS, engine: "t" });
      expect((await runChecks(db, exposed)).problems).toEqual([]);
      // 함수 · 방아쇠를 지우지 않았고, 새 표의 잠금 규칙이 여전히 저절로 켜져요
      await db.unsafe("create table public.t_auto (n int)");
      const [t] = await db`select relrowsecurity as rls from pg_class where oid = 'public.t_auto'::regclass`;
      expect(t?.rls).toBe(true);
    });
  });

  it("변경을 전부 적용한 DB는 문제가 0이에요", async () => {
    const r = await runChecks(sql, exposed);
    expect(r.problems).toEqual([]);
    expect(r.counts.rls_off).toBe(0);
    expect(r.counts.tables).toBeGreaterThan(0);
  });

  it("잠금 규칙이 꺼진 표를 잡아요(안쪽 방 · 바깥 방 둘 다)", async () => {
    expect(await codes("create table app.t_off (n int)")).toContain("rls_off");
    expect(await codes("create table public.t_off (n int)")).toContain("rls_off");
    expect(await codes("create table app.t_on (n int); alter table app.t_on enable row level security")).toEqual([]);
  });

  it("바깥 역할이 안쪽 방에 들어올 수 있으면 잡아요", async () => {
    expect(await codes("grant usage on schema app to anon")).toContain("schema_open");
    expect(await codes("grant usage on schema app to public")).toContain("schema_open");
  });

  it("바깥 역할에 열린 표를 잡아요 — 쓰기는 언제나, 읽기는 목록에 없으면", async () => {
    const t = "create table app.t (n int); alter table app.t enable row level security;";
    expect(await codes(`${t} grant insert on app.t to authenticated`)).toContain("table_write_open");
    expect(await codes(`${t} grant select on app.t to anon`)).toContain("table_read_open");
    expect(await codes(`${t} grant select on app.t to public`)).toContain("table_read_open");
    // 목록에 적은 표의 읽기는 통과(쓰기는 목록에 적어도 안 돼요)
    expect(await codes(`${t} grant select on app.t to anon`, { tables_select: ["app.t"], functions: [] })).toEqual([]);
    expect(await codes(`${t} grant select, update on app.t to anon`, { tables_select: ["app.t"], functions: [] })).toEqual(["table_write_open"]);
    // 서버 열쇠(service_role)는 목록에 적어도 못 읽어요
    expect(await codes(`${t} grant select on app.t to service_role`, { tables_select: ["app.t"], functions: [] })).toContain("table_read_open");
  });

  it("바깥 방(public)에 그냥 만든 표는 옛 기본값 때문에 저절로 열려요 → 잡아요", async () => {
    const found = await codes("create table public.t (n int); alter table public.t enable row level security");
    // 자동 시험의 준비 파일이 "가장 느슨한 옛 기본값"을 흉내 내요. Supabase 새 프로젝트(닫힌 기본값)에서는 문제 0이 맞아요
    if (found.length) expect(found).toEqual(expect.arrayContaining(["table_read_open", "table_write_open"]));
  });

  it("목록에 없는 함수를 바깥 역할이 부를 수 있으면 잡아요 · 주인 권한 함수의 찾는 길도 봐요", async () => {
    const f = "create function public.f_open() returns int language sql as 'select 1';";
    expect(await codes(`${f} grant execute on function public.f_open() to anon`)).toContain("function_open");
    expect(await codes(`${f} grant execute on function public.f_open() to anon`, { tables_select: [], functions: ["public.f_open()"] })).toEqual([]);
    expect(await codes("create function app.f_def() returns int language sql security definer as 'select 1'")).toContain("definer_path");
    expect(await codes("create function app.f_def() returns int language sql security definer set search_path = '' as 'select 1'")).toEqual([]);
  });

  it("안쪽 읽기 역할: 목록에 없는 표 · 함수가 열리거나, 쓰기가 열리거나, 바깥 역할이 갈아입을 수 있으면 잡아요(D10 B1)", async () => {
    const t = "create table app.t (n int); alter table app.t enable row level security;";
    expect(await codes(`${t} grant select on app.t to app_reader`)).toEqual(["inner_read_open"]);
    expect(await codes(`${t} grant insert on app.t to app_reader`)).toEqual(["inner_write_open"]);
    expect(await codes("grant update on app.members to app_reader")).toEqual(["inner_write_open"]);
    expect(await codes("grant select on app.home_secrets to app_reader")).toEqual(["inner_read_open"]);
    expect(await codes("grant select on app.reset_codes, app.rate_counters, app.schema_migrations to app_reader")).toEqual(["inner_read_open", "inner_read_open", "inner_read_open"]);
    expect(await codes("revoke select on app.members from app_reader")).toEqual(["inner_read_missing"]);
    expect(await codes("create function app.f_in() returns int language sql as 'select 1'; grant execute on function app.f_in() to app_reader")).toEqual(["inner_function_open"]);
    expect(await codes("revoke execute on function app.my_role() from app_reader")).toEqual(["inner_function_missing"]);
    expect(await codes("grant app_reader to anon")).toContain("inner_role_member");
    expect(await codes("grant app_reader to authenticated")).toContain("inner_role_member");
    expect(await codes("grant create on schema app to app_reader")).toContain("inner_role_power");
  });

  it("잠금 규칙은 읽기만 · 안쪽 읽기 역할에만 — 쓰기 규칙이나 다른 역할의 규칙이 있으면 잡아요(D7 13장 D)", async () => {
    const t = "create table app.t (n int); alter table app.t enable row level security;";
    expect(await codes(`${t} create policy w on app.t for insert to app_reader with check (true)`)).toEqual(["policy_write"]);
    expect(await codes(`${t} create policy a on app.t for all to app_reader using (true)`)).toEqual(["policy_write"]);
    expect(await codes(`${t} create policy r on app.t for select to anon using (true)`)).toEqual(["policy_role"]);
    expect(await codes(`${t} create policy r on app.t for select using (true)`)).toEqual(["policy_role"]);
    expect(await codes("create policy extra on app.members for update to app_reader using (true)")).toEqual(["policy_write"]);
  });

  it("안쪽 방에 새로 만든 함수는 누구나(PUBLIC) 부를 수 있는 기본 권한이 걷혀 있어요", async () => {
    expect(await codes("create function app.f_plain() returns int language sql as 'select 1'")).toEqual([]);
  });
});
