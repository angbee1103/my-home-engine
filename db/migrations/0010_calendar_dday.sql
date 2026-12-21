-- 0010 · 캘린더(일정 · 일정 색 · 날짜 스티커 · 이달 메모) · 디데이 · 위젯 그림의 파일 줄
--
-- 기준: 25 문서 6장 B11 / D3 6장 · 8-3 · 12장 / D4 5-4 · 5-5 / D7 H1 ~ H12 · G3 · G4 · G6 / D8 14장 20번 · 15장 ② /
--       D9 4장 · 5-3 F17 ② / D10-B1 2-3 / D10-B10 6장 B11 줄 / D10-B11 / 코드의 형(lib/data/types.ts CalendarEventRow ·
--       CalendarColorRow · CalendarStickerRow · CalendarMemoRow · DdayRow).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0009와 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙):
--     calendar_events · calendar_stickers · calendar_memos
--                     = 멤버부터 · "손님에게 일정 보이기"(home_public.guest_calendar)를 켜면 누구나(D7 H1 ~ H5 · H7)
--     ddays           = 멤버부터 · "손님에게 디데이 보이기"(home_public.guest_dday)를 켜면 누구나
--     calendar_colors = 누구나(색 넷 — 손님도 달력의 색은 봐요). 색 이름은 일정을 볼 수 있는 사람에게만 문이 줘요
--   "멤버부터" = 주인 · 공동 작성자 · 멤버(세계 전용 멤버 · 승인 대기는 아니에요 — can()의 calendar.view · dday.view와 같음).
--   만든 사람(made_by) · 고친 사람(updated_by) 칸은 어느 문도 내려 주지 않아요(D7 H12).
--   쓰기는 서버 문만(일정 · 디데이 · 스위치 · 위젯 안 설정 문 — can("calendar.manage" · "dday.manage" · "widget.guest_visibility" · "widget.manage")).
-- 날짜는 글자 "YYYY-MM-DD"로(가짜 자료 · 백업과 같은 모양 — 시간대에 따라 하루가 밀리지 않게) · 달은 "YYYY-MM".

-- ─────────────────────────────────────────────────────────────
-- ① 일정(모든 테마의 캘린더가 같이 — D3 6장)
-- ─────────────────────────────────────────────────────────────
-- color = 일정 색 번호(0 ~ CAL_COLORS-1 — 몇 개인지는 코드의 숫자라 DB는 넉넉한 끝만) · alarm = 알림(끔 · 나만 · 멤버에게도 — B13)
-- made_by = 만든 사람(나가면 빈 칸 — 일정은 남아요 · "나만" 알림은 그때 안 가요)
create table if not exists app.calendar_events (
  id text primary key check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) <= 200),
  start_day text not null check (start_day ~ '^\d{4}-\d{2}-\d{2}$'),
  end_day text check (end_day is null or (end_day ~ '^\d{4}-\d{2}-\d{2}$' and end_day > start_day)),
  color smallint not null default 0 check (color between 0 and 63),
  alarm text not null default 'off' check (alarm in ('off', 'me', 'all')),
  made_by text references app.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.calendar_events enable row level security;
-- 한 달 받기(그달에 걸친 일정)
create index if not exists calendar_events_start on app.calendar_events (start_day, id);

-- ─────────────────────────────────────────────────────────────
-- ② 일정 색 넷과 이름(홈 전체에 한 벌 — D5 15장 B calendar_colors)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.calendar_colors (
  i smallint primary key check (i between 0 and 63),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  name text not null default '' check (char_length(name) <= 64)
);
alter table app.calendar_colors enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ③ 날짜 스티커(날짜마다 하나 · 크기 · 자리 — D9) · 이달 메모(달마다 · 홈에 한 벌 — D8 14장 20번)
-- ─────────────────────────────────────────────────────────────
-- sticker = 기본 스티커 이름(ring · star …) 또는 내 스티커 "u:<번호>"(스티커 보관함은 B12 — 그때 이 칸이 가리켜요)
create table if not exists app.calendar_stickers (
  day text primary key check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  sticker text not null check (char_length(sticker) between 1 and 130),
  size integer not null default 100 check (size between 1 and 1000),
  x integer not null default 50 check (x between 0 and 100),
  y integer not null default 50 check (y between 0 and 100)
);
alter table app.calendar_stickers enable row level security;

