-- 0048 · 세계형(V2) W8-③-가 — 페어
--
-- 기준: 기획서 2장 · D11 5장 · D11-W8-3 1-1 · 3장 · 5장 · 정답지 Y175 ~ Y177 · R53.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 페어 설정(한 사람의 페어 수 · 협동 스킬 조건)은 세계 설정(rules.pair), 협동 스킬을 쓴 횟수는 횟수 기록(w_counters)에 — 표는 이 하나뿐이에요.
--
-- 누가 볼 수 있나:
--   맺은 페어(at이 있음)      = 세계 안을 읽는 사람 모두(유대와 같게)
--   기다리는 신청(at이 없음)  = 그 두 캐릭터의 주인만(GM 쪽도 · 홈 주인도 0줄 — Y177)
-- 쓰기는 전부 서버가 해요.

create table if not exists app.w_pairs (
  world_id text not null references app.w_worlds (id) on delete cascade,
  a text not null references app.w_characters (id) on delete cascade,
  b text not null references app.w_characters (id) on delete cascade,
  from_char text not null,
  at timestamptz,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b),
  check (from_char = a or from_char = b)
);
alter table app.w_pairs enable row level security;
create index if not exists w_pairs_world on app.w_pairs (world_id);
create index if not exists w_pairs_b on app.w_pairs (b);
grant select on app.w_pairs to app_reader;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_pairs' and policyname = 'read_w_pairs') then
    create policy read_w_pairs on app.w_pairs for select to app_reader
      using (world_id = any((select app.w_inside_worlds())::text[])
             and (at is not null or exists (select 1 from app.w_characters c where c.id in (a, b) and c.owner_id = (select app.viewer_id()))));
  end if;
end
$$;
