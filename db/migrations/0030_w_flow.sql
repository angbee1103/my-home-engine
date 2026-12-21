-- 0030 · 세계형(V2) W4-③ — 흐름 블록: 방마다 제한시간 · 세계의 일차 · 본 엔딩
--
-- 기준: D6b 6장(방에서 도는 것 · 세계 놀이 상태 · 기록) · 8장(흐름 블록) · 15-5(백업) / D11 5장 표 / D11-W4-3 5장 · 6장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
-- 계획(worldPlan)의 w_answers는 만들지 않아요 — 투표의 표 · 퍼즐의 남은 기회는 흐름 줄(w_runs)의 기다림 안에 있다가
-- 정해지는 거래에서 사라져요(익명 투표의 "누가"가 어디에도 안 남게 · P20 · D11-W4-3 6장 1번).
--
-- 누가 볼 수 있나:
--   w_timers       = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 방을 읽는 사람에게 이름 · 끝나는 때 · 막대).
--                    멈추는 플래그 · 끝나면 갈래의 사본은 서버만(P2 · Y58). 그 순간의 상태라 백업에 안 넣어요(w_runs와 같음).
--   w_world_state  = (그대로) 서버만 — 이번에 일차 칸을 더해요. 겉은 문이: 그 세계 안을 읽는 사람에게 일차.
--   w_endings      = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 캐릭터의 주인 · GM 쪽. 도감은 W10-①). 백업에 들어가요(D6b 15-5 "도감").
-- 쓰기는 전부 서버가 해요(블록 엔진).

-- ── ① 방마다 제한시간 ── data = 엔진의 Timer(lib/world/engine/flow.ts) · ends = 끝나는 때(다른 방 행동 잠금이 이 때까지 — D6b 8-3)
create table if not exists app.w_timers (
  room_id text primary key references app.w_rooms (id) on delete cascade,
  world_id text not null references app.w_worlds (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 300000),
  ends timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table app.w_timers enable row level security;
create index if not exists w_timers_world on app.w_timers (world_id, ends);

-- ── ② 세계의 일차 ── 처음 1일차. 일차 +1은 "본 일차일 때만"(R7 — 조건부로 적어요)
alter table app.w_world_state add column if not exists day integer not null default 1;
alter table app.w_world_state add column if not exists day_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_world_state_day_range') then
    alter table app.w_world_state add constraint w_world_state_day_range check (day between 1 and 99999);
  end if;
end $$;

-- ── ③ 본 엔딩 ── 캐릭터 × 엔딩(목록 항목) 하나 · 본 방(그 방이 사라져도 기록은 남아요)
create table if not exists app.w_endings (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  ending_id text not null references app.w_list_items (id) on delete cascade,
  room_id text check (room_id is null or char_length(room_id) between 1 and 120),
  at timestamptz not null default now(),
  primary key (character_id, ending_id)
);
alter table app.w_endings enable row level security;
create index if not exists w_endings_world on app.w_endings (world_id);

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 Y61 · 표 목록 "server")

-- ── ④ 지금 일차의 겉 ── 플레이 화면을 여는 문(w_play — "그 사람으로 내려가서" 읽어요)이 이 함수 하나로만 읽어요.
--    그 세계 안을 읽을 수 있을 때만 한 줄: 일차 · 세계 설정 › 시간의 칸 셋(일차 표시 · 표기 · 직접 쓴 표기)만(Y62 — 규칙 묶음의 다른 칸은 안 줘요)
create or replace function app.w_day_now(p_world text)
returns table (day integer, rules jsonb)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(s.day, 1),
         jsonb_build_object('dayOn', p.rules -> 'dayOn', 'dayFmt', p.rules -> 'dayFmt', 'dayOwn', p.rules -> 'dayOwn')
    from app.w_world_private p
    left join app.w_world_state s on s.world_id = p.world_id
   where p.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
$$;
revoke all on function app.w_day_now(text) from public;
grant execute on function app.w_day_now(text) to app_reader;
