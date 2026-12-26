-- 0046 · 세계형(V2) W8-②-가 — 추적자: 따라붙음 · 쉬는 굴림 · 잠깐 멈추기
--
-- 기준: D11 10장 · 11장 · D11-W8-2 1-2 · 5장 · 정답지 Y13 · Y168 · Y169 · R24 · R49.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 새 표가 없어요: 도주 판정 · 추적자와의 전투는 그 방에서 도는 흐름(w_runs.data.wait) 안에 있고, 끝나면 사라져요. 추적자 · 드롭은 세계의 목록(w_list_items) 안에 있어요.
--
-- 누가 볼 수 있나(그대로예요 — 새로 열리는 것 없음):
--   w_room_marks · w_world_state = 서버만(읽기 규칙 없음 · 0029). 새 칸도 같아요 — 따라붙었는지 · 멈췄는지는 참여자가 DB를 읽어도 안 보여요(Y13). GM 쪽에게는 문이 골라 줘요.

-- ── ① 방마다 ── hunt = 따라붙은 추적자와 남은 수 { "id": 추적자 번호, "n": 남은 수, "u": "turn" | "move" }(없으면 null) · hunt_rest = 쉬는 굴림이 몇 번 남았나
alter table app.w_room_marks add column if not exists hunt jsonb;
alter table app.w_room_marks add column if not exists hunt_rest smallint not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_room_marks_hunt_ok') then
    alter table app.w_room_marks add constraint w_room_marks_hunt_ok check (hunt is null or (jsonb_typeof(hunt) = 'object' and pg_column_size(hunt) <= 512));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'w_room_marks_rest_ok') then
    alter table app.w_room_marks add constraint w_room_marks_rest_ok check (hunt_rest between 0 and 20);
  end if;
end $$;

-- ── ② 세계에 하나 ── GM의 〈추적자 잠깐 멈추기〉
alter table app.w_world_state add column if not exists hunt_off boolean not null default false;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")
