-- 0026 · 세계형(V2) W3-① — 수치 · 가방 · 장비 · 화폐 · 걸린 효과
--
-- 기준: D6b 5-5 · 5-6 · 6장 · 11장 · 18장 · 22장 A / D11 5장 · 6장 / D11-W3-1.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요.
-- 코어(홈) 표를 건드리는 곳은 app.files에 **읽기 규칙 하나 더하기**뿐이에요(아이템 그림). 있는 규칙 · 칸 · 줄은 그대로예요.
--
-- 누가 볼 수 있나:
--   w_list_items = 그 세계의 GM · 공동 GM만(설계도 — 참여자에게는 서버가 "가진 물건의 겉"만 골라 줘요)
--   w_char_state · w_inventory · w_effects = 아무도 직접 못 읽어요(안쪽 읽기 역할에도 안 열어요 · P19). 한 줄 안에서 칸마다 답이 달라서
--     · 모두가 보는 겉(상태 막대 · 장착한 것의 이름과 그림 · 걸린 효과와 그 수치 · 남은 길이) = 아래 app.w_char_faces 하나로만
--     · 가방 속 · 화폐 · 장비의 남은 횟수 = 서버 문(w_bag)이 그 캐릭터의 주인 · GM 쪽에게만
--   아이템 그림(w_mat) = GM 쪽 + 지금 그 물건을 가진 사람 + 누가 장착하고 있으면 세계 안을 읽는 사람
-- 쓰기는 전부 서버가 해요.

