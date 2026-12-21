-- 0004 · 게시판과 글: 게시판 · 글 · 글 비밀 · 연결 · 댓글 · 메모 낱장 · 비밀번호 통과표 + 글을 읽는 차례(D3 8-2)의 잠금 함수
--
-- 기준: 25 문서 6장 B4 / D3 5장 · 8-2 · 16장 C / D7 C · D / D8 19-2(X1-05 · X1-13 · X1-18) / D10-B1 4장 · 6장 / 코드의 형(lib/data/types.ts).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나(표마다 아래에 한 줄씩 다시 적어요):
--   바깥 열쇠로는 어느 표든 0(0001 · 0002와 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때는 아래 읽기 규칙이 D3 8-2의 차례 1 ~ 6을 지켜요:
--     1 지운 글은 없음 → 2 게시판을 못 보면 없음 → 3 쓴 사람 · 주인 → 4 전체 공개 → 5 멤버 공개는 멤버부터
--     → 6 비밀번호 글은 **이 브라우저가 비밀번호를 푼 통과표**가 있을 때만 → 7 남의 비공개 글은 없음.
--   잠금 줄(못 읽는 글의 정해진 칸)은 표를 읽어서가 아니라 정해진 칸만 돌려주는 함수(post_locks · post_gate)로만 받아요.
--   글 비밀 · 통과표는 아무도 못 읽어요(서버만 견줘요).
--
-- 댓글 · 메모 낱장 표도 여기서 만들어요(쓰는 문은 B6 · B7). 목록이 댓글 수 · 낱장 수를 싣기 때문이에요(D10-B1 2-2의 물음 —
-- 가짜 문과 같은 답이 되려면 이 표가 있어야 해요). 쓰기는 아직 아무 문도 하지 않아요.

-- ─────────────────────────────────────────────────────────────
-- ① 게시판 · 바깥 링크 — 볼 수 있는 사람만(바깥 링크 줄은 누구나). 지운 게시판은 휴지통 문(B6)만 서버 그대로 읽어요
-- ─────────────────────────────────────────────────────────────
-- t = board / link. 바깥 링크는 종류가 없어요(kind 비움). 세계형(world)은 V1에서 만들지 않고, 있어도 아무에게도 안 보여요.
-- 이름은 메뉴 안에서 겹치면 안 돼요(앞뒤 빈칸 · 큰 · 작은 영어 글자는 같은 것으로 — 둘이 동시에 같은 이름을 만들어도 한쪽만).
-- ord = 메뉴 차례(사이에 끼운 옛 줄은 4.5처럼 소수일 수 있어요 — 순서를 저장하면 1, 2, 3 …으로 다시 매겨요).
-- 꾸밈(look) · 아이콘(icon) · 목록 글꼴(list_font)은 화면이 받는 모양 그대로 묶음(jsonb)으로 둬요(lib/data/types.ts).
create table if not exists app.boards (
  id text primary key check (char_length(id) between 1 and 120),
  t text not null check (t in ('board', 'link')),
  kind text check (kind in ('posting', 'album', 'memo', 'pair', 'card', 'todo', 'session', 'world')),
  name text not null check (char_length(name) between 1 and 64),
  in_menu boolean not null default true,
  on_desk boolean not null default true,
  ord double precision not null default 0,
  view text not null default 'all' check (view in ('all', 'member', 'co')),
  write text not null default 'co' check (write in ('owner', 'co', 'member')),
  comments text not null default 'off' check (comments in ('on', 'off')),
  show_pw text not null default 'lock' check (show_pw in ('lock', 'hide')),
  show_member text not null default 'lock' check (show_member in ('lock', 'hide')),
  list_theme text,
  per_pc integer not null default 12,
  per_mob integer not null default 8,
  todo_mode text check (todo_mode in ('todo', 'wish')),
  list_font jsonb,
  look jsonb,
  icon jsonb,
  url text check (url is null or char_length(url) <= 2000),
  new_tab boolean not null default false,
  deleted_at timestamptz,
  deleted_by text references app.members (id) on delete set null,
  check ((t = 'link') = (kind is null))
);
alter table app.boards enable row level security;
create index if not exists boards_ord on app.boards (ord);
-- 메뉴 안의 같은 이름은 한쪽만(지운 게시판은 견주지 않아요 — 되살리기(B6)가 겹치면 그때 물어요)
create unique index if not exists boards_name_live on app.boards (lower(btrim(name))) where deleted_at is null;

-- ─────────────────────────────────────────────────────────────
-- ② 글 — D3 8-2의 차례 1 ~ 6(아래 읽기 규칙). 잠금 줄 · 휴지통은 정해진 칸만 주는 함수 · 서버 그대로
-- ─────────────────────────────────────────────────────────────
-- 쓴 사람이 나가면 빈 칸(화면에 "나간 멤버" — D10-B3 6장). 게시판을 영구 삭제(B6)하면 글도 같이 지워져요.
-- search_text = 찾기용 글(제목 · 본문 · 태그 · 설명에서 글자만 — 검색이 이 칸을 봐요 · 목록에는 안 실어요).
-- data = 종류마다 다른 내용 묶음 + 버전 번호(D5 15장 D). cover = 대표 그림(포스팅).
create table if not exists app.posts (
  id text primary key check (char_length(id) between 1 and 120),
  board_id text not null references app.boards (id) on delete cascade,
  kind text not null check (kind in ('posting', 'album', 'memo', 'pair', 'card', 'todo', 'session', 'world')),
  author_id text references app.members (id) on delete set null,
  title text not null default '',
  vis text not null check (vis in ('all', 'member', 'password', 'private')),
  tags text[] not null default '{}',
  pinned boolean not null default false,
  manual_ord integer,
  cover jsonb,
  search_text text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text references app.members (id) on delete set null
);
alter table app.posts enable row level security;
create index if not exists posts_board on app.posts (board_id, created_at desc);
create index if not exists posts_author on app.posts (author_id);

-- ─────────────────────────────────────────────────────────────
-- ③ 글 비밀 — 아무도 못 읽어요(주인 포함 · 서버만 견줘요). 비밀번호는 되돌려 읽을 수 없는 모양으로만
-- ─────────────────────────────────────────────────────────────
-- rev = 판 번호(X1-13): 쓴 사람이 비밀번호나 공개 범위를 바꾸면 올라가요(B6) → 옛 통과표는 그 순간 안 먹어요.
create table if not exists app.post_secrets (
  post_id text primary key references app.posts (id) on delete cascade,
  pw_hash text not null check (char_length(pw_hash) between 20 and 300),
  rev integer not null default 1
);
alter table app.post_secrets enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ④ 비밀번호 통과표 — 아무도 못 읽어요(서버만). "이 브라우저가 이 글의 비밀번호를 풀었다"(D2 4-1 · X1-13)
-- ─────────────────────────────────────────────────────────────
-- key_hash = 그 브라우저의 통과 쿠키 글자의 지문(쿠키 글자 그대로는 DB 어디에도 없어요). 로그인과 상관없어요(손님도 풀 수 있어요).
-- rev = 풀 때의 판 번호(글 비밀의 rev와 같을 때만 먹어요) · until = POSTPW_OPEN이 지나면 다시 물어요(C16).
-- 지난 줄은 날마다 도는 일(B14)이 지워요. 로그아웃하면 그 브라우저의 줄을 지워요.
create table if not exists app.post_passes (
  key_hash text not null check (char_length(key_hash) between 20 and 100),
  post_id text not null references app.posts (id) on delete cascade,
  rev integer not null,
  until timestamptz not null,
  primary key (key_hash, post_id)
);
alter table app.post_passes enable row level security;
create index if not exists post_passes_until on app.post_passes (until);

-- ─────────────────────────────────────────────────────────────
-- ⑤ 연결 — 연관 포스트 · 프로필의 로그 · 다른 버전. 양쪽 글을 **둘 다** 읽을 수 있는 사람에게만(D7 G7)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.post_links (
  a text not null references app.posts (id) on delete cascade,
  b text not null references app.posts (id) on delete cascade,
  kind text not null check (kind in ('related', 'card_log', 'version')),
  ord integer not null default 0,
  primary key (a, b, kind)
);
alter table app.post_links enable row level security;
create index if not exists post_links_b on app.post_links (b);

-- ─────────────────────────────────────────────────────────────
-- ⑥ 댓글 — 그 글을 읽을 수 있는 사람(안 푼 비밀번호 글 · 잠금 줄만 보는 사람은 0). 쓰는 문은 B6
-- ─────────────────────────────────────────────────────────────
create table if not exists app.comments (
  id text primary key check (char_length(id) between 1 and 120),
  post_id text not null references app.posts (id) on delete cascade,
  author_id text references app.members (id) on delete set null,
  guest_name text,
  parent_id text,
  body text not null default '',
  photo jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text references app.members (id) on delete set null
);
alter table app.comments enable row level security;
create index if not exists comments_post on app.comments (post_id, created_at);

-- ─────────────────────────────────────────────────────────────
-- ⑦ 메모 낱장 — 그 타래를 읽을 수 있는 사람. 쓰는 문은 B7
-- ─────────────────────────────────────────────────────────────
create table if not exists app.memo_entries (
  id text primary key check (char_length(id) between 1 and 120),
  post_id text not null references app.posts (id) on delete cascade,
  author_id text references app.members (id) on delete set null,
  body jsonb not null default '{}'::jsonb,
  photos jsonb not null default '[]'::jsonb,
  bg text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text references app.members (id) on delete set null
);
alter table app.memo_entries enable row level security;
create index if not exists memo_entries_post on app.memo_entries (post_id, created_at);

-- ─────────────────────────────────────────────────────────────
-- ⑧ 글을 읽는 차례의 잠금 함수(D3 16장 C의 can_view_board · can_read_post) — 읽기 규칙은 이 함수들만 불러요
-- ─────────────────────────────────────────────────────────────
-- 통과표의 열쇠는 서버가 거래마다 넣는 값(app.pass_key) 하나예요 — 문이 고를 수 없고, 문 틀이 쿠키에서 읽어 넣어요.

-- 지금 보는 사람이 볼 수 있는 게시판 번호 전부(차례 2): 지우지 않은 게시판 · 세계형 아님 · 볼 수 있는 사람.
-- 글 규칙이 줄마다 게시판을 다시 찾지 않게 **물음 한 번에 한 번만** 셈해요(실험 13 — 글 1,000개에서 줄마다 찾으면 느려요).
create or replace function app.viewable_boards() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(b.id), '{}')
    from app.boards b
   where b.t = 'board' and b.deleted_at is null and b.kind is distinct from 'world' and app.board_view_ok(b.view)
