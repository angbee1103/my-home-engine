-- 0023 · 세계형(V2) W2-① — 대화방 · 방에 든 캐릭터 · 메시지 · 메시지 받는 이 + 방과 메시지를 읽는 차례
--
-- 기준: D6a 6장 · 9-2 · 9-3 · 10-6 / D11 5장 · 6장 / D11-W0-3 5-1의 11번 · 6-3 / D11-W2-1.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요.
-- 코어(홈) 표는 하나도 안 건드려요.
--
-- 누가 볼 수 있나:
--   w_rooms · w_room_chars = 방을 읽을 수 있는 사람(아래 ④의 차례). 못 읽는 "참여자만" 방은 app.w_room_slots가 주는 **번호 하나**뿐
--   w_messages             = 방을 읽을 수 있고 + 방 전체 줄이거나 · 내 캐릭터가 받은 줄이거나 · 내가 GM 쪽
--   w_message_targets      = 받은 캐릭터의 주인 · GM 쪽
--   안쪽 읽기 역할에도 **쓴 계정(author_id) · 방의 차례 번호(seq)는 안 열어요**(칸마다 권한 — X1-06 · D7 N6 · N10).
-- 쓰기는 전부 서버가 해요.

-- ── ① 대화방 ──
create table if not exists app.w_rooms (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- 만든 사람 = 계정(캐릭터가 아니라 사람 — D6a 14장 4번). 비어 있으면 GM 쪽이 맡아요
  made_by text references app.members (id) on delete set null,
  -- GM으로 만들었나(GM이 만든 방은 GM 쪽만 관리해요)
  by_gm boolean not null default false,
  -- 열람: 모두 / 참여자만
  mode text not null default 'all' check (mode in ('all', 'members')),
  -- 목록에서 숨김(참여자만일 때만)
  hidden boolean not null default false,
  -- 완료한 때(비어 있음 = 진행 중)
  done_at timestamptz,
  -- 방의 차례 번호(서버만 · 메시지를 넣을 때 이 줄을 고치며 받아요 = 방 잠금 — D11-W0-3 5-1의 11번)
  seq bigint not null default 0 check (seq >= 0),
  -- 마지막 글의 때(같은 방의 글은 때가 서로 달라요 — 화면의 차례와 "이 뒤의 글"이 이 값으로 정해져요)
  last_at timestamptz,
  created_at timestamptz not null default now(),
  check (not hidden or mode = 'members')
);
alter table app.w_rooms enable row level security;
create index if not exists w_rooms_world on app.w_rooms (world_id, done_at);
create index if not exists w_rooms_made on app.w_rooms (made_by) where made_by is not null;

