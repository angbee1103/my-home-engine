-- 0002 · 사람과 홈: 안쪽 읽기 역할 · 홈 설정 · 서버만 읽는 자리 · 멤버 · 초대 코드 · 다시 정하기 코드 · 세는 표 · 관리 기록 · 공통 잠금 함수
--
-- 기준: 25 문서 6장 B1 / D3 4장 · 8장 · 16장 / D8 19-2(X1-08 · X1-12) / D10 2장 ④ · "B1이 정할 것" / 코드의 형(lib/data/types.ts).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나(표마다 아래에 한 줄씩 다시 적어요):
--   바깥 열쇠(브라우저 열쇠 · 로그인한 사람의 열쇠 · 서버 열쇠)로는 **어느 표든 0** — 권한을 하나도 주지 않아요(0001과 같음).
--   서버는 두 가지 모습으로 읽어요.
--     ① 서버 그대로(DB 주인 역할): 쓰기 전부 · "아무도 못 읽는 자리"(비밀 값 · 세는 표 · 코드)
--     ② 그 사람으로 내려가서(안쪽 읽기 역할 app_reader): 사람마다 답이 다른 읽기. 이때는 아래 잠금 규칙이 한 번 더 걸러요.
--        문에 버그가 있어도(조건을 빠뜨려도) DB가 못 볼 줄을 내주지 않게 하려는 겹이에요.

-- ─────────────────────────────────────────────────────────────
-- ① 안쪽 읽기 역할
-- ─────────────────────────────────────────────────────────────
-- 로그인할 수 없는 역할이에요(비밀번호 없음 · 바깥에서 이 역할로 들어오는 길 없음). 서버만 거래 안에서 잠깐 갈아입어요.
-- 읽기 권한만, 그것도 아래에 이름을 적은 표에만 줘요. 쓰기 권한은 어느 표에도 없어요.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_reader') then
    create role app_reader nologin noinherit;
  end if;
end
$$;
-- 서버(이 변경을 적용하는 DB 주인 역할)가 이 역할로 갈아입을 수 있게
grant app_reader to current_user;
grant usage on schema app to app_reader;

