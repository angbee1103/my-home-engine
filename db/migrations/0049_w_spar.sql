-- 0049 · 세계형(V2) W8-③-나 — 대련에 걸린 것의 잠금
--
-- 기준: 기획서 8장 "대련" · D11-W8-3 1-3 · 2장 ④ ⑤ · 3장 6번 · 5장 · 정답지 Y9-spar · Y183 · P19-spar · R55 · R56.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 대련 설정은 세계 설정(rules.spar), 하루 횟수는 횟수 기록(w_counters), 대련의 진행은 도는 흐름(w_runs)에 — 표는 이 하나뿐이에요.
--
-- 걸린 물건은 가방에, 돈은 지갑에 **그대로** 있고 이 줄만큼만 잠겨요(교환 w_trades와 같은 길). 중간에 무슨 일이 생겨도 사라질 것이 없어요.
-- 그 방의 도는 흐름을 가리켜서, 흐름이 어떤 길로 사라져도(끝남 · 강제로 끝내기 · 방 지우기 · 세계 완결) 잠금이 같이 풀려요.
--
-- 누가 볼 수 있나: 아무도 직접 못 읽어요(안쪽 읽기 역할에도 안 열어요 — P19-spar). 겉은 대련 카드로 방 전체에.
-- 쓰기는 전부 서버가 해요.

create table if not exists app.w_spar_offers (
  world_id text not null references app.w_worlds (id) on delete cascade,
  room_id text not null references app.w_runs (room_id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  k text not null check (k in ('item', 'coin')),
  -- 물건이면 그 가방 줄과 개수 / 돈이면 양
  row_id text references app.w_inventory (id) on delete cascade,
  n integer not null check (n between 1 and 999999999),
  created_at timestamptz not null default now(),
  primary key (room_id, character_id, k),
  check ((k = 'item') = (row_id is not null))
);
alter table app.w_spar_offers enable row level security;
create index if not exists w_spar_offers_char on app.w_spar_offers (character_id);
create index if not exists w_spar_offers_row on app.w_spar_offers (row_id) where row_id is not null;
create index if not exists w_spar_offers_world on app.w_spar_offers (world_id);
