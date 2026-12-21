-- 0015 · 백업 기록 · 자동 백업(백엔드 B15)
--
-- 기준: 25 문서 6장 B15 / D5 8장(홈 백업 파일) · D8 5장(자동 백업 · 되돌리기) · X1-03(도장) · X1-09(자동 백업 정리) ·
--       CLAUDE.md 9장(업데이트 직전 자동 백업) / 정답지 K1 ~ K3 · S11 · S20 · I3-backup.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0014와 같음 — 권한을 하나도 주지 않아요).
--   backup_log = 주인 · "백업 · 휴지통 비우기"를 맡은 공동 작성자(D2 3-3 backup.log). 멤버 · 손님 쪽 0줄.
--   auto_backups = 같은 사람 — **언제 · 왜 · 크기만**. 자동 백업의 내용(저장소의 파일)은 어떤 문으로도 안 나가요(주인 포함 · D8 5장 · S11).
-- 백업 파일에는 둘 다 안 들어가요(D5 8-2 — 기록은 그 홈의 것).

-- ─────────────────────────────────────────────────────────────
-- ① 백업 기록 — 누가 언제 백업을 만들었나 · 가져왔나 · 되돌렸나(제어판 › 휴지통 · 백업 › [백업] 탭의 "백업 기록")
-- ─────────────────────────────────────────────────────────────
-- by_id = 한 사람(나가면 빈 칸 — 화면은 "나간 멤버") · what = 만들기 · 더하기 · 바꾸기 · 되돌리기
create table if not exists app.backup_log (
  id text primary key check (char_length(id) between 1 and 120),
  at timestamptz not null default now(),
  by_id text references app.members (id) on delete set null,
  what text not null check (what in ('make', 'import_merge', 'import_replace', 'restore'))
);
alter table app.backup_log enable row level security;
create index if not exists backup_log_at on app.backup_log (at desc);

-- ─────────────────────────────────────────────────────────────
-- ② 자동 백업의 목록 — 파일 자체는 사진 저장소의 비공개 통 `auto-backup/<번호>.json.gz`(서버만 읽고 써요)
-- ─────────────────────────────────────────────────────────────
-- kind = weekly(주마다 · 날마다 도는 일) · before_import(가져오기 · 되돌리기 직전) · before_update(업데이트 직전 — 빌드가 DB를 바꾸기 전)
-- sha = 자료의 지문(바뀐 것이 없으면 주마다 백업을 건너뛸 때 견줘요 — R12) · engine = 만든 엔진 버전(되돌릴 때 옛 모양을 알아보려고)
create table if not exists app.auto_backups (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,80}$'),
  kind text not null check (kind in ('weekly', 'before_import', 'before_update')),
  at timestamptz not null default now(),
  bytes bigint not null default 0 check (bytes >= 0),
  sha text not null default '' check (char_length(sha) <= 64),
  engine text not null default '' check (char_length(engine) <= 40)
);
alter table app.auto_backups enable row level security;
create index if not exists auto_backups_kind_at on app.auto_backups (kind, at desc);

grant select on app.backup_log, app.auto_backups to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'backup_log' and policyname = 'read_backup_log') then
    create policy read_backup_log on app.backup_log for select to app_reader
      using ((select app.home_ok()) and (select app.has_delegate('backup')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'auto_backups' and policyname = 'read_auto_backups') then
    create policy read_auto_backups on app.auto_backups for select to app_reader
      using ((select app.home_ok()) and (select app.has_delegate('backup')));
  end if;
end
$$;
