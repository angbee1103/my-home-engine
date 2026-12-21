-- 0009 · 테마 · 위젯 · 지난 배치 · 컬러 세트(테마 = 홈 한 벌 · 위젯 서랍)
--
-- 기준: 25 문서 6장 B10 / D3 6장 · 8-3 · 10장 / D4 5-1 ~ 5-3 · 5-6 / D7 G10 · G14 · H8 · H9 / D9 5-1 3번 · 5-3 F16 /
--       X1-07 · X1-78 / 24 문서 R10 / D10-B1 2-3 / D10-B10 / 코드의 형(lib/data/types.ts ThemeRow · WidgetRow · LayoutHistoryRow · ColorSetRow).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists · create or replace · 있는지 보고 만들기).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나:
--   바깥 열쇠로는 0(0001 ~ 0008과 같음 — 권한을 하나도 주지 않아요).
--   서버가 "그 사람으로 내려가서" 읽을 때(읽기 규칙):
--     themes         = 누구나(손님도 테마를 구경해요 — 숨길 칸을 두지 않아요 · 그림은 꾸밈 그림의 번호뿐)
--     widgets        = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만(넣어 둔 것까지 · 지운 것은 0 — D7 G10 · G14).
--                      그 밖의 사람은 서버가 꺼낸 위젯만 골라 안 설정을 GUEST_CFG 표의 칸만 남겨 줘요(list_widgets · X1-07).
--     layout_history = 주인 · "테마 · 꾸미기"(지난 배치 — D7 G10)
--     color_sets     = 주인 · "테마 · 꾸미기"(컬러 세트 — D7 G10)
--   쓰기는 서버 문만(테마 · 위젯 · 컬러 세트 문 — can("theme.manage" · "widget.manage" · "colorset.manage")).
-- 그림 · 글꼴 · 소리 파일의 내용은 DB에 없어요(24 문서 R1) — 칸에는 파일 번호({ "file": … })만 적어요.

-- ─────────────────────────────────────────────────────────────
-- ① 테마(홈 한 벌) — 색 넷 · 글꼴 · 그림자 · 바탕 · 화면 효과 · 커서 · 브금 · 효과음
-- ─────────────────────────────────────────────────────────────
-- 칸 하나하나는 코드의 형 그대로예요. 묶음으로 저장하는 칸(jsonb)은 서버 문이 검사한 값만 들어가요(테마 팩 · 백업도 같은 검사를 거쳐요 — B15).
-- v = 이 테마 모양의 판(지금 1 — 모양이 바뀌면 옛 값을 바꾸는 함수를 같이 · CLAUDE.md 9장)
create table if not exists app.themes (
  id text primary key check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 64),
  ord integer not null default 0,
  colors jsonb not null,
  font jsonb not null,
  shadow text not null check (char_length(shadow) between 1 and 8),
  wall jsonb not null,
  icon_size integer check (icon_size is null or icon_size between 1 and 1000),
  fx jsonb not null default '{}'::jsonb,
  cursor jsonb,
  bgm jsonb not null,
  sfx text not null check (char_length(sfx) between 1 and 32),
  sfx_file jsonb,
  v integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table app.themes enable row level security;

-- 테마가 바뀐 횟수(24 문서 R10 — 바뀌지 않은 테마는 다시 안 받기). 테마 표에 무엇이 쓰이든(문 · 백업 · 손으로) 저절로 하나씩 올라요.
-- 브라우저는 "지난번에 받은 판"을 보내고, 같으면 서버가 테마 줄을 아예 읽지 않아요(DB에서 나가는 양 A를 아껴요).
alter table app.home_public add column if not exists themes_rev bigint not null default 0;

create or replace function app.themes_bump() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update app.home_public set themes_rev = themes_rev + 1;
  return null;
end
$$;
create or replace trigger themes_bump
  after insert or update or delete on app.themes
  for each statement execute function app.themes_bump();

-- ─────────────────────────────────────────────────────────────
-- ② 위젯 — 테마마다(테마를 지우면 같이). 지우면 휴지통으로(지운 때 · 지운 사람 — D3 10장 "그 밖")
-- ─────────────────────────────────────────────────────────────
-- kind는 글자로만 막아요(위젯 종류를 떼어 내도 줄이 남을 수 있어요 — 모르는 종류는 서버가 건너뛰어요 · CLAUDE.md 1장).
-- cfg = 위젯 안 설정(cfg_v = 그 모양의 판). 안 설정을 바꾸는 문은 B11 · B12예요.
create table if not exists app.widgets (
  id text primary key check (char_length(id) between 1 and 120),
  theme_id text not null references app.themes (id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 32),
  layout text not null default '' check (char_length(layout) <= 32),
  name text not null check (char_length(name) between 1 and 64),
  out boolean not null default false,
  x integer not null default 0,
  y integer not null default 0,
  w integer not null default 0,
  z integer not null default 0,
  color_mode text not null default 'follow' check (color_mode in ('follow', 'custom')),
  colors jsonb,
  on_mobile boolean not null default false,
  mobile_ord integer not null default 0,
  cfg jsonb not null default '{}'::jsonb,
  cfg_v integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- 지운 사람(나가면 빈 칸 — 휴지통 줄은 남아요)
  deleted_by text references app.members (id) on delete set null
);
alter table app.widgets enable row level security;
create index if not exists widgets_theme on app.widgets (theme_id, z);
-- 휴지통이 지운 위젯을 찾을 때(지운 줄만 담는 작은 색인)
create index if not exists widgets_trash on app.widgets (deleted_at) where deleted_at is not null;

