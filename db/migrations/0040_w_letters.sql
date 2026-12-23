-- 0040 · 세계형(V2) W7-③ — 편지 · 훈련과 교육의 기록 · 제때 오는 알림(1분 예약)
--
-- 기준: 기획서 10장 · D11-W7-3 2장 ~ 6장 · 정답지 P7-letter · Y122 ~ Y133 · R35 ~ R37.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 편지의 도착 시간 · 물건 넣기 허용과 통신의 규칙은 세계 설정의 규칙 묶음(`letter` · `comm`)이에요. 무전의 하루 횟수는 있던 횟수 표(w_counters)를 써요.
--
-- 누가 볼 수 있나: 셋 다 아무도 직접 못 읽어요(서버만).
--   w_letters    = 겉은 편지창의 문이 받는 캐릭터의 주인(도착한 것만) · 보낸 캐릭터의 주인 · GM 쪽에게만(P7 · Y122).
--   w_growth_log = 겉은 성장창의 문이 그 캐릭터의 주인 · GM 쪽에게만.
--   w_wake       = 1분 예약이 부를 주소와 마지막으로 닿은 때(비밀 값은 여기 없어요 — home_secrets). 제어판에 "켜졌나 · 마지막으로 닿은 때"만.
-- 쓰기는 전부 서버가 해요.

-- ── ① 편지 ── arrive_at = 도착하는 때 · 비어 있으면 wait_room의 시간대가 바뀌기를 기다리는 중(그 방이 완료되거나 지워지면 바로 도착)
--    보낸 사람 이름은 그때의 글로(MPC · 퀘스트가 목록에서 지워져도 남아요) · 물건은 보내는 순간 가방에서 빠져 이 줄에 있어요(taken = 받았나) ·
--    noted = 도착 알림을 이미 냈나(한 번만). 물건이 목록에서 지워지면 그 칸만 비어요(편지는 남아요)
create table if not exists app.w_letters (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  from_kind text not null check (from_kind in ('char', 'mpc', 'quest', 'sys')),
  from_char text references app.w_characters (id) on delete set null,
  from_name text not null check (char_length(from_name) <= 60),
  to_char text not null references app.w_characters (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  item_id text references app.w_list_items (id) on delete set null,
  grade integer check (grade is null or grade between 0 and 9),
  n integer check (n is null or n between 1 and 999),
  left_n integer check (left_n is null or left_n > 0),
  sent_at timestamptz not null,
  day integer not null default 1 check (day >= 1),
  arrive_at timestamptz,
  wait_room text references app.w_rooms (id) on delete set null,
  read_at timestamptz,
  taken boolean not null default false,
  noted boolean not null default false
);
alter table app.w_letters enable row level security;
create index if not exists w_letters_to on app.w_letters (to_char, sent_at desc, id);
create index if not exists w_letters_from on app.w_letters (from_char, sent_at desc, id);
create index if not exists w_letters_item on app.w_letters (item_id);
create index if not exists w_letters_room on app.w_letters (wait_room) where arrive_at is null;
create index if not exists w_letters_due on app.w_letters (world_id, arrive_at) where not noted;

-- ── ② 훈련 · 교육의 기록 ── 이름 · 결과 · 비용은 그때의 글로. 한 캐릭터에 최근 것만 남겨요(limits.ts `GROWTH.log`)
create table if not exists app.w_growth_log (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  at timestamptz not null,
  day integer not null default 1 check (day >= 1),
  kind text not null check (kind in ('train', 'edu')),
  name text not null check (char_length(name) <= 60),
  res text not null check (char_length(res) <= 300),
  cost text not null default '' check (char_length(cost) <= 120)
);
alter table app.w_growth_log enable row level security;
create index if not exists w_growth_log_char on app.w_growth_log (character_id, at desc, id);
create index if not exists w_growth_log_world on app.w_growth_log (world_id);

-- ── ③ 제때 오는 알림 ── DB 안의 예약(pg_cron)이 1분마다 "끝났는데 아직 안 알린 것이 있나"만 보고, 있을 때만 홈 서버를 한 번 불러요(pg_net).
--    두 확장이 없는 DB(작업 공간 · 그냥 PostgreSQL)에서는 아무 일도 안 하고, 지금까지처럼 누가 그 세계를 열 때 알려요(w_due 문)
create table if not exists app.w_wake (
  id integer primary key default 1 check (id = 1),
  url text check (url is null or url ~ '^https?://[A-Za-z0-9.:-]{1,253}$'),
  st text not null default 'off' check (char_length(st) <= 40),
  asked_at timestamptz,
  hit_at timestamptz,
  miss integer not null default 0 check (miss between 0 and 1000)
);
alter table app.w_wake enable row level security;
insert into app.w_wake (id) values (1) on conflict (id) do nothing;

-- 끝났는데 아직 안 알린 것이 있는 세계 — 알릴 수 있는 세계만(진행 중 · 쉬는 중 · 안 지움 · 그 시스템을 켬 · 세계형을 켠 홈).
-- 예약과 서버가 같은 함수를 봐요(다르면 영영 안 끝나는 부름이 생겨요). 시스템 칸이 비어 있으면 켬이에요(lib/world/keys.ts `SYS_ON0`)
create or replace function app.w_due_worlds(p_now timestamptz, p_max integer) returns setof text
language sql stable
set search_path = ''
as $$
  select w.id
    from app.w_worlds w join app.w_world_private p on p.world_id = w.id
   where w.deleted_at is null and w.status in ('live', 'rest') and exists (select 1 from app.w_home where use_world)
     and ((coalesce(p.rules -> 'sys' -> 'letter', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_letters x where x.world_id = w.id and not x.noted and x.arrive_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'craft', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_crafting x where x.world_id = w.id and not x.noted and x.ends_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'farm', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_farm_slots x where x.world_id = w.id and not x.noted and x.ends_at <= p_now)))
   order by w.id
   limit p_max
$$;

-- 1분마다 도는 몸 — 부를 것이 없으면 아무것도 안 해요. 하루에 한 번은 끝난 것이 없어도 불러서 "닿는지"를 적어 둬요(제어판의 점검 줄).
-- 열 번 넘게 이어서 안 닿으면(서버가 꺼짐 · 주소가 바뀜) 열 분에 한 번만 다시 해 봐요
create or replace function app.w_wake_run() returns text
language plpgsql
set search_path = ''
as $$
declare
  w record;
  k text;
begin
  select url, asked_at, hit_at, miss into w from app.w_wake where id = 1;
  if w.url is null then
    return 'nourl';
  end if;
  if exists (select 1 from app.w_due_worlds(now(), 1)) then
    if w.miss >= 10 and w.asked_at > now() - interval '10 minutes' then
      return 'rest';
    end if;
  elsif coalesce(w.hit_at, '-infinity'::timestamptz) > now() - interval '24 hours' or coalesce(w.asked_at, '-infinity'::timestamptz) > now() - interval '1 hour' then
    return 'idle';
  end if;
  select value into k from app.home_secrets where name = 'wake_key';
  if k is null then
    return 'nokey';
  end if;
  update app.w_wake set asked_at = now(), miss = least(miss + 1, 1000) where id = 1;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 20000)'
    using w.url || '/api/cron/world', '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || k);
  return 'asked';
