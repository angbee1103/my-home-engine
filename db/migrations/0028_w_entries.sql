-- 0028 · 세계형(V2) W4-① — 블록 엔진: 진입 · 플래그 · 횟수 기록 · 도는 흐름 · GM 덧칸
--
-- 기준: D6b 8장 · 12장 · 22장 / D11 5장 · 6장 · 7장 / D11-W0-4 4장 / D11-W4-1.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
--
-- 누가 볼 수 있나:
--   w_entries     = 그 세계의 GM 쪽만(P1). 참여자 · 구경꾼에게는 서버 문(w_entries)이 "겉"만 — 버튼 글 · 남은 횟수 · 잠긴 문구(P2).
--   w_flag_defs   = 그 세계의 GM 쪽만(P1).
--   w_flag_values = 그 세계의 GM 쪽만(P3).
--   w_counters    = 아무도 직접 못 읽어요(P3 — 서버만. 본인에게는 문이 남은 수만).
--   w_runs        = 아무도 직접 못 읽어요(P3 — 서버만. 겉은 문이 — "진행 중 · ○○"은 GM 쪽에게만).
--   w_message_gm  = 그 세계의 GM 쪽만(N8 — 판정의 숫자 · 확률 · 조건 결과. 참여자에게 간 카드에는 없어요).
-- 쓰기는 전부 서버가 해요.

