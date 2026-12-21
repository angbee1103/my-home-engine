-- 0024 · 세계형(V2) W2-② — 실시간: 방의 채널 열쇠 · 출입증에 적을 채널 · 채널의 잠금 규칙 · 채널로 보내기
--
-- 기준: D11-W0-3 6장(길 A — 내용을 비공개 채널에 실어 보냄) / D11-W2-2.
-- 이 파일은 여러 번 돌려도 같은 결과예요. 한 번 적용한 변경 파일은 고치지 않아요.
-- 홈(코어) 표는 하나도 안 건드려요. Supabase의 실시간 표(realtime.messages)에는 **규칙 둘을 다는 것만** 해요(표 · 함수는 안 만들어요 — 잠긴 방이에요).
--
-- 누가 들을 수 있나:
--   채널마다 "출입증(우리 서버가 서명한 5분짜리 표시)에 그 채널이 적힌 사람"만. 출입증에 적을 채널은 아래 app.w_rt_topics가 정해요:
--     a 방 전체 줄 = 그 방을 읽을 수 있는 사람(0023의 w_readable_rooms 그대로) / t 쓰는 중 = 같은 사람
--     c:<캐릭터> 그 캐릭터에게만 간 줄 = 그 캐릭터의 주인(그 방에 들어 있을 때) / g GM만 = GM 쪽
-- 누가 보낼 수 있나:
--   글 채널(a · c · g) = **아무도**(서버의 DB만). 쓰는 중 채널(t) = 그 방에 쓸 수 있는 캐릭터의 주인만.

-- ── ① 방의 채널 열쇠 ── 무작위 글자. 채널 이름에 들어가고, 누가 빠지면 바꿔서 옛 출입증으로는 그 뒤의 글이 안 오게 해요(Y26).
-- 안쪽 읽기 역할에는 안 열어요(칸마다 권한 — 0023 ⑤에 없는 칸은 못 읽어요)
alter table app.w_rooms add column if not exists rt_key text not null default replace(gen_random_uuid()::text, '-', '');
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'w_rooms_rt_key_check' and conrelid = 'app.w_rooms'::regclass) then
    alter table app.w_rooms add constraint w_rooms_rt_key_check check (rt_key ~ '^[a-z0-9]{24,64}$');
  end if;
end
$$;

-- ── ② 출입증에 적을 채널 ── 지금 보는 사람이 그 방에서 들을 채널(hear) · 보낼 수 있는 쓰는 중 채널(say). 못 읽는 방이면 0줄
create or replace function app.w_rt_topics(p_room text)
returns table (hear text[], say text)
language sql stable security definer
set search_path = ''
as $$
  select array['w:' || r.rt_key || ':a', 'w:' || r.rt_key || ':t']
           || case when r.id = any((select app.w_gm_rooms())::text[]) then array['w:' || r.rt_key || ':g'] else '{}'::text[] end
           || coalesce((select array_agg('w:' || r.rt_key || ':c:' || rc.character_id order by rc.added_at, rc.character_id)
                          from app.w_room_chars rc where rc.room_id = r.id and rc.character_id = any((select app.w_my_chars())::text[])), '{}'::text[]),
         case when r.done_at is null and w.status in ('live', 'rest')
               and exists (select 1 from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id
                            where rc.room_id = r.id and c.id = any((select app.w_my_chars())::text[]) and c.body <> 'dead')
              then 'w:' || r.rt_key || ':t' end
    from app.w_rooms r join app.w_worlds w on w.id = r.world_id
   where r.id = p_room and r.id = any((select app.w_readable_rooms())::text[])
$$;
grant execute on function app.w_rt_topics(text) to app_reader;

-- ── ③ 채널의 잠금 규칙 달기 ── 빌드할 때마다 한 번 더 불러요(scripts/db/migrate.mjs): 실시간을 나중에 켠 프로젝트도 다시 배포하면 규칙이 달려요.
-- 답: ok = 달려 있음 / absent = 실시간 표가 없음(실시간을 안 쓰는 DB) / denied:… = 달지 못함([실시간 확인]이 알려 줘요). 어느 답이어도 홈은 그대로 돌아요
create or replace function app.w_rt_setup() returns text
language plpgsql
set search_path = ''
as $$
begin
  begin
    if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
      return 'absent';
    end if;
    if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'w_listen') then
      execute $p$
        create policy w_listen on realtime.messages for select to authenticated
          using (
            extension = 'broadcast'
            and (select realtime.topic()) = any (array(
              select jsonb_array_elements_text(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'w_t', '[]'::jsonb))
            ))
          )
      $p$;
    end if;
    -- 보내기는 출입증의 w_s에 적힌 "쓰는 중" 채널 하나에만 · 저장하기(persistence)는 안 열어요
    if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'w_typing') then
      execute $p$
        create policy w_typing on realtime.messages for insert to authenticated
          with check (
            extension = 'broadcast'
            and (select realtime.topic()) = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'w_s')
          )
      $p$;
    end if;
  exception when others then
    return 'denied:' || sqlstate;
  end;
  return 'ok';
end
$$;
select app.w_rt_setup();

-- ── ④ 채널로 보내기 ── 글을 저장하는 거래 안에서 불러요: 저장이 끝나야 가고, 없던 일이 되면 안 가요.
-- 실시간이 없거나 잠깐 안 돼도 **글 저장은 그대로** 돼요(오류를 여기서 삼켜요 — 못 간 글은 화면이 "놓친 줄"로 받아요)
create or replace function app.w_rt_send(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql
set search_path = ''
as $$
begin
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
    return;
  end if;
  execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, p_topic;
exception when others then
  raise warning 'w_rt_send: %', sqlstate;
end
$$;

-- ── ⑤ 옛 채널에 보관된 글 지우기 ── 실시간 서비스는 보낸 글을 사흘 보관해서, 채널을 바꿀 때 옛 채널의 것을 같이 지워요
-- (안 지우면 빠진 사람이 출입증이 끝나기 전 5분 동안 "지난 글 다시 받기"를 할 수 있어요 — D11-W0-3 6-3)
create or replace function app.w_rt_wipe(p_key text) returns void
language plpgsql
set search_path = ''
as $$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;
  execute 'delete from realtime.messages where topic like $1' using 'w:' || p_key || ':%';
exception when others then
  raise warning 'w_rt_wipe: %', sqlstate;
end
$$;
