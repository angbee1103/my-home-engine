-- 0052 · 세계형(V2) W9-②-나 고침 — MPC 창의 대사에 붙은 표정 그림을 읽는 규칙
--
-- 기준: D11-W9-2 15장(확정 2026-12-30) · 정답지 Y194. 새 표 · 새 규칙은 없어요(0051의 함수 하나를 넓힌 것뿐).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 덧붙이기만 해요.
--
-- 0051까지 MPC의 표정 그림은 대화 줄에 실린 것만 볼 수 있었어요. 이제 MPC 창의 대사(평소 · 단계 · 사고판 뒤 · 선물한 뒤)에도 표정이 붙어서,
-- **만난 MPC의 · 대사에 쓰인 표정**까지 열어요. 안 만난 MPC의 것 · 어느 대사에도 안 쓴 표정은 그대로 0줄이에요.
-- (어떤 때의 표정인지는 문이 그 순간의 한 줄만 줘서 알 수 없어요 — 정답지 Y90)
create or replace function app.w_pic_shown(p_file text, p_ref text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
           select 1 from app.w_messages m
            where m.kind in ('battle', 'hunt', 'ending', 'acct') and m.card is not null and app.w_card_pics(m.card) @> array[p_file]
              and m.deleted_at is null and m.room_id = any((select app.w_readable_rooms())::text[])
              and (m.scope = 'room' or (m.scope = 'chars' and exists (select 1 from app.w_message_targets t where t.message_id = m.id and t.character_id = any((select app.w_my_chars())::text[])))))
      or exists (
           select 1 from app.w_list_items l
            where l.id = p_ref and l.kind = 'mpc'
              and (l.data ->> 'pic' = p_file
                   or (l.data ->> 'pm' = 'many' and exists (
                         select 1 from jsonb_array_elements(case when jsonb_typeof(l.data -> 'faces') = 'array' then l.data -> 'faces' else '[]'::jsonb end) f (v)
                          where f.v ->> 'p' = p_file
                            and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(l.data -> 'lines') = 'array' then l.data -> 'lines' else '[]'::jsonb end) n (v) where n.v ->> 'face' = f.v ->> 'n'))))
              and exists (select 1 from app.w_messages m where m.kind = 'mpc' and m.card ->> 'mpc' = p_ref and m.deleted_at is null and m.scope = 'room' and m.room_id = any((select app.w_readable_rooms())::text[])))
$$;
revoke all on function app.w_pic_shown(text, text) from public;
grant execute on function app.w_pic_shown(text, text) to app_reader;
