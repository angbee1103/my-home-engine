-- 0053 · 세계형(V2) W9-②-다 — 가져오기 되돌리기 묶음
--
-- 기준: D6b 13장 "가져오기 되돌리기 묶음" · D1 `IMPORT_UNDO`(30분) · D11-W9-2 3-4 · 정답지 P18 꼬리 · Y196.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
--
-- 표 붙여넣기로 방금 넣은 것(새로 생긴 항목의 번호 · 덮어쓴 항목의 옛 값)을 **세계 × 사람마다 하나** 들고 있어요. 다른 것을 넣으면 먼저 것은 사라져요.
-- 누가 볼 수 있나: **그것을 넣은 GM · 공동 GM 본인만**(다른 공동 GM · 참여자 · 구경꾼 · 홈 주인은 0줄). GM 쪽이 아니게 되면 바로 못 읽고, 줄도 지워요.
-- 옛 값이 들어 있어서 홈 백업에 안 담고, 백업으로 되돌리면 비워요. 끝난 것은 날마다 도는 일이 지워요.
-- 쓰기는 전부 서버가 해요.

create table if not exists app.w_import_undo (
  world_id text not null references app.w_worlds (id) on delete cascade,
  member_id text not null references app.members (id) on delete cascade,
  -- 무엇을 넣은 것인가: list = 목록 관리의 표 붙여넣기(세계관 파일 "더하기"는 W10-③이 더해요)
  k text not null check (k ~ '^[a-z][a-z0-9_]{0,23}$'),
  data jsonb not null,
  until_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (world_id, member_id)
);
alter table app.w_import_undo enable row level security;
create index if not exists w_import_undo_member on app.w_import_undo (member_id);
create index if not exists w_import_undo_until on app.w_import_undo (until_at);
grant select on app.w_import_undo to app_reader;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_import_undo' and policyname = 'read_w_import_undo') then
    create policy read_w_import_undo on app.w_import_undo for select to app_reader
      using (member_id = (select app.viewer_id()) and world_id = any((select app.w_gm_worlds())::text[]));
  end if;
end
$$;
