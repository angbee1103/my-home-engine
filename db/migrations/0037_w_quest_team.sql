-- 0037 · 세계형(V2) W6-② 확인 고침 — 같이 하는 퀘스트
--
-- 기준: D11-W6-2 11장(2026-12-22 — 초대로 묶인 사람끼리 완수 조건 · 건넬 물건을 합쳐 세고, 한 명이 완료하면 모두 보상).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
--
-- team = 같이 하는 사람들의 표시(같은 세계 · 같은 퀘스트에서 진행 중(st = 'got')이고 team이 같으면 한 팀) · 혼자면 빈 글.
--   초대를 보낼 때 보낸 사람에게 생기고(초대에도 같이 적혀요) 수락하면 받은 사람도 같은 표시가 돼요. [퀘스트 · 주기] 블록이 한 번에 여러 명에게 주면 그 사람들이 한 팀.
--   완료 · 포기하면 빈 글로. 있던 줄은 모두 혼자(빈 글)예요.
-- 누가 볼 수 있나: 0036 그대로(아무도 직접 못 읽어요 — 서버만). 표시 자체는 화면에 안 나가요(같이 하는 사람의 이름만 그 팀에게).

alter table app.w_quests add column if not exists team text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'w_quests_team_len' and conrelid = 'app.w_quests'::regclass) then
    alter table app.w_quests add constraint w_quests_team_len check (char_length(team) <= 64);
  end if;
end $$;
create index if not exists w_quests_team on app.w_quests (world_id, team) where team <> '';
