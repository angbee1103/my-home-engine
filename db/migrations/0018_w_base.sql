-- 0018 · 세계형(V2)의 첫 변경 — 파일 표 넓히기 + 요청 번호표
--
-- 기준: 28 문서 5장 · 6-3 / D11 4장 4번 · 5장 · 6장 / D11-W0-3 / D6a 12장(공통 원칙 2 "같은 버튼을 두 번 눌러도 한 번만").
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 코어(홈) 표를 건드리는 곳은 **파일 표 하나**예요. "있는 칸 · 줄 · 읽기 규칙의 뜻을 바꾸지 않아요"(D11 4장):
--   ① 상태 칸이 받는 값을 넓혀요(V1의 일곱 값은 그대로 · 세계 값 다섯을 더함)
--   ② 칸 둘을 더해요(world_id · w_ref — V1 줄은 둘 다 비어 있어요)
--   옛 읽기 규칙(read_files)은 손대지 않아요. 새 값은 그 규칙의 어느 갈래에도 안 걸려서, 세계 쪽 읽기 규칙이 생기기 전까지는
--   "그 사람으로 내려가서" 읽어도 0줄이에요(세계 몫을 여는 규칙은 세계 표가 생기는 W1-①에서 **하나 더** 붙여요).
--
-- 누가 볼 수 있나:
--   파일 표의 세계 줄(w_*) = 지금은 아무도(서버만) · 바깥 열쇠로는 늘 0.
--   요청 번호표(w_requests) = 아무도(주인 포함 — 서버만 견줘요). 읽기 규칙도, 안쪽 읽기 역할의 권한도 없어요.

-- ── ① 파일 표: 상태 칸의 허용 값 넓히기 ──
-- 0005가 만든 검사(이름은 DB가 붙였어요 — 그래서 이름이 아니라 "상태 값을 보는 검사"를 찾아요)를 넓은 것으로 바꿔요.
-- 같은 거래 안에서 바꾸니 검사가 없는 틈은 없어요(변경 하나 = 거래 하나 — db/runner.mjs).
do $$
declare
  c record;
  wide constant text := 'w_world';
begin
  for c in
    select con.conname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    where con.conrelid = 'app.files'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%uploading%'
      and pg_get_constraintdef(con.oid) like '%state%'
      and pg_get_constraintdef(con.oid) not like '%<>%'
  loop
    if c.def not like '%' || wide || '%' then
      execute format('alter table app.files drop constraint %I', c.conname);
    end if;
  end loop;
  if not exists (
    select 1 from pg_constraint con
    where con.conrelid = 'app.files'::regclass and con.contype = 'c' and con.conname = 'files_state_check'
  ) then
    alter table app.files add constraint files_state_check check (
      state in (
        'uploading', 'temp', 'draft', 'post', 'decor', 'face', 'dday',
        -- 세계형(D11 4장 4번): 세계의 겉(대표 그림 · 소개 그림 · 시스템 계정 그림) / 디자인(배경 · 지도 그림 · 올린 글꼴)
        -- / 캐릭터(사진 · 스킬 그림) / 메시지(사진 · 영상) / 재료(장소 배경 · 지역 지도 · 목록 항목의 그림)
        'w_world', 'w_design', 'w_char', 'w_msg', 'w_mat'
      )
    );
  end if;
end
$$;

-- ── ② 파일 표: 세계 칸 둘 ──
-- world_id = 어느 세계의 파일인가 · w_ref = 붙은 곳의 번호(캐릭터 · 메시지 · 장소 · 목록 항목 …).
-- 세계 표를 가리키는 잠금 줄(FK)은 걸지 않아요 — 코어 표가 세계 표에 기대면 세계형을 떼어 낼 수 없게 돼요.
-- 정리는 세계 쪽 지우기와 "떠도는 파일 정리"가 해요(D11 4장 4번).
alter table app.files add column if not exists world_id text check (world_id is null or char_length(world_id) between 1 and 120);
alter table app.files add column if not exists w_ref text check (w_ref is null or char_length(w_ref) between 1 and 120);

do $$
begin
  -- 세계 값의 줄은 어느 세계 것인지 꼭 적어요 · V1 값의 줄에는 세계 칸을 적지 않아요(두 쪽이 섞이지 않게)
  if not exists (select 1 from pg_constraint where conrelid = 'app.files'::regclass and conname = 'files_world_side') then
    alter table app.files add constraint files_world_side check ((state like 'w\_%') = (world_id is not null));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'app.files'::regclass and conname = 'files_w_ref_side') then
    alter table app.files add constraint files_w_ref_side check (w_ref is null or world_id is not null);
  end if;
end
$$;
create index if not exists files_world on app.files (world_id, state) where world_id is not null;

-- ── ③ 요청 번호표 ──
-- 브라우저가 누를 때마다 번호표(무작위 글자)를 하나 만들어 같이 보내요. 끊겨서 다시 보내도, 두 번 눌려도 **한 번만** 적용돼요:
-- 서버가 일을 하기 전에 (사람, 번호표) 줄을 넣어 보고, 이미 있으면 그때의 답을 그대로 돌려줘요(lib/world/server/once.ts).
-- 사람이 나가면 같이 지워져요. 오래된 줄은 날마다 도는 일이 지워요(REQ_KEEP — 세계 문이 처음 생기는 W2-①에서 그 걸음에 이어요).
create table if not exists app.w_requests (
  member_id text not null references app.members (id) on delete cascade,
  -- 브라우저가 만든 번호표(글자 수 · 모양만 봐요 — 내용은 뜻이 없어요)
  key text not null check (key ~ '^[A-Za-z0-9_-]{16,64}$'),
  -- 어느 문에서 썼나(같은 번호표를 다른 문에 들고 오면 거절)
  door text not null check (char_length(door) between 1 and 60),
  -- 처음 됐을 때의 답(작게 — 다시 보낸 요청에 같은 답을 돌려주려고). 아직 일하는 중이면 비어 있어요
  result jsonb check (result is null or pg_column_size(result) <= 8192),
  created_at timestamptz not null default now(),
  primary key (member_id, key)
);
alter table app.w_requests enable row level security;
create index if not exists w_requests_old on app.w_requests (created_at);
