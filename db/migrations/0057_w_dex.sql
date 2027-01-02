-- 0057 · 세계형(V2) W10-①-가 — 도감(정보 · 적 · 추적자 · 아이템 · 배울 곳)과 받은 핸드아웃
--
-- 기준: D6b 6장(기록) · 11장 / D11-W10-1(확정 2027-01-02) · 정답지 P8 · Y215 ~ Y220 · R65 · R66.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요. 덧붙이기만 해요. 코어(홈) 표는 건드리지 않아요.
--
-- 누가 볼 수 있나:
--   w_dex      = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 그 캐릭터의 주인 · GM 쪽. 남이 얻은 것은 있다는 것도 안 줘요 — P8).
--   w_handouts = 아무도 직접 못 읽어요(서버만 — 겉은 문이: 받은 캐릭터의 주인 · GM 쪽. 공개된 것은 그 세계 안을 읽는 사람 모두).
-- 쓰기는 전부 서버가 해요. 아이템만은 가방에 들어오는 순간 이 파일의 방아쇠가 적어요(가방에 넣는 길이 많아서 하나도 안 빠지게).

-- ── ① 도감 ── 캐릭터 × 종류 × 무엇(목록 항목 · 진입 · 정보의 제목) 하나
--    kind = item 가방에 든 적이 있는 아이템 · enemy 만난 적 · tracker 만난 추적자 · info 얻은 정보(ref_id = 제목 · data = 얻을 때의 글) ·
--           train 본 훈련(ref_id = 진입) · edu 본 교육(ref_id = MPC:교육) — 둘의 data = 마지막으로 본 내용
--    n = 물리친 수(적 · 추적자) · place · day = 처음 얻은 곳의 이름과 일차(모르면 빈 글 · 0)
create table if not exists app.w_dex (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z]{1,12}$'),
  ref_id text not null check (char_length(ref_id) between 1 and 260),
  n integer not null default 0 check (n between 0 and 1000000),
  place text not null default '' check (char_length(place) <= 60),
  day integer not null default 0 check (day between 0 and 99999),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 20000),
  at timestamptz not null default now(),
  primary key (character_id, kind, ref_id)
);
alter table app.w_dex enable row level security;
create index if not exists w_dex_world on app.w_dex (world_id, kind, ref_id);

-- ── ② 받은 핸드아웃 ── 캐릭터 × 핸드아웃 하나 · open = 공개됐나(본인이 공개 · 플래그가 켜짐 — 한 번 공개하면 안 돌아가요)
create table if not exists app.w_handouts (
  world_id text not null references app.w_worlds (id) on delete cascade,
  character_id text not null references app.w_characters (id) on delete cascade,
  handout_id text not null references app.w_list_items (id) on delete cascade,
  open boolean not null default false,
  place text not null default '' check (char_length(place) <= 60),
  day integer not null default 0 check (day between 0 and 99999),
  at timestamptz not null default now(),
  primary key (character_id, handout_id)
);
alter table app.w_handouts enable row level security;
create index if not exists w_handouts_world on app.w_handouts (world_id, handout_id);
create index if not exists w_handouts_item on app.w_handouts (handout_id);

-- 읽기 규칙 없음 — app_reader에도 안 열어요(서버만 · 표 목록 "server")

-- ── ③ 본 엔딩에 일차와 장소 ── 도감의 엔딩 줄에 "3일차 · 폐병원"(전에 본 것은 비어 있어서 날짜만 보여요)
alter table app.w_endings add column if not exists day integer not null default 0;
alter table app.w_endings add column if not exists place text not null default '';

-- ── ④ 얻은 아이템 ── 가방 표에 줄이 생기는 순간 적어요(장비칸 · 퀘스트 보상 · 편지 · 창고 … 길과 상관없이). 이미 있으면 그대로
create or replace function app.w_dex_item() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into app.w_dex (world_id, character_id, kind, ref_id) values (new.world_id, new.character_id, 'item', new.item_id)
  on conflict (character_id, kind, ref_id) do nothing;
  return null;
