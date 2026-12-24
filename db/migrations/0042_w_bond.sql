-- 0042 · 세계형(V2) W7-⑤ — 유대 · 스킬 · 뽑기
--
-- 기준: 기획서 2장 · 10장 · D11 5장 · 13장 · D11-W7-4 2장 ② ④ · 5장 · 6장 · D11-W7-5 · 정답지 P5-pity · Y139 ~ Y144 · R39 · R41.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 유대 단계 · 협동 스킬 · 뽑기 표 · 스킬은 목록 표의 `bond_stage` · `coop_skill` · `gacha` · `skill`(주인 = owner_char) 줄이에요. 유대 설정은 세계 설정(rules.lists.bond).
-- 스킬을 쓴 횟수는 횟수 기록(w_counters)에, 스킬 그림은 캐릭터 사진과 같은 상태(w_char · w_ref = 캐릭터)로 — 새 표 · 새 상태를 안 만들어요.
--
-- 누가 볼 수 있나:
--   w_bonds      = 세계 안을 읽는 사람 모두(유대는 모두가 보는 값 — D11 5장). 세계 밖 사람은 0줄(Y142)
--   w_gacha_pity = 아무도 직접 못 읽어요(서버만). 남은 수는 문이 그 캐릭터의 주인 · GM 쪽에게만(P5-pity)
--   w_prefs.bond_pins = 본인만(고정한 사람 — 다른 칸과 같이 · Y142)
-- 쓰기는 전부 서버가 해요.

-- ── ① 유대 ── 두 캐릭터에 한 줄(번호가 작은 쪽이 a). 줄이 없으면 0
create table if not exists app.w_bonds (
  world_id text not null references app.w_worlds (id) on delete cascade,
  a text not null references app.w_characters (id) on delete cascade,
  b text not null references app.w_characters (id) on delete cascade,
  n integer not null check (n between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table app.w_bonds enable row level security;
create index if not exists w_bonds_world on app.w_bonds (world_id);
create index if not exists w_bonds_b on app.w_bonds (b);
grant select on app.w_bonds to app_reader;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_bonds' and policyname = 'read_w_bonds') then
    create policy read_w_bonds on app.w_bonds for select to app_reader using (world_id = any((select app.w_inside_worlds())::text[]));
  end if;
end
$$;

-- ── ② 뽑기 천장 ── 캐릭터 × 뽑기 표마다: 고른 희귀도 이상이 안 나온 채로 뽑은 수
create table if not exists app.w_gacha_pity (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  table_id text not null references app.w_list_items (id) on delete cascade,
  n integer not null default 0 check (n between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (character_id, table_id)
);
alter table app.w_gacha_pity enable row level security;
create index if not exists w_gacha_pity_world on app.w_gacha_pity (world_id);
create index if not exists w_gacha_pity_table on app.w_gacha_pity (table_id);
-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")

-- ── ③ 유대 탭에 고정한 사람 ── { 내 캐릭터 번호: [고정한 캐릭터 번호 …] } — 내 계정의 화면 설정이에요(백업에도 다른 화면 설정처럼 안 넣어요)
alter table app.w_prefs add column if not exists bond_pins jsonb not null default '{}'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_prefs_bond_pins_ok') then
    alter table app.w_prefs add constraint w_prefs_bond_pins_ok check (jsonb_typeof(bond_pins) = 'object' and pg_column_size(bond_pins) <= 65536);
  end if;
end
$$;
