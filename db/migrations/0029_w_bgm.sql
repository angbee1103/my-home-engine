-- 0029 · 세계형(V2) W4-② — 블록이 바꾼 브금(세계 전체 · 대화방마다)
--
-- 기준: D6b 6장(세계 놀이 상태 · 방 기록) · 14장(세계 브금) · 21 문서 3장 / D11 5장 표(w_world_state · w_room_marks) / D11-W4-2 2장 ② · 5장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
--
-- 두 표 모두 이번에는 **브금 칸만** 만들어요(W4-②가 당겨 옴). 같은 표에 W4-③이 일차 쪽 · W8-②가 추적자 멈춤 · W5-①이 장소 첫 방문을 더해요(덧붙이기).
--
-- 누가 볼 수 있나:
--   w_world_state = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 세계 안을 읽는 사람에게 지금 깔린 브금).
--   w_room_marks  = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 방을 읽는 사람에게만 그 방의 브금).
-- 쓰기는 전부 서버가 해요(블록 엔진).
--
-- 브금 값(bgm): null = 바꾼 것 없음(세계 브금 그대로) · { "off": true } = 끔 · { "yt": 영상 번호, "list": 플리 번호, "title": 보일 이름 } = 다른 브금.
-- 주소는 저장하지 않고 번호만(D5 11장 11번).

-- ── ① 세계에 한 줄 ── 블록이 "세계 전체"로 바꾼 브금
create table if not exists app.w_world_state (
  world_id text primary key references app.w_worlds (id) on delete cascade,
  bgm jsonb check (bgm is null or (jsonb_typeof(bgm) = 'object' and pg_column_size(bgm) <= 1024)),
  updated_at timestamptz not null default now()
);
alter table app.w_world_state enable row level security;

-- ── ② 방마다 한 줄 ── 블록이 "이 대화방"으로 바꾼 브금. 방이 사라지면 같이
create table if not exists app.w_room_marks (
  room_id text primary key references app.w_rooms (id) on delete cascade,
  world_id text not null references app.w_worlds (id) on delete cascade,
  bgm jsonb check (bgm is null or (jsonb_typeof(bgm) = 'object' and pg_column_size(bgm) <= 1024)),
  updated_at timestamptz not null default now()
);
alter table app.w_room_marks enable row level security;
create index if not exists w_room_marks_world on app.w_room_marks (world_id);

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 N-bgm · 표 목록 "server")

-- ── ③ 지금 깔린 브금의 겉 ── 플레이 화면을 여는 문(w_play — "그 사람으로 내려가서" 읽어요)이 이 함수 하나로만 읽어요.
--    세계에 한 줄 = 그 세계 안을 읽을 수 있을 때만 · 방마다 = 그 사람이 읽을 수 있는 방만(N-bgm). room_id가 null인 줄이 세계 것이에요
create or replace function app.w_bgm_now(p_world text)
returns table (room_id text, bgm jsonb)
language sql stable security definer
set search_path = ''
as $$
  select null::text, s.bgm from app.w_world_state s
   where s.world_id = p_world and s.bgm is not null and p_world = any((select app.w_inside_worlds())::text[])
  union all
  select m.room_id, m.bgm from app.w_room_marks m
   where m.world_id = p_world and m.bgm is not null and m.room_id = any((select app.w_readable_rooms())::text[])
$$;
revoke all on function app.w_bgm_now(text) from public;
grant execute on function app.w_bgm_now(text) to app_reader;
