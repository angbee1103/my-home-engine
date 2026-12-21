-- 0019 · 세계형(V2) W1-① — 홈의 세계형 설정 · 세계 · 세계 안쪽 설정 · 세계 사람 + 세계를 보는 차례
--
-- 기준: D6a 4-1 ~ 4-3 · 9-1 · 9-4 · 10장 / D11 4장 1 · 2 · 4 · 5번 · 5장 / D8 19장 X1-06 · 20 · 21 / D11-W1-1.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 코어(홈) 표를 건드리는 곳은 **읽기 규칙 하나씩 더하기** 둘뿐이에요(있는 규칙 · 칸 · 줄은 그대로):
--   app.boards = 세계형 게시판의 줄(옛 규칙은 세계형을 아무에게도 안 줘요 → 새 규칙이 그 줄만 열어요)
--   app.files  = 세계의 파일(옛 규칙은 w_* 값에 안 걸려서 0줄 → 새 규칙이 세계 몫만 열어요 · D11 4장 5번)
--
-- 누가 볼 수 있나:
--   w_home          = 누구나(세계형을 쓰나 · 만들 수 있는 사람 · 새 세계의 처음 글꼴 — 문 앞에서 알아야 하는 값)
--   w_worlds        = 아래 ⑤의 일곱 차례를 지난 사람(준비 중 = GM 쪽만 · 홈 주인도 예외 없음)
--   w_world_private = 그 세계의 GM · 공동 GM
--   w_world_people  = 본인 줄(볼 수 있는 세계의 것) · 그 세계의 GM · 공동 GM은 전부
-- 쓰기는 전부 서버가 해요(안쪽 읽기 역할에는 읽기 권한만).

-- ── ① 홈의 세계형 설정(한 줄) ──
create table if not exists app.w_home (
  one boolean primary key default true check (one),
  -- 세계형 쓰기(처음 값 끔 — 켜기 전에는 홈에 달라지는 것이 없어요)
  use_world boolean not null default false,
  -- 세계를 만들 수 있는 사람: 주인만 / 공동 작성자까지 / 멤버까지
  makers text not null default 'member' check (makers in ('owner', 'co', 'member')),
  -- 새 세계를 만들 때 처음 골라져 있는 글꼴(이미 있는 세계는 안 바뀌어요 — D1 4-7 WORLD_FONTS)
  font text not null default 'noto' check (font in ('noto', 'plex', 'dodum', 'batang')),
  updated_at timestamptz not null default now()
);
alter table app.w_home enable row level security;
insert into app.w_home default values on conflict do nothing;

