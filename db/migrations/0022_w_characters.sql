-- 0022 · 세계형(V2) W1-③ — 캐릭터 · 만들던 캐릭터 + 참여자가 세계 안을 읽는 길
--
-- 기준: D6a 5장 · 9-2 · 10-6 · 10-7 / D11 5장 / D11-W1-3.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요.
--
-- 코어(홈) 표를 건드리는 곳은 app.files에 **읽기 규칙 둘 더하기**뿐이에요(있는 규칙 · 칸 · 줄은 그대로):
--   캐릭터 사진(w_char) · 세계 전용 멤버가 방금 올린 자기 그림(temp — 고르는 창에서 보려면 읽혀야 해요. 세계형을 쓰는 홈에서만)
--
-- 누가 볼 수 있나:
--   w_characters  = 승인됨: 세계 안을 읽는 사람(GM 쪽 · 참여자 · 구경꾼) / 승인 기다림 · 거절됨: 캐릭터 주인과 그 세계의 GM 쪽만
--   w_char_drafts = 만드는 본인만(GM도 · 홈 주인도 0줄 — D6a 5-2)
--   캐릭터 사진    = 그 캐릭터를 볼 수 있는 사람 / 만드는 중의 사진은 올린 본인만
-- 쓰기는 전부 서버가 해요.

-- ── ① 캐릭터 ──
create table if not exists app.w_characters (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  -- 비어 있음 = "나간 캐릭터"(주인이 세계나 홈에서 나감 — 이름만 남아요)
  owner_id text references app.members (id) on delete set null,
  name text not null check (char_length(name) between 1 and 48),
  -- 견주기용 이름(앞뒤 빈칸 없이 · 영어는 작은 글자)
  name_key text not null check (char_length(name_key) between 1 and 64),
  -- { "file": 번호 } — 없으면 이름 첫 글자로 보여요
  pic jsonb,
  -- 프로필 칸 · 주스탯 · 특성: { 규칙의 번호(id): 값 } — 이름이 아니라 번호라서 GM이 이름을 고쳐도 안 끊겨요(lib/world/rules.ts)
  profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile) = 'object'),
  stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object'),
  traits jsonb not null default '{}'::jsonb check (jsonb_typeof(traits) = 'object'),
  -- 스킬 신청 { n: 이름, d: 하고 싶은 것 } — 스킬을 끈 세계면 비어요. GM이 붙이는 효과는 W3-①이 칸을 더해요
  skill_req jsonb,
  state text not null check (state in ('wait', 'rejected', 'ok')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) between 1 and 1000),
  -- 이 신청을 낸 때(고쳐서 다시 내면 새 때) — 승인 · 거절은 "내가 본 그 신청일 때만"
  asked_at timestamptz not null default now(),
  -- 승인한 사람과 때(바로 참여면 승인한 사람은 비고 때만)
  approved_by text references app.members (id) on delete set null,
  approved_at timestamptz,
  -- 살아 있음 / 사망 / 변이(W8)
  body text not null default 'ok' check (body in ('ok', 'dead', 'mutated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((state = 'rejected') = (reject_reason is not null)),
  check ((state = 'ok') = (approved_at is not null))
);
alter table app.w_characters enable row level security;
-- 한 세계 안에서 주인이 있는 캐릭터끼리는 같은 이름이 없어요(기다림 · 거절 포함 — 동시에 만들어도 한쪽만 · D7 R4).
-- 나간 캐릭터의 이름은 다시 쓸 수 있어요
create unique index if not exists w_characters_name_live on app.w_characters (world_id, name_key) where owner_id is not null;
create index if not exists w_characters_world on app.w_characters (world_id, state);
create index if not exists w_characters_owner on app.w_characters (owner_id) where owner_id is not null;

-- ── ② 만들던 캐릭터 ── 세계 × 사람마다 하나(redo_of가 빈 줄 = 새로 만드는 것 · 거절된 캐릭터를 고치던 것은 그 캐릭터마다 하나)
create table if not exists app.w_char_drafts (
  world_id text not null references app.w_worlds (id) on delete cascade,
  member_id text not null references app.members (id) on delete cascade,
  redo_of text not null default '' check (char_length(redo_of) <= 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  saved_at timestamptz not null default now(),
  primary key (world_id, member_id, redo_of)
);
alter table app.w_char_drafts enable row level security;
create index if not exists w_char_drafts_member on app.w_char_drafts (member_id);

-- ── ③ 세계 안을 읽는 자격(0019의 함수)에 참여자 갈래를 더해요 — 참여(part = in) = 승인된 캐릭터가 있는 사람 ──
create or replace function app.w_inside_worlds() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(w.id), '{}')
    from app.w_worlds w join app.boards b on b.id = w.board_id
   where app.w_on() and w.deleted_at is null and b.deleted_at is null
     and (
       w.id = any(app.w_gm_worlds())
       or (w.status <> 'prep' and app.my_role() in ('world_only', 'member', 'co', 'owner')
           and exists (select 1 from app.w_world_people p where p.world_id = w.id and p.member_id = app.viewer_id() and p.part = 'in'))
       or (w.status <> 'prep' and app.board_view_ok(b.view)
           and (w.spec = 'guest' or (w.spec = 'member' and app.my_role() in ('member', 'co', 'owner'))))
     )
$$;

-- 캐릭터 규칙 가운데 **보여도 되는 일곱 칸만**(주스탯 · 특성 · 총점 …) — 만들기 화면과 캐릭터 보기가 써요.
-- 규칙 묶음 자체는 GM 쪽만 읽어요(뒤 묶음의 숨긴 값이 같은 묶음에 들어가서 — X1-06). 칸을 더할 때는 여기에 하나씩 적어요
create or replace function app.w_char_rules(p_world text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
           'stats', x.rules -> 'stats', 'traits', x.rules -> 'traits', 'total', x.rules -> 'total',
           'trMode', x.rules -> 'trMode', 'trN', x.rules -> 'trN', 'skill', x.rules -> 'skill', 'pf', x.rules -> 'pf'))
    from app.w_world_private x
   where x.world_id = p_world and p_world = any((select app.w_visible_worlds())::text[])