$$;

-- 이 브라우저가 비밀번호를 푼 글 번호 전부(차례 6): 통과표가 있고 · 판 번호가 같고 · 아직 안 지남. 이것도 물음마다 한 번만
create or replace function app.passed_posts() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(pp.post_id), '{}')
    from app.post_passes pp join app.post_secrets s on s.post_id = pp.post_id
   where pp.key_hash = nullif(current_setting('app.pass_key', true), '')
     and pp.rev = s.rev and pp.until > now()
$$;

-- 글을 읽는 규칙의 알맹이(차례 1 ~ 6) — 글 한 줄의 값 + "지금 보는 사람"의 몫(볼 수 있는 게시판 · 푼 글 · 번호 · 역할)을 받아 예 / 아니요.
-- 표를 보지 않는 순수한 계산이라 물음 안으로 펼쳐져요(인라인 — 그래서 찾는 길을 박지 않았고, 안에서 다른 함수도 안 불러요).
-- 읽기 규칙은 "지금 보는 사람"의 몫을 (select …)로 넘겨서 **물음마다 한 번만** 셈하게 해요(줄마다가 아니라 — 실험 13).
-- 공개 범위 판단은 app.post_vis_ok(B1 — 화면의 can()과 같은 답인지 시험 Z9가 봐요)와 같은 뜻이에요:
-- 쓴 사람 · 주인은 늘 · 전체 공개는 누구나 · 멤버 공개는 멤버부터 · 비밀번호 글은 푼 브라우저 · 남의 비공개 글은 아무도.
-- (넘겨받은 값 하나하나를 한 번씩만 써요 — 두 번 쓰면 펼쳐지지 않아요)
create or replace function app.post_rule(p_id text, p_board text, p_vis text, p_author text, p_deleted timestamptz,
                                         p_boards text[], p_passed text[], p_me text, p_role text) returns boolean
