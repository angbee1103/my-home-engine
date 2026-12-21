-- 0017 · Supabase가 새 프로젝트에 스스로 넣은 이벤트 함수의 "부르기" 걷기
--
-- 기준: 25 문서 2장 4번(바깥 열쇠로 닿는 것 0) · D7 X1-73 · 27 문서 / 2026-12-15 새 프로젝트를 처음 배포할 때 점검이 잡은 것.
-- 이 파일은 여러 번 돌려도 같은 결과예요(걷기는 되풀이해도 그대로 · 그런 함수가 없으면 아무 일도 안 해요).
-- 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 왜 있나:
--   새 프로젝트를 만들 때 "Enable RLS on new tables automatically"를 켜면 Supabase가 바깥 방(public)에 함수
--   rls_auto_enable()을 넣어요(새 표의 잠금 규칙을 저절로 켜 주는 것). 프로젝트의 기본 권한에 따라 그 "부르기"가
--   누구나 · 바깥 역할에 열린 채로 생기고, 우리 점검(db/checks.mjs)이 "목록에 없는 함수가 열려 있어요"로 빌드를 멈춰요.
--   이벤트 함수는 사람이 직접 부를 수 없는 종류라 이 권한은 쓰이지 않아요 → 점검을 느슨하게 하지 않고 권한을 걷어요.
--
-- 건드리는 것: 바깥 방(public)의 이벤트 함수(돌려주는 것이 event_trigger) 가운데 이 역할이 주인인 것의 부르기 권한만.
--   함수 · 방아쇠는 그대로 두어서 "새 표 잠금 자동"은 계속 돌아요(방아쇠가 돌 때는 부르기 권한을 보지 않아요).
-- 누가 볼 수 있나: 바뀌는 것 없음(표 · 읽기 규칙을 건드리지 않아요).
do $$
declare
  f record;
  r text;
begin
  for f in
    select p.oid::regprocedure::text as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prorettype = 'pg_catalog.event_trigger'::regtype
       and pg_has_role(current_user, p.proowner, 'USAGE')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public', f.sig);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        execute format('revoke all on function %s from %I', f.sig, r);
      end if;
    end loop;
  end loop;
end
$$;
