-- 0043 · 세계형(V2) W7-⑥ — 효과 규칙: "다음 N번"의 남은 번 · 일차로 끝나는 효과
--
-- 기준: D11-W7-5 12-7 ① ③ ④ ⑧ · 12-8 · D11-W7-6 · 정답지 Y147 · Y148 · R42 · R43.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 겹(최대 몇 겹)은 스킬 줄의 내용(data.stack)에, 턴이 끝날 때 줄어들 것은 도는 흐름(w_runs.data.turn)에 있어서 새 칸이 없어요.
--
-- 누가 볼 수 있나(그대로예요 — 새로 열리는 것 없음):
--   w_effects    = 문으로만. 새 칸 둘도 같아요
--   w_char_faces = 세계 안을 읽는 사람(app.w_inside_worlds) · 승인된 캐릭터만 — 이 두 줄은 0026의 글자 그대로 두고, 남은 번(uses)을 더하고 일차가 넘어가 끝난 줄을 걸러요

-- ── ① 새 칸 둘 ── uses_n = "다음 N번"의 남은 번(없으면 한 번) · day_n = 걸릴 때의 "일차가 넘어간 수"(세계의 수가 더 크면 끝난 것 — 볼 때 계산)
alter table app.w_effects add column if not exists uses_n integer;
alter table app.w_effects add column if not exists day_n integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_effects_uses_ok') then
    alter table app.w_effects add constraint w_effects_uses_ok check (uses_n is null or (uses_n > 0 and ends = 'next'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'w_effects_day_ok') then
    alter table app.w_effects add constraint w_effects_day_ok check (day_n is null or (day_n >= 0 and ends = 'story'));
  end if;
end
$$;
create index if not exists w_effects_story on app.w_effects (world_id, day_n) where ends = 'story';

-- ── ② 이미 걸려 있던 "다음 스토리까지" ── 끝나는 때가 없던 줄이라, 지금부터 다음 일차까지로
update app.w_effects e
   set day_n = coalesce((select s.day_n from app.w_world_state s where s.world_id = e.world_id), 0)
 where e.ends = 'story' and e.day_n is null;

-- ── ③ 모두가 보는 겉 ── 0026과 같은 이름 · 같은 돌려주는 모양. 달라진 것은 uses 한 칸과, 일차가 넘어가 끝난 줄을 거르는 것뿐
create or replace function app.w_char_faces(p_world text)
returns table (character_id text, hp integer, pol integer, men integer, worn jsonb, fx jsonb, ends_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select c.id, s.hp, s.pol, s.men,
         coalesce((select jsonb_agg(jsonb_build_object('slot', i.slot, 'at', i.slot_at, 'n', l.name, 'pic', l.data ->> 'pic') order by i.slot, i.slot_at)
                     from app.w_inventory i join app.w_list_items l on l.id = i.item_id
                    where i.character_id = c.id and i.slot is not null and (i.until_at is null or i.until_at > now())), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'k', e.k, 'pick', e.pick, 'amt', e.amt, 'unit', e.unit, 'cond', e.cond, 'condP', e.cond_p, 'condV', e.cond_v,
                                                       'from', e.from_name, 'ends', e.ends, 'left', e.left_n, 'uses', e.uses_n, 'until', floor(extract(epoch from e.until_at) * 1000)) order by e.ord, e.id)
                     from app.w_effects e
                    where e.character_id = c.id and (e.until_at is null or e.until_at > now())
                      and (e.day_n is null or e.day_n >= coalesce((select w.day_n from app.w_world_state w where w.world_id = p_world), 0))
                      and (e.ends <> 'worn' or exists (select 1 from app.w_inventory g where g.id = e.ref_id and g.slot is not null and (g.until_at is null or g.until_at > now())))), '[]'::jsonb),
         (select min(x.t) from (select e.until_at as t from app.w_effects e where e.character_id = c.id
                                union all select i.until_at from app.w_inventory i where i.character_id = c.id) x where x.t > now())
    from app.w_characters c left join app.w_char_state s on s.character_id = c.id
   where c.world_id = p_world and c.state = 'ok' and c.owner_id is not null and p_world = any((select app.w_inside_worlds())::text[])
$$;
revoke all on function app.w_char_faces(text) from public;
grant execute on function app.w_char_faces(text) to app_reader;