language sql immutable
as $$
  select p_deleted is null
     and p_board = any(p_boards)
     and (
       coalesce(p_author = p_me, false)
       or p_vis = 'all'
       or p_role = any(case when p_vis = 'member' then array['member', 'co', 'owner'] else array['owner'] end)
       or (p_vis = 'password' and p_id = any(p_passed))
     )
$$;

-- 글 한 줄의 값으로 읽을 수 있나(한 줄만 볼 때 — 정해진 칸 함수 · can_read_post가 써요)
create or replace function app.post_row_ok(p_id text, p_board text, p_vis text, p_author text, p_deleted timestamptz) returns boolean
language sql stable
set search_path = ''
as $$
  select app.post_rule(p_id, p_board, p_vis, p_author, p_deleted, app.viewable_boards(), app.passed_posts(), app.viewer_id(), app.my_role())
$$;

-- 이 글을 읽을 수 있나(번호로 · 한 글만) — 쓰기 문이 "그 글을 읽을 수 있는 사람인가"를 볼 때(D3 16장 C).
-- 댓글 · 메모 낱장 · 연결의 읽기 규칙은 이 함수 대신 글 표를 그대로 물어요(글 표의 규칙이 같이 걸러요 · 줄마다 부르지 않게).
create or replace function app.can_read_post(p_post text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select app.post_row_ok(p.id, p.board_id, p.vis, p.author_id, p.deleted_at) from app.posts p where p.id = p_post),
    false)
