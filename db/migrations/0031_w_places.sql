-- 0031 · 세계형(V2) W5-① — 장소 · 연결 · 방이 있는 장소 · 캐릭터의 지금 있는 방 · 방이 와 본 장소
--
-- 기준: 기획서 7장 · D6b 5-1 · 22장 C / D11 6장 · 9장 / D11-W5-1 3장 · 5장 · 6장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
--
-- 누가 볼 수 있나:
--   w_places       = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 보이는 장소의 이름 · 종류 · 지문 · 갈 수 있는지 · 막혔을 때 문구.
--                    해금 전 장소는 이름 없는 "?" · 핀 없는 · 핀 조건이 안 맞는 장소는 없음 · 조건의 내용 · 플래그 이름은 안 줘요 — Y65 · Y66).
--   w_place_links  = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 방에서 갈 수 있나만).
--   w_char_state.at_room = (표 그대로) 서버만 — 캐릭터의 지금 있는 방(D11 6장). 그 순간의 자리라 백업에 안 넣어요.
--   w_rooms.place_id = 그 방을 읽는 사람(장소의 이름은 문이 겉으로). 방을 읽는 규칙(w_readable_rooms)에 장소를 더해요(아래 ⑤).
-- 쓰기는 전부 서버가 해요.

-- ── ① 장소 ── 이름 · 종류 · 순서는 칸, 나머지는 칸 묶음(lib/world/engine/places.ts의 readPlace가 읽을 때마다 다시 검사 · 크기 끝 64KB)
create table if not exists app.w_places (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 16),
  -- 종류(★ normal camp danger — 늘어날 수 있어서 모양만)
  kind text not null default 'normal' check (kind ~ '^[a-z]{1,12}$'),
  ord integer not null default 0,
  rev integer not null default 1 check (rev >= 1),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  v smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (world_id, id)
);
alter table app.w_places enable row level security;
create index if not exists w_places_world on app.w_places (world_id, ord, id);

-- ── ② 연결 ── 장소 두 곳(같은 세계) + 방향(오가기 = 한 줄이 두 방향 · 여기서 가기만 = a → b)
create table if not exists app.w_place_links (
  world_id text not null references app.w_worlds (id) on delete cascade,
  a text not null,
  b text not null,
  dir text not null default 'both' check (dir in ('both', 'one')),
  primary key (a, b),
  check (a <> b),
  foreign key (world_id, a) references app.w_places (world_id, id) on delete cascade,
  foreign key (world_id, b) references app.w_places (world_id, id) on delete cascade
);
alter table app.w_place_links enable row level security;
create index if not exists w_place_links_world on app.w_place_links (world_id);
create index if not exists w_place_links_b on app.w_place_links (b);

-- ── ③ 방이 있는 장소 · 진입이 달린 장소 ── 같은 세계의 장소만(바깥 열쇠). 방 · 진입이 가리키는 장소는 못 지워요(지우기 화면은 W9-③)
alter table app.w_rooms add column if not exists place_id text check (place_id is null or char_length(place_id) between 1 and 120);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_rooms_place_fk') then
    alter table app.w_rooms add constraint w_rooms_place_fk foreign key (world_id, place_id) references app.w_places (world_id, id);
  end if;
  -- 0028에서 비워 둔 진입의 장소 — 그때까지 장소가 없어서 모두 비어 있어요(NOT VALID: 옛 줄은 안 보고 새 줄부터)
  if not exists (select 1 from pg_constraint where conname = 'w_entries_place_fk') then
    alter table app.w_entries add constraint w_entries_place_fk foreign key (world_id, place_id) references app.w_places (world_id, id) not valid;
  end if;
end $$;
create index if not exists w_rooms_place on app.w_rooms (place_id) where place_id is not null;
grant select (place_id) on app.w_rooms to app_reader;

-- ── ④ 캐릭터의 지금 있는 방 ── 마지막으로 행동한 방(진입 누름 · 이동 · 남의 방에 들어감 — 대화 글로는 안 바뀜 · D11 6장). 방이 사라지면 비워요
alter table app.w_char_state add column if not exists at_room text references app.w_rooms (id) on delete set null;
create index if not exists w_char_state_at on app.w_char_state (at_room) where at_room is not null;

-- 방이 와 본 장소(첫 방문 지문 — D6b 6장 "방 × 장소 첫 방문")
alter table app.w_room_marks add column if not exists visited text[] not null default '{}' check (cardinality(visited) <= 300);

-- ── ⑤ 방을 읽는 규칙에 장소를 더해요(D11 9-2 · D11-W5-1 6장 2번 — 닫힌 쪽이 기본) ──
-- 장소가 "늘 보이고 처음부터 열린" 곳인가(칸 묶음만 보고 — 조건 · 플래그를 셈할 일이 없는 곳). readPlace의 처음 값과 같은 셈이고,
-- 모양이 틀린 칸은 "아님"(닫힌 쪽)으로 봐요 — 그런 곳은 문이 서버 엔진으로 셈해 넘긴 목록(app.w_seen)으로만 보여요
create or replace function app.w_place_open(p_data jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p_data -> 'pin' ->> 'm', 'always') = 'always' and coalesce(p_data ->> 'unlock', 'open') <> 'flag'
$$;

-- 이 요청에서 문이 서버 엔진으로 셈해 넘긴 "볼 수 있는 장소의 방" 번호(쉼표로 이은 것 · 거래 안 설정). 안 넘긴 문 = 빈 목록 = 그런 방은 안 보임
create or replace function app.w_seen_rooms() returns text[]
language sql stable
set search_path = ''
as $$
  select coalesce(string_to_array(nullif(current_setting('app.w_seen', true), ''), ','), '{}')
$$;

-- 읽을 수 있는 방: 세계 안을 읽는 자격 → GM 쪽 → 지금 그 방에 든 내 캐릭터가 있음 → "모두"이고 그 장소를 볼 수 있음
--   장소를 볼 수 있음 = 장소 없는 방 · 늘 보이고 처음부터 열린 장소 · 문이 셈해 넘긴 목록에 있음. 홈 주인의 예외는 없어요
create or replace function app.w_readable_rooms() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
    from app.w_rooms r left join app.w_places p on p.id = r.place_id
   where r.world_id = any((select app.w_inside_worlds())::text[])
     and (
       r.world_id = any((select app.w_gm_worlds())::text[])
       or r.id in (select rc.room_id from app.w_room_chars rc where rc.character_id = any((select app.w_my_chars())::text[]))
       or (r.mode = 'all' and (r.place_id is null or app.w_place_open(p.data) or r.id = any((select app.w_seen_rooms())::text[])))
     )
$$;

-- 못 읽는 "참여자만" 방의 자리 한 줄 — 볼 수 없는 장소의 방은 자리도 없어요(Y4)
create or replace function app.w_room_slots(p_world text)
returns table (id text)
language sql stable security definer
set search_path = ''
as $$
  select r.id from app.w_rooms r left join app.w_places p on p.id = r.place_id
   where r.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
     and r.mode = 'members' and not r.hidden and r.done_at is null
     and (r.place_id is null or app.w_place_open(p.data) or r.id = any((select app.w_seen_rooms())::text[]))
     and not (r.id = any((select app.w_readable_rooms())::text[]))
   order by r.id
$$;

-- 둘은 주인 권한 함수 안에서만 불러요(안쪽 읽기 역할에는 안 열어요)
revoke all on function app.w_place_open(jsonb), app.w_seen_rooms() from public;
grant execute on function app.w_readable_rooms(), app.w_room_slots(text) to app_reader;
