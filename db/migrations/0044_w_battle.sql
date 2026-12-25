-- 0044 · 세계형(V2) W8-① — 전투: 라운드가 끝나기 2분 전 알림
--
-- 기준: D11 13-6 "전투 — 끝나기 2분 전" · D11-W8-1 · 정답지 Y149 ~ Y156.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요. 덧붙이기만 해요.
-- 새 표가 없어요: 전투(적의 남은 체력 · 낸 행동 · 남은 시간)는 그 방에서 도는 흐름(w_runs.data.wait) 안에 있고, 전투가 끝나면 사라져요. 총 · 탄환 · 적은 세계의 목록(w_list_items)이에요.
--
-- 누가 볼 수 있나(그대로예요 — 새로 열리는 것 없음):
--   w_runs = 서버만(읽기 규칙 없음 · 0028). 새 칸도 같아요 — 남이 낸 행동은 DB를 읽어도 안 보여요(P4)

-- ── ① 알릴 때 ── 전투의 한 라운드가 끝나기 2분 전(없으면 null). 보내면 비워요
alter table app.w_runs add column if not exists warn_at timestamptz;
create index if not exists w_runs_warn on app.w_runs (world_id, warn_at) where warn_at is not null;

-- ── ② 제때 오는 알림 ── 0041의 함수에 전투를 더해요(편지 · 제작 · 수확 · 펫은 0041의 글자 그대로)
create or replace function app.w_due_worlds(p_now timestamptz, p_max integer) returns setof text
language sql stable
set search_path = ''
as $$
  select w.id
    from app.w_worlds w join app.w_world_private p on p.world_id = w.id left join app.w_world_state s on s.world_id = w.id
   where w.deleted_at is null and w.status in ('live', 'rest') and exists (select 1 from app.w_home where use_world)
     and ((coalesce(p.rules -> 'sys' -> 'letter', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_letters x where x.world_id = w.id and not x.noted and x.arrive_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'craft', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_crafting x where x.world_id = w.id and not x.noted and x.ends_at <= p_now))
       or (coalesce(p.rules -> 'sys' -> 'farm', 'true'::jsonb) <> 'false'::jsonb and exists (select 1 from app.w_farm_slots x where x.world_id = w.id and not x.noted and x.ends_at <= p_now))
       or exists (select 1 from app.w_runs x where x.world_id = w.id and x.warn_at <= p_now)
       or (p.rules -> 'sys' -> 'pet' = 'true'::jsonb and exists (
             select 1 from app.w_pets x join app.w_characters c on c.id = x.character_id
              where x.world_id = w.id and c.owner_id is not null
                and (x.note is not null
                  or (w.status = 'live' and x.hp > 0 and c.body <> 'dead'
                      and (x.alert_at <= p_now - coalesce(s.rest_ms, 0) * interval '1 millisecond' or x.alert_day <= coalesce(s.day_n, 0)))))))
   order by w.id
   limit p_max
$$;

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")
