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

-- Supabase 실시간의 표와 함수(W2-②) — 진짜와 같은 이름 · 같은 칸 · 같은 문 모양만 흉내 내요(보내는 일은 안 해요).
--   진짜 서비스로 하는 시험은 tests/db/live-real.test.ts(자동 시험의 Supabase 묶음)이에요.
--   실려 간 것은 realtime.messages에 남고, notify로도 알려요(화면 시험의 흉내 서버 tests/screens-real/fakeRealtime.mjs가 들어요).
create schema if not exists realtime;
grant usage on schema realtime to anon, authenticated, service_role;
create table if not exists realtime.messages (
  id uuid not null default gen_random_uuid() primary key,
  topic text not null, extension text not null, payload jsonb, event text, private boolean default false,
  updated_at timestamp not null default now(), inserted_at timestamp not null default now()
);
alter table realtime.messages enable row level security;
grant select, insert, update on realtime.messages to anon, authenticated, service_role;
create or replace function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '')::text $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$
declare
  new_id uuid := gen_random_uuid();
begin
  begin
    -- 진짜처럼: 알맹이에 id가 없으면 메시지 번호를 스스로 붙여요(안 붙이면 "알맹이가 비었나"를 보는 시험이 여기서만 통과해요)
    if jsonb_typeof(payload) = 'object' and not payload ? 'id' then payload := jsonb_set(payload, '{id}', to_jsonb(new_id)); end if;
    perform set_config('realtime.topic', topic, true);
    insert into realtime.messages (id, payload, event, topic, private, extension) values (new_id, payload, event, topic, private, 'broadcast');
    perform pg_notify('v2_realtime', new_id::text);
  exception when others then
    raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
  end;
end
$$;