-- ─────────────────────────────────────────────────────────────
-- ② 홈 공개 설정(한 줄) — 누구나 읽어요(로그인 화면 · 가입 화면이 써요). 단, 홈이 준비됐을 때만(X1-08)
-- ─────────────────────────────────────────────────────────────
-- 처음 값은 **닫힌 쪽**이에요(가입 받지 않음 · 손님에게 안 보임). 설치의 마지막 걸음(B2)이 설정값 파일의 처음 값으로 채워요.
-- 세계형 칸은 두지 않아요(V2에서 칸을 더해요). 대표 테마는 테마 표(B10)가 생기기 전이라 번호 글자만 둬요.
create table if not exists app.home_public (
  one boolean primary key default true check (one),
  name text not null default '',
  name_en text not null default '',
  intro text not null default '',
  join_mode text not null default 'closed' check (join_mode in ('open', 'invite', 'closed')),
  join_q text not null default '',
  age_on boolean not null default false,
  age_text text not null default '',
  guest_calendar boolean not null default false,
  guest_dday boolean not null default false,
  motion_off boolean not null default false,
  main_theme text,
  logo jsonb,
  tab_icon jsonb,
  app_name text,
  app_icon jsonb,
  my_banner jsonb,
  v integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table app.home_public enable row level security;
insert into app.home_public default values on conflict do nothing;

-- ─────────────────────────────────────────────────────────────
-- ③ 홈 안쪽 설정(한 줄) — 주인만 읽어요. 공동 작성자는 "내가 맡은 것"만 서버가 알려 줘요(표를 읽지 않음 — D7 B8)
-- ─────────────────────────────────────────────────────────────
-- delegates = 맡기기 스위치(열쇠 이름 → true / false). 빈 묶음 = 모두 꺼짐(닫힌 쪽) · 설치의 마지막 걸음이 처음 값으로 채워요.
-- tz = 홈의 시간대(IANA 이름) · 비어 있으면 설정값 파일의 처음 값(HOME_TZ).
create table if not exists app.home_private (
  one boolean primary key default true check (one),
  home_id text not null default gen_random_uuid()::text,
  delegates jsonb not null default '{}'::jsonb,
  installed_at timestamptz,
  backup_remind boolean not null default true,
  tz text,
  updated_at timestamptz not null default now()
);
alter table app.home_private enable row level security;
insert into app.home_private default values on conflict do nothing;

-- ─────────────────────────────────────────────────────────────
-- ④ 서버만 읽는 자리 — 아무도 못 읽어요(주인 포함). 잠금 규칙을 켜고 규칙을 하나도 두지 않아요
-- ─────────────────────────────────────────────────────────────
-- 이름 → 값. 서버가 처음 쓸 때 무작위로 만들어 넣어요(세는 열쇠에 섞는 값 · 백업 도장 열쇠 · 푸시 열쇠 …).
-- 백업 파일 · 자동 백업의 "홈 백업 모양" · 오류 정보 · 어떤 문의 답에도 실리지 않아요.
create table if not exists app.home_secrets (
  name text primary key,
  value text not null,
  made_at timestamptz not null default now()
);
alter table app.home_secrets enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ⑤ 멤버 — 본인은 자기 줄 · 주인은 전부 · "멤버 관리"를 맡은 공동 작성자는 승인된 사람 · "가입 승인"을 맡으면 승인 대기 줄
-- ─────────────────────────────────────────────────────────────
-- 비밀번호는 이 표에 없어요(B2가 따로 둔 자리에 되돌려 읽을 수 없는 모양으로).
-- name_key = 닉네임에서 닮은 글자를 모은 견주기용 글자(서버가 lib/text/names.ts의 nameKey로 만들어 넣어요 — X1-79).
-- 거절된 줄은 아이디 · 닉네임을 붙잡지 않아요(유일 색인에서 빠짐 — X1-12).
create table if not exists app.members (
  id text primary key check (char_length(id) between 1 and 120),
  login_id text not null check (login_id = lower(login_id) and char_length(login_id) between 1 and 64),
  nickname text not null check (char_length(nickname) between 1 and 64),
  name_key text not null check (char_length(name_key) between 1 and 64),
  role text not null check (role in ('owner', 'co', 'member', 'world_only', 'pending', 'rejected')),
  applied_at timestamptz not null default now(),
  approved_at timestamptz,
  rejected_at timestamptz,
  last_seen_at timestamptz,
  answer text,
  age_ok boolean,
  via text not null default 'home'
);
alter table app.members enable row level security;
-- 주인은 한 줄만(둘이 동시에 주인 계정을 만들어도 한 명만 — D7 R1)
create unique index if not exists members_one_owner on app.members ((true)) where role = 'owner';
-- 같은 아이디 · 닮은 닉네임은 한쪽만(D7 R4) — 거절된 줄은 견주지 않아요
create unique index if not exists members_login_live on app.members (login_id) where role <> 'rejected';
create unique index if not exists members_name_live on app.members (name_key) where role <> 'rejected';

-- ─────────────────────────────────────────────────────────────
-- ⑥ 초대 코드 — 주인 · "가입 방식"을 맡은 공동 작성자만 읽어요. 가입 화면은 서버에 "맞나"만 물어요
-- ─────────────────────────────────────────────────────────────
-- 읽을 수 있는 모양으로 둬요(목록에서 다시 보고 복사 — D3 12장 3번). 지우면 줄이 바로 사라져요(휴지통 없음).
create table if not exists app.invite_codes (
  code text primary key check (char_length(code) between 1 and 64),
  made_by text references app.members (id) on delete set null,
  made_at timestamptz not null default now(),
  expires_at timestamptz,
  uses_left integer check (uses_left is null or uses_left >= 0)
);
alter table app.invite_codes enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ⑦ 다시 정하기 코드 — 아무도 못 읽어요(주인 포함 · 서버만 견줘요). 한 사람에 하나
-- ─────────────────────────────────────────────────────────────
-- 코드는 되돌려 읽을 수 없는 모양(code_hash)으로만. 쓰면 줄을 지워요. 그 사람이 나가면 같이 지워져요.
create table if not exists app.reset_codes (
  member_id text primary key references app.members (id) on delete cascade,
  code_hash text not null,
  made_by text references app.members (id) on delete set null,
  made_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table app.reset_codes enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ⑧ 세는 표 — 아무도 못 읽어요(서버만). 로그인 · 글 비밀번호 · 코드 화면 · 가입 신청 · 손님 댓글 · 설치 비밀 값의 횟수
-- ─────────────────────────────────────────────────────────────
-- kind = 무엇을 세나 · key_hash = 열쇠("아이디 + 접속한 곳" 등)에 서버만 아는 값을 섞은 지문(접속한 곳을 그대로 적지 않아요).
-- n = 횟수 · until = 이 줄이 풀리는 때. 물음 하나로 "먼저 올리고" 나서 견줘요(X1-18 — lib/server/rate.ts).
create table if not exists app.rate_counters (
  kind text not null,
  key_hash text not null,
  n integer not null default 0,
  until timestamptz not null,
  primary key (kind, key_hash)
);
alter table app.rate_counters enable row level security;
create index if not exists rate_counters_until on app.rate_counters (until);

-- ─────────────────────────────────────────────────────────────
-- ⑨ 관리 기록 — 주인만 읽어요. 덧붙이기만(고치기 · 지우기 · 비우기 막음)
-- ─────────────────────────────────────────────────────────────
-- actor_name · target_label = 그때의 이름 글자(사람이 나가도 기록은 남아요). 코드 · 비밀번호 · 글 내용은 적지 않아요.
create table if not exists app.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id text,
  actor_name text,
  action text not null,
  target_kind text,
  target_label text,
  meta jsonb not null default '{}'::jsonb
);
alter table app.audit_log enable row level security;
create index if not exists audit_log_at on app.audit_log (at desc);

-- 서버(DB 주인)라도 고치거나 지우지 못해요. 오래된 줄을 정리하는 일(날마다 도는 일 — B14)만
-- 그 거래 안에서 표시(app.audit_cleanup = on)를 켜고 지워요.
create or replace function app.audit_log_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.audit_cleanup', true) = 'on' then
    return old;
  end if;
  raise exception 'audit_log is append-only' using errcode = '42501';
end
$$;
create or replace trigger audit_log_guard
  before update or delete on app.audit_log
  for each row execute function app.audit_log_guard();
create or replace trigger audit_log_guard_all
  before truncate on app.audit_log
  for each statement execute function app.audit_log_guard();

-- ─────────────────────────────────────────────────────────────
-- ⑩ 공통 잠금 함수 — 잠금 규칙은 이 함수들만 불러요(규칙마다 역할 판단을 다시 쓰지 않게 — D2 12장 A)
-- ─────────────────────────────────────────────────────────────
-- "지금 보는 사람"은 서버가 거래마다 넣는 값(app.viewer_id) 하나예요. 역할 · 맡은 것은 그 번호로 **그때그때 표에서** 읽어요
-- (역할을 바꾸거나 내보내면 다음 요청부터 바로 — D2 2-4). 값이 없거나 그런 사람이 없으면 손님이에요.
-- 주인 권한으로 도는 함수(security definer)는 찾는 길을 비워 박아 둬요(다른 방의 같은 이름에 속지 않게).

-- 지금 보는 사람의 번호(없으면 null = 손님)
create or replace function app.viewer_id() returns text
language sql stable
set search_path = ''
as $$
  select nullif(current_setting('app.viewer_id', true), '')
$$;

-- 내 역할: guest · pending · world_only · member · co · owner. 거절된 신청은 승인 대기와 같은 답(D7 9장 5번)
create or replace function app.my_role() returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select case m.role when 'rejected' then 'pending' else m.role end
       from app.members m
      where m.id = nullif(current_setting('app.viewer_id', true), '')),
    'guest')
