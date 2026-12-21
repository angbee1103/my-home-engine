-- 0008 · TRPG 백업 로그의 묶음 저장 · 로그 화자 · 기억한 글 모양 · 리플레이북 설정 묶음 · 보내는 중인 가져오기
--
-- 기준: 25 문서 6장 B9 / 24 문서 8장 ⑤(로그를 줄마다가 아니라 묶음으로 · 메인과 잡담 따로) / D3 5-4 · D7 9장 1번 ·
--       D10-B1 2-2(log_lines → 묶음 · log_speakers · log_styles · book_presets) / D10-B9 / 정답지 E14 · G8-log · G9 · G11-book · G13 · G20 · Z26 ~ Z28.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0007과 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙):
--     로그 머리 · 묶음 = 그 세션을 읽을 수 있는 사람(글 표의 규칙을 그대로 물어요 — 댓글과 같은 길)
--     로그 화자 = 세션의 화자는 그 세션을 읽을 수 있는 사람 · 기억한 화자(post_id 없음)는 그 게시판에 쓸 수 있는 사람(G9)
--     기억한 글 모양 · 리플레이북 설정 묶음 = 본인 줄만(주인도 남의 줄 0 · G20 · G11-book)
--     보내는 중인 가져오기 = 아무도(서버만 — 규칙 없음)
--   쓰기는 서버만(세션 · 로그 · 책 설정의 문).
-- 백업: 로그 머리 · 묶음 · 화자는 들어가요(세션 글을 따라감) · 글 모양 · 설정 묶음 · 보내는 중인 가져오기는 안 들어가요(D10-B1 2-2).

-- ─────────────────────────────────────────────────────────────
-- ① 로그 머리 — 세션 하나에 한 줄(목차 · 나오는 화자 이름 · 판 · 줄 수). 로그를 열 때 묶음을 다 받지 않아도 되게
-- ─────────────────────────────────────────────────────────────
create table if not exists app.log_heads (
  post_id text primary key references app.posts (id) on delete cascade,
  rev text not null check (length(rev) between 1 and 40),
  total integer not null check (total >= 0),
  names text[] not null default '{}',
  toc jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table app.log_heads enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ② 로그 묶음 — 줄 LOG_CHUNK.lines개 안팎을 한 줄에(메인 · 잡담 따로). 큰 칸은 DB가 저절로 눌러 담아요(TOAST)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.log_chunks (
  post_id text not null references app.posts (id) on delete cascade,
  tab text not null check (tab in ('main', 'chat')),
  no integer not null check (no >= 0),
  first_ord integer not null check (first_ord >= 0),
  last_ord integer not null check (last_ord >= first_ord),
  n integer not null check (n > 0),
  bytes integer not null check (bytes > 0),
  lines jsonb not null,
  primary key (post_id, tab, no)
);
alter table app.log_chunks enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ③ 로그 화자 — 세션마다 한 벌(post_id 있음) + "다음 로그에도 기억"한 것은 게시판에 한 벌(post_id 없음)
--    ord = 넣은 차례(가짜 문의 차례와 같게 — 이름 정렬은 DB의 한글 정렬 방식에 따라 달라서 쓰지 않아요)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.log_speakers (
  id text primary key check (length(id) between 1 and 120),
  board_id text not null references app.boards (id) on delete cascade,
  post_id text references app.posts (id) on delete cascade,
  ord integer not null default 0,
  name text not null check (length(name) between 1 and 64),
  role text not null check (length(role) between 1 and 20),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  face jsonb,
  updated_at timestamptz not null default now()
);
alter table app.log_speakers enable row level security;
create unique index if not exists log_speakers_post_name on app.log_speakers (post_id, name) where post_id is not null;
create unique index if not exists log_speakers_known_name on app.log_speakers (board_id, name) where post_id is null;
create index if not exists log_speakers_board on app.log_speakers (board_id);

-- ─────────────────────────────────────────────────────────────
-- ④ 기억한 글 모양 — 사람마다 · 게시판마다 한 줄(본인만)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.log_styles (
  owner_id text not null references app.members (id) on delete cascade,
  board_id text not null references app.boards (id) on delete cascade,
  type jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, board_id)
);
alter table app.log_styles enable row level security;
create index if not exists log_styles_board on app.log_styles (board_id);

