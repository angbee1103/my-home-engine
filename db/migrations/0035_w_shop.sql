-- 0035 · 세계형(V2) W6-① — 호감도 · 상점 재고
--
-- 기준: 기획서 9장(MPC · 호감도 · 상점) · D6b 10장 · 12장 · D11-W6-1 3장 · 5장 · 6장(4 · 7번).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- MPC는 목록 표(w_list_items)의 'mpc' 줄이에요 — 표를 새로 안 만들어요. MPC 창을 연 기록도 대화방의 카드 줄(w_messages kind 'mpc')이라 칸을 안 더해요.
--
-- 누가 볼 수 있나:
--   w_favor      = 아무도 직접 못 읽어요(서버만). 겉은 MPC 창을 여는 문이 **그 캐릭터의 주인 · GM 쪽에게만** 자기 캐릭터 몫을(P5 · Y86).
--   w_shop_stock = 아무도 직접 못 읽어요(서버만). 겉은 MPC 창이 "남은 N개"만.
-- 쓰기는 전부 서버가 해요(상점 · 선물 문 · 블록 엔진).

-- ── ① 호감도 ── 캐릭터 × MPC(0 ~ 999 · 없으면 0). 캐릭터 · MPC · 세계가 사라지면 같이
create table if not exists app.w_favor (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  mpc_id text not null references app.w_list_items (id) on delete cascade,
  n integer not null default 0 check (n between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (character_id, mpc_id)
);
alter table app.w_favor enable row level security;
create index if not exists w_favor_world on app.w_favor (world_id);
create index if not exists w_favor_mpc on app.w_favor (mpc_id);

-- ── ② 상점 재고 ── MPC × 아이템의 판 수(세계에 하나 — 모든 캐릭터가 같이 씀 · R13).
--    day_key = "하루마다 N개"의 지금 하루(실제 하루 "r:2026-12-21" / 세계 일차 "d:3" — 세계 설정 › 행동 횟수의 채우는 기준) · "N개"는 빈 글(늘 같은 줄)
create table if not exists app.w_shop_stock (
  world_id text not null references app.w_worlds (id) on delete cascade,
  mpc_id text not null references app.w_list_items (id) on delete cascade,
  item_id text not null references app.w_list_items (id) on delete cascade,
  day_key text not null default '' check (char_length(day_key) <= 40),
  sold integer not null default 0 check (sold between 0 and 1000000),
  updated_at timestamptz not null default now(),
  primary key (mpc_id, item_id)
);
alter table app.w_shop_stock enable row level security;
create index if not exists w_shop_stock_world on app.w_shop_stock (world_id);
create index if not exists w_shop_stock_item on app.w_shop_stock (item_id);

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 L2 · 표 목록 "server")
