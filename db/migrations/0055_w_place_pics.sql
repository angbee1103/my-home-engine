-- 0055 · 세계형(V2) W9-③ — 장소의 배경 · 지역 지도 그림을 참여자가 읽는 규칙
--
-- 기준: D11-W9-3 1-2 · 1-4 · 4장 6번 · D6c(P22) · 정답지 Y203. 새 표는 없어요(함수 하나 · 읽기 규칙 하나).
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 덧붙이기만 해요.
--
-- 장소의 그림은 파일 상태 w_mat · w_ref = 장소(지역)의 번호예요. 지금까지는 GM 쪽(0019)만 볼 수 있었어요. 이제 더해요:
--   ① 배경 = 그 장소에 있는 방을 읽을 수 있는 사람 — 기본 그림과 **그 방의 지금 시간대** 그림만(다른 시간대의 그림은 그때가 되어야).
--   ② 지역 지도 = 그 지역 안의 장소에 있는 방을 읽을 수 있는 사람.
-- 해금 전 · 볼 수 없는 장소에는 읽을 수 있는 방이 없어서(app.w_readable_rooms) 주소를 달라고 해도 0줄이에요(Y15 · P22).
-- 들어갈 때 지문의 그림은 0051 ①(카드에 실린 그림)이 이미 봐요 — 그 줄을 읽을 수 있는 사람만.
-- 장소에 적힌 번호가 다른 곳의 그림이면(가져온 백업) 안 열려요 — 파일의 w_ref까지 같아야 해요.
create or replace function app.w_place_pics() returns text[]
language sql stable security definer
set search_path = ''
as $$
  with rooms as (
    select p.id, p.data, p.area_id, r.tz
      from app.w_rooms r join app.w_places p on p.id = r.place_id
     where r.id = any((select app.w_readable_rooms())::text[])
  )
  select coalesce(array_agg(distinct x.k) filter (where x.k is not null), '{}')
    from (
      select id || ':' || (data ->> 'bg') as k from rooms
      union all
      select id || ':' || (data -> 'bg_tz' ->> tz::text) from rooms where jsonb_typeof(data -> 'bg_tz') = 'object'
      union all
      select a.id || ':' || (a.data ->> 'area_map') from rooms join app.w_places a on a.id = rooms.area_id and a.is_area
    ) x
$$;
revoke all on function app.w_place_pics() from public;
grant execute on function app.w_place_pics() to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_place') then
    create policy read_files_w_place on app.files for select to app_reader
      using (state = 'w_mat' and (w_ref || ':' || id) = any((select app.w_place_pics())::text[]));
  end if;
end
$$;