exception when others then
  raise warning 'w_wake_run: %', sqlstate;
  return 'error:' || sqlstate;
end
$$;

-- 예약 켜기 — 빌드마다 불러요(scripts/db/migrate.mjs). p_url = 이 홈의 주소(모르면 null = 끔). 안 돼도 오류를 안 내고 까닭을 돌려줘요:
--   ok 켜짐 / nourl 주소를 모름 / absent 이 DB에는 예약 기능이 없음 / denied:코드 켜지 못함
create or replace function app.w_wake_setup(p_url text) returns text
language plpgsql
set search_path = ''
as $$
declare
  r text := 'ok';
begin
  if p_url is null or p_url !~ '^https?://[A-Za-z0-9.:-]{1,253}$' then
    r := 'nourl';
  elsif (to_regproc('cron.schedule') is null and to_regnamespace('cron') is null and not exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron'))
     or (to_regproc('net.http_post') is null and not exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net')) then
    r := 'absent';
  end if;
  begin
    if r = 'ok' then
      if to_regnamespace('cron') is null then
        execute 'create extension if not exists pg_cron with schema pg_catalog';
      end if;
      if to_regproc('net.http_post') is null then
        if to_regnamespace('extensions') is null then
          execute 'create extension if not exists pg_net';
        else
          execute 'create extension if not exists pg_net with schema extensions';
        end if;
      end if;
      -- 같은 이름으로 다시 부르면 그 예약을 고쳐요(둘이 되지 않아요). 실행 기록은 하루치만 남겨요(1분에 한 줄씩 쌓여서)
      execute 'select cron.schedule($1, $2, $3)' using 'w_wake', '* * * * *', 'select app.w_wake_run()';
      execute 'select cron.schedule($1, $2, $3)' using 'w_wake_tidy', '17 19 * * *',
        'delete from cron.job_run_details where end_time < now() - interval ''1 day'' and jobid in (select jobid from cron.job where jobname in (''w_wake'', ''w_wake_tidy''))';
    elsif to_regnamespace('cron') is not null then
      execute 'select cron.unschedule(jobid) from cron.job where jobname in (''w_wake'', ''w_wake_tidy'')';
    end if;
  exception when others then
    r := 'denied:' || sqlstate;
  end;
  insert into app.w_wake (id, url, st) values (1, case when r = 'ok' then p_url end, r)
    on conflict (id) do update set st = excluded.st, url = excluded.url, miss = 0,
      hit_at = case when app.w_wake.url is distinct from excluded.url then null else app.w_wake.hit_at end,
      asked_at = null;
  return r;
end
$$;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")