-- ── ② 세계 ──
create table if not exists app.w_worlds (
  id text primary key check (char_length(id) between 1 and 120),
  -- 세계형 게시판 하나에 속해요. 게시판을 영구 삭제하면 같이 지워져요
  board_id text not null references app.boards (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 64),
  -- 견주기용 이름(앞뒤 빈칸 없이 · 영어는 작은 글자) — 살아 있는 세계끼리는 하나만
  name_key text not null check (char_length(name_key) between 1 and 64),
  one text not null default '' check (char_length(one) <= 200),
  intro text not null default '' check (char_length(intro) <= 20000),
  intro_pic jsonb,
  pic jsonb,
  bright text not null default 'auto' check (bright in ('auto', 'light', 'dark')),
  notice_on boolean not null default false,
  notice text not null default '' check (char_length(notice) <= 8000),
  status text not null default 'prep' check (status in ('prep', 'live', 'rest', 'done')),
  -- 비어 있음 = GM이 없어진 세계(홈 주인이 새 GM을 정해요 — D6a 10-7)
  gm_id text references app.members (id) on delete set null,
  credit text not null default '' check (char_length(credit) <= 1000),
  -- 복제 · 파일로 만든 세계의 "원래 만든 사람"(W10에서 채워요)
  origin_credit text not null default '' check (char_length(origin_credit) <= 1000),
  join_mode text not null default 'all' check (join_mode in ('all', 'invite')),
  max_people integer not null default 10 check (max_people between 1 and 100),
  -- 한 사람당 캐릭터 수(0 = 제한 없음)
  per_char integer not null default 0 check (per_char between 0 and 1000),
  -- 구경: 안 됨 / 홈 멤버 읽기만 / 손님도 읽기만
  spec text not null default 'no' check (spec in ('no', 'member', 'guest')),
  approve text not null default 'auto' check (approve in ('auto', 'need')),
  sys_name text not null default '' check (char_length(sys_name) <= 64),
  -- 시스템 계정의 그림: { "t": "mark" } 기본 마크 · { "t": "pic" } 대표 그림 · { "t": "file", "file": 번호 }
  sys_pic jsonb not null default '{"t": "mark"}'::jsonb,
  app_name text not null default '' check (char_length(app_name) <= 64),
  app_icon jsonb not null default '{"t": "pic"}'::jsonb,
  -- 디자인 묶음(테마 · 색 · 글꼴 — 배경 · 브금은 뒤 묶음이 칸을 더해요) + 묶음의 버전(design.v)
  design jsonb not null default '{"v": 1}'::jsonb check (jsonb_typeof(design) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text references app.members (id) on delete set null
);
alter table app.w_worlds enable row level security;
-- 같은 이름을 동시에 만들어도 한쪽만(D7 R4)
create unique index if not exists w_worlds_name_live on app.w_worlds (name_key) where deleted_at is null;
create index if not exists w_worlds_board on app.w_worlds (board_id);
create index if not exists w_worlds_gm on app.w_worlds (gm_id) where gm_id is not null;

-- ── ③ 세계 안쪽 설정(한 세계에 한 줄) ──
create table if not exists app.w_world_private (
  world_id text primary key references app.w_worlds (id) on delete cascade,
  allow_copy boolean not null default false,
  allow_reexport boolean not null default false,
  -- 다시 내보내기를 막은 파일 · 세계에서 온 세계인가(그 순간의 값으로 굳어요 — W10)
  no_export boolean not null default false,
  started_from text not null default 'blank' check (started_from in ('blank', 'base', 'copy', 'file')),
  -- 기다리는 GM 넘기기 요청(받을 사람이 홈을 나가면 저절로 비어요)
  gm_offer_to text references app.members (id) on delete set null,
  gm_offer_at timestamptz,
  -- 규칙 묶음(캐릭터 규칙 · 판정 · 시간 · 시스템 …) — 참여자에게 통째로 가면 안 돼서 이 표에 둬요(X1-06). 칸은 W3부터
  rules jsonb not null default '{"v": 1}'::jsonb check (jsonb_typeof(rules) = 'object')
);
alter table app.w_world_private enable row level security;

-- ── ④ 세계 사람(세계 × 사람마다 한 줄) ── GM은 세계 줄의 gm_id라서, 자기 캐릭터가 없으면 이 표에 줄이 없어요
create table if not exists app.w_world_people (
  world_id text not null references app.w_worlds (id) on delete cascade,
  member_id text not null references app.members (id) on delete cascade,
  co_gm boolean not null default false,
  -- 공동 GM이 된 때("가장 먼저 된 사람이 GM을 이어받아요" — D6a 10-7)
  co_at timestamptz,
  -- 참여 상태: 없음 / 초대받음 / 참여(캐릭터를 만들었음 — W1-③)
  part text not null default 'none' check (part in ('none', 'invited', 'in')),
  invited_by text references app.members (id) on delete set null,
  invited_via text check (invited_via is null or invited_via in ('pick', 'link')),
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (world_id, member_id),
  check (co_gm = (co_at is not null))
);
alter table app.w_world_people enable row level security;
create index if not exists w_world_people_member on app.w_world_people (member_id);

-- ── ⑤ 세계를 보는 차례(D6a 9-1) — 읽기 규칙은 이 함수들만 불러요 ──
-- 모두 "지금 보는 사람"의 몫을 번호 목록으로 돌려줘요. 읽기 규칙이 (select …)로 불러서 물음 한 번에 한 번만 셈해요.

-- 세계형을 쓰는 홈인가
create or replace function app.w_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.home_ok() and coalesce((select h.use_world from app.w_home h limit 1), false)
$$;

-- 내가 GM · 공동 GM인 세계(차례 1 · 2 — 준비 중이어도). 홈 멤버부터만 GM 쪽이 될 수 있어요(D6a 14장 13번)
create or replace function app.w_gm_worlds() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(w.id), '{}')
    from app.w_worlds w join app.boards b on b.id = w.board_id
   where app.w_on() and app.my_role() in ('member', 'co', 'owner')
     and w.deleted_at is null and b.deleted_at is null
     and (w.gm_id = app.viewer_id()
          or exists (select 1 from app.w_world_people p where p.world_id = w.id and p.member_id = app.viewer_id() and p.co_gm))
