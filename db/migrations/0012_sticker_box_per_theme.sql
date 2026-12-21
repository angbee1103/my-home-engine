-- 0012 · 스티커 보관함을 테마마다 · 테마 위젯 사진은 모든 테마가 같이
--
-- 기준: D10-B12 190 ~ 194(B12 확인 뒤 고침 · 확정 2026-12-13).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · 빈 칸이 있을 때만 채우기 · 같은 값이면 안 고치기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 0011은 그대로 두고 이 파일로 덧붙여요(칸 더하기 · 값 옮기기만 · 지우는 칸 없음).
--
-- 누가 볼 수 있나: 0011과 같아요(읽기 규칙 · 권한을 바꾸지 않아요).
--   stickers = 홈을 보는 누구나(앨범 글 스티커는 그 글을 읽을 수 있는 사람에게만) — 새 칸 theme_id는 "어느 테마의 보관함인지"일 뿐이에요.
--   테마는 누구나 볼 수 있는 표라서 이 칸으로 새는 것이 없어요.

-- ─────────────────────────────────────────────────────────────
-- ① 스티커 보관함 — 테마마다 따로(D10-B12 190)
-- ─────────────────────────────────────────────────────────────
-- 테마를 지우면 그 테마의 보관함도 같이 지워져요(붙인 스티커는 0011의 연결로 같이). 그림 파일 · 날짜 스티커 정리는 문이 해요
-- (같은 그림을 다른 테마의 보관함이 같이 쓰면 남겨요 — 테마를 복사하면 그림 파일을 같이 가리켜요).
alter table app.stickers add column if not exists theme_id text references app.themes (id) on delete cascade;

-- 지금 있는 보관함(하나뿐이던 것)을 **모든 테마에 한 벌씩** 나눠 줘요 — 어느 테마에서도 보던 스티커가 사라지지 않게.
--   대표 테마는 원래 줄(번호 그대로 — 캘린더 날짜 스티커가 가리키는 번호)을 갖고, 다른 테마에는 같은 그림을 가리키는 새 줄을 만들어요.
--   다른 테마에 붙여 둔 스티커는 그 테마의 새 줄을 가리키게 옮겨요.
-- 새 줄 번호 = 원래 번호 앞부분 + "-" + (원래 번호 · 테마 번호)의 md5 앞 12자 — 다시 돌려도 같은 번호라 두 번 만들지 않아요.
do $$
declare
  v_main text;
begin
  if exists (select 1 from app.stickers where theme_id is null) then
    select h.main_theme into v_main from app.home_public h
     where exists (select 1 from app.themes t where t.id = h.main_theme) limit 1;
    if v_main is null then
      select id into v_main from app.themes order by ord, id limit 1;
    end if;
    if v_main is null then
      -- 테마가 하나도 없으면 보관함을 둘 곳이 없어요(설치가 끝난 홈에서는 생기지 않는 경우)
      delete from app.placed_stickers;
      delete from app.stickers where theme_id is null;
    else
      update app.stickers set theme_id = v_main where theme_id is null;
      insert into app.stickers (id, theme_id, img, name, ord, created_at)
        select left(s.id, 100) || '-' || substr(md5(s.id || ':' || t.id), 1, 12), t.id, s.img, s.name, s.ord, s.created_at
          from app.stickers s cross join app.themes t
         where s.theme_id = v_main and t.id <> v_main
        on conflict (id) do nothing;
      update app.placed_stickers p
         set sticker_id = left(p.sticker_id, 100) || '-' || substr(md5(p.sticker_id || ':' || p.theme_id), 1, 12)
       where p.theme_id <> v_main
         and exists (select 1 from app.stickers s where s.id = p.sticker_id and s.theme_id = v_main)
         and exists (select 1 from app.stickers c where c.id = left(p.sticker_id, 100) || '-' || substr(md5(p.sticker_id || ':' || p.theme_id), 1, 12));
    end if;
  end if;
end
$$;

alter table app.stickers alter column theme_id set not null;
create index if not exists stickers_theme on app.stickers (theme_id, ord, id);

-- ─────────────────────────────────────────────────────────────
-- ② 테마 위젯의 미리보기 카드 · 동그라미 사진 — 모든 테마의 테마 위젯이 같이(D10-B12 193)
-- ─────────────────────────────────────────────────────────────
-- 사진은 지금처럼 위젯 안 설정(cfg.pics = { 테마 번호: 사진 })에 두되, 저장하는 문이 **모든 테마 위젯에 같은 묶음**을 적어요.
-- 지금 위젯마다 다른 사진이 들어 있으면 하나로 모아요 — 테마 칸마다 가장 최근에 고친 위젯의 사진이 이겨요(있는 테마의 칸만).
with each_pic as (
  select e.key, e.value, row_number() over (partition by e.key order by w.updated_at desc, w.id) as rn
    from app.widgets w
   cross join lateral jsonb_each(w.cfg -> 'pics') e
   where w.kind = 'theme' and jsonb_typeof(w.cfg) = 'object' and jsonb_typeof(w.cfg -> 'pics') = 'object'
     and exists (select 1 from app.themes t where t.id = e.key)
), merged as (
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) as m from each_pic where rn = 1
)
update app.widgets w
   set cfg = jsonb_set(w.cfg, '{pics}', merged.m, true)
  from merged
 where w.kind = 'theme' and jsonb_typeof(w.cfg) = 'object'
   and (w.cfg ? 'pics' or merged.m <> '{}'::jsonb)
   and coalesce(w.cfg -> 'pics', 'null'::jsonb) is distinct from merged.m;