-- ── ① 진입 ── 장소(또는 장소 없음 = 모든 방)에 다는 버튼 하나와 그 블록 묶음. 장소 표가 생기는 W5-①까지 place_id는 바깥 열쇠 없이 비워 둬요
create table if not exists app.w_entries (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  place_id text check (place_id is null or char_length(place_id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 20),
  -- 진입 종류(늘어나는 값이라 모양만): search explore mpc act shop board facility
  kind text not null check (kind ~ '^[a-z]{1,12}$'),
  ord integer not null default 0,
  -- 고칠 때마다 1씩 — 도는 흐름은 시작할 때의 사본(w_runs.data)으로 돌아서, 고쳐도 도는 중인 흐름은 안 바뀌어요
  rev integer not null default 1 check (rev >= 1),
  -- 칸 묶음(조건 · 횟수 · 블록) — 읽을 때마다 lib/world/engine/blocks.ts의 readEntry가 다시 검사해요. 크기 끝: 256KB
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 262144),
  v smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.w_entries enable row level security;
create index if not exists w_entries_world on app.w_entries (world_id, place_id, ord, id);

-- ── ② 플래그 정의 ── 이름은 세계 안에서 하나 · 범위는 세계 / 방 / 캐릭터
create table if not exists app.w_flag_defs (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  scope text not null check (scope in ('world', 'room', 'char')),
  ord integer not null default 0,
  created_at timestamptz not null default now()
);
alter table app.w_flag_defs enable row level security;
create unique index if not exists w_flag_defs_name on app.w_flag_defs (world_id, name);

-- ── ③ 켜진 플래그 ── 줄이 있으면 켜짐. 방 · 캐릭터 범위는 그 방 · 캐릭터가 사라지면 같이 사라져요(세계에서 나갈 때의 정리)
create table if not exists app.w_flag_values (
  world_id text not null references app.w_worlds (id) on delete cascade,
  flag_id text not null references app.w_flag_defs (id) on delete cascade,
  room_id text references app.w_rooms (id) on delete cascade,
  character_id text references app.w_characters (id) on delete cascade,
  at timestamptz not null default now(),
  check (room_id is null or character_id is null)
);
alter table app.w_flag_values enable row level security;
create unique index if not exists w_flag_values_one on app.w_flag_values (flag_id, coalesce(room_id, ''), coalesce(character_id, ''));
create index if not exists w_flag_values_world on app.w_flag_values (world_id);
create index if not exists w_flag_values_char on app.w_flag_values (character_id) where character_id is not null;
create index if not exists w_flag_values_room on app.w_flag_values (room_id) where room_id is not null;

-- ── ④ 횟수 기록 ── 진입 횟수 · "한 번만 실행" (열쇠 = e:<진입>:c:<캐릭터>|r:<방>|w[:d:<날>] · o:<블록>:…)
--    방 · 캐릭터마다인 줄은 그 방 · 캐릭터가 사라지면 같이 사라져요
create table if not exists app.w_counters (
  world_id text not null references app.w_worlds (id) on delete cascade,
  k text not null check (char_length(k) <= 300 and k ~ '^[a-z]:[A-Za-z0-9_:-]+$'),
  n integer not null default 0 check (n between 0 and 1000000),
  room_id text references app.w_rooms (id) on delete cascade,
  character_id text references app.w_characters (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (world_id, k)
);
alter table app.w_counters enable row level security;
create index if not exists w_counters_char on app.w_counters (character_id) where character_id is not null;
create index if not exists w_counters_room on app.w_counters (room_id) where room_id is not null;

-- ── ⑤ 도는 흐름 ── 방마다 하나(R9). bound = 다른 방 행동이 묶인 캐릭터(R10 · P14). 그 순간의 상태라 백업에 안 넣어요
create table if not exists app.w_runs (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  room_id text not null references app.w_rooms (id) on delete cascade,
  entry_id text not null check (char_length(entry_id) between 1 and 120),
  presser text check (presser is null or char_length(presser) between 1 and 120),
  bound text[] not null default '{}',
  -- 엔진의 흐름(lib/world/engine/run.ts의 Run — 블록 사본 · 자리 · 기다리는 것)
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 300000),
  -- 기다리는 것의 제한시간(없으면 null) — 볼 때 계산이 이 때를 넘었는지 봐요
  deadline timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.w_runs enable row level security;
create unique index if not exists w_runs_room on app.w_runs (room_id);
create index if not exists w_runs_world on app.w_runs (world_id);
create index if not exists w_runs_bound on app.w_runs using gin (bound);

-- ── ⑥ GM 덧칸 ── 카드 줄에 붙는 GM만 보는 것(판정의 숫자 · 결과만 보이는 판정 · 확률과 조건의 결과). 줄이 지워지면 같이
create table if not exists app.w_message_gm (
  message_id text primary key references app.w_messages (id) on delete cascade,
  world_id text not null references app.w_worlds (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  created_at timestamptz not null default now()
);
alter table app.w_message_gm enable row level security;
create index if not exists w_message_gm_world on app.w_message_gm (world_id);

-- ── ⑦ 읽기 규칙 ── GM 쪽만(그 밖은 0줄 — P1 · P3 · N8). w_counters · w_runs는 안쪽 읽기 역할에도 안 열어요
grant select on app.w_entries, app.w_flag_defs, app.w_flag_values, app.w_message_gm to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_entries' and policyname = 'read_w_entries') then
    create policy read_w_entries on app.w_entries for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_flag_defs' and policyname = 'read_w_flag_defs') then
    create policy read_w_flag_defs on app.w_flag_defs for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_flag_values' and policyname = 'read_w_flag_values') then
    create policy read_w_flag_values on app.w_flag_values for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_message_gm' and policyname = 'read_w_message_gm') then
    create policy read_w_message_gm on app.w_message_gm for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
end
$$;

-- ── ⑧ (고침) 빠진 파일의 자리(files_gone · 0016)가 세계형 파일 종류(0019 ~ 0026)도 받아요 ──
--    "바꾸기 · 되돌리기"로 표에서 빠지는 세계 그림 · 대화 사진 · 캐릭터 사진 · 아이템 그림도 TRASH_DAYS 동안 저장소에 남겨 두는 자리에 적혀야 하는데,
--    0016의 검사가 옛 종류 다섯만 받아서 되돌리기 전체가 멈췄어요(W4-① 시험에서 찾음). 받는 값만 넓혀요 — 줄은 그대로
do $$
begin
  alter table app.files_gone drop constraint if exists files_gone_state_check;
  alter table app.files_gone add constraint files_gone_state_check
    check (state in ('draft', 'post', 'decor', 'face', 'dday', 'w_world', 'w_design', 'w_char', 'w_msg', 'w_mat'));
end
$$;