end
$$;
revoke all on function app.w_dex_item() from public;
drop trigger if exists w_inventory_dex on app.w_inventory;
create trigger w_inventory_dex after insert on app.w_inventory for each row execute function app.w_dex_item();
-- 지금 가진 것으로 채워 시작해요(전에 가졌다가 다 쓴 것은 기록이 없어서 못 살려요)
insert into app.w_dex (world_id, character_id, kind, ref_id)
select distinct i.world_id, i.character_id, 'item', i.item_id from app.w_inventory i
on conflict (character_id, kind, ref_id) do nothing;

-- ── ⑤ 목록에서 지운 것은 도감에서도 ── 아이템 · 적 · 추적자(ref_id가 목록 항목이라 번호만 남지 않게)
create or replace function app.w_dex_gone() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from app.w_dex where world_id = old.world_id and kind = old.kind and ref_id = old.id;
  return null;
end
$$;
revoke all on function app.w_dex_gone() from public;
drop trigger if exists w_list_items_dex on app.w_list_items;
create trigger w_list_items_dex after delete on app.w_list_items for each row when (old.kind in ('item', 'enemy', 'tracker')) execute function app.w_dex_gone();

-- ── ⑥ 그림 ── 핸드아웃 카드(대화) · 내 캐릭터의 도감에 있는 것 · 공개된 핸드아웃까지. 0052의 함수 하나를 넓힌 것뿐 — 나머지 줄은 그대로예요
create index if not exists w_messages_pics_hand on app.w_messages using gin (app.w_card_pics(card)) where kind = 'handout' and card is not null;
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
           select 1 from app.w_messages m
            where m.kind = 'handout' and m.card is not null and app.w_card_pics(m.card) @> array[p_file]
              and m.deleted_at is null and m.room_id = any((select app.w_readable_rooms())::text[])
              and (m.scope = 'room' or (m.scope = 'chars' and exists (select 1 from app.w_message_targets t where t.message_id = m.id and t.character_id = any((select app.w_my_chars())::text[])))))
      or exists (
           select 1 from app.w_list_items l
            where l.id = p_ref and l.kind = 'mpc'
              and (l.data ->> 'pic' = p_file
                   or (l.data ->> 'pm' = 'many' and exists (
                         select 1 from jsonb_array_elements(case when jsonb_typeof(l.data -> 'faces') = 'array' then l.data -> 'faces' else '[]'::jsonb end) f (v)
                          where f.v ->> 'p' = p_file
                            and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(l.data -> 'lines') = 'array' then l.data -> 'lines' else '[]'::jsonb end) n (v) where n.v ->> 'face' = f.v ->> 'n'))))
              and exists (select 1 from app.w_messages m where m.kind = 'mpc' and m.card ->> 'mpc' = p_ref and m.deleted_at is null and m.scope = 'room' and m.room_id = any((select app.w_readable_rooms())::text[])))
      or exists (
           select 1 from app.w_list_items l
            where l.id = p_ref and l.data ->> 'pic' = p_file
              and ((l.kind in ('item', 'enemy', 'tracker') and exists (select 1 from app.w_dex d where d.character_id = any((select app.w_my_chars())::text[]) and d.kind = l.kind and d.ref_id = l.id))
                or (l.kind = 'ending' and exists (select 1 from app.w_endings e where e.character_id = any((select app.w_my_chars())::text[]) and e.ending_id = l.id))
                or (l.kind = 'handout' and exists (
                      select 1 from app.w_handouts h
                       where h.handout_id = l.id
                         and (h.character_id = any((select app.w_my_chars())::text[])
                              or ((h.open or l.data ->> 'open' = 'all') and l.world_id = any((select app.w_inside_worlds())::text[])))))))
$$;
revoke all on function app.w_pic_shown(text, text) from public;
grant execute on function app.w_pic_shown(text, text) to app_reader;
