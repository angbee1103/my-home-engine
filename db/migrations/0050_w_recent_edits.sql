-- 0050 · 세계형(V2) W9-① — 최근 고친 것
--
-- 기준: D6b 13장 "최근 고친 것"(누가 · 언제 · 어느 화면의 무엇을 저장했나 · 세계마다 RECENT_EDITS개) · D11-W9-1 · 정답지 P18.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 손댄 기록(w_gm_log)과는 다른 표예요: 그건 놀이 도중에 손댄 것, 이건 GM 화면(세계 설정 · 목록 · 장소 · 진입)에서 저장한 것.
--
-- 누가 볼 수 있나: 그 세계의 GM · 공동 GM만(참여자 · 구경꾼 · 홈 주인은 0줄).
-- 고친 **값은 적지 않아요**(칸 이름만) — 지운 글이나 숨긴 것이 여기에 남지 않게. 홈 백업에도 안 담아요.
-- 쓰기는 전부 서버가 해요.

create table if not exists app.w_recent_edits (
  id text primary key,
  world_id text not null references app.w_worlds (id) on delete cascade,
  -- 저장한 사람이 홈에서 나가면 이름만 사라지고 줄은 남아요
  member_id text references app.members (id) on delete set null,
  -- 어느 화면: set = 세계 설정(목록 · 장소 · 진입은 그 화면을 만드는 묶음이 더해요)
  k text not null check (k ~ '^[a-z][a-z0-9_]{0,23}$'),
  what jsonb not null default '[]'::jsonb,
  at timestamptz not null default now()
);
alter table app.w_recent_edits enable row level security;
create index if not exists w_recent_edits_world on app.w_recent_edits (world_id, at desc, id desc);
create index if not exists w_recent_edits_member on app.w_recent_edits (member_id) where member_id is not null;
grant select on app.w_recent_edits to app_reader;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_recent_edits' and policyname = 'read_w_recent_edits') then
    create policy read_w_recent_edits on app.w_recent_edits for select to app_reader
      using (world_id = any((select app.w_gm_worlds())::text[]));
  end if;
end
$$;
