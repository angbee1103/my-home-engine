-- 0013 · 알림 · 알림 설정 · 기기 알림을 받을 기기(백엔드 B13)
--
-- 기준: 25 문서 6장 B13 / D8 4장(알림 · 기기 알림) · 15장 ④ / D9 4-2(F22의 표 · 칸) · 5-2 / D10-B1 2-4 /
--       정답지 G11 · G12 · G15 · G17 · G19 · H6 · S9 · S10 · S21 · S22 · B10-b · Z36 ~ Z40(tests/access/sheet).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0012와 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙): **세 표 모두 본인 줄만** — 주인도 남의 줄은 0줄(G11).
--   손님 · 승인 대기 · 거절됨은 0줄(종 모양이 없어요 — notify.own).
--   쓰기는 서버만(알림을 만드는 것은 그 일을 한 문 · 읽음 · 설정 · 기기는 본인의 문).
-- 알림 줄에는 **제목 · 내용 · 닉네임을 적지 않아요**(가리키는 번호만 — D3 7장). 볼 때마다 문이 그때의 권한으로 채워요.
-- 백업에는 셋 다 안 들어가요(D10-B1 2-4).

-- ─────────────────────────────────────────────────────────────
-- ① 알림 한 줄 — 받는 사람이 나가면 같이 지워져요 · 한 사람(actor)이 나가면 그 칸만 비워요("나간 멤버")
-- ─────────────────────────────────────────────────────────────
-- kind · ref_kind는 종류가 늘어날 값이라(V2의 세계 알림 — CLAUDE.md 1장) 모양만 봐요. 종류 목록은 코드(NOTIFY_KINDS)가 지켜요.
-- group_key = 합치는 열쇠(post:<글>:comments · memo:<타래> · join · event:<일정>:<날짜> …) — 안 읽은 줄은 한 사람 · 한 열쇠에 하나뿐
create table if not exists app.notifications (
  id text primary key check (char_length(id) between 1 and 120),
  to_id text not null references app.members (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  ref_kind text not null check (ref_kind ~ '^[a-z_]{1,40}$'),
  ref_id text check (ref_id is null or char_length(ref_id) between 1 and 120),
  group_key text not null check (char_length(group_key) between 1 and 300),
  count integer not null default 1 check (count between 1 and 1000000),
  actor_id text references app.members (id) on delete set null,
  entry text check (entry is null or char_length(entry) between 1 and 120),
  what text check (what is null or what ~ '^[a-z_]{1,40}$'),
  pct integer check (pct is null or pct between 0 and 1000),
  day text check (day is null or day ~ '^\d{4}-\d{2}-\d{2}$'),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table app.notifications enable row level security;
-- 알림 창 · 종 숫자(새 것이 위) · NOTI_KEEP 정리
create index if not exists notifications_to on app.notifications (to_id, created_at desc);
-- 안 읽은 줄은 한 사람 · 한 열쇠에 하나 — 둘이 동시에 댓글을 달아도 한 줄로 합쳐져요(on conflict)
create unique index if not exists notifications_open on app.notifications (to_id, group_key) where read_at is null;
create index if not exists notifications_ref on app.notifications (ref_kind, ref_id);

-- ─────────────────────────────────────────────────────────────
-- ② 알림 설정 — 한 사람에 한 줄(없으면 처음 값: 종류 모두 켬 · 사이트 안 켬 · 방해 금지 DND_0)
-- ─────────────────────────────────────────────────────────────
-- kinds = { 종류: 켬/끔 } (끌 수 있는 종류만 — 문이 봐요) · dnd = { on, from, to }(비면 DND_0 — 처음 값 숫자는 코드 한 곳에)
-- held = 방해 금지 동안 보내지 않고 세어 둔 기기 알림 수(끝난 뒤 처음 보내는 알림에 "그동안 N개" — 실험 26 · 서버만 씀)
-- 받는 방법의 "기기 알림"은 기기마다라 ③에 있어요. V2의 받는 방법(디스코드 등)은 그때 칸을 더해요(D8 4-4 · 14장 12번)
create table if not exists app.notify_prefs (
  member_id text primary key references app.members (id) on delete cascade,
  kinds jsonb not null default '{}'::jsonb check (jsonb_typeof(kinds) = 'object'),
  site boolean not null default true,
  dnd jsonb check (dnd is null or jsonb_typeof(dnd) = 'object'),
  held integer not null default 0 check (held between 0 and 1000000),
  updated_at timestamptz not null default now()
);
alter table app.notify_prefs enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ③ 기기 알림을 받을 기기 — 브라우저가 기기 알림을 구독할 때 준 주소 · 암호 열쇠 둘(p256dh · auth)
-- ─────────────────────────────────────────────────────────────
-- **그 기기의 로그인 줄에 매어 둬요**(session_hash → sessions · 같이 지워짐): 그 기기에서 로그아웃 · 비밀번호를 바꿈 ·
-- 내보내짐 · 탈퇴 · 그 로그인이 끝나 지워짐 = DB가 기기 줄을 같이 지워요(S9 · X1-14 — D9의 session_until을 이 모양으로).
-- 보낼 때도 로그인 줄이 살아 있는(끝나는 때가 안 지난) 기기에만 보내요.
-- endpoint = 기기 알림 서비스의 주소(https · 정해진 서비스만 — 문이 봐요 · 서버가 여기로 요청을 보내니까)
-- 같은 기기에 다른 사람이 켜면 줄이 그 사람 것으로 바뀌어요(한 기기에 한 줄)
create table if not exists app.push_devices (
  endpoint text primary key check (char_length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  member_id text not null references app.members (id) on delete cascade,
  session_hash text not null references app.sessions (token_hash) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 16 and 40),
  ua text not null default '' check (char_length(ua) <= 60),
  added_at timestamptz not null default now()
);
alter table app.push_devices enable row level security;
create index if not exists push_devices_member on app.push_devices (member_id, added_at);
create index if not exists push_devices_session on app.push_devices (session_hash);

-- ─────────────────────────────────────────────────────────────
-- ④ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만 · 본인 줄만(주인도 남의 줄 0 · 손님 쪽 0)
-- ─────────────────────────────────────────────────────────────
grant select on app.notifications, app.notify_prefs, app.push_devices to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'notifications' and policyname = 'read_notifications') then
    create policy read_notifications on app.notifications for select to app_reader
      using (
        (select app.home_ok())
        and to_id = (select app.viewer_id())
        and (select app.my_role()) in ('world_only', 'member', 'co', 'owner')
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'notify_prefs' and policyname = 'read_notify_prefs') then
    create policy read_notify_prefs on app.notify_prefs for select to app_reader
      using (
        (select app.home_ok())
        and member_id = (select app.viewer_id())
        and (select app.my_role()) in ('world_only', 'member', 'co', 'owner')
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'push_devices' and policyname = 'read_push_devices') then
    create policy read_push_devices on app.push_devices for select to app_reader
      using (
        (select app.home_ok())
        and member_id = (select app.viewer_id())
        and (select app.my_role()) in ('world_only', 'member', 'co', 'owner')
      );
  end if;
end
$$;
