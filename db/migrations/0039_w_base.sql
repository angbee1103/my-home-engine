-- 0039 · 세계형(V2) W7-② — 거점 · 공동 창고
--
-- 기준: 기획서 10장 · D11 8-6(레벨은 베이스캠프마다 · 창고는 세계에 하나) · 8-7 · D11-W7-2 2장 ~ 5장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 시설의 내용(이름 · 비용 · 효과 · 짓는 조건)은 목록 표(w_list_items)의 'facility' 줄, 창고의 칸 수 · 쓰는 곳 · 꺼내기는 세계 설정의 규칙 묶음(`box`)이에요.
--
-- 누가 볼 수 있나:
--   넷 다 아무도 직접 못 읽어요(서버만). 겉은 거점창 · 공동 창고창의 문이 **참여자 · GM 쪽에게만**(구경꾼 · 세계 밖 사람 0 — Y113).
-- 쓰기는 전부 서버가 해요. 같은 세계의 짓기 · 넣기 · 꺼내기는 세계 상태 줄(w_world_state)을 잠그고 하나씩(R33 · R34) — 방 → 캐릭터 → 그 밖의 차례 그대로예요.

-- ── 시설 레벨(시설 × 베이스캠프) ── 안 지은 시설은 줄이 없어요. 시설이 숨겨지거나 장소 종류가 바뀌어도 레벨은 남아요(효과만 멈춰요)
create table if not exists app.w_facility_levels (
  world_id text not null references app.w_worlds (id) on delete cascade,
  facility_id text not null references app.w_list_items (id) on delete cascade,
  place_id text not null references app.w_places (id) on delete cascade,
  lv integer not null check (lv between 1 and 10),
  updated_at timestamptz not null default now(),
  primary key (facility_id, place_id)
);
alter table app.w_facility_levels enable row level security;
create index if not exists w_facility_levels_world on app.w_facility_levels (world_id);
create index if not exists w_facility_levels_place on app.w_facility_levels (place_id);

-- ── 공동 창고(세계에 하나) ── 한 줄 = 한 칸. 겹치기는 가방과 같게(아이템마다 정한 수까지) · left_n = 반쯤 쓴 장비의 남은 횟수
create table if not exists app.w_storage (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  item_id text not null references app.w_list_items (id) on delete cascade,
  grade integer check (grade is null or grade between 0 and 9),
  n integer not null check (n between 1 and 999),
  left_n integer check (left_n is null or left_n > 0),
  ord integer not null default 0
);
alter table app.w_storage enable row level security;
create index if not exists w_storage_world on app.w_storage (world_id, ord);
create index if not exists w_storage_item on app.w_storage (item_id);

-- ── 창고의 기록 ── 최근 것만 남겨요(limits.ts `STORE.log`). 이름은 그때의 글로 — 캐릭터가 나가거나 물건 · 시설이 목록에서 지워져도 기록은 남아요
--    kind = put 넣기 · take 꺼내기 · pay 거점 비용 · items = [{ n 이름, c 개수 }] · fac_name = 비용을 쓴 시설
create table if not exists app.w_storage_log (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  at timestamptz not null,
  day integer not null check (day >= 1),
  char_name text not null check (char_length(char_name) <= 60),
  kind text not null check (kind in ('put', 'take', 'pay')),
  items jsonb not null check (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 4096),
  fac_name text not null default '' check (char_length(fac_name) <= 60)
);
alter table app.w_storage_log enable row level security;
create index if not exists w_storage_log_world on app.w_storage_log (world_id, at desc, id);

-- ── 승인을 기다리는 부탁 ── 기다리는 동안에만 줄이 있고, 끝난 모습은 그 방의 카드에 남아요(걸어 둔 교환과 같은 방식 · 백업에 안 넣음)
--    build = 시설 짓기(facility_id · place_id · lv = 되려는 레벨 · pay = 비용 내는 곳) / take = 공동 창고에서 꺼내기(row_id = 창고의 줄 · n)
create table if not exists app.w_asks (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  room_id text not null references app.w_rooms (id) on delete cascade,
  message_id text not null references app.w_messages (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  kind text not null check (kind in ('build', 'take')),
  facility_id text references app.w_list_items (id) on delete cascade,
  place_id text references app.w_places (id) on delete cascade,
  lv integer check (lv is null or lv between 1 and 10),
  pay text check (pay is null or pay in ('inv', 'box')),
  row_id text,
  n integer check (n is null or n between 1 and 999),
  created_at timestamptz not null default now(),
  check ((kind = 'build' and facility_id is not null and place_id is not null and lv is not null and pay is not null) or (kind = 'take' and row_id is not null and n is not null))
);
alter table app.w_asks enable row level security;
create index if not exists w_asks_world on app.w_asks (world_id);
create index if not exists w_asks_room on app.w_asks (room_id);
create index if not exists w_asks_char on app.w_asks (character_id);
create index if not exists w_asks_message on app.w_asks (message_id);
create index if not exists w_asks_place on app.w_asks (place_id);
create unique index if not exists w_asks_build on app.w_asks (facility_id, place_id) where kind = 'build';

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 Y113 · 표 목록 "server")
