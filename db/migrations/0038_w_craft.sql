-- 0038 · 세계형(V2) W7-① — 제작 · 키우기
--
-- 기준: 기획서 F장(레시피 · 키우기) · 10장 · D11 7장 · 8-6 · D11-W7-1 2장 ~ 4장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 레시피 · 키울 것의 내용은 목록 표(w_list_items)의 'recipe' · 'farm' 줄, 제작 등급과 칸 수는 세계 설정의 규칙 묶음이에요.
--
-- 누가 볼 수 있나:
--   셋 다 아무도 직접 못 읽어요(서버만). 겉은 제작창 · 키우기창의 문이 **그 캐릭터의 주인 · GM 쪽에게만**(P5-craft · P5-farm).
-- 쓰기는 전부 서버가 해요(제작 · 키우기 문 · 블록 엔진). 끝나는 때(ends_at)만 적고 볼 때 셈해요 — 깨우는 길이 없어도 값은 맞아요.
-- noted = 끝난 알림(w_done)을 이미 냈나(한 번만 — 다시 자라거나 다시 생산하면 새로).

-- ── 배운 레시피(캐릭터 × 레시피) ── 처음부터 아는 레시피는 안 적어요
create table if not exists app.w_recipes (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  recipe_id text not null references app.w_list_items (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (character_id, recipe_id)
);
alter table app.w_recipes enable row level security;
create index if not exists w_recipes_world on app.w_recipes (world_id);
create index if not exists w_recipes_recipe on app.w_recipes (recipe_id);

-- ── 만드는 중(완성돼도 [받기] 전까지) ── 결과 · 등급은 시작할 때 정해져요. 레시피가 지워져도 만들던 것은 남아요(이름은 rn에)
create table if not exists app.w_crafting (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  recipe_id text references app.w_list_items (id) on delete set null,
  recipe_name text not null check (char_length(recipe_name) <= 60),
  item_id text not null references app.w_list_items (id) on delete cascade,
  grade integer check (grade is null or grade between 0 and 9),
  grade_name text not null default '' check (char_length(grade_name) <= 20),
  n integer not null check (n between 1 and 999),
  at timestamptz not null,
  ends_at timestamptz not null,
  noted boolean not null default false
);
alter table app.w_crafting enable row level security;
create index if not exists w_crafting_char on app.w_crafting (character_id);
create index if not exists w_crafting_recipe on app.w_crafting (recipe_id);
create index if not exists w_crafting_item on app.w_crafting (item_id);
create index if not exists w_crafting_due on app.w_crafting (world_id, ends_at) where not noted;

-- ── 심은 칸 ── place_id = 그 칸이 붙은 베이스캠프 · 비면 캐릭터가 데리고 다니는 칸(D11-W7-1 2장 ①). 캐릭터 × 곳 × 종류 × 몇 번째에 하나만(R32)
--    from_at ~ ends_at = 이번에 자라는(생산하는) 동안 · fast = 심을 때 정해진 "성장 시간 줄이기" % · care · care_at = 이번에 돌본 수와 마지막 때 · got = 지금까지 거둔 수
create table if not exists app.w_farm_slots (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  place_id text references app.w_places (id) on delete cascade,
  kind text not null check (kind in ('crop', 'ani')),
  slot integer not null check (slot between 0 and 99),
  farm_id text not null references app.w_list_items (id) on delete cascade,
  from_at timestamptz not null,
  ends_at timestamptz not null,
  fast numeric(5, 2) not null default 0 check (fast between 0 and 99),
  care integer not null default 0 check (care between 0 and 999),
  care_at timestamptz,
  got integer not null default 0 check (got between 0 and 1000000),
  noted boolean not null default false
);
alter table app.w_farm_slots enable row level security;
create unique index if not exists w_farm_slots_one on app.w_farm_slots (character_id, coalesce(place_id, ''), kind, slot);
create index if not exists w_farm_slots_place on app.w_farm_slots (place_id);
create index if not exists w_farm_slots_farm on app.w_farm_slots (farm_id);
create index if not exists w_farm_slots_due on app.w_farm_slots (world_id, ends_at) where not noted;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 정답지 P5-craft · P5-farm · 표 목록 "server")
