-- 0051 · 세계형(V2) W9-②-나 — 목록의 그림을 참여자가 읽는 규칙
--
-- 기준: D11-W9-2 14장 · D6a 3장(그림은 "보인 만큼만") · 정답지 Y194. 새 표는 없어요(함수 · 색인 · 읽기 규칙만).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 덧붙이기만 해요.
--
-- 지금까지 목록의 그림(파일 상태 w_mat · w_ref = 목록 항목의 번호)은 GM 쪽(0019)과 내가 가진 아이템(0026)만 볼 수 있었어요.
-- 이제 적 · 추적자 · MPC · 엔딩 · 펫 · 키울 것 · 시설의 그림이 생겨서, **그 사람에게 실제로 보인 것만** 더해요:
--   ① 카드에 실린 그림(전투의 적 · 추적자 · 엔딩 · MPC의 말) = 그 줄을 읽을 수 있는 사람. 지운 줄은 안 돼요.
--   ② MPC의 기본 그림 = 그 MPC의 창을 여는 카드가 든 방을 읽을 수 있는 사람(표정 그림은 ①로만).
--   ③ 펫 = 내 캐릭터와 함께하는 것(기본 그림 + 자란 단계까지). ④ 키울 것 = 내 캐릭터가 심어 둔 것.
--   ⑤ 시설 = 내 캐릭터가 있는 베이스캠프에 지을 수 있는, 숨기지 않은 것.
-- 안 만난 적 · 추적자 · MPC, 안 본 엔딩, 없는 펫의 그림은 주소를 달라고 해도 0줄이에요.

-- ── ① 카드에 실린 그림들 ── 카드의 pic · 적마다의 foes[].pic
create or replace function app.w_card_pics(p_card jsonb) returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select array_remove(
           array[case when jsonb_typeof(p_card -> 'pic') = 'string' then p_card ->> 'pic' end]
           || coalesce((select array_agg(f.v ->> 'pic') from jsonb_array_elements(case when jsonb_typeof(p_card -> 'foes') = 'array' then p_card -> 'foes' else '[]'::jsonb end) f (v) where jsonb_typeof(f.v) = 'object'), '{}'::text[]),
           null)
$$;
-- 그림이 있을 수 있는 종류의 카드만 색인에 들어가요(보통 글 · 주사위는 비용 0)
create index if not exists w_messages_pics on app.w_messages using gin (app.w_card_pics(card)) where kind in ('battle', 'hunt', 'ending', 'acct') and card is not null;
create index if not exists w_messages_mpc on app.w_messages ((card ->> 'mpc')) where kind = 'mpc';

-- 이 그림이 내가 읽을 수 있는 줄에 실렸나 · 이 MPC의 창을 연 줄이 있나 — 줄마다의 읽기 규칙(0023)과 같은 차례로 봐요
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
            where l.id = p_ref and l.kind = 'mpc' and l.data ->> 'pic' = p_file
              and exists (select 1 from app.w_messages m where m.kind = 'mpc' and m.card ->> 'mpc' = p_ref and m.deleted_at is null and m.scope = 'room' and m.room_id = any((select app.w_readable_rooms())::text[])))
$$;

-- ── ②③④⑤ 내 캐릭터의 것 ── 펫 · 심은 것 · 있는 베이스캠프의 시설
create or replace function app.w_seen_pics() returns text[]
language sql stable security definer
set search_path = ''
as $$
  with mine as (select x.id from unnest((select app.w_my_chars())::text[]) x (id)),
  pets as (
    select l.data, p.grow from app.w_pets p join mine on mine.id = p.character_id join app.w_list_items l on l.id = p.pet_id
  ),
  farms as (
    select l.data from app.w_farm_slots s join mine on mine.id = s.character_id join app.w_list_items l on l.id = s.farm_id
  ),
  camps as (
    select distinct r.world_id, r.place_id
      from app.w_room_chars rc join mine on mine.id = rc.character_id join app.w_rooms r on r.id = rc.room_id join app.w_places pl on pl.id = r.place_id
     where pl.kind = 'camp' and r.deleted_at is null
  )
  select coalesce(array_agg(distinct x.f) filter (where x.f is not null), '{}')
    from (
      select data ->> 'pic' as f from pets
      union all
      select s.v ->> 'p' from pets, jsonb_array_elements(case when jsonb_typeof(pets.data -> 'stages') = 'array' then pets.data -> 'stages' else '[]'::jsonb end) s (v)
       where case when jsonb_typeof(s.v -> 'a') = 'number' then (s.v ->> 'a')::numeric else 0 end <= pets.grow
      union all
      select data ->> 'pic' from farms
      union all
      select s.v ->> 'p' from farms, jsonb_array_elements(case when jsonb_typeof(farms.data -> 'stages') = 'array' then farms.data -> 'stages' else '[]'::jsonb end) s (v)
      union all
      select l.data ->> 'pic' from camps c join app.w_list_items l on l.world_id = c.world_id
       where l.kind = 'facility' and not l.hidden
         and (coalesce(jsonb_typeof(l.data -> 'camps'), '') <> 'array' or l.data -> 'camps' = '[]'::jsonb or l.data -> 'camps' ? c.place_id)
    ) x
$$;

revoke all on function app.w_card_pics(jsonb), app.w_pic_shown(text, text), app.w_seen_pics() from public;
-- w_card_pics는 색인과 w_pic_shown 안에서만 써요 — 읽기 역할이 직접 부를 일이 없어요
grant execute on function app.w_pic_shown(text, text), app.w_seen_pics() to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_list') then
    create policy read_files_w_list on app.files for select to app_reader
      using (state = 'w_mat' and (id = any((select app.w_seen_pics())::text[]) or app.w_pic_shown(id, w_ref)));
  end if;
end
$$;
