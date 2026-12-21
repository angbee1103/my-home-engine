-- 0032 · 세계형(V2) W5-① 확인 뒤 — 대화방 지우기(세계 안의 휴지통 · TRASH_DAYS 뒤 저절로 영구 삭제)
--
-- 기준: D11-W5-1 11장(확정 2026-12-19 — 누가: GM 쪽 + 그 방을 만든 참여자 · 지운 방은 휴지통 30일 · 진행 중이면 막고 까닭).
-- 처음 설계(D6a 6-1 "방은 지우는 버튼이 없어요")를 바꾸는 줄이에요. 이 파일은 여러 번 돌려도 같은 결과예요. 코어(홈) 표는 건드리지 않아요.
--
-- 누가 볼 수 있나:
--   w_rooms.deleted_at · deleted_by = 서버만(지운 방은 대화목록 · 주소 · 메시지 · 안 읽음 수 · 실시간 어디에도 없어요 — 읽는 규칙에서 빼요).
--   지운 방 목록(이름 · 지운 때)은 문이 겉으로: GM 쪽은 그 세계의 지운 방 전부 · 참여자는 내가 만들고 내가 지운 방만.
-- 지운 방은 "완료"이기도 해요(done_at) — 열린 방 수 · 모든 대화방 공지 · 제한시간이 그 방을 세지 않게. 되살리면 완료한 방으로 돌아와요.
-- 쓰기는 전부 서버가 해요.

alter table app.w_rooms add column if not exists deleted_at timestamptz;
alter table app.w_rooms add column if not exists deleted_by text references app.members (id) on delete set null;
create index if not exists w_rooms_trash on app.w_rooms (world_id, deleted_at) where deleted_at is not null;

-- 읽을 수 있는 방(0031과 같음 + 지운 방은 누구에게도 없음 — GM 쪽도)
create or replace function app.w_readable_rooms() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(r.id), '{}')
    from app.w_rooms r left join app.w_places p on p.id = r.place_id
   where r.world_id = any((select app.w_inside_worlds())::text[])
     and r.deleted_at is null
     and (
       r.world_id = any((select app.w_gm_worlds())::text[])
       or r.id in (select rc.room_id from app.w_room_chars rc where rc.character_id = any((select app.w_my_chars())::text[]))
       or (r.mode = 'all' and (r.place_id is null or app.w_place_open(p.data) or r.id = any((select app.w_seen_rooms())::text[])))
     )
$$;

-- 못 읽는 "참여자만" 방의 자리 한 줄(0031과 같음 + 지운 방은 자리도 없음)
create or replace function app.w_room_slots(p_world text)
returns table (id text)
language sql stable security definer
set search_path = ''
as $$
  select r.id from app.w_rooms r left join app.w_places p on p.id = r.place_id
   where r.world_id = p_world and p_world = any((select app.w_inside_worlds())::text[])
     and r.mode = 'members' and not r.hidden and r.done_at is null and r.deleted_at is null
     and (r.place_id is null or app.w_place_open(p.data) or r.id = any((select app.w_seen_rooms())::text[]))
     and not (r.id = any((select app.w_readable_rooms())::text[]))
   order by r.id
$$;

grant execute on function app.w_readable_rooms(), app.w_room_slots(text) to app_reader;
