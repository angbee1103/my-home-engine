-- 0045 · 세계형(V2) W8-①-나 — 상태이상
--
-- 기준: 기획서 11장 · 시안 11-3 `KD.ai` · D11-W8-1b 4장 · 7장 · 정답지 Y161 · Y162 · R48.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 상태이상의 종류는 목록 표의 `ailment` 줄이에요. 부활 · 저절로 회복 · 펫 참여는 세계 설정(rules)의 칸이고, 전투 안에서 적에게 건 것 · 전투당 1회 스킬을 썼나는 도는 흐름(w_runs.data.wait) 안에 있어요.
--
-- 누가 볼 수 있나:
--   w_char_ails = 아무도 직접 못 읽어요(서버만). 이름 · 겹 · 남은 길이는 플레이 화면의 문이 세계 안을 읽는 사람 모두에게(상태 칸은 모두가 보는 겉) ·
--                 푸는 아이템의 이름은 그 캐릭터의 주인 · GM 쪽에게, 그것도 지금 가진 것만(Y162)
-- 쓰기는 전부 서버가 해요.

-- ── ① 걸린 상태이상 ── 캐릭터 × 상태이상마다 한 줄. n = 겹 · left_n = 남은 턴 · until_at = 끝나는 때 · tick_at = 효과를 어디까지 셈했나 · auto_at = 저절로 풀릴지를 어디까지 굴렸나
--    때 셋은 **세계의 흐르는 시계**예요(쉬는 중이면 멈춰요 — 펫의 hung_at과 같게)
create table if not exists app.w_char_ails (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  ail_id text not null references app.w_list_items (id) on delete cascade,
  n integer not null default 1 check (n between 1 and 20),
  left_n integer check (left_n between 1 and 9999),
  until_at timestamptz,
  tick_at timestamptz not null,
  auto_at timestamptz not null,
  ord integer not null default 1,
  primary key (character_id, ail_id),
  check (left_n is null or until_at is null)
);
alter table app.w_char_ails enable row level security;
create index if not exists w_char_ails_world on app.w_char_ails (world_id);
create index if not exists w_char_ails_ail on app.w_char_ails (ail_id);
-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")

-- ── ② 아직 대화방에 못 적은 줄 ── 안 들어와 있는 동안 난 효과(생존 게이지의 gauge_say와 같은 자리 · 다음에 그 방에서 한 줄로)
alter table app.w_char_state add column if not exists ail_say text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_ail_say_ok') then
    alter table app.w_char_state add constraint w_char_state_ail_say_ok check (char_length(ail_say) <= 1000);
  end if;
end
$$;
