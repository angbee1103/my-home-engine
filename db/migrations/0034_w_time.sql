-- 0034 · 세계형(V2) W5-③-가 — 시간대(방마다) · 행동 횟수 · 장소 효과 "실제 N시간마다"
--
-- 기준: 기획서 1장(시간대) · 2장(행동 횟수 · 채우기) · F장(세계 시간 · 시간대는 대화방마다) · 7장(장소 효과) · D11 6장 · 7장 9번 · D11-W5-3 3장 · 4장 · 6장 · 8장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
--
-- 누가 볼 수 있나:
--   w_rooms.tz = 방을 읽을 수 있는 사람(안쪽 읽기 역할에 이 칸 읽기를 더해요 — 0031의 place_id와 같은 방식). 문은 시간대 **이름**으로 겉을 줘요(번호는 화면에 안 감).
--   w_char_state.acts · acts_at = 서버만(표 그대로 — P19). 남은 행동 횟수는 그 캐릭터의 주인 · GM 쪽에게만 문이 셈해 줘요(P5).
--   w_char_state.place_at = 서버만 — 장소 효과 "실제 N시간마다"를 세기 시작한 때 · 지금까지 건 횟수. 그 순간의 자리라 백업에 안 넣어요.
-- 쓰기는 전부 서버가 해요.

-- ── ① 방의 지금 시간대(번호 · 0부터 · 세계 설정의 시간대 수보다 크면 문이 첫 시간대로 봐요) ──
alter table app.w_rooms add column if not exists tz integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_rooms_tz_range') then
    alter table app.w_rooms add constraint w_rooms_tz_range check (tz between 0 and 5);
  end if;
end $$;
grant select (tz) on app.w_rooms to app_reader;

-- ── ② 행동 횟수 ── 쓴 수(종류 → 수 · 비면 하나도 안 씀)와 마지막으로 채운 때의 열쇠("r:2026-12-20" = 실제 하루 · "d:3" = 세계 3일차)
--    남은 수 = 그때의 최대(세계 규칙 + 효과 "행동 횟수 +N" + 특성) − 쓴 수 — 최대가 바뀌어도 쓴 수는 그대로라 저장한 값과 어긋나지 않아요
alter table app.w_char_state add column if not exists acts jsonb not null default '{}'::jsonb;
alter table app.w_char_state add column if not exists acts_at text check (acts_at is null or char_length(acts_at) between 1 and 40);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_acts_obj') then
    alter table app.w_char_state add constraint w_char_state_acts_obj check (jsonb_typeof(acts) = 'object' and pg_column_size(acts) <= 2000);
  end if;
end $$;

-- ── ③ 장소 효과 "실제 N시간마다"(볼 때 계산) — { p: 장소, t: 세기 시작한 때(밀리초), l: 마지막으로 본 때, c: 효과마다 건 횟수 } ──
alter table app.w_char_state add column if not exists place_at jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_place_at_obj') then
    alter table app.w_char_state add constraint w_char_state_place_at_obj check (place_at is null or (jsonb_typeof(place_at) = 'object' and pg_column_size(place_at) <= 2000));
  end if;
end $$;

-- ── ④ 세계 안을 읽는 사람의 일차 · 표시 규칙에 시간대 두 칸을 더해요(0030의 같은 함수 — 칸만 늘었어요 · 방 머리줄의 "· 밤") ──
create or replace function app.w_day_now(p_world text)
returns table (day integer, rules jsonb)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(s.day, 1),
         jsonb_build_object('dayOn', p.rules -> 'dayOn', 'dayFmt', p.rules -> 'dayFmt', 'dayOwn', p.rules -> 'dayOwn', 'tzOn', p.rules -> 'tzOn', 'tzN', p.rules -> 'tzN')
    from app.w_world_private p
    left join app.w_world_state s on s.world_id = p.world_id
   where p.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
$$;
revoke all on function app.w_day_now(text) from public;
grant execute on function app.w_day_now(text) to app_reader;
