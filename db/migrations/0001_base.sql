-- 0001 · 바탕: 안쪽 방(app 스키마) · 변경 번호 표 · 바깥 열쇠로는 못 들어오게
--
-- 기준: 25 문서 6장 B0 · 2장 4번 · 8번 / D10 2장(정한 것) / CLAUDE.md 9장.
-- 이 파일은 여러 번 돌려도 같은 결과예요(IF NOT EXISTS · 회수는 되풀이해도 그대로).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나: 아무도(브라우저 열쇠 · 로그인한 사람의 열쇠 모두 0). 서버(DB 주인 역할)만 읽고 써요.

-- ① 안쪽 방: 엔진의 모든 표는 여기에 둬요. 바깥에서 닿는 방(public)에는 표를 두지 않아요.
create schema if not exists app;

-- ② 누구에게나 주어지는 기본 권한을 걷어요(방에 들어오기 · 함수 부르기).
revoke all on schema app from public;
-- 함수의 "누구나 부를 수 있음"은 방 단위로는 못 걷어서, 이 역할이 앞으로 만드는 함수 전체에서 걷어요.
-- (부를 수 있게 할 함수는 그 변경 파일에서 이름을 적어 따로 열어 줘요 — db/exposed.json과 정답지에 먼저 적고)
alter default privileges revoke execute on functions from public;

-- ③ 바깥 열쇠의 역할(Supabase의 anon · authenticated · service_role)이 있으면 안쪽 방에서 내보내요.
--    새 프로젝트는 처음부터 닫혀 있지만(2026-05-30부터), 옛 설정 · 스위치를 켠 프로젝트에서도 같은 결과가 되게 한 번 더 걷어요.
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema app from %I', r);
      execute format('revoke all on all tables in schema app from %I', r);
      execute format('revoke all on all sequences in schema app from %I', r);
      execute format('revoke all on all functions in schema app from %I', r);
      execute format('alter default privileges in schema app revoke all on tables from %I', r);
      execute format('alter default privileges in schema app revoke all on sequences from %I', r);
      execute format('alter default privileges in schema app revoke all on functions from %I', r);
    end if;
  end loop;
end
$$;

-- ④ 변경 번호 표: 어느 변경까지 적용했는지. 빌드할 때 빠진 번호만 차례로 적용해요(scripts/db/migrate.mjs).
create table if not exists app.schema_migrations (
  id integer primary key,
  name text not null,
  checksum text not null,
  engine text not null,
  applied_at timestamptz not null default now()
);
-- 잠금 규칙을 켜고 규칙을 하나도 두지 않아요 = 서버 말고는 한 줄도 못 읽고 못 써요(D7 B9 "변경 번호 표를 직접 읽음 → 0줄").
alter table app.schema_migrations enable row level security;