-- ── ② 방에 든 캐릭터 ── 사망한 캐릭터는 빠지지 않고 남아요(D6a 6-1)
create table if not exists app.w_room_chars (
  room_id text not null references app.w_rooms (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (room_id, character_id)
);
alter table app.w_room_chars enable row level security;
create index if not exists w_room_chars_char on app.w_room_chars (character_id);

-- ── ③ 메시지 · 받는 이 ──
create table if not exists app.w_messages (
  id text primary key check (char_length(id) between 1 and 120),
  room_id text not null references app.w_rooms (id) on delete cascade,
  seq bigint not null check (seq > 0),
  -- 종류(늘어나는 값이라 모양만 봐요): chat 대화 · acct 시스템 계정 글(지문) · sys 시스템 줄 …
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{0,23}$'),
  -- 말한 이의 종류: 캐릭터 / 시스템 계정 / MPC / 직접 쓴 이름 / GM / (시스템 줄은 비어 있음)
  speaker_kind text check (speaker_kind is null or speaker_kind in ('char', 'acct', 'mpc', 'name', 'gm')),
  character_id text references app.w_characters (id) on delete set null,
  -- 그때의 이름(캐릭터가 나가거나 이름을 바꿔도 옛 대화가 그대로 읽혀요)
  speaker_name text not null default '' check (char_length(speaker_name) <= 64),
  -- 쓴 계정(서버와 GM 쪽만 — 안쪽 읽기 역할에는 이 칸을 안 열어요)
  author_id text references app.members (id) on delete set null,
  body text not null default '' check (char_length(body) <= 20000),
  -- 보이는 범위: 방 전체 / 고른 캐릭터에게만 / GM만
  scope text not null default 'room' check (scope in ('room', 'chars', 'gm')),
  -- 카드 내용(블록 — W4) · 사진과 영상(W2-③)
  card jsonb check (card is null or jsonb_typeof(card) = 'object'),
  media jsonb check (media is null or jsonb_typeof(media) = 'array'),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_kind text check (deleted_kind is null or deleted_kind in ('self', 'gm')),
  check ((deleted_at is null) = (deleted_kind is null)),
  check (kind <> 'chat' or speaker_kind = 'char')
);
alter table app.w_messages enable row level security;
create unique index if not exists w_messages_seq on app.w_messages (room_id, seq);
-- "이 때 뒤 · 앞의 글"을 줄이 쌓여도 빠르게(V2-4)
create index if not exists w_messages_at on app.w_messages (room_id, created_at desc, id desc);
create index if not exists w_messages_char on app.w_messages (character_id) where character_id is not null;

create table if not exists app.w_message_targets (
  message_id text not null references app.w_messages (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  room_id text not null references app.w_rooms (id) on delete cascade,
  primary key (message_id, character_id)
);
alter table app.w_message_targets enable row level security;
create index if not exists w_message_targets_char on app.w_message_targets (character_id, message_id);
create index if not exists w_message_targets_room on app.w_message_targets (room_id);

-- ── ④ 방을 읽는 차례(D6a 9-2) ── "지금 보는 사람"의 몫을 번호 목록으로. 읽기 규칙이 (select …)로 불러서 물음 한 번에 한 번만 셈해요

-- 세계 안을 읽는 자격(0022의 함수) — **답은 그대로**이고 셈하는 법만 바꿔요: GM 쪽 목록을 세계마다 다시 셈하지 않고 한 번만.
-- 메시지를 읽을 때마다 부르는 함수라, 그냥 두면 세계가 늘수록 글 읽기가 느려져요(잰 값은 D11-W2-1)
create or replace function app.w_inside_worlds() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(w.id), '{}')
    from app.w_worlds w join app.boards b on b.id = w.board_id
   where app.w_on() and w.deleted_at is null and b.deleted_at is null
     and (
       w.id = any((select app.w_gm_worlds())::text[])
       or (w.status <> 'prep' and (select app.my_role()) in ('world_only', 'member', 'co', 'owner')
           and exists (select 1 from app.w_world_people p where p.world_id = w.id and p.member_id = (select app.viewer_id()) and p.part = 'in'))
       or (w.status <> 'prep' and app.board_view_ok(b.view)
           and (w.spec = 'guest' or (w.spec = 'member' and (select app.my_role()) in ('member', 'co', 'owner'))))
     )
$$;

-- 세계 안을 읽을 수 있는 세계의, 승인된 내 캐릭터(사망했어도)
create or replace function app.w_my_chars() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
    from app.w_characters c
   where c.owner_id = app.viewer_id() and c.state = 'ok' and c.world_id = any((select app.w_inside_worlds())::text[])
$$;

-- 내가 GM · 공동 GM인 세계의 방(숨긴 방 · "GM만" 줄까지)
create or replace function app.w_gm_rooms() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}') from app.w_rooms r where r.world_id = any((select app.w_gm_worlds())::text[])
$$;