$$;

-- ─────────────────────────────────────────────────────────────
-- ⑨ 정해진 칸만 돌려주는 함수 — 못 읽는 것의 "있다"만 알려 줄 때(문이 can()으로 다시 걸러서 답을 정해요)
-- ─────────────────────────────────────────────────────────────

-- 게시판 문 앞(D2 6장 확정 "권한 없는 게시판은 권한 없음"): 있는 게시판이면 권한 함수가 보는 칸만(이름 · 글 수 없음)
create or replace function app.board_gate(p_board text)
returns table (id text, t text, kind text, view text, write text, comments text, show_pw text, show_member text, deleted boolean)
language sql stable security definer
set search_path = ''
as $$
  select b.id, b.t, b.kind, b.view, b.write, b.comments, b.show_pw, b.show_member, b.deleted_at is not null
    from app.boards b
   where b.id = p_board and app.home_ok()
$$;

-- 글 문 앞: 읽을 수 없는 글의 정해진 칸 — 게시판 칸 + 공개 범위 · 지웠나. 제목 · 날짜는 비밀번호 글일 때만(잠금 줄 · D7 D2).
-- 쓴 사람 칸은 주지 않아요(쓴 사람이면 읽을 수 있어서 이 함수까지 오지 않아요).
create or replace function app.post_gate(p_post text)
returns table (id text, board_id text, kind text, vis text, deleted boolean, title text, created_at timestamptz,
               board_t text, board_kind text, board_view text, board_write text, board_comments text, board_show_pw text, board_show_member text, board_deleted boolean)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.board_id, p.kind, p.vis, p.deleted_at is not null,
         case when p.vis = 'password' then p.title end,
         case when p.vis = 'password' then p.created_at end,
         b.t, b.kind, b.view, b.write, b.comments, b.show_pw, b.show_member, b.deleted_at is not null
    from app.posts p join app.boards b on b.id = p.board_id
   where p.id = p_post and app.home_ok()
     and not app.post_row_ok(p.id, p.board_id, p.vis, p.author_id, p.deleted_at)
$$;

