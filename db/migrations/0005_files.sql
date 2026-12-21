-- 0005 · 사진 · 파일(R2) — 파일 표 + 읽기 규칙 + "그 게시판에 쓸 수 있나" 함수
--
-- 기준: 25 문서 6장 B5 / D8 3장 · 18장 A / D7 G1 · G2 · G5 · S4 ~ S8 · S17 · S18 / X1-02 · X1-15 · X1-74 · X1-75 / D10-B5 / 코드의 형(lib/data/types.ts FileRow).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 그림 · 파일의 **내용은 DB에 없어요**(24 문서 R1) — 저장소(R2)에만 있고, 이 표에는 "누구의 · 어디에 붙은 · 어떤 파일인가"만 적어요.
-- 저장소의 자리(키)도 적지 않아요. 서버가 파일 번호 · 붙은 곳 · 갈래로 늘 다시 조립해요(X1-02 — 적힌 자리를 믿지 않게).
--
-- 누가 볼 수 있나(D8 3장 · X1-15):
--   바깥 열쇠로는 0(0001 ~ 0004와 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙):
--     post  = 그 글을 읽을 수 있는 사람(글 표의 규칙이 같이 걸러요 — 잠금 줄 · 안 푼 비밀번호 글 · 남의 비공개 글의 사진은 0)
--     temp · draft = 올린 본인만(아직 안 붙은 사진 · 쓰던 글에 든 사진 — 주인도 못 봐요)
--     decor = 누구나(꾸밈 그림 — 공개 통에 있어요)
--     dday  = 멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나(D8 15장 ②)
--     face  = 그 게시판에 글을 쓸 수 있는 사람(기억해 둔 로그 화자의 얼굴 — D7 9장 1번 · F14)
--     uploading(올리는 중) = 아무도(서버만 — 올린 본인도 이 표로는 못 읽어요)

create table if not exists app.files (
  id text primary key check (char_length(id) between 1 and 120),
  -- 올린 사람(나가면 빈 칸 — 글에 붙은 사진은 남아요 · D2 2-6). 안 붙은 사진은 날마다 도는 정리가 TEMP_KEEP 뒤 지워요
  owner_id text references app.members (id) on delete set null,
  state text not null check (state in ('uploading', 'temp', 'draft', 'post', 'decor', 'face', 'dday')),
  -- 붙은 글(글을 영구 삭제하면 줄도 같이 — 저장소의 파일은 지우는 문 · 떠도는 파일 정리가 지워요)
  post_id text references app.posts (id) on delete cascade,
  -- 쓰던 글(쓰던 글 표는 B6에서 — 그때 이어요)
  draft_id text check (draft_id is null or char_length(draft_id) between 1 and 120),
  -- 꾸밈 그림 · 로그 얼굴이 붙은 게시판(게시판을 영구 삭제하면 같이)
  board_id text references app.boards (id) on delete cascade,
  -- 위젯 · 스티커 · 배너창(그 표는 B10 ~ B12에서 — 그때 이어요)
  widget_id text check (widget_id is null or char_length(widget_id) between 1 and 120),
  sticker_id text check (sticker_id is null or char_length(sticker_id) between 1 and 120),
  link_banner_id text check (link_banner_id is null or char_length(link_banner_id) between 1 and 120),
  -- 서버가 내용을 보고 정한 파일 종류(브라우저가 붙인 이름표가 아니에요 · X1-76)
  type text not null check (char_length(type) between 3 and 60),
  bytes bigint not null check (bytes >= 0),
  w integer not null default 0 check (w >= 0),
  h integer not null default 0 check (h >= 0),
  name text not null default '' check (char_length(name) <= 200),
  -- 저장소에 있는 갈래: orig(원본 — 위치 정보를 뗀 것) · view(보기용 사본) · thumb(작은 그림). 올리는 중에는 비어 있어요
  variants text[] not null default '{}' check (variants <@ array['orig', 'view', 'thumb']::text[]),
  created_at timestamptz not null default now(),
  check (state <> 'post' or post_id is not null),
  check (state <> 'uploading' or owner_id is not null)
);
alter table app.files enable row level security;
create index if not exists files_post on app.files (post_id) where post_id is not null;
create index if not exists files_board on app.files (board_id) where board_id is not null;
create index if not exists files_owner on app.files (owner_id, state, created_at);
-- 날마다 도는 정리가 오래된 안 붙은 파일을 찾을 때(B14)
create index if not exists files_loose on app.files (created_at) where state in ('uploading', 'temp');

-- 지금 보는 사람이 그 게시판에 글을 쓸 수 있나(화면의 can("post.create")와 같은 뜻 — 볼 수 있고 · 멤버부터 · 게시판의 "쓸 수 있는 사람")
create or replace function app.board_write_ok(p_board text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select b.t = 'board' and b.deleted_at is null and b.kind is distinct from 'world' and app.board_view_ok(b.view)
            and case b.write
                  when 'owner' then app.my_role() = 'owner'
                  when 'co' then app.my_role() in ('co', 'owner')
                  when 'member' then app.my_role() in ('member', 'co', 'owner')
                  else false
                end
       from app.boards b where b.id = p_board),
    false)
$$;

grant execute on function app.board_write_ok(text) to app_reader;
grant select on app.files to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files') then
    create policy read_files on app.files for select to app_reader
      using (
        (select app.home_ok())
        and (
          (state = 'post' and exists (select 1 from app.posts p where p.id = post_id))
          or (state in ('temp', 'draft') and owner_id = (select app.viewer_id()) and (select app.my_role()) in ('member', 'co', 'owner'))
          or state = 'decor'
          or (state = 'dday' and ((select app.my_role()) in ('member', 'co', 'owner') or coalesce((select h.guest_dday from app.home_public h limit 1), false)))
          or (state = 'face' and app.board_write_ok(board_id))
        )
      );
  end if;
end
$$;
