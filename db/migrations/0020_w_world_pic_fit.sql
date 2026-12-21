-- 0020 · 세계형(V2) W1-① 고침 — 세계 그림의 맞춤(어디를 얼마나 크게 보일지)
--
-- 누가 보나: 그림과 같아요 — 그 세계를 볼 수 있는 사람(0019의 읽기 규칙 그대로 · 새 규칙 없음). 고치기는 GM · 공동 GM(w_save).
-- 덧붙이기만: 칸 둘을 더해요. 빈 묶음 {} = 한가운데 · 꽉 채움(지금까지의 모습 그대로).
--   pic_fit   = { "card": { zoom, x, y }, "hero": { zoom, x, y } }   목록 카드 · 소개 칸 맨 위
--   intro_fit = { "shape": "orig" | "wide" | "std" | "sq", "crop": { zoom, x, y } }   소개 그림의 모양과 맞춤
alter table app.w_worlds add column if not exists pic_fit jsonb not null default '{}'::jsonb;
alter table app.w_worlds add column if not exists intro_fit jsonb not null default '{}'::jsonb;
