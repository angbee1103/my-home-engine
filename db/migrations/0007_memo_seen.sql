-- 0007 · 메모 타래의 "본 곳"(memo_seen) — 목록의 "새 N" · 타래의 "새" 딱지를 기기마다가 아니라 사람마다
--
-- 기준: 25 문서 3장 B7 조각 · 6장 B7 / 23 문서 6-2 "게시판" 줄(처음 값 = 승인한 때) / D10-B1 2-2 memo_seen 줄 /
--       정답지 Z21 · Z22(tests/access/sheet/Z.ts).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0006과 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙): **본인 줄만** — 주인도 남의 줄은 0줄(Z22).
--   손님 · 승인 대기 · 거절됨은 0줄(본 곳은 승인된 사람에게만 — 손님은 그 기기에만 둬요).
--   쓰기는 서버만(memo_seen 문 — 그 타래를 읽을 수 있을 때 · 앞으로만).
-- 줄이 없으면 "승인한 때"를 본 곳으로 봐요(서버가 읽을 때 채워요 — 표에는 적지 않아요).
-- 백업에는 안 들어가요(본인만 보는 표시 · D10-B1 2-2).

-- ─────────────────────────────────────────────────────────────
-- ① 본 곳 — 한 사람 · 한 타래에 한 줄. 사람이 나가거나 타래가 영구 삭제되면 같이 지워져요
-- ─────────────────────────────────────────────────────────────
create table if not exists app.memo_seen (
  member_id text not null references app.members (id) on delete cascade,
  post_id text not null references app.posts (id) on delete cascade,
  seen_at timestamptz not null,
  primary key (member_id, post_id)
);
alter table app.memo_seen enable row level security;
-- 타래를 영구 삭제할 때 같이 지울 줄을 빨리 찾는 색인
create index if not exists memo_seen_post on app.memo_seen (post_id);

-- ─────────────────────────────────────────────────────────────
-- ② 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant select on app.memo_seen to app_reader;

do $$
begin
  -- 본 곳: 본인 줄만 · 승인된 사람(세계 전용 멤버 · 멤버 · 공동 작성자 · 주인)만 — 주인도 남의 줄은 0줄
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'memo_seen' and policyname = 'read_memo_seen') then
    create policy read_memo_seen on app.memo_seen for select to app_reader
      using (
        (select app.home_ok())
        and member_id = (select app.viewer_id())
        and (select app.my_role()) in ('world_only', 'member', 'co', 'owner')
      );
  end if;
end
$$;
