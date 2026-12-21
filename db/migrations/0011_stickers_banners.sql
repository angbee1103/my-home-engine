-- 0011 · 스티커 보관함 · 붙인 스티커 · 배너창의 배너 목록
--
-- 기준: 25 문서 6장 B12 / D3 6장 · 8-3 / D4 5-4 / D5 5-2 / D9 5-3 F17 ② · F18 ② · F19 ① / D10-B1 2-3 / D10-B10 154 /
--       D10-B11 6장 B12 줄 / D10-B12 / 코드의 형(lib/data/types.ts StickerRow · PlacedStickerRow · LinkBannerRow).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0010과 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙):
--     stickers        = 홈을 보는 누구나 — 단 앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람에게만(D9 5-3 F17 ② · G21)
--                       (app.sticker_ok — 직접 올린 꾸밈 그림이면 누구나 · 앨범 글이면 app.can_read_post + 그 글의 사진이 있을 때)
--     placed_stickers = 그 스티커를 읽을 수 있는 사람(보관함 표의 규칙이 같이 걸러요 — 못 읽는 스티커를 붙인 줄은 0)
--     link_banners    = 누구나(그림은 직접 올린 꾸밈 그림만 받아서 숨길 것이 없어요 — D3 8-3 "배너 링크 — 누구나")
--   쓰기는 서버 문만(can "sticker.manage" · "banner.manage" — 주인 · "테마 · 꾸미기"를 맡은 공동 작성자).
--   내 배너(home_public.my_banner)는 0002의 홈 공개 설정 한 칸이에요(이 파일은 그 칸을 건드리지 않아요).

-- ─────────────────────────────────────────────────────────────
-- ① 스티커 보관함(모든 테마 · 캘린더 날짜 스티커 · 스티커 보관함 위젯이 같이 — D3 6장)
-- ─────────────────────────────────────────────────────────────
-- img = { "file": 파일 번호 } (직접 올린 꾸밈 그림 — 공개 통 · files.sticker_id가 이 줄) 또는 { "album_post": 글 번호 } — 둘 중 하나만
create table if not exists app.stickers (
  id text primary key check (char_length(id) between 1 and 120),
  img jsonb not null check (
    jsonb_typeof(img) = 'object'
    and ((img ? 'file') <> (img ? 'album_post'))
    and char_length(coalesce(img ->> 'file', img ->> 'album_post', '')) between 1 and 120
  ),
  name text not null check (char_length(name) between 1 and 64),
  ord integer not null default 0,
  created_at timestamptz not null default now()
);
alter table app.stickers enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ② 붙인 스티커(테마마다 — D3 6장 "어느 테마 · 어느 스티커 · 자리 · 크기 · 돌린 각 · 뒤집기 · 겹치는 차례")
-- ─────────────────────────────────────────────────────────────
-- 테마를 지우면 · 보관함에서 스티커를 빼면 같이 지워져요. 숫자의 업무 끝(STICKER_PLACE · POS_MAX)은 문이 봐요 — DB는 넉넉한 끝만
create table if not exists app.placed_stickers (
  id text primary key check (char_length(id) between 1 and 120),
  theme_id text not null references app.themes (id) on delete cascade,
  sticker_id text not null references app.stickers (id) on delete cascade,
  x integer not null check (x between 0 and 100000),
  y integer not null check (y between 0 and 100000),
  w integer not null check (w between 1 and 10000),
  rot integer not null default 0 check (rot between -360 and 360),
  flip boolean not null default false,
  z integer not null default 0,
  created_at timestamptz not null default now()
);
alter table app.placed_stickers enable row level security;
create index if not exists placed_stickers_theme on app.placed_stickers (theme_id, z, id);
create index if not exists placed_stickers_sticker on app.placed_stickers (sticker_id);

-- ─────────────────────────────────────────────────────────────
-- ③ 배너창의 배너 목록(모든 테마 · 모든 배너창 위젯이 같이 — D3 6장 · 00 문서 10-19)
-- ─────────────────────────────────────────────────────────────
-- img = { "file": 파일 번호 }(직접 올린 꾸밈 그림 — files.link_banner_id가 이 줄) 또는 빈 칸(글자 배너) · url = https만(비면 안 열리는 배너 — 문이 봐요)
create table if not exists app.link_banners (
  id text primary key check (char_length(id) between 1 and 120),
  img jsonb check (img is null or (jsonb_typeof(img) = 'object' and img ? 'file' and not (img ? 'album_post') and char_length(img ->> 'file') between 1 and 120)),
  name text not null default '' check (char_length(name) <= 200),
  url text not null default '' check (char_length(url) <= 2000),
  bc text not null default '#888888' check (bc ~ '^#[0-9a-f]{6}$'),
  ord integer not null default 0,
  created_at timestamptz not null default now()
);
alter table app.link_banners enable row level security;

-- 스티커 · 배너를 지울 때 그 그림 파일을 찾는 색인(위젯 그림의 files_widget과 같은 뜻)
create index if not exists files_sticker on app.files (sticker_id) where sticker_id is not null;
create index if not exists files_link_banner on app.files (link_banner_id) where link_banner_id is not null;

-- ─────────────────────────────────────────────────────────────
-- ④ 스티커 그림을 지금 보는 사람이 읽을 수 있나(읽기 규칙과 쓰기 문이 같이 불러요 — 규칙을 두 번 쓰지 않게)
-- ─────────────────────────────────────────────────────────────
-- 직접 올린 그림 = 그 파일이 꾸밈 그림으로 있을 때(누구나 — 공개 통) /
-- 앨범 글 = 그 글을 읽을 수 있고(app.can_read_post — 지운 글 · 못 보는 게시판 · 남의 비공개 · 안 푼 비밀번호 글은 아니요) 그 글의 사진이 있을 때
-- (가짜 문 readableFile · 위젯의 앨범 그림 고르기 lib/server/widgetLook.ts와 같은 조건)
create or replace function app.sticker_ok(p_img jsonb) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when p_img ? 'file' then exists (select 1 from app.files f where f.id = p_img ->> 'file' and f.state = 'decor')
    when p_img ? 'album_post' then
      app.can_read_post(p_img ->> 'album_post')
      and exists (
        select 1 from app.posts p join app.files f on f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id
         where p.id = p_img ->> 'album_post' and p.kind = 'album')
    else false
  end
$$;

-- ─────────────────────────────────────────────────────────────
-- ⑤ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant execute on function app.sticker_ok(jsonb) to app_reader;
grant select on app.stickers, app.placed_stickers, app.link_banners to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'stickers' and policyname = 'read_stickers') then
    create policy read_stickers on app.stickers for select to app_reader
      using ((select app.home_ok()) and app.sticker_ok(img));
  end if;
  -- 붙인 스티커: 그 스티커를 읽을 수 있을 때만(보관함 표의 규칙이 이 물음 안에서도 걸러요)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'placed_stickers' and policyname = 'read_placed_stickers') then
    create policy read_placed_stickers on app.placed_stickers for select to app_reader
      using ((select app.home_ok()) and exists (select 1 from app.stickers s where s.id = placed_stickers.sticker_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'link_banners' and policyname = 'read_link_banners') then
    create policy read_link_banners on app.link_banners for select to app_reader
      using ((select app.home_ok()));
  end if;
end
$$;