$$;

-- 참여한 사람마다 캐릭터 수 · (세계 안을 읽는 사람에게만) 이름. ord = app.w_world_faces와 같은 차례.
-- 기다림 · 거절된 것은 세지도 않아요(누가 신청했는지 안 드러나게 — D7 N13)
create or replace function app.w_face_chars(p_world text)
returns table (ord bigint, n integer, names text[])
language sql stable security definer
set search_path = ''
as $$
  with who as (
    select w.gm_id as member_id, w.created_at as at, 0 as rank
      from app.w_worlds w where w.id = p_world and w.gm_id is not null
    union all
    select p.member_id, coalesce(p.co_at, p.joined_at, p.created_at), case when p.co_gm then 1 else 2 end
      from app.w_world_people p join app.w_worlds w on w.id = p.world_id
     where p.world_id = p_world and (p.co_gm or p.part = 'in') and p.member_id is distinct from w.gm_id
  ), face as (
    select m.id, row_number() over (order by who.rank, who.at, m.id) as ord
      from who join app.members m on m.id = who.member_id
     where m.role in ('owner', 'co', 'member', 'world_only')
  )
  select f.ord, count(c.id)::integer,
         case when p_world = any((select app.w_inside_worlds())::text[]) then coalesce(array_agg(c.name order by c.approved_at, c.id) filter (where c.id is not null), '{}') end
    from face f left join app.w_characters c on c.world_id = p_world and c.owner_id = f.id and c.state = 'ok'
   where p_world = any((select app.w_visible_worlds())::text[])
   group by f.ord
$$;

grant execute on function app.w_char_rules(text), app.w_face_chars(text) to app_reader;

-- ── ④ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만 ──
grant select on app.w_characters, app.w_char_drafts to app_reader;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_characters' and policyname = 'read_w_characters') then
    create policy read_w_characters on app.w_characters for select to app_reader
      using (
        (owner_id = (select app.viewer_id()) and world_id = any((select app.w_visible_worlds())::text[]))
        or world_id = any((select app.w_gm_worlds())::text[])
        or (state = 'ok' and world_id = any((select app.w_inside_worlds())::text[]))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'w_char_drafts' and policyname = 'read_w_char_drafts') then
    create policy read_w_char_drafts on app.w_char_drafts for select to app_reader
      using (member_id = (select app.viewer_id()) and world_id = any((select app.w_visible_worlds())::text[]));
  end if;

  -- 캐릭터 사진(w_char): w_ref = 캐릭터 번호 → 그 캐릭터 줄을 읽을 수 있는 사람(캐릭터 표의 읽기 규칙이 그대로 걸려요)
  --                      w_ref = 'draft' → 올린 본인만(만드는 중)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_char') then
    create policy read_files_w_char on app.files for select to app_reader
      using (
        state = 'w_char'
        and (
          (w_ref = 'draft' and owner_id = (select app.viewer_id()) and world_id = any((select app.w_visible_worlds())::text[]))
          or exists (select 1 from app.w_characters c where c.id = w_ref and c.world_id = files.world_id)
        )
      );
  end if;

  -- 세계 전용 멤버가 올린, 아직 안 붙은 자기 그림(홈의 규칙은 멤버부터만 — 0005 read_files). 올리는 길 자체는 문이 막아요(이어진 세계 · 그림만 — Y33)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'files' and policyname = 'read_files_w_temp') then
    create policy read_files_w_temp on app.files for select to app_reader
      using (state = 'temp' and owner_id = (select app.viewer_id()) and (select app.my_role()) = 'world_only' and (select app.w_on()));
  end if;
end
$$;