-- ─────────────────────────────────────────────────────────────
-- ③ 지난 배치(LAYOUT_HISTORY — 테마마다 최근 몇 개) · 컬러 세트(모든 테마가 같이)
-- ─────────────────────────────────────────────────────────────
create table if not exists app.layout_history (
  id text primary key check (char_length(id) between 1 and 120),
  theme_id text not null references app.themes (id) on delete cascade,
  saved_at timestamptz not null default now(),
  items jsonb not null default '[]'::jsonb
);
alter table app.layout_history enable row level security;
create index if not exists layout_history_theme on app.layout_history (theme_id, saved_at);

create table if not exists app.color_sets (
  id text primary key check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 64),
  colors jsonb not null,
  ord integer not null default 0
);
alter table app.color_sets enable row level security;
-- 같은 이름은 한 줄뿐(같은 이름으로 저장하면 덮어써요 — 둘이 동시에 같은 새 이름을 저장해도 한 줄)
create unique index if not exists color_sets_name on app.color_sets (name);

-- ─────────────────────────────────────────────────────────────
-- ④ 읽기 규칙 — 안쪽 읽기 역할에만 · 읽기만
-- ─────────────────────────────────────────────────────────────
grant select on app.themes, app.widgets, app.layout_history, app.color_sets to app_reader;

do $$
begin
  -- 테마: 누구나(홈이 준비됐을 때)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'themes' and policyname = 'read_themes') then
    create policy read_themes on app.themes for select to app_reader
      using ((select app.home_ok()));
  end if;

  -- 위젯: 주인 · "테마 · 꾸미기"를 맡은 공동 작성자 · 지우지 않은 것(넣어 둔 것 포함) — 그 밖은 0줄(D7 G10 · G14)
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'widgets' and policyname = 'read_widgets') then
    create policy read_widgets on app.widgets for select to app_reader
      using ((select app.home_ok()) and deleted_at is null and (select app.has_delegate('theme')));
  end if;

  -- 지난 배치 · 컬러 세트: 주인 · "테마 · 꾸미기"
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'layout_history' and policyname = 'read_layout_history') then
    create policy read_layout_history on app.layout_history for select to app_reader
      using ((select app.home_ok()) and (select app.has_delegate('theme')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'app' and tablename = 'color_sets' and policyname = 'read_color_sets') then
    create policy read_color_sets on app.color_sets for select to app_reader
      using ((select app.home_ok()) and (select app.has_delegate('theme')));
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────
-- ⑤ 이미 설치를 마친 홈(B10 전에 설치한 시험용 홈)에 테마가 하나도 없으면 기본 테마 한 벌
-- ─────────────────────────────────────────────────────────────
-- 새로 설치하는 홈은 설치의 마지막 걸음(setup_create)이 코드의 처음 값(lib/data/themeInput.ts의 THEME_0)으로 만들어요.
-- 아래 값은 그 THEME_0과 같아요(시험 tests/unit/theme-0-sql.test.ts가 글자를 견줘요). 테마가 이미 있으면 아무것도 안 해요.
insert into app.themes (id, name, ord, colors, font, shadow, wall, fx, cursor, bgm, sfx, sfx_file)
select substr(replace(gen_random_uuid()::text, '-', ''), 1, 20), '기본', 1,
       '{"bg":"#ebe6dd","sf":"#fffdf8","tx":"#1d1b18","ac":"#c4553f"}'::jsonb,
       '{"body":"sans","title":"serif"}'::jsonb,
       '2',
       '{"kind":"grid","photos":[]}'::jsonb,
       '{"v":1,"p":"none","f":"none","col":"theme","c1":"#ffffff","c2":"#c4553f","amt":5,"size":12,"speed":4,"sway":5,"dir":"down","layer":"back","mouse":"none","ripple":true,"mob":true,"mine":null,"ovl":null,"crt":"green","crt_mode":"always","crt_len":8,"crt_gap":6,"sig_amt":5,"sig_len":6,"sig_gap":4,"tb_n":3,"tb_mouse":true,"tb_col":"white","tb_c":"#ffffff"}'::jsonb,
       '{"v":1,"shape_on":false,"sh":{"n":"tak","h":"hand","p":"tak"},"mine":{"n":null,"h":null,"p":null},"csz":26,"trail_on":false,"tr":"star4","tr_mine":null,"click_on":false,"ck":"ripple","col":"theme","c1":"#c4553f","c2":"#f2c14e","size":18,"amt":6,"life":10,"dir":"down","scope":"home"}'::jsonb,
       '{"url":"","skip":[],"rep":"all","start":"first","vol":60}'::jsonb,
       'none',
       null
where exists (select 1 from app.home_private where installed_at is not null)
  and not exists (select 1 from app.themes);

update app.home_public
   set main_theme = (select id from app.themes order by ord, id limit 1)
 where (main_theme is null or main_theme = '' or not exists (select 1 from app.themes t where t.id = main_theme))
   and exists (select 1 from app.themes);
