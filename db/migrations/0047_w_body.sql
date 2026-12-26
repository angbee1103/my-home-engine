-- 0047 · 세계형(V2) W8-②-나 — 변이 · 광기 · 수치 도달 문구
--
-- 기준: 기획서 11장 · D11-W8-2 1-3 · 1-4 · 2장 · 정답지 Y10 · Y171 ~ Y174 · R50 ~ R52.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 새 표가 없어요: 광기 표 · 수치 도달 문구는 세계의 목록(w_list_items의 madness · threshold), 끝에 닿으면 · 뽑는 때는 세계 설정(rules)의 칸, 변이 전투의 신청과 전투는 그 방에서 도는 흐름(w_runs.data.wait) 안에 있어요.
-- 변이했다는 것 자체는 w_characters.body = 'mutated'(0022부터 있던 값)예요.
--
-- 누가 볼 수 있나(그대로예요 — 새로 열리는 것 없음):
--   w_char_state = 서버만(읽기 규칙 없음). 변이 이름 · 남은 유예 · 나온 광기 증상은 플레이 화면의 문이 세계 안을 읽는 사람 모두에게 골라 줘요.
--   이미 닿은 수치(met) · 마지막으로 본 막대(bars_at)는 어디로도 안 나가요.

-- ── ① 변이 ── { "bar": 어느 상태로 · "from": 변이한 때 · "until": 유예가 끝나는 때 }(없으면 null). 때는 **세계의 흐르는 시계**(밀리초 · 쉬는 중이면 멈춤)
alter table app.w_char_state add column if not exists mut jsonb;
-- ── ② 광기 증상 ── [{ "mad": 목록 번호, "left": 남은 턴, "from": 나타난 때, "until": 끝나는 때, "at": 차례 }]
alter table app.w_char_state add column if not exists mads jsonb not null default '[]'::jsonb;
-- ── ③ 이미 닿은 수치 ── 수치 도달 문구의 목록 번호들(캐릭터마다 처음 한 번)
alter table app.w_char_state add column if not exists met jsonb not null default '[]'::jsonb;
-- ── ④ 마지막으로 선을 본 때의 막대 ── 지금 막대와 같으면 null. 방을 모르는 곳(1분 예약 · 세계를 열 때)에서 바뀐 것을 그 방에서 이어서 보려고
alter table app.w_char_state add column if not exists bars_at jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_mut_ok') then
    alter table app.w_char_state add constraint w_char_state_mut_ok check (mut is null or (jsonb_typeof(mut) = 'object' and pg_column_size(mut) <= 512));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_mads_ok') then
    alter table app.w_char_state add constraint w_char_state_mads_ok check (jsonb_typeof(mads) = 'array' and pg_column_size(mads) <= 16384);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_met_ok') then
    alter table app.w_char_state add constraint w_char_state_met_ok check (jsonb_typeof(met) = 'array' and pg_column_size(met) <= 131072);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'w_char_state_bars_at_ok') then
    alter table app.w_char_state add constraint w_char_state_bars_at_ok check (bars_at is null or (jsonb_typeof(bars_at) = 'object' and pg_column_size(bars_at) <= 256));
  end if;
end
$$;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")

-- ── ⑤ 보여도 되는 캐릭터 규칙 ── 0026의 함수와 같고, 상태마다 "끝에 닿으면"(end · mut · grace · mutE)만 더 떼요 — 변이 이름과 효과는 변이하기 전까지 GM 쪽만 알아요(Y174 · 특성의 효과를 떼는 것과 같게)
create or replace function app.w_char_rules(p_world text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
           'stats', x.rules -> 'stats',
           'traits', case when jsonb_typeof(x.rules -> 'traits') = 'array'
                          then (select coalesce(jsonb_agg(t.v - 'e' - 'u' - 'v' order by t.i), '[]'::jsonb) from jsonb_array_elements(x.rules -> 'traits') with ordinality t (v, i)) end,
           'total', x.rules -> 'total', 'trMode', x.rules -> 'trMode', 'trN', x.rules -> 'trN', 'skill', x.rules -> 'skill', 'pf', x.rules -> 'pf',
           'bars', case when jsonb_typeof(x.rules -> 'bars') = 'object'
                        then (select jsonb_object_agg(b.k, case when jsonb_typeof(b.v) = 'object' then b.v - 'end' - 'mut' - 'grace' - 'mutE' else b.v end) from jsonb_each(x.rules -> 'bars') b (k, v)) end,
           'bag', x.rules -> 'bag', 'eq', x.rules -> 'eq'))
    from app.w_world_private x
   where x.world_id = p_world and p_world = any((select app.w_visible_worlds())::text[])
$$;
revoke all on function app.w_char_rules(text) from public;
grant execute on function app.w_char_rules(text) to app_reader;