-- 읽을 수 있는 방: 세계 안을 읽는 자격 → GM 쪽 → "모두" → 지금 그 방에 든 내 캐릭터가 있음. 홈 주인의 예외는 없어요
create or replace function app.w_readable_rooms() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
    from app.w_rooms r
   where r.world_id = any((select app.w_inside_worlds())::text[])
     and (
       r.world_id = any((select app.w_gm_worlds())::text[])
       or r.mode = 'all'
       or r.id in (select rc.room_id from app.w_room_chars rc where rc.character_id = any((select app.w_my_chars())::text[]))
     )
$$;

-- 못 읽는 "참여자만" 방의 자리 한 줄 — **번호만**(이름 · 사람 · 글 수 · 때 0 — D7 N1). 숨긴 방과 완료한 방은 자리도 없어요(N2).
-- 차례도 번호 순(무작위 글자)이라 만든 때 · 바쁜 정도가 안 드러나요. 지금 있는 장소는 장소가 생기는 W5-①이 칸을 더해요
create or replace function app.w_room_slots(p_world text)
returns table (id text)
language sql stable security definer
set search_path = ''
as $$
  select r.id from app.w_rooms r
   where r.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
     and r.mode = 'members' and not r.hidden and r.done_at is null
     and not (r.id = any((select app.w_readable_rooms())::text[]))
   order by r.id
$$;

-- 방을 만든 사람 — 내가 만들었나 · 닉네임(읽을 수 있는 방만). 사람 번호는 안 나가요
create or replace function app.w_room_makers(p_world text)
returns table (id text, mine boolean, nickname text)
language sql stable security definer
set search_path = ''
as $$
  select r.id, coalesce(r.made_by = app.viewer_id(), false), m.nickname
    from app.w_rooms r left join app.members m on m.id = r.made_by
   where r.world_id = p_world and r.id = any((select app.w_readable_rooms())::text[])
$$;

grant execute on function app.w_my_chars(), app.w_gm_rooms(), app.w_readable_rooms(), app.w_room_slots(text), app.w_room_makers(text) to app_reader;

-- ── ⑤ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만 · 칸을 골라서 ──
grant select (id, world_id, name, by_gm, mode, hidden, done_at, last_at, created_at) on app.w_rooms to app_reader;
grant select on app.w_room_chars, app.w_message_targets to app_reader;
grant select (id, room_id, kind, speaker_kind, character_id, speaker_name, body, scope, card, media, created_at, edited_at, deleted_at, deleted_kind) on app.w_messages to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_rooms' and policyname = 'read_w_rooms') then
    create policy read_w_rooms on app.w_rooms for select to app_reader
      using (id = any((select app.w_readable_rooms())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_room_chars' and policyname = 'read_w_room_chars') then
    create policy read_w_room_chars on app.w_room_chars for select to app_reader
      using (room_id = any((select app.w_readable_rooms())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_message_targets' and policyname = 'read_w_message_targets') then
    create policy read_w_message_targets on app.w_message_targets for select to app_reader
      using (
        room_id = any((select app.w_readable_rooms())::text[])
        and (character_id = any((select app.w_my_chars())::text[]) or room_id = any((select app.w_gm_rooms())::text[]))
      );
  end if;
  -- 메시지를 읽는 차례(D6a 9-3): 방을 읽을 수 있나 → 방 전체 → 받는 캐릭터의 주인 → GM 쪽
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_messages' and policyname = 'read_w_messages') then
    create policy read_w_messages on app.w_messages for select to app_reader
      using (
        room_id = any((select app.w_readable_rooms())::text[])
        and (
          scope = 'room'
          or room_id = any((select app.w_gm_rooms())::text[])
          -- 줄마다 자기 몫만 찾아요(limit 1이 있어야 DB가 "내가 받은 줄 전부"를 먼저 모으지 않아요 — 귓속말이 쌓여도 안 느려지게 · V2-4)
          or (scope = 'chars' and coalesce((select true from app.w_message_targets t where t.message_id = w_messages.id and t.character_id = any((select app.w_my_chars())::text[]) limit 1), false))
        )
      );
  end if;
end
$$;
