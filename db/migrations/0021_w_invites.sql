-- 0021 · 세계형(V2) W1-② — 세계 초대 링크 · 링크로 온 신청
--
-- 기준: D6a 4-4 · 9-4 · 10-3 · 12장 · 15장 ③ / D8 19장 X1-20 · X1-21 · X1-81 / D11 5장 / D11-W1-2.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
-- 코어(홈) 표는 하나도 안 건드려요.
--
-- 누가 볼 수 있나:
--   w_invites       = 그 세계의 GM · 공동 GM(링크를 다시 복사할 수 있게 읽을 수 있는 모양으로 — 홈 초대 코드와 같은 까닭)
--   w_invite_claims = 아무도(서버만). 가입을 승인하는 사람에게는 아래 함수가 "어느 세계 · 누가 만든 링크"만 알려 줘요
-- 쓰기는 전부 서버가 해요.

-- ── ① 세계 초대 링크 ── 지우면 줄을 바로 지워요(홈 초대 코드와 같음). 이미 이 링크로 온 사람은 그대로예요
create table if not exists app.w_invites (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  -- 주소의 # 뒤에 붙는 값(무작위 24바이트 — 짐작할 수 없게). 서버 주소 기록 · 방문 기록에는 안 남아요(X1-81)
  token text not null check (token ~ '^[A-Za-z0-9_-]{32}$'),
  made_by text references app.members (id) on delete set null,
  made_at timestamptz not null default now(),
  -- 비어 있음 = 끝나는 날 없음
  expires_at timestamptz,
  -- 비어 있음 = 제한 없음. 남은 1에 둘이 와도 한 사람만(D7 R2)
  uses_left integer check (uses_left is null or uses_left >= 0)
);
alter table app.w_invites enable row level security;
create unique index if not exists w_invites_token on app.w_invites (token);
create index if not exists w_invites_world on app.w_invites (world_id);
create index if not exists w_invites_maker on app.w_invites (made_by) where made_by is not null;

-- ── ② 링크로 온 신청 ── 승인되면 "초대받음" 줄이 되고 지워져요 · 거절 · 신청 취소면 쓴 횟수를 돌려주고 지워요.
-- 사람 × 세계에 하나 — 같은 사람이 같은 세계의 링크를 또 눌러도 횟수는 한 번만(D7 R23)
create table if not exists app.w_invite_claims (
  member_id text not null references app.members (id) on delete cascade,
  world_id text not null references app.w_worlds (id) on delete cascade,
  invite_id text references app.w_invites (id) on delete set null,
  -- 링크를 만든 사람(링크가 지워져도 승인 카드에 보이게)
  made_by text references app.members (id) on delete set null,
  at timestamptz not null default now(),
  primary key (member_id, world_id)
);
alter table app.w_invite_claims enable row level security;
create index if not exists w_invite_claims_world on app.w_invite_claims (world_id);
create index if not exists w_invite_claims_invite on app.w_invite_claims (invite_id) where invite_id is not null;

-- ── ③ 가입 승인 카드의 한 줄 ── 승인하는 사람(주인 · "가입 승인"을 맡은 공동 작성자)에게만.
-- 세계형을 끈 동안 · 준비 중 · 지운 세계는 이름을 비워요(링크로 왔다는 것만 — X1-20)
create or replace function app.w_claim_notes()
returns table (member_id text, world text, maker text)
language sql stable security definer
set search_path = ''
as $$
  select c.member_id,
         case when app.w_on() and w.deleted_at is null and b.deleted_at is null and w.status <> 'prep' then w.name end,
         case when app.w_on() then m.nickname end
    from app.w_invite_claims c
    join app.members p on p.id = c.member_id and p.role = 'pending'
    join app.w_worlds w on w.id = c.world_id
    join app.boards b on b.id = w.board_id
    left join app.members m on m.id = c.made_by
   where app.has_delegate('approve')
   order by c.at, c.world_id
$$;
grant execute on function app.w_claim_notes() to app_reader;

-- ── ④ 읽기 규칙 ──
grant select on app.w_invites to app_reader;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_invites' and policyname = 'read_w_invites') then
    create policy read_w_invites on app.w_invites for select to app_reader
      using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
end
$$;
