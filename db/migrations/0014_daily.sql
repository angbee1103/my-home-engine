-- 0014 · 날마다 도는 일의 자리 · 앱 안 공지의 읽음 · 검색 로봇 스위치(백엔드 B14)
--
-- 기준: 25 문서 6장 B14 / D8 6장(날마다 도는 일 · 두 겹 · 한 번만) · 7-2(연결 점검) · 7-3(공지 · 읽음 · 띠) · 18장 C · D /
--       24 문서 8장 ①(사용량 칸) · ②(검색 로봇 기본 막기 + 제어판에서 풀기) / 정답지 I2-b · I6 · J5 · S1 · S13 · S19.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0013과 같음 — 권한을 하나도 주지 않아요).
--   job_state = 아무도(주인 포함 — 서버만: 날마다 도는 일이 어디까지 했나 · 잠금 · 읽어 둔 공지 파일). 읽기 규칙 없음.
--   notice_reads = 본인 줄만(주인 · 공동 작성자 — 공지를 보는 사람). 주인도 남의 줄은 0줄.
--   home_public.search_open = 누구나(홈 공개 설정의 한 칸 — 숨길 것이 아니에요. 검색 로봇에게 알려 주는 값이니까요).
-- 백업에는 셋 다 안 들어가요(D10-B1 2-4 — 검색 로봇 스위치는 "문 여닫는 칸"처럼 새 홈에서 다시 정해요).

-- ─────────────────────────────────────────────────────────────
-- ① 날마다 도는 일의 자리(서버만) — 일마다 한 줄(daily · notice)
-- ─────────────────────────────────────────────────────────────
-- day = 마지막으로 끝까지 돈 날(홈 시간대의 YYYY-MM-DD) · ok_at = 그때 · running_until = 잠금(이때까지 다른 실행이 못 시작 —
-- "지금 값이 내가 본 그 값일 때만" 바꾸는 물음 하나로 잡아요 · D8 6-2 · S19) · fails = 마지막 실행에서 실패한 일 이름(연결 점검에 —
-- 글 · 아이디 · 키는 안 적어요) · data = 일이 적어 두는 작은 값(저장 공간 크기 · 이달 사용량 알림을 보낸 달 · 공지 파일 내용).
create table if not exists app.job_state (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  day text check (day is null or day ~ '^\d{4}-\d{2}-\d{2}$'),
  ok_at timestamptz,
  running_until timestamptz,
  fails jsonb not null default '[]'::jsonb check (jsonb_typeof(fails) = 'array'),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);
alter table app.job_state enable row level security;
insert into app.job_state (key) values ('daily'), ('notice') on conflict do nothing;

-- ─────────────────────────────────────────────────────────────
-- ② 앱 안 공지의 읽음(사람마다) — 공지 자체는 서버가 읽어 둔 파일(job_state.notice)에만 있어요
-- ─────────────────────────────────────────────────────────────
-- notice_id = 공지 파일의 번호(글자 40자까지 — lib/data/noticeFile.ts가 자른 값) · 사람이 나가면 같이 지워져요
create table if not exists app.notice_reads (
  member_id text not null references app.members (id) on delete cascade,
  notice_id text not null check (char_length(notice_id) between 1 and 40),
  read_at timestamptz not null default now(),
  primary key (member_id, notice_id)
);
alter table app.notice_reads enable row level security;

grant select on app.notice_reads to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'notice_reads' and policyname = 'read_notice_reads') then
    create policy read_notice_reads on app.notice_reads for select to app_reader
      using (
        (select app.home_ok())
        and member_id = (select app.viewer_id())
        and (select app.my_role()) in ('co', 'owner')
      );
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────
-- ③ 검색 로봇 스위치(24 문서 8장 ②) — 처음 값 = 막음. 켜면 robots.txt · 페이지의 robots 표시가 "들어와도 돼요"로 바뀌어요
-- ─────────────────────────────────────────────────────────────
alter table app.home_public add column if not exists search_open boolean not null default false;