-- ── ① 목록 항목 ── 스물한 가지를 표 하나에(종류 + 내용 묶음). 지금 만드는 종류는 아이템뿐이에요
create table if not exists app.w_list_items (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  -- 종류(늘어나는 값이라 모양만): item recipe explore …
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{0,23}$'),
  name text not null check (char_length(name) between 1 and 60),
  name_key text not null,
  -- 내용 묶음과 그 모양의 판 — 값의 검사는 lib/world/items.ts(화면 저장 · 파일 · 백업이 같은 함수)
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  v integer not null default 1,
  -- 이름만 만든 것(덜 채움) · 숨김(새로 안 나옴 · 가진 것은 그대로)
  draft boolean not null default false,
  hidden boolean not null default false,
  ord integer not null default 0,
  -- 고친 차례 번호(두 GM이 같은 항목을 고칠 때 — W9-②)
  rev integer not null default 1,
  -- 스킬의 주인 캐릭터(스킬이 생기는 W7-④)
  owner_char text references app.w_characters (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.w_list_items enable row level security;
create unique index if not exists w_list_items_name on app.w_list_items (world_id, kind, name_key) where owner_char is null;
create index if not exists w_list_items_ord on app.w_list_items (world_id, kind, ord, id);
create index if not exists w_list_items_owner on app.w_list_items (owner_char) where owner_char is not null;

-- ── ② 캐릭터 상태 ── 한 캐릭터에 한 줄. 줄이 없으면 "아직 시작값 그대로"예요(이 변경 전에 승인된 캐릭터).
--    행동 횟수 · 생존 게이지 · 변이 유예의 칸은 그 일이 생기는 묶음(W5-③ · W7-③ · W8-②)이 더해요
create table if not exists app.w_char_state (
  character_id text primary key references app.w_characters (id) on delete cascade,
  world_id text not null references app.w_worlds (id) on delete cascade,
  hp integer not null check (hp between 0 and 100),
  pol integer not null check (pol between 0 and 100),
  men integer not null check (men between 0 and 100),
  money integer not null default 0 check (money >= 0),
  updated_at timestamptz not null default now()
);
alter table app.w_char_state enable row level security;
create index if not exists w_char_state_world on app.w_char_state (world_id);

-- ── ③ 가방 ── 한 칸에 한 줄. 장비칸에 있는 것도 같은 표예요(slot이 있으면 장착 중)
create table if not exists app.w_inventory (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  item_id text not null references app.w_list_items (id),
  -- 제작 등급(없으면 null) · 개수
  grade smallint check (grade between 0 and 9),
  n integer not null check (n between 1 and 999),
  -- 반쯤 쓴 장비의 남은 횟수(턴 수 · 시간제는 초) — null이면 새것 / 장착 중인 시간제 장비가 끝나는 때
  left_n integer check (left_n > 0),
  until_at timestamptz,
  -- 장비칸의 번호(세계 설정의 eq) · 그 칸의 몇 번째
  slot text check (slot ~ '^[a-z][a-z0-9]{0,15}$'),
  slot_at smallint not null default 0 check (slot_at between 0 and 9),
  ord integer not null default 0,
  check (slot is null or n = 1),
  check (slot is not null or until_at is null)
);
alter table app.w_inventory enable row level security;
create index if not exists w_inventory_char on app.w_inventory (character_id, ord);
create index if not exists w_inventory_item on app.w_inventory (item_id);
create index if not exists w_inventory_world on app.w_inventory (world_id);
-- 한 장비칸에는 하나만(두 기기에서 같이 눌러도)
create unique index if not exists w_inventory_slot on app.w_inventory (character_id, slot, slot_at) where slot is not null;

-- ── ④ 걸린 효과 ── 값(amt)은 걸린 순간에 정해지고 끝날 때까지 안 바뀌어요
create table if not exists app.w_effects (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  -- 효과 종류(63) · 고른 것(스탯 · 막는 행동 …) · 값과 단위
  k text not null check (k ~ '^[a-z][a-z0-9_]{0,23}$'),
  pick text not null default '' check (char_length(pick) <= 64),
  amt numeric(12, 2) not null default 0,
  unit text not null default 'n' check (unit in ('n', 'p')),
  -- 조건(상태가 N 이하 · 이상 …)
  cond text not null default 'none' check (cond ~ '^[a-zA-Z]{1,12}$'),
  cond_p text,
  cond_v jsonb,
  -- 어디서 왔나(item · equip …) · 그 이름 · 가리키는 것(장착이면 가방 줄의 번호)
  ctx text not null check (ctx ~ '^[a-z]{1,12}$'),
  from_name text not null default '' check (char_length(from_name) <= 60),
  ref_id text,
  -- 무엇으로 끝나나 · 남은 턴 · 끝나는 때
  ends text not null check (ends in ('turn', 'time', 'next', 'bat', 'move', 'story', 'perm', 'worn')),
  left_n integer check (left_n > 0),
  until_at timestamptz,
  ord integer not null default 0,
  created_at timestamptz not null default now(),
  check ((ends = 'turn') = (left_n is not null)),
  check ((ends = 'time') = (until_at is not null)),
  check (ends <> 'worn' or ref_id is not null)
);
alter table app.w_effects enable row level security;
create index if not exists w_effects_char on app.w_effects (character_id, ord);
create index if not exists w_effects_world on app.w_effects (world_id);

-- ── ⑤ 모두가 보는 겉 ── 세계 안을 읽는 사람에게: 상태 막대 · 장착한 것의 이름과 그림 · 걸린 효과(수치 · 남은 길이까지 — 같이 싸우면 어차피 보이는 값 · 확정 2026-12-18).
-- **가방 · 화폐 · 장비의 남은 횟수는 여기에 없어요**(P5). 막대는 줄이 없으면 null(서버가 시작값으로 채워요) · 끈 상태는 서버가 빼요.
-- 올라간 스탯은 서버가 이 효과들로 셈해요(lib/world/bag.ts) · ends_at = 시간으로 끝나는 것 가운데 가장 빠른 때(화면이 그때 한 번 새로 받아요)
create or replace function app.w_char_faces(p_world text)
returns table (character_id text, hp integer, pol integer, men integer, worn jsonb, fx jsonb, ends_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select c.id, s.hp, s.pol, s.men,
         coalesce((select jsonb_agg(jsonb_build_object('slot', i.slot, 'at', i.slot_at, 'n', l.name, 'pic', l.data ->> 'pic') order by i.slot, i.slot_at)
                     from app.w_inventory i join app.w_list_items l on l.id = i.item_id
                    where i.character_id = c.id and i.slot is not null and (i.until_at is null or i.until_at > now())), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'k', e.k, 'pick', e.pick, 'amt', e.amt, 'unit', e.unit, 'cond', e.cond, 'condP', e.cond_p, 'condV', e.cond_v,
                                                       'from', e.from_name, 'ends', e.ends, 'left', e.left_n, 'until', floor(extract(epoch from e.until_at) * 1000)) order by e.ord, e.id)
                     from app.w_effects e
                    where e.character_id = c.id and (e.until_at is null or e.until_at > now())
                      and (e.ends <> 'worn' or exists (select 1 from app.w_inventory g where g.id = e.ref_id and g.slot is not null and (g.until_at is null or g.until_at > now())))), '[]'::jsonb),
         (select min(x.t) from (select e.until_at as t from app.w_effects e where e.character_id = c.id
                                union all select i.until_at from app.w_inventory i where i.character_id = c.id) x where x.t > now())
    from app.w_characters c left join app.w_char_state s on s.character_id = c.id
   where c.world_id = p_world and c.state = 'ok' and c.owner_id is not null and p_world = any((select app.w_inside_worlds())::text[])
