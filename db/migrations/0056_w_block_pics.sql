-- 0056 · 세계형(V2) W9-④ — [글] · [엔딩] 블록이 덧붙인 그림 · 영상을 참여자가 읽는 규칙
--
-- 기준: D11-W9-4 6장 · 정답지 Y206. 새 표 · 새 규칙은 없어요(0051의 함수 하나를 넓힌 것뿐 — 색인도 그대로 이 함수를 써요).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 덧붙이기만 해요.
--
-- 블록의 그림 · 영상은 파일 상태 w_mat · w_ref = 'blocks'예요(그 세계의 진입들이 같이 써요 — 복사 · 옮기기에도 따라가게).
-- 지금까지처럼 GM 쪽(0019)은 볼 수 있고, 참여자는 **대화에 실제로 나온 뒤에** 그 줄을 읽을 수 있는 사람만(0052 `w_pic_shown` ①).
-- 카드의 새 열쇠: shot = 덧붙인 그림 · clip.file = 덧붙인 영상. 전에 있던 줄에는 없어서 색인을 다시 만들 일이 없어요.
create or replace function app.w_card_pics(p_card jsonb) returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select array_remove(
           array[
             case when jsonb_typeof(p_card -> 'pic') = 'string' then p_card ->> 'pic' end,
             case when jsonb_typeof(p_card -> 'shot') = 'string' then p_card ->> 'shot' end,
             case when jsonb_typeof(p_card -> 'clip' -> 'file') = 'string' then p_card -> 'clip' ->> 'file' end
           ]
           || coalesce((select array_agg(f.v ->> 'pic') from jsonb_array_elements(case when jsonb_typeof(p_card -> 'foes') = 'array' then p_card -> 'foes' else '[]'::jsonb end) f (v) where jsonb_typeof(f.v) = 'object'), '{}'::text[]),
           null)
$$;
revoke all on function app.w_card_pics(jsonb) from public;