-- 목록의 잠금 줄 후보(D3 16장 C · D4 3-6): 볼 수 있는 게시판의 지우지 않은 글 가운데 **읽을 수 없는** 비밀번호 · 멤버 공개 글.
-- 비밀번호 글 = 번호 · 종류 · 제목 · 날짜 / 멤버 공개 글 = 번호 · 종류 · 날짜(날짜는 "최신순"의 자리에만 쓰고 답에는 안 실려요).
-- 남의 비공개 글은 여기에도 없어요(차례 7 — 있다는 것도 숨겨요). "숨기기" 게시판인지는 문이 can()으로 다시 봐요.
create or replace function app.post_locks(p_board text)
returns table (id text, kind text, vis text, title text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  -- 지금 보는 사람의 몫은 (select …)로 넘겨 물음마다 한 번만 셈해요(줄마다 부르지 않게 — 실험 13)
  select p.id, p.kind, p.vis, case when p.vis = 'password' then p.title end, p.created_at
    from app.posts p
   where p.board_id = p_board and p.deleted_at is null and p.vis in ('password', 'member')
     and (select app.home_ok())
     and p.board_id = any((select app.viewable_boards())::text[])
     and not app.post_rule(p.id, p.board_id, p.vis, p.author_id, p.deleted_at,
                           (select app.viewable_boards()), (select app.passed_posts()), (select app.viewer_id()), (select app.my_role()))
$$;

-- 글 · 댓글에 붙이는 이름(D3 4장 "닉네임은 글 · 댓글에 붙어서만"): 번호들 → 닉네임 · 주인인가. 아이디 · 역할 · 날짜는 주지 않아요.
-- 승인된 사람만(승인 대기 · 거절된 줄의 이름은 안 나가요). 나간 사람은 줄이 없어서 빈 칸 → 화면에 "나간 멤버".
create or replace function app.member_names(p_ids text[])
returns table (id text, nickname text, is_owner boolean)
language sql stable security definer
set search_path = ''
as $$
  select m.id, m.nickname, m.role = 'owner'
    from app.members m
   where (select app.home_ok()) and m.id = any(p_ids) and m.role in ('owner', 'co', 'member', 'world_only')
$$;

grant execute on function
  app.viewable_boards(), app.passed_posts(), app.post_rule(text, text, text, text, timestamptz, text[], text[], text, text),
  app.post_row_ok(text, text, text, text, timestamptz), app.can_read_post(text),
  app.board_gate(text), app.post_gate(text), app.post_locks(text), app.member_names(text[])
  to app_reader;

-- ─────────────────────────────────────────────────────────────
-- ⑩ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
-- 글 비밀 · 통과표는 읽기 권한도 주지 않아요(서버만).
grant select on app.boards, app.posts, app.post_links, app.comments, app.memo_entries to app_reader;

do $$
begin
  -- 게시판: 지우지 않은 것 가운데 바깥 링크는 누구나 · 게시판은 볼 수 있는 사람(세계형은 아무에게도 — V1)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'boards' and policyname = 'read_boards') then
    create policy read_boards on app.boards for select to app_reader
      using (
        (select app.home_ok())
        and deleted_at is null
        and (t = 'link' or (kind is distinct from 'world' and app.board_view_ok(view)))
      );
  end if;

  -- 글: 차례 1 ~ 6
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'posts' and policyname = 'read_posts') then
    create policy read_posts on app.posts for select to app_reader
      using (
        (select app.home_ok())
        and app.post_rule(id, board_id, vis, author_id, deleted_at,
                          (select app.viewable_boards()), (select app.passed_posts()), (select app.viewer_id()), (select app.my_role()))
      );
  end if;

  -- 딸린 것(연결 · 댓글 · 메모 낱장)은 글 표를 그대로 물어요 — 이 역할로 묻는 글 표에는 위 규칙이 같이 걸려서,
  -- 읽을 수 있는 글에 딸린 것만 남아요("딸린 것은 주인을 따라가요" — D3 2장 4번).
  -- 연결: 양쪽 글을 둘 다 읽을 수 있을 때만
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'post_links' and policyname = 'read_post_links') then
    create policy read_post_links on app.post_links for select to app_reader
      using (
        (select app.home_ok())
        and exists (select 1 from app.posts p where p.id = a)
        and exists (select 1 from app.posts p where p.id = b)
      );
  end if;

  -- 댓글: 지우지 않은 것 · 그 글을 읽을 수 있을 때만
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'comments' and policyname = 'read_comments') then
    create policy read_comments on app.comments for select to app_reader
      using ((select app.home_ok()) and deleted_at is null and exists (select 1 from app.posts p where p.id = post_id));
  end if;

  -- 메모 낱장: 지우지 않은 것 · 그 타래를 읽을 수 있을 때만
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'memo_entries' and policyname = 'read_memo_entries') then
    create policy read_memo_entries on app.memo_entries for select to app_reader
      using ((select app.home_ok()) and deleted_at is null and exists (select 1 from app.posts p where p.id = post_id));
  end if;
end
$$;
