-- 0025 · 세계형(V2) W2-③ — 고치기 · 지우기 · 귓속말 · 주사위 · 안 읽음 · 알림 · 사진과 영상
--
-- 기준: D6a 4-5 · 6-2 · 6-3 · 7장 · 9-3 · 10-6 / D8 4장 / D11 4장 4 · 5 · 6번 / D11-W2-2 12장 / D11-W2-3.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요.
-- 코어(홈) 표를 건드리는 곳은 app.files에 **읽기 규칙 하나 더하기**뿐이에요(메시지의 사진 · 영상). 있는 규칙 · 칸 · 줄은 그대로예요.
--
-- 누가 볼 수 있나:
--   w_prefs  = 본인만(고정 · 음소거 · 읽은 곳 · 세계마다의 알림 켬/끔 — GM · 홈 주인도 0줄)
--   w_notify = 본인만("불렸을 때만" · 방해 금지 동안의 전투 알림)
--   w_gm_log = 그 세계의 GM · 공동 GM(손댄 기록 — 고치거나 지우는 문이 없어요)
--   메시지의 사진 · 영상(w_msg) = 그 메시지를 읽을 수 있는 사람(지운 메시지의 것은 아무도)
--   안쪽 읽기 역할에 w_messages의 **불린 캐릭터(calls)** 칸은 안 열어요(알림을 만드는 서버만 써요).
-- 쓰기는 전부 서버가 해요.

-- ── ① 바뀐 때 ── 고치기 · 지우기 · 비밀 공개는 **줄의 때(created_at)를 안 바꿔요**. 그래서 "이 뒤에 바뀐 줄"을 찾는 때를 따로 둬요
--    (끊겨 있던 동안 남이 고치거나 지운 것을 화면이 놓치지 않게). 방마다 한 줄로 늘어선 시계예요 — w_rooms.last_at과 같은 방법.
alter table app.w_rooms add column if not exists turn_at timestamptz;
alter table app.w_messages add column if not exists changed_at timestamptz;
-- 불린 캐릭터(@이름) — 캐릭터 번호들. 알림의 "몇 개"를 실제 글에서 다시 세는 데 써요
alter table app.w_messages add column if not exists calls text[];
create index if not exists w_messages_changed on app.w_messages (room_id, changed_at) where changed_at is not null;
grant select (changed_at) on app.w_messages to app_reader;
-- 받는 사람을 고른 줄 · "GM만" 줄의 바로 앞 줄을 빨리 찾게(실시간의 이어짐 — 이런 줄은 드물어서 전체를 훑지 않게 따로 세워 둬요)
create index if not exists w_messages_own on app.w_messages (room_id, created_at desc) where scope <> 'room';

-- ── ② 내 세계 설정(사람 × 세계) ──
create table if not exists app.w_prefs (
  world_id text not null references app.w_worlds (id) on delete cascade,
  member_id text not null references app.members (id) on delete cascade,
  -- 이 세계의 대화를 처음 연 때 — 그 앞의 글은 안 읽음으로 세지 않아요
  since timestamptz not null default now(),
  -- 방마다 어디까지 읽었나 { 방 번호: 때 }
  reads jsonb not null default '{}'::jsonb check (jsonb_typeof(reads) = 'object'),
  -- 맨 위에 고정한 방(고정한 차례) · 음소거한 방
  pins text[] not null default '{}',
  mutes text[] not null default '{}',
  -- 세계마다의 알림 종류 { w_msg: false } — 없으면 켬
  kinds jsonb not null default '{}'::jsonb check (jsonb_typeof(kinds) = 'object'),
  -- 읽은 입장 주의사항의 지문(GM이 글을 고치면 달라져서 다시 물어요)
  notice text check (notice is null or char_length(notice) <= 64),
  -- 지금 보고 있는 방(알림을 안 보내려고 — 조금 지나면 안 보는 것으로 쳐요: PRESENCE.keepSec)
  here_room text,
  here_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (world_id, member_id)
);
alter table app.w_prefs enable row level security;
create index if not exists w_prefs_member on app.w_prefs (member_id);