$$;

-- 홈이 준비됐나: 주인이 한 명 있어야 해요. 아니면(설치 전 · 주인 줄이 없음) 모든 읽기 규칙이 0줄(X1-08 · D7 S3 · S15)
create or replace function app.home_ok() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from app.members m where m.role = 'owner')
$$;

-- 이 스위치를 맡았나: 주인은 늘 맡음 · 공동 작성자는 맡기기 값대로 · 그 밖은 아님.
-- 스위치 둘이 다 필요한 일(D2 3-3)은 규칙에서 두 번 불러요.
create or replace function app.has_delegate(p_key text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case app.my_role()
    when 'owner' then true
    when 'co' then coalesce((select (h.delegates ->> p_key) = 'true' from app.home_private h), false)
    else false
  end
$$;

-- 게시판의 "볼 수 있는 사람" 값으로 지금 보는 사람이 볼 수 있나(D2 4-1 ①). 모르는 값은 못 봄.
-- 게시판 표(B4)의 규칙이 이 함수에 그 줄의 값을 넘겨요.
create or replace function app.board_view_ok(p_view text) returns boolean
language sql stable
set search_path = ''
as $$
  select case p_view
    when 'all' then true
    when 'member' then app.my_role() in ('member', 'co', 'owner')
    when 'co' then app.my_role() in ('co', 'owner')
    else false
  end
$$;

-- 글의 공개 범위 · 쓴 사람으로 읽을 수 있나(D3 8-2의 차례 3 ~ 5). 차례 1 · 2(지워졌나 · 게시판)는 글 표(B4)의 규칙이 먼저 봐요.
-- 비밀번호 글 · 남의 비공개 글은 여기서 늘 "아니요"예요(비밀번호 글의 내용은 서버가 비밀번호를 확인한 뒤에만 — 차례 6).
-- 답은 늘 예 / 아니요 둘 중 하나예요(값이 비어 있어도 "모름"이 아니라 "아니요").
create or replace function app.post_vis_ok(p_vis text, p_author text) returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(p_author = app.viewer_id(), false)
      or app.my_role() = 'owner'
      or coalesce(p_vis = 'all', false)
      or coalesce(p_vis = 'member' and app.my_role() in ('member', 'co', 'owner'), false)
$$;

-- 안쪽 읽기 역할이 부를 수 있는 함수는 이 여섯뿐이에요(db/exposed.json의 inner_functions와 같아야 점검을 지나요)
grant execute on function app.viewer_id(), app.my_role(), app.home_ok(), app.has_delegate(text), app.board_view_ok(text), app.post_vis_ok(text, text) to app_reader;

-- ─────────────────────────────────────────────────────────────
-- ⑪ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만(넣기 · 고치기 · 지우기 규칙은 어느 표에도 두지 않아요)
-- ─────────────────────────────────────────────────────────────
-- 규칙이 없는 표(서버만 읽는 자리 · 다시 정하기 코드 · 세는 표 · 변경 번호)는 읽기 권한도 주지 않아요.
grant select on app.home_public, app.home_private, app.members, app.invite_codes, app.audit_log to app_reader;

do $$
begin
  -- 홈 공개 설정: 누구나(홈이 준비됐을 때)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'home_public' and policyname = 'read_home_public') then
    create policy read_home_public on app.home_public for select to app_reader
      using ((select app.home_ok()));
  end if;

  -- 홈 안쪽 설정: 주인만
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'home_private' and policyname = 'read_home_private') then
    create policy read_home_private on app.home_private for select to app_reader
      using ((select app.home_ok()) and (select app.my_role()) = 'owner');
  end if;

  -- 멤버: 본인 줄 · 주인은 전부 · "멤버 관리" = 승인된 사람(주인 · 공동 작성자 · 멤버 · 세계 전용 멤버) · "가입 승인" = 승인 대기 줄
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'members' and policyname = 'read_members') then
    create policy read_members on app.members for select to app_reader
      using (
        (select app.home_ok())
        and (
          id = (select app.viewer_id())
          or (select app.my_role()) = 'owner'
          or ((select app.has_delegate('members')) and role in ('owner', 'co', 'member', 'world_only'))
          or ((select app.has_delegate('approve')) and role = 'pending')
        )
      );
  end if;

  -- 초대 코드: 주인 · "가입 방식"을 맡은 공동 작성자
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'invite_codes' and policyname = 'read_invite_codes') then
    create policy read_invite_codes on app.invite_codes for select to app_reader
      using ((select app.home_ok()) and (select app.has_delegate('join')));
  end if;

  -- 관리 기록: 주인만
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'audit_log' and policyname = 'read_audit_log') then
    create policy read_audit_log on app.audit_log for select to app_reader
      using ((select app.home_ok()) and (select app.my_role()) = 'owner');
  end if;
end
$$;
