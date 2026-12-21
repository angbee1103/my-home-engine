-- 0006 · 쓰던 글 · 고치던 내용(drafts) + 사진 표를 쓰던 글에 잇기 + 휴지통 목록을 찾는 색인
--
-- 기준: 25 문서 6장 B6 / D3 5-6 · 10장 / D4 3-4 / D7 E8 · E9 · J / X1-15 / D10-B5 6장의 B6 줄 / 코드의 형(lib/data/types.ts DraftRow).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0005와 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙): **본인 것만** — 주인도 남의 쓰던 글 · 고치던 내용은 0줄(D7 E8).
--   손님 쪽(손님 · 승인 대기 · 거절됨 · 세계 전용 멤버)은 0줄(쓰던 글은 글을 쓰는 사람만 — D2 4-2).
--   쓰기는 서버만(draft_save · draft_discard — 문이 can()으로 그 게시판 · 그 글을 다룰 수 있는지 봐요).
-- 백업에는 안 들어가요(D3 12장 4번 · D7 K3).

-- ─────────────────────────────────────────────────────────────
-- ① 쓰던 글 — 한 사람에 게시판마다 새 글 하나 + 고치는 글마다 하나(DRAFT_PER). 다시 저장하면 덮어써요
-- ─────────────────────────────────────────────────────────────
-- 사람이 나가면 · 게시판이나 글이 영구 삭제되면 같이 지워져요(on delete cascade — D8 6-1 · D10-B3 6장).
-- data = 화면이 보낸 쓰던 내용(문이 다듬은 모양 · 버전 칸 v — lib/data/types.ts DraftData). 쓰는 중이라 제목이 비어도 돼요.
create table if not exists app.drafts (
  id text primary key check (char_length(id) between 1 and 120),
  owner_id text not null references app.members (id) on delete cascade,
  board_id text not null references app.boards (id) on delete cascade,
  -- 고치던 내용이면 그 글(새 글의 쓰던 글이면 비움)
  post_id text references app.posts (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  saved_at timestamptz not null default now()
);
alter table app.drafts enable row level security;
-- 한 자리(사람 · 게시판 · 글)에 한 줄 — 둘이 동시에 저장해도 줄이 둘이 되지 않게
create unique index if not exists drafts_spot on app.drafts (owner_id, board_id, coalesce(post_id, ''));
create index if not exists drafts_post on app.drafts (post_id) where post_id is not null;
create index if not exists drafts_board on app.drafts (board_id);

-- ─────────────────────────────────────────────────────────────
-- ② 사진 표의 "쓰던 글" 칸을 쓰던 글 표에 이어요(0005에서 칸만 만들어 둠 — D10-B5 6장)
-- ─────────────────────────────────────────────────────────────
-- 쓰던 글이 지워지면(버리기 · 올리기 · 글 · 게시판 영구 삭제 · 사람이 나감) 그 쓰던 글에만 든 사진 줄도 같이 지워져요.
-- 저장소의 파일은 지우는 문이 저장이 끝난 뒤에 지우고, 놓친 것은 날마다 도는 "떠도는 파일" 정리(B14)가 찾아요.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'files_draft_fk' and conrelid = 'app.files'::regclass) then
    alter table app.files add constraint files_draft_fk foreign key (draft_id) references app.drafts (id) on delete cascade;
  end if;
end
$$;
create index if not exists files_draft on app.files (draft_id) where draft_id is not null;

-- ─────────────────────────────────────────────────────────────
-- ③ 휴지통 목록 · 날마다 도는 정리가 "지운 것"만 찾는 색인(지운 줄은 적어서 작아요)
-- ─────────────────────────────────────────────────────────────
create index if not exists posts_trash on app.posts (deleted_at) where deleted_at is not null;
create index if not exists comments_trash on app.comments (deleted_at) where deleted_at is not null;
create index if not exists memo_entries_trash on app.memo_entries (deleted_at) where deleted_at is not null;
create index if not exists boards_trash on app.boards (deleted_at) where deleted_at is not null;
-- 답글 찾기(댓글을 지우면 달린 답글도 같이 — D4 4-1)
create index if not exists comments_parent on app.comments (parent_id) where parent_id is not null;

-- ─────────────────────────────────────────────────────────────
-- ④ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant select on app.drafts to app_reader;

do $$
begin
  -- 쓰던 글: 본인 것만 · 글을 쓰는 사람(멤버부터)만 — 주인도 남의 것은 0줄
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'drafts' and policyname = 'read_drafts') then
    create policy read_drafts on app.drafts for select to app_reader
      using (
        (select app.home_ok())
        and owner_id = (select app.viewer_id())
        and (select app.my_role()) in ('member', 'co', 'owner')
      );
  end if;
end
$$;