$$;

-- ── ⑥ 그림을 봐도 되는 아이템 ── 지금 내 캐릭터가 가진 것 + 세계 안을 읽을 수 있는 세계에서 누가 장착하고 있는 것(Y15)
create or replace function app.w_seen_items() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct i.item_id), '{}')
    from app.w_inventory i
   where i.character_id = any((select app.w_my_chars())::text[])
      or (i.slot is not null and (i.until_at is null or i.until_at > now()) and i.world_id = any((select app.w_inside_worlds())::text[]))
$$;

-- ── ⑦ 보여도 되는 캐릭터 규칙 ── 0022의 일곱 칸에 상태 · 가방 칸 · 장비칸을 더해요. 특성의 효과와 1점당 값은 GM 쪽만이라 떼고 줘요.
-- 시작 아이템 · 시작 화폐 · 목록 설정은 안 줘요(만들기 화면에 안 보이는 값)
create or replace function app.w_char_rules(p_world text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
           'stats', x.rules -> 'stats',
           'traits', case when jsonb_typeof(x.rules -> 'traits') = 'array'
                          then (select coalesce(jsonb_agg(t.v - 'e' - 'u' - 'v' order by t.i), '[]'::jsonb) from jsonb_array_elements(x.rules -> 'traits') with ordinality t (v, i)) end,
           'total', x.rules -> 'total', 'trMode', x.rules -> 'trMode', 'trN', x.rules -> 'trN', 'skill', x.rules -> 'skill', 'pf', x.rules -> 'pf',
           'bars', x.rules -> 'bars', 'bag', x.rules -> 'bag', 'eq', x.rules -> 'eq'))
    from app.w_world_private x
   where x.world_id = p_world and p_world = any((select app.w_visible_worlds())::text[])
$$;

-- ── ⑧ 지금 가장 많이 든 가방 칸 수 ── GM 쪽의 세계 설정만(이 밑으로는 못 줄여요). 누가 들었는지는 안 줘요
create or replace function app.w_bag_held(p_world text) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce(max(x.n), 0)::integer
    from (select count(*) as n from app.w_inventory i where i.world_id = p_world and i.slot is null group by i.character_id) x
   where p_world = any((select app.w_gm_worlds())::text[])
$$;

grant execute on function app.w_char_faces(text), app.w_seen_items(), app.w_char_rules(text), app.w_bag_held(text) to app_reader;

-- ── ⑨ 읽기 규칙 ──
grant select on app.w_list_items to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_list_items' and policyname = 'read_w_list_items') then
    create policy read_w_list_items on app.w_list_items for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  -- 코어: 아이템 그림 — w_ref = 목록 항목의 번호. GM 쪽이 보는 규칙은 0019에 이미 있어요
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_item') then
    create policy read_files_w_item on app.files for select to app_reader
      using (state = 'w_mat' and w_ref = any((select app.w_seen_items())::text[]));
  end if;
end
$$;