$$;

-- 볼 수 있는 세계(카드 · 소개 · 정보 — 차례 1 ~ 7). 홈 주인의 예외는 없어요(주인만 보는 목록은 문이 따로 — D6a 15장 ①)
create or replace function app.w_visible_worlds() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(w.id), '{}')
    from app.w_worlds w join app.boards b on b.id = w.board_id
   where app.w_on() and w.deleted_at is null and b.deleted_at is null
     and (
       w.id = any(app.w_gm_worlds())
       or (
         w.status <> 'prep'
         and (
           (app.my_role() in ('world_only', 'member', 'co', 'owner')
            and exists (select 1 from app.w_world_people p where p.world_id = w.id and p.member_id = app.viewer_id() and p.part in ('invited', 'in')))
           or (app.board_view_ok(b.view) and (app.my_role() in ('member', 'co', 'owner') or w.spec = 'guest'))
         )
       )
     )
$$;

-- 세계 안을 읽는 자격(D6a 9-2 위 표) — GM 쪽 + 구경꾼. 초대만 받은 사람은 구경꾼과 같아요.
-- 참여자(승인된 캐릭터가 있는 사람)는 캐릭터 표가 생기는 W1-③이 이 함수에 한 갈래를 더해요
create or replace function app.w_inside_worlds() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(w.id), '{}')
    from app.w_worlds w join app.boards b on b.id = w.board_id
   where app.w_on() and w.deleted_at is null and b.deleted_at is null
     and (
       w.id = any(app.w_gm_worlds())
       or (w.status <> 'prep' and app.board_view_ok(b.view)
           and (w.spec = 'guest' or (w.spec = 'member' and app.my_role() in ('member', 'co', 'owner'))))
     )
$$;

-- 세계마다 참여 인원(볼 수 있는 세계만 — 숫자뿐). 초대만 받은 사람은 안 세요
create or replace function app.w_people_counts(p_worlds text[])
returns table (world_id text, n integer)
language sql stable security definer
set search_path = ''
as $$
  select p.world_id, count(*)::integer
    from app.w_world_people p
   where p.part = 'in' and p.world_id = any(p_worlds) and p.world_id = any((select app.w_visible_worlds())::text[])
   group by p.world_id
$$;

-- 참여한 사람의 얼굴(볼 수 있는 세계 하나) — 닉네임 · 자리 · 나인가. 번호(id) · 아이디 · 초대만 받은 사람은 안 나와요(D6a 4-3)
create or replace function app.w_world_faces(p_world text)
returns table (nickname text, seat text, me boolean, ord bigint)
language sql stable security definer
set search_path = ''
as $$
  with who as (
    select w.gm_id as member_id, 'gm'::text as seat, w.created_at as at, 0 as rank
      from app.w_worlds w where w.id = p_world and w.gm_id is not null
    union all
    select p.member_id, case when p.co_gm then 'cogm' else 'in' end, coalesce(p.co_at, p.joined_at, p.created_at), case when p.co_gm then 1 else 2 end
      from app.w_world_people p join app.w_worlds w on w.id = p.world_id
     where p.world_id = p_world and (p.co_gm or p.part = 'in') and p.member_id is distinct from w.gm_id
  )
  select m.nickname, who.seat, coalesce(m.id = app.viewer_id(), false), row_number() over (order by who.rank, who.at, m.id)
    from who join app.members m on m.id = who.member_id
   where p_world = any((select app.w_visible_worlds())::text[]) and m.role in ('owner', 'co', 'member', 'world_only')