create table if not exists app.calendar_memos (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),
  body text not null check (char_length(body) <= 4000),
  updated_by text references app.members (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table app.calendar_memos enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ④ 디데이(모든 테마의 D-day 위젯 · 캘린더 기념일이 같이 — D3 6장)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.ddays (
  id text primary key check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 64),
  since text not null check (since ~ '^\d{4}-\d{2}-\d{2}$'),
  line text not null default '' check (char_length(line) <= 200),
  ord integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.ddays enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ⑤ 위젯에 직접 올린 그림의 파일 줄(files.widget_id — 0005에 칸은 있었어요). 위젯을 영구 삭제할 때 찾는 색인
-- ─────────────────────────────────────────────────────────────
create index if not exists files_widget on app.files (widget_id) where widget_id is not null;

-- ─────────────────────────────────────────────────────────────
-- ⑥ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant select on app.calendar_events, app.calendar_colors, app.calendar_stickers, app.calendar_memos, app.ddays to app_reader;

do $$
begin
  -- 일정 · 날짜 스티커 · 이달 메모: 멤버부터 · "손님에게 일정 보이기"를 켜면 누구나
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'calendar_events' and policyname = 'read_calendar_events') then
    create policy read_calendar_events on app.calendar_events for select to app_reader
      using ((select app.home_ok()) and ((select app.my_role()) in ('member', 'co', 'owner') or coalesce((select h.guest_calendar from app.home_public h limit 1), false)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'calendar_stickers' and policyname = 'read_calendar_stickers') then
    create policy read_calendar_stickers on app.calendar_stickers for select to app_reader
      using ((select app.home_ok()) and ((select app.my_role()) in ('member', 'co', 'owner') or coalesce((select h.guest_calendar from app.home_public h limit 1), false)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'calendar_memos' and policyname = 'read_calendar_memos') then
    create policy read_calendar_memos on app.calendar_memos for select to app_reader
      using ((select app.home_ok()) and ((select app.my_role()) in ('member', 'co', 'owner') or coalesce((select h.guest_calendar from app.home_public h limit 1), false)));
  end if;

  -- 디데이: 멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'ddays' and policyname = 'read_ddays') then
    create policy read_ddays on app.ddays for select to app_reader
      using ((select app.home_ok()) and ((select app.my_role()) in ('member', 'co', 'owner') or coalesce((select h.guest_dday from app.home_public h limit 1), false)));
  end if;

  -- 일정 색: 누구나(홈이 준비됐을 때) — 이름은 문이 비워요
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'calendar_colors' and policyname = 'read_calendar_colors') then
    create policy read_calendar_colors on app.calendar_colors for select to app_reader
      using ((select app.home_ok()));
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────
-- ⑦ 이미 설치를 마친 홈(B11 전에 설치한 시험용 홈)에 일정 색이 하나도 없으면 처음 값 넷
-- ─────────────────────────────────────────────────────────────
-- 새로 설치하는 홈은 설치의 마지막 걸음(setup_create)이 코드의 처음 값(lib/data/calendarInput.ts의 CAL_COLORS_0)으로 만들어요.
-- 아래 값은 그 CAL_COLORS_0과 같아요(시험 tests/unit/calendar-0-sql.test.ts가 글자를 견줘요). 색이 이미 있으면 아무것도 안 해요.
insert into app.calendar_colors (i, color, name)
select x.i, x.color, x.name
from (values (0, '#c4553f', '커뮤'), (1, '#4f6fb3', '마감'), (2, '#5b8a5f', '약속'), (3, '#8a8780', '기타')) as x (i, color, name)
where exists (select 1 from app.home_private where installed_at is not null)
  and not exists (select 1 from app.calendar_colors);
