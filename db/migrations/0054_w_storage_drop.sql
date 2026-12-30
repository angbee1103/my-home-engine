-- 0054 · 세계형(V2) W9-②-다 확인 고침 — 공동 창고의 기록에 "버림"
--
-- 기준: 2026-12-30 확인("창고 자체에서 바로 버릴 수 있도록") · D11-W9-2 17장 · 정답지 Y197 · R59.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
--
-- 기록의 종류(put 넣기 · take 꺼내기 · pay 거점 비용)에 drop 버리기를 더해요. 받는 값만 넓혀요 — 있던 줄은 그대로고, 누가 볼 수 있나도 그대로예요(문으로만 — 0039).

do $$
begin
  alter table app.w_storage_log drop constraint if exists w_storage_log_kind_check;
  alter table app.w_storage_log add constraint w_storage_log_kind_check check (kind in ('put', 'take', 'pay', 'drop'));
end
$$;
