-- 0036 · 세계형(V2) W6-② — 퀘스트
--
-- 기준: 기획서 E장(퀘스트) · 9장 · D11 7장 10번 · D11-W6-2 3장 ~ 6장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 퀘스트 · 교육의 내용은 목록 표(w_list_items)의 'quest' · 'training' 줄, 게시판은 세계 설정의 목록 설정(rules.lists.boards)이에요 — 표를 새로 안 만들어요.
-- 교육의 하루 횟수는 있던 횟수 표(w_counters)를, 받음 · 완료 · 게시판 카드는 대화방의 줄(w_messages kind 'quest' · 'board')을 써요.
--
-- 누가 볼 수 있나:
--   w_quests = 아무도 직접 못 읽어요(서버만). 겉은 퀘스트창 · 게시판 창 · MPC 창의 문이 **그 캐릭터의 주인 · GM 쪽에게만** 자기 캐릭터 몫을(P5 · Y93).
-- 쓰기는 전부 서버가 해요(퀘스트 문 · 블록 엔진).

-- ── 캐릭터 × 퀘스트 한 줄 ── 캐릭터 · 퀘스트 · 세계가 사라지면 같이
--    st   = none(초대만 받음) · got 진행 중 · done 완료 · quit 포기
--    prog = 받은 뒤에 채운 완수 조건("place:<번호>" · "roll:<번호>") — 건네기 · 플래그는 볼 때 셈해서 안 적어요
--    n    = 지금까지 완료한 수 · day_key = 마지막으로 완료한 날("하루마다" — 세계 설정 › 행동 횟수의 채우는 기준: "r:2026-12-22" / "d:3")
--    via  = give 받음 · invite 초대받음 · inv = 받은 초대({ from: 캐릭터 번호, n: 그때의 이름 }) · 없으면 null
create table if not exists app.w_quests (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  quest_id text not null references app.w_list_items (id) on delete cascade,
  st text not null check (st in ('none', 'got', 'done', 'quit')),
  prog text[] not null default '{}' check (cardinality(prog) <= 12),
  n integer not null default 0 check (n between 0 and 1000000),
  day_key text not null default '' check (char_length(day_key) <= 40),
  via text not null default 'give' check (via in ('give', 'invite')),
  inv jsonb check (inv is null or (jsonb_typeof(inv) = 'object' and octet_length(inv::text) <= 400)),
  got_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (character_id, quest_id)
);
alter table app.w_quests enable row level security;
create index if not exists w_quests_world on app.w_quests (world_id);
create index if not exists w_quests_quest on app.w_quests (quest_id);

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 P5-quest · 표 목록 "server")