-- ── ③ 세계 알림의 사람마다 하나인 설정 ── 홈의 알림 설정(notify_prefs)은 안 고치려고 따로 둬요(D11 4장 6번)
create table if not exists app.w_notify (
  member_id text primary key references app.members (id) on delete cascade,
  -- 새 메시지는 내 캐릭터가 불렸을 때만
  called_only boolean not null default false,
  -- 방해 금지 동안의 전투 알림: 받기(true) / 모으기(false) — 전투가 생기는 W8이 써요
  dnd_battle boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table app.w_notify enable row level security;

-- ── ④ 손댄 기록 ── GM이 남의 것에 손댄 일. 이번에는 "GM이 지운 메시지"만 적고, 나머지 종류와 보는 화면은 W9-⑤가 더해요.
-- 지운 글의 내용은 여기에도 안 적어요(D7 N9). 세계와 같이만 지워져요
create table if not exists app.w_gm_log (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  at timestamptz not null default now(),
  -- 한 사람(홈을 나가면 비어요)
  actor_id text references app.members (id) on delete set null,
  -- 무슨 일(늘어나는 값이라 모양만 봐요): msg_delete …
  what text not null check (what ~ '^[a-z][a-z0-9_]{0,39}$'),
  -- 누구의 무엇 — { room, who, … } 그때의 이름(방 · 캐릭터 이름이 바뀌어도 그대로 읽혀요)
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object')
);
alter table app.w_gm_log enable row level security;
create index if not exists w_gm_log_world on app.w_gm_log (world_id, at desc, id desc);

-- ── ⑤ 안 읽은 수 ── 지금 보는 사람의 몫만: 읽을 수 있는 줄(읽기 규칙을 그대로 지나요) · 내 캐릭터의 글과 시스템 줄과 지운 줄은 빼고.
-- **내려간 사람으로** 돌아야 해요(security invoker) — 못 보는 귓속말은 세어지지도 않아요(N5). p_max까지만 세요
create or replace function app.w_unread(p_world text, p_max integer)
returns table (room_id text, n integer)
language sql stable security invoker
set search_path = ''
as $$
  select r.id,
         (select count(*)::integer from (
            select 1 from app.w_messages m
             where m.room_id = r.id and m.kind <> 'sys' and m.deleted_at is null
               and m.created_at > greatest(p.since, (p.reads ->> r.id)::timestamptz)
               and (m.character_id is null or not (m.character_id = any((select app.w_my_chars())::text[])))
             limit p_max) x)
    from app.w_rooms r
    join app.w_prefs p on p.world_id = r.world_id and p.member_id = (select app.viewer_id())
   where r.world_id = p_world and r.done_at is null and not (r.id = any(p.mutes))
$$;

-- ── ⑥ 다른 방의 "새 글이 왔어요" 채널 ── 지금 연 방 말고 내가 읽을 수 있는 열린 방(음소거한 방은 빼고 · 내 캐릭터가 든 방부터).
-- 이 채널에는 **아무 내용도 안 실려요**(신호만) — 귓속말과 "GM만" 줄은 신호도 안 보내요
create or replace function app.w_rt_rooms(p_room text, p_max integer)
returns table (room_id text, topic text)
language sql stable security definer
set search_path = ''
as $$
  select r.id, 'w:' || r.rt_key || ':b'
    from app.w_rooms here
    join app.w_rooms r on r.world_id = here.world_id and r.id <> here.id
   where here.id = p_room and here.id = any((select app.w_readable_rooms())::text[])
     and r.done_at is null and r.id = any((select app.w_readable_rooms())::text[])
     and not exists (select 1 from app.w_prefs p where p.world_id = r.world_id and p.member_id = app.viewer_id() and r.id = any(p.mutes))
   order by exists (select 1 from app.w_room_chars rc where rc.room_id = r.id and rc.character_id = any((select app.w_my_chars())::text[])) desc,
            coalesce(r.last_at, r.created_at) desc, r.id
   limit p_max
$$;

-- ── ⑦ 실시간 표에 보관된 그 줄 지우기 ── 고치거나 지운 글의 옛 내용이 "지난 글 다시 받기"로 안 나오게(Y25 · D7 N9)
create or replace function app.w_rt_drop(p_key text, p_message text) returns void
language plpgsql
set search_path = ''
as $$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;
  execute 'delete from realtime.messages where topic like $1 and payload -> ''l'' ->> ''id'' = $2' using 'w:' || p_key || ':%', p_message;
exception when others then
  raise warning 'w_rt_drop: %', sqlstate;
end
$$;

grant execute on function app.w_unread(text, integer), app.w_rt_rooms(text, integer) to app_reader;

-- ── ⑧ 읽기 규칙 ──
grant select on app.w_prefs, app.w_notify, app.w_gm_log to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_prefs' and policyname = 'read_w_prefs') then
    create policy read_w_prefs on app.w_prefs for select to app_reader using (member_id = (select app.viewer_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_notify' and policyname = 'read_w_notify') then
    create policy read_w_notify on app.w_notify for select to app_reader using (member_id = (select app.viewer_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_gm_log' and policyname = 'read_w_gm_log') then
    create policy read_w_gm_log on app.w_gm_log for select to app_reader using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  -- 코어: 메시지의 사진 · 영상 — "그 메시지 줄을 읽을 수 있나"를 메시지의 읽기 규칙(0023)이 그대로 정해요
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_msg') then
    create policy read_files_w_msg on app.files for select to app_reader
      using (state = 'w_msg' and exists (select 1 from app.w_messages m where m.id = files.w_ref and m.deleted_at is null));
  end if;
end
$$;
