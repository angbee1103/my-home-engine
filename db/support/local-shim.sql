-- 시험용 DB에만 쓰는 파일이에요(진짜 홈 · 시험용 홈에는 적용하지 않아요).
--
-- 그냥 PostgreSQL(작업 공간 · 자동 시험)을 Supabase와 닮게 만들어요:
--  - 바깥 열쇠의 역할 셋(anon · authenticated · service_role)을 만들고
--  - **가장 느슨한 옛 기본값**(public에 만든 것은 저절로 바깥 역할에 열림)을 흉내 내요.
--    우리 변경 파일이 그런 프로젝트에서도 닫힌 결과를 내는지 보려는 거예요.
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
end
$$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
