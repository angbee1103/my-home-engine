-- 0033 · 세계형(V2) W5-② — 지역(지도 속 지도) · 내보내기가 미룬 캐릭터
--
-- 기준: D6c(지역 — 2026-12-03 확정) · D11 9-1 ~ 9-5 · D11-W5-2 3장 · 5장 · 6장.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
--
-- 누가 볼 수 있나:
--   w_places.is_area · area_id = 서버만(장소 표 그대로 — Y66). 지역의 이름 · 안쪽 장소 수는 문이 겉으로(해금 전 지역의 안쪽은 아무것도 안 줘요 — P21).
--   w_char_state.kick_due = 서버만 — 내보내기를 그 캐릭터가 묶여 있어서 미뤘다는 표시(풀릴 때 다시 봐요 · D11 9-3). 그 순간의 상태라 백업에 안 넣어요.
--   방 읽기 규칙 둘: 안쪽 장소의 방은 **지역도** "늘 보이고 처음부터 열린" 곳이어야 바로 보여요. 아니면 문이 셈해 넘긴 목록(app.w_seen)으로만(Y74).
-- 쓰기는 전부 서버가 해요.

-- ── ① 지역 ── 장소 표의 한 줄(is_area) · 안쪽 장소는 area_id로 지역을 가리켜요(같은 세계 · 지역이 안쪽 장소를 두고는 못 지워져요)
alter table app.w_places add column if not exists is_area boolean not null default false;
alter table app.w_places add column if not exists area_id text check (area_id is null or char_length(area_id) between 1 and 120);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_places_area_fk') then
    alter table app.w_places add constraint w_places_area_fk foreign key (world_id, area_id) references app.w_places (world_id, id);
  end if;
  -- 두 겹까지(지역 줄은 지역 안에 못 들어가요 · 자기 자신도 못 가리켜요)
  if not exists (select 1 from pg_constraint where conname = 'w_places_area_two') then
    alter table app.w_places add constraint w_places_area_two check (not (is_area and area_id is not null) and (area_id is null or area_id <> id));
  end if;
end $$;
create index if not exists w_places_area on app.w_places (area_id) where area_id is not null;

-- 지역 줄을 가리키는 안쪽 장소 · 지역 줄에 놓인 방 · 진입을 막아요(지역에는 방 · 진입이 없어요 — D6c 2장 3).
-- 지역이 아닌 줄을 area_id가 가리키거나, 안쪽 장소가 있는 줄을 지역이 아니게 바꾸는 것도 막아요
create or replace function app.w_place_area_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'w_places' then
    if new.area_id is not null and not exists (select 1 from app.w_places a where a.id = new.area_id and a.is_area) then
      raise exception 'w_place_area: area_id must point to an area row' using errcode = 'check_violation';
    end if;
    if not new.is_area and exists (select 1 from app.w_places c where c.area_id = new.id) then
      raise exception 'w_place_area: area still has inner places' using errcode = 'check_violation';
    end if;
    if new.is_area and (exists (select 1 from app.w_rooms r where r.place_id = new.id) or exists (select 1 from app.w_entries e where e.place_id = new.id)) then
      raise exception 'w_place_area: rooms and entries cannot sit on an area row' using errcode = 'check_violation';
    end if;
  elsif new.place_id is not null and exists (select 1 from app.w_places p where p.id = new.place_id and p.is_area) then
    raise exception 'w_place_area: rooms and entries cannot sit on an area row' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
drop trigger if exists w_places_area_guard on app.w_places;
create trigger w_places_area_guard before insert or update of is_area, area_id on app.w_places for each row execute function app.w_place_area_guard();
drop trigger if exists w_rooms_area_guard on app.w_rooms;
create trigger w_rooms_area_guard before insert or update of place_id on app.w_rooms for each row execute function app.w_place_area_guard();
drop trigger if exists w_entries_area_guard on app.w_entries;
create trigger w_entries_area_guard before insert or update of place_id on app.w_entries for each row execute function app.w_place_area_guard();
revoke all on function app.w_place_area_guard() from public;

-- ── ② 내보내기를 미룬 캐릭터(D11 9-3 "묶여 있으면 풀릴 때 다시 봐요") ──
alter table app.w_char_state add column if not exists kick_due boolean not null default false;

-- ── ③ 방을 읽는 규칙 — 안쪽 장소는 지역도 늘 보이고 처음부터 열려야 바로 보여요 ──
-- 장소 한 줄과 그 지역 줄로 "늘 보이고 처음부터 열린 곳"인가(지역 줄이 없거나 지역이 아니면 닫힌 쪽)
create or replace function app.w_place_open2(p_data jsonb, p_area text, a_data jsonb, a_is boolean) returns boolean
language sql immutable
set search_path = ''
as $$
  select app.w_place_open(p_data) and (p_area is null or (coalesce(a_is, false) and app.w_place_open(a_data)))
$$;

-- 읽을 수 있는 방(0032와 같음 + 안쪽 장소의 지역을 따라감)
create or replace function app.w_readable_rooms() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
    from app.w_rooms r
    left join app.w_places p on p.id = r.place_id
    left join app.w_places a on a.id = p.area_id
   where r.world_id = any((select app.w_inside_worlds())::text[])
     and r.deleted_at is null
     and (
       r.world_id = any((select app.w_gm_worlds())::text[])
       or r.id in (select rc.room_id from app.w_room_chars rc where rc.character_id = any((select app.w_my_chars())::text[]))
       or (r.mode = 'all' and (r.place_id is null or app.w_place_open2(p.data, p.area_id, a.data, a.is_area) or r.id = any((select app.w_seen_rooms())::text[])))
     )
$$;

-- 못 읽는 "참여자만" 방의 자리 한 줄(0032와 같음 + 지역을 따라감)
create or replace function app.w_room_slots(p_world text)
returns table (id text)
language sql stable security definer
set search_path = ''
as $$
  select r.id from app.w_rooms r
    left join app.w_places p on p.id = r.place_id
    left join app.w_places a on a.id = p.area_id
   where r.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
     and r.mode = 'members' and not r.hidden and r.done_at is null and r.deleted_at is null
     and (r.place_id is null or app.w_place_open2(p.data, p.area_id, a.data, a.is_area) or r.id = any((select app.w_seen_rooms())::text[]))
     and not (r.id = any((select app.w_readable_rooms())::text[]))
   order by r.id
$$;

revoke all on function app.w_place_open2(jsonb, text, jsonb, boolean) from public;
grant execute on function app.w_readable_rooms(), app.w_room_slots(text) to app_reader;
