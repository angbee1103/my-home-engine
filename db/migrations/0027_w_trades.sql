-- 0027 · 세계형(V2) W3-② — 주기 · 교환 · 받을 것
--
-- 기준: D6b 6장 · 10장 · 11장 · 12장 · 18장 ③ · 22장 A · E / D11 8-7 / D11-W3-2.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 코어(홈) 표는 건드리지 않아요.
--
-- 누가 볼 수 있나:
--   w_trades = 아무도 직접 못 읽어요(안쪽 읽기 역할에도 안 열어요 · P19-trade). 두 사람 · GM 쪽에게는 서버 문이 걸러서,
--              그리고 교환 카드(그 두 캐릭터에게만 간 대화의 줄 — 0023 · 0025의 읽기 규칙 그대로)로 보여요.
--   w_claims = 아무도 직접 못 읽어요(P19-claim). 그 캐릭터의 주인 · GM 쪽에게 서버 문(w_bag)이 보여 줘요.
-- 쓰기는 전부 서버가 해요.

-- ── ① 걸려 있는 교환 ── 기다리는 동안에만 줄이 있어요(끝나면 지우고, 끝난 모습은 카드에 남아요)
--    건 물건은 가방에 그대로 있고 이 줄의 개수만큼 잠겨요(그 가방 줄을 가리켜요). 그 방의 카드 한 줄과 짝이에요
create table if not exists app.w_trades (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  room_id text not null references app.w_rooms (id) on delete cascade,
  message_id text not null references app.w_messages (id) on delete cascade,
  from_char text not null references app.w_characters (id) on delete cascade,
  to_char text not null references app.w_characters (id) on delete cascade,
  row_id text not null references app.w_inventory (id) on delete cascade,
  n integer not null check (n between 1 and 999),
  created_at timestamptz not null default now(),
  check (from_char <> to_char)
);
alter table app.w_trades enable row level security;
create index if not exists w_trades_from on app.w_trades (from_char);
create index if not exists w_trades_to on app.w_trades (to_char);
create index if not exists w_trades_room on app.w_trades (room_id);
create index if not exists w_trades_row on app.w_trades (row_id);
create unique index if not exists w_trades_msg on app.w_trades (message_id);

-- ── ② 받을 것 ── 가방이 가득 차서 못 들어간, 엔진이 준 아이템(D6b 18장 ③). 기한 없음
create table if not exists app.w_claims (
  id text primary key check (char_length(id) between 1 and 120),
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  item_id text not null references app.w_list_items (id),
  grade smallint check (grade between 0 and 9),
  n integer not null check (n between 1 and 999),
  -- 어디서 왔나(늘어나는 값이라 모양만): block · reward · craft · letter · harvest · drop · pet · lab …
  src text not null check (src ~ '^[a-z]{1,12}$'),
  ord integer not null default 0,
  created_at timestamptz not null default now()
);
alter table app.w_claims enable row level security;
create index if not exists w_claims_char on app.w_claims (character_id, ord);
create index if not exists w_claims_item on app.w_claims (item_id);
create index if not exists w_claims_world on app.w_claims (world_id);

-- ── ③ 그림을 봐도 되는 아이템 ── 0026의 것 + 내 캐릭터의 〈받을 것〉에 든 것(목록에 그림이 보이게)
create or replace function app.w_seen_items() returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.item_id), '{}')
    from (select i.item_id
            from app.w_inventory i
           where i.character_id = any((select app.w_my_chars())::text[])
              or (i.slot is not null and (i.until_at is null or i.until_at > now()) and i.world_id = any((select app.w_inside_worlds())::text[]))
          union all
          select c.item_id from app.w_claims c where c.character_id = any((select app.w_my_chars())::text[])) x
$$;