$$;

-- 나에게 온 "GM을 맡아 줘요" 요청(받을 사람 본인만) — 준비 중인 세계여도 이름 · 부탁한 GM의 닉네임까지만
create or replace function app.w_my_offers()
returns table (world_id text, name text, gm text, at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select w.id, w.name, m.nickname, x.gm_offer_at
    from app.w_world_private x
    join app.w_worlds w on w.id = x.world_id
    join app.boards b on b.id = w.board_id
    left join app.members m on m.id = w.gm_id
   where app.w_on() and x.gm_offer_to = app.viewer_id() and app.my_role() in ('member', 'co', 'owner')
     and w.deleted_at is null and b.deleted_at is null
$$;

grant execute on function
  app.w_on(), app.w_gm_worlds(), app.w_visible_worlds(), app.w_inside_worlds(), app.w_people_counts(text[]), app.w_world_faces(text), app.w_my_offers()
  to app_reader;

-- ── ⑥ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만 ──
grant select on app.w_home, app.w_worlds, app.w_world_private, app.w_world_people to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_home' and policyname = 'read_w_home') then
    create policy read_w_home on app.w_home for select to app_reader using ((select app.home_ok()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_worlds' and policyname = 'read_w_worlds') then
    create policy read_w_worlds on app.w_worlds for select to app_reader
      using (id = any((select app.w_visible_worlds())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_world_private' and policyname = 'read_w_world_private') then
    create policy read_w_world_private on app.w_world_private for select to app_reader
      using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_world_people' and policyname = 'read_w_world_people') then
    create policy read_w_world_people on app.w_world_people for select to app_reader
      using (
        (member_id = (select app.viewer_id()) and world_id = any((select app.w_visible_worlds())::text[]))
        or world_id = any((select app.w_gm_worlds())::text[])
      );
  end if;

  -- 코어 ①: 세계형 게시판의 줄(옛 read_boards는 그대로 — 세계형이 아닌 줄은 이 규칙에 안 걸려요).
  -- 세계형을 끈 동안에는 "게시판 설정"을 할 수 있는 사람에게만(제어판의 게시판 목록에 "세계형 꺼짐"으로 보이게 — 시안 12-3)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'boards' and policyname = 'read_boards_world') then
    create policy read_boards_world on app.boards for select to app_reader
      using (
        kind = 'world'
        and (select app.home_ok())
        and deleted_at is null
        and app.board_view_ok(view)
        and ((select app.w_on()) or (select app.has_delegate('boards')))
      );
  end if;

  -- 코어 ②: 세계의 파일(옛 read_files는 그대로 — w_* 값은 거기에 안 걸려요).
  -- w_world = 그 세계를 볼 수 있는 사람 / w_design = 세계 안을 읽는 사람 / w_mat = GM 쪽만.
  -- w_char · w_msg는 캐릭터(W1-③) · 메시지(W2-①) 표가 생길 때 규칙을 하나씩 더해요(그때까지 0줄)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_world') then
    create policy read_files_world on app.files for select to app_reader
      using (
        (state = 'w_world' and world_id = any((select app.w_visible_worlds())::text[]))
        or (state = 'w_design' and world_id = any((select app.w_inside_worlds())::text[]))
        or (state = 'w_mat' and world_id = any((select app.w_gm_worlds())::text[]))
      );
  end if;
end
$$;
