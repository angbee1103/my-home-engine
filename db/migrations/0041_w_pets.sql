-- 0041 · 세계형(V2) W7-④ — 펫 · 생존 게이지
--
-- 기준: 기획서 10장 · D11 2장 ③ ⑤ ⑥ · 7장 8번 · 8-5 · D11-W7-4 3장 · 4장 · 정답지 P5-pet · Y11 · Y134 ~ Y138 · R25-gauge · R25-pet · R38 · R40.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 펫의 종류 · 생존 게이지는 목록 표의 `pet` · `gauge` 줄이에요. 게이지의 값은 캐릭터 상태에 묶음 하나로 적어요(GM이 개수와 이름을 정해서).
--
-- 누가 볼 수 있나:
--   w_pets = 아무도 직접 못 읽어요(서버만). 겉은 펫창 · 가방의 문이 그 캐릭터의 주인 · GM 쪽에게만(P5-pet).
--   게이지의 값 = 체력처럼 세계 안을 읽는 사람 모두(플레이 화면의 문이 실어 줘요). 그 칸들은 w_char_state라 직접 읽는 길은 그대로 0.
-- 쓰기는 전부 서버가 해요.

-- ── ① 펫 ── 한 캐릭터에 한 줄. hp 0 = 떠난 펫(새 펫이 오면 그 줄이 새 펫으로 바뀌어요 — 주인이 펫창에서 무슨 일이 있었는지 보게 남겨 둬요)
--    grow = 성장 · buff_to = 버프 줄 사람(비면 주인) · hung_at · hung_day = 배고픔을 어디까지 셈했나(세계의 흐르는 시계 · 넘어간 일차 수)
--    low = 배고픔 알림을 이미 냈나(30% 위로 올라오면 다시) · note = 아직 안 알린 일 · alert_at · alert_day = 다음에 알릴 일이 생기는 때(1분 예약이 봐요)
create table if not exists app.w_pets (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  pet_id text not null references app.w_list_items (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 12),
  hp integer not null check (hp between 0 and 999),
  grow integer not null default 0 check (grow between 0 and 9999),
  buff_to text references app.w_characters (id) on delete set null,
  got_at timestamptz not null default now(),
  hung_at timestamptz not null default now(),
  hung_day integer not null default 0 check (hung_day >= 0),
  low boolean not null default false,
  note text check (note is null or note in ('low', 'dead')),
  alert_at timestamptz,
  alert_day integer
);
alter table app.w_pets enable row level security;
create unique index if not exists w_pets_char on app.w_pets (character_id);
create index if not exists w_pets_world on app.w_pets (world_id);
create index if not exists w_pets_item on app.w_pets (pet_id);
create index if not exists w_pets_buff on app.w_pets (buff_to) where buff_to is not null;

-- ── ② 생존 게이지 ── gauges = 게이지 번호 → { v 값, t 어디까지 셈했나(밀리초), d 넘어간 일차 수 } · gauge_say = 아직 대화방에 못 적은 줄(주인 · GM 쪽에게만)
alter table app.w_char_state add column if not exists gauges jsonb not null default '{}'::jsonb;
alter table app.w_char_state add column if not exists gauge_say text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_gauges_ok') then
    alter table app.w_char_state add constraint w_char_state_gauges_ok check (jsonb_typeof(gauges) = 'object' and pg_column_size(gauges) <= 8192 and char_length(gauge_say) <= 1000);
  end if;
end
$$;

-- ── ③ 〈받을 것〉의 펫 ── 이미 펫이 있는데 블록 · 보상이 준 펫(D11 2장 ⑤). item_id가 목록의 펫 줄을 가리켜요
alter table app.w_claims add column if not exists pet boolean not null default false;

-- ── ④ 세계의 흐르는 시계 ── 쉬는 중에는 실제 시간으로 나빠지는 것이 멈춰요(D11 2장 ③).
--    흐르는 시계 = 지금 − rest_ms(지금까지 쉰 시간). 쉬는 중이면 rest_at에 멈춰 있어요. day_n = 일차가 넘어간 수(GM이 일차를 건너뛰어 올려도 한 번)
--    live_from = 이 앞은 안 세요(멈춘 때를 모르던 세계가 다시 시작함 · 준비 중에서 처음 시작)
alter table app.w_world_state add column if not exists day_n integer not null default 0;
alter table app.w_world_state add column if not exists rest_at timestamptz;
alter table app.w_world_state add column if not exists rest_ms bigint not null default 0;
alter table app.w_world_state add column if not exists live_from timestamptz;

-- ── ⑤ 제때 오는 알림 ── 0040의 함수에 펫을 더해요(편지 · 제작 · 수확은 그대로). 펫 시스템은 칸이 비어 있으면 끔이에요(lib/world/keys.ts `SYS_ON0`)
create or replace function app.w_due_worlds(p_now timestamptz, p_max integer) returns setof text
language sql stable
set search_path = ''
as $$
  select w.id
    from app.w_worlds w join app.w_world_private p on p.world_id = w.id left join app.w_world_state s on s.world_id = w.id
   where w.deleted_at is null and w.status in ('live', 'rest') and exists (select 1 from app.w_home where use_world)
     and ((coalesce(p.rules -> 'sys' -> 'letter', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_letters x where x.world_id = w.id and not x.noted and x.arrive_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'craft', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_crafting x where x.world_id = w.id and not x.noted and x.ends_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'farm', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_farm_slots x where x.world_id = w.id and not x.noted and x.ends_at <= p_now))
       or (p.rules -> 'sys' -> 'pet' = 'true'::jsonb and exists (
             select 1 from app.w_pets x join app.w_characters c on c.id = x.character_id
              where x.world_id = w.id and c.owner_id is not null
                and (x.note is not null
                  or (w.status = 'live' and x.hp > 0 and c.body <> 'dead'
                      and (x.alert_at <= p_now - coalesce(s.rest_ms, 0) * interval '1 millisecond' or x.alert_day <= coalesce(s.day_n, 0)))))))
   order by w.id
   limit p_max
$$;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")