-- ─────────────────────────────────────────────────────────────
-- ⑤ 리플레이북 설정 묶음 — 본인만 · 같은 이름이면 덮어써요(한 사람 BOOK_PRESETS.max개까지는 문이 셈)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.book_presets (
  id text primary key check (length(id) between 1 and 120),
  owner_id text not null references app.members (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  settings jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app.book_presets enable row level security;
create unique index if not exists book_presets_name on app.book_presets (owner_id, name);

-- ─────────────────────────────────────────────────────────────
-- ⑥ 보내는 중인 가져오기 — 시작 → 줄 나눠 보내기 → 끝내기. 끝낼 때까지 로그는 그대로예요(D8 7-5).
--    표시 글자 그대로는 어디에도 없어요(지문만 — 통과표 · 로그인 표시와 같은 길) · LOG_CHUNK.keepMin 지나면 지워요
-- ─────────────────────────────────────────────────────────────
create table if not exists app.log_imports (
  key_hash text primary key check (length(key_hash) between 16 and 128),
  owner_id text not null references app.members (id) on delete cascade,
  post_id text not null references app.posts (id) on delete cascade,
  total integer not null check (total >= 0),
  got integer not null default 0 check (got >= 0 and got <= total),
  expires_at timestamptz not null
);
alter table app.log_imports enable row level security;
create index if not exists log_imports_expires on app.log_imports (expires_at);
create index if not exists log_imports_post on app.log_imports (post_id);

create table if not exists app.log_import_parts (
  key_hash text not null references app.log_imports (key_hash) on delete cascade,
  seq integer not null check (seq >= 0),
  lines jsonb not null,
  primary key (key_hash, seq)
);
alter table app.log_import_parts enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ⑦ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant select on app.log_heads, app.log_chunks, app.log_speakers, app.log_styles, app.book_presets to app_reader;

do $$
begin
  -- 로그 머리 · 묶음: 그 세션을 읽을 수 있을 때만(글 표의 규칙이 같이 걸려요 — 지운 · 못 읽는 · 안 푼 비밀번호 세션은 0줄)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'log_heads' and policyname = 'read_log_heads') then
    create policy read_log_heads on app.log_heads for select to app_reader
      using ((select app.home_ok()) and exists (select 1 from app.posts p where p.id = post_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'log_chunks' and policyname = 'read_log_chunks') then
    create policy read_log_chunks on app.log_chunks for select to app_reader
      using ((select app.home_ok()) and exists (select 1 from app.posts p where p.id = post_id));
  end if;

  -- 로그 화자: 세션의 화자 = 그 세션을 읽을 수 있을 때 · 기억한 화자 = 그 게시판에 쓸 수 있을 때(D7 9장 1번 · G9)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'log_speakers' and policyname = 'read_log_speakers') then
    create policy read_log_speakers on app.log_speakers for select to app_reader
      using (
        (select app.home_ok())
        and (
          (post_id is not null and exists (select 1 from app.posts p where p.id = post_id))
          or (post_id is null and app.board_write_ok(board_id))
        )
      );
  end if;

  -- 기억한 글 모양 · 리플레이북 설정 묶음: 본인 줄만 · 멤버부터(주인도 남의 줄 0줄 — G20 · G11-book)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'log_styles' and policyname = 'read_log_styles') then
    create policy read_log_styles on app.log_styles for select to app_reader
      using (
        (select app.home_ok())
        and owner_id = (select app.viewer_id())
        and (select app.my_role()) in ('member', 'co', 'owner')
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'book_presets' and policyname = 'read_book_presets') then
    create policy read_book_presets on app.book_presets for select to app_reader
      using (
        (select app.home_ok())
        and owner_id = (select app.viewer_id())
        and (select app.my_role()) in ('member', 'co', 'owner')
      );
  end if;
end
$$;
