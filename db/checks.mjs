/**
 * DB 점검 — "바깥 열쇠로 닿는 곳이 있나"를 DB에 직접 물어봐요.
 *
 * 기준: D7 L1(모든 표 직접 쓰기 거절) · L2(잠금 규칙 없는 표 0) · X1-73(바깥에서 부를 수 있는 함수 ↔ 정답지) ·
 *       D8 7-2 "보안 규칙(RLS) 꺼진 표 0이어야 해요(하나라도 있으면 빌드도 멈춤)" — 실험 5.
 *       D7 13장 D "넣기 · 고치기 · 지우기 규칙이 하나라도 있으면 실패" · D10(B1) "안쪽 읽기 역할은 목록에 적힌 것만 읽어요".
 *
 * 쓰는 곳: 빌드할 때(scripts/db/migrate.mjs — 문제가 있으면 빌드가 멈춰요) · 자동 시험(tests/db) ·
 *          나중에 제어판 연결 점검(B14 health_check)도 같은 물음을 써요.
 *
 * 이 파일은 그냥 자바스크립트예요(빌드 전에 형 바꾸기 없이 바로 돌아야 해서). 형은 checks.d.mts에 있어요.
 */

/** 엔진이 쓰는 방 둘: app = 안쪽 방(표 전부) · public = 바깥에서 닿는 방(V1에는 아무것도 두지 않아요) */
export const OUR_SCHEMAS = ["app", "public"];
/** 바깥 열쇠의 역할(Supabase) — 없는 DB(그냥 PostgreSQL)에서는 "누구나(PUBLIC)"만 봐요 */
export const OUTSIDE_ROLES = ["anon", "authenticated", "service_role"];

const WRITE_PRIVS = ["INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"];

/**
 * @param {import("postgres").Sql | import("postgres").TransactionSql} sql
 * @param {import("./checks.d.mts").Exposed} exposed db/exposed.json
 * @returns {Promise<import("./checks.d.mts").CheckReport>}
 */
export async function runChecks(sql, exposed = {}) {
  const allowSelect = new Set(exposed.tables_select ?? []);
  const allowFn = new Set(exposed.functions ?? []);
  /** @type {import("./checks.d.mts").Problem[]} */
  const problems = [];

  // 1. 잠금 규칙(RLS)이 꺼진 표
  const tables = await sql`
    select n.nspname as schema, c.relname as name, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    order by 1, 2`;
  for (const t of tables) {
    if (!t.rls) problems.push({ code: "rls_off", what: `${t.schema}.${t.name}`, text: `잠금 규칙(RLS)이 꺼진 표가 있어요: ${t.schema}.${t.name}` });
  }

  // 2. 안쪽 방(app)에 바깥 역할 · 누구나(PUBLIC)가 들어올 수 있나
  const usage = await sql`
    select r.rolname as role
    from pg_roles r
    where r.rolname = any(${OUTSIDE_ROLES}) and has_schema_privilege(r.oid, 'app', 'USAGE')
    union all
    select 'PUBLIC'
    from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
    where n.nspname = 'app' and a.grantee = 0`;
  for (const u of usage) {
    problems.push({ code: "schema_open", what: `app ← ${u.role}`, text: `안쪽 방(app)에 바깥 역할이 들어올 수 있어요: ${u.role}` });
  }

  // 3. 표 · 뷰에 바깥 역할이 가진 권한 — 쓰기는 언제나 0, 읽기는 exposed.json에 적힌 것만
  const privs = await sql`
    with rel as (
      select c.oid, n.nspname as schema, c.relname as name, c.relacl, c.relowner
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    )
    select rel.schema, rel.name, r.rolname as role, p.priv
    from rel
      cross join (select oid, rolname from pg_roles where rolname = any(${OUTSIDE_ROLES})) r
      cross join unnest(${["SELECT", ...WRITE_PRIVS]}::text[]) as p(priv)
    where (has_table_privilege(r.oid, rel.oid, p.priv) or (p.priv in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege(r.oid, rel.oid, p.priv))) -- 칸 하나만 열려 있어도 열린 것으로 봐요
    union all
    select rel.schema, rel.name, 'PUBLIC', a.privilege_type
    from rel, aclexplode(coalesce(rel.relacl, acldefault('r', rel.relowner))) a
    where a.grantee = 0
    order by 1, 2, 3, 4`;
  /** @type {Map<string, string[]>} */
  const writes = new Map();
  for (const p of privs) {
    const key = `${p.schema}.${p.name}`;
    if (p.priv === "SELECT") {
      const mayRead = (p.role === "anon" || p.role === "authenticated") && allowSelect.has(key);
      if (!mayRead) problems.push({ code: "table_read_open", what: `${key} ← ${p.role}`, text: `목록(db/exposed.json)에 없는 표가 바깥 역할에 읽히게 열려 있어요: ${key} ← ${p.role}` });
    } else {
      const k = `${key} ← ${p.role}`;
      writes.set(k, [...(writes.get(k) ?? []), p.priv]);
    }
  }
  for (const [k, list] of writes) {
    problems.push({ code: "table_write_open", what: k, text: `바깥 역할이 표를 직접 고칠 수 있어요(쓰기는 전부 서버를 거쳐야 해요): ${k} · ${list.join(" · ")}` });
  }

  // 4. 함수 — 바깥에서 부를 수 있는 것은 exposed.json에 적힌 것만 · 주인 권한으로 도는 함수는 찾는 길(search_path)을 박아 둬야 해요
  const fns = await sql`
    select p.oid, n.nspname as schema, p.proname as name, pg_get_function_identity_arguments(p.oid) as args,
      p.prosecdef as definer,
      coalesce((select bool_or(c like 'search_path=%') from unnest(p.proconfig) c), false) as path_fixed,
      coalesce((select array_agg(r.rolname order by r.rolname) from pg_roles r
                where r.rolname = any(${OUTSIDE_ROLES}) and has_function_privilege(r.oid, p.oid, 'EXECUTE')), '{}') as roles,
      exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = any(${OUR_SCHEMAS})
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    order by 1, 2, 3`;
  for (const f of fns) {
    const key = `${f.schema}.${f.name}(${f.args})`;
    const open = f.public_exec || f.roles.length > 0;
    if (open && !allowFn.has(key)) {
      const who = [...(f.public_exec ? ["PUBLIC"] : []), ...f.roles].join(", ");
      problems.push({ code: "function_open", what: `${key} ← ${who}`, text: `목록(db/exposed.json)에 없는 함수를 바깥 역할이 부를 수 있어요: ${key} ← ${who}` });
    }
    if (f.definer && !f.path_fixed) {
      problems.push({ code: "definer_path", what: key, text: `주인 권한으로 도는 함수에 찾는 길(search_path)이 박혀 있지 않아요: ${key}` });
    }
  }

  // 5. 잠금 규칙(정책) — 읽기 규칙만 둬요. 넣기 · 고치기 · 지우기 규칙이 하나라도 있으면 "브라우저 직접 쓰기 0"이 깨져요(D7 13장 D)
  const inner = exposed.inner_role ?? null;
  const policies = await sql`
    select n.nspname as schema, c.relname as tbl, p.polname as name, p.polcmd as cmd,
      coalesce((select array_agg(coalesce((select r.rolname from pg_roles r where r.oid = x), 'PUBLIC') order by 1) from unnest(p.polroles) x), '{}') as roles
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(${OUR_SCHEMAS})
    order by 1, 2, 3`;
  for (const p of policies) {
    const key = `${p.schema}.${p.tbl} · ${p.name}`;
    if (p.cmd !== "r") problems.push({ code: "policy_write", what: key, text: `읽기 말고 다른 일을 여는 잠금 규칙이 있어요(쓰기는 전부 서버를 거쳐야 해요): ${key}` });
    if (inner && !(p.roles.length === 1 && p.roles[0] === inner)) {
      problems.push({ code: "policy_role", what: key, text: `잠금 규칙이 안쪽 읽기 역할(${inner}) 말고 다른 역할에 걸려 있어요: ${key} ← ${p.roles.join(", ")}` });
    }
  }

  // 6. 안쪽 읽기 역할 — 서버가 "그 사람으로 내려가서" 읽을 때만 쓰는 역할이에요.
  //    로그인 못 함 · 힘 없음 · 바깥 역할이 갈아입을 수 없음 · 목록(db/exposed.json의 inner_*)에 적힌 표만 읽고 그 함수만 부름 · 쓰기 0
  let innerTables = 0;
  if (inner) {
    const wantSelect = new Set(exposed.inner_select ?? []);
    const wantFn = new Set(exposed.inner_functions ?? []);
    const [role] = await sql`
      select oid, rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication from pg_roles where rolname = ${inner}`;
    if (!role) {
      if (wantSelect.size || wantFn.size) problems.push({ code: "inner_role_missing", what: inner, text: `안쪽 읽기 역할(${inner})이 DB에 없어요 — 변경 파일이 다 적용됐는지 봐 주세요` });
    } else {
      const powers = ["rolcanlogin", "rolsuper", "rolbypassrls", "rolcreaterole", "rolcreatedb", "rolreplication"].filter((k) => role[k]);
      if (powers.length) problems.push({ code: "inner_role_power", what: `${inner} · ${powers.join(" · ")}`, text: `안쪽 읽기 역할(${inner})에 있으면 안 되는 힘이 있어요: ${powers.join(" · ")}` });

      const members = await sql`
        select r.rolname as role from pg_roles r
        where r.rolname = any(${[...OUTSIDE_ROLES, "authenticator"]}) and pg_has_role(r.oid, ${role.oid}::oid, 'MEMBER')`;
      for (const m of members) problems.push({ code: "inner_role_member", what: `${inner} ← ${m.role}`, text: `바깥 역할이 안쪽 읽기 역할로 갈아입을 수 있어요: ${m.role}` });

      const can = await sql`
        select n.nspname || '.' || c.relname as name, p.priv
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
          cross join unnest(${["SELECT", ...WRITE_PRIVS]}::text[]) as p(priv)
        where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p', 'v', 'm', 'f')
          and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
          and (has_table_privilege(${role.oid}::oid, c.oid, p.priv) or (p.priv in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege(${role.oid}::oid, c.oid, p.priv)))
        order by 1, 2`;
      const reads = new Set();
      /** @type {Map<string, string[]>} */
      const innerWrites = new Map();
      for (const c of can) {
        if (c.priv === "SELECT") reads.add(c.name);
        else innerWrites.set(c.name, [...(innerWrites.get(c.name) ?? []), c.priv]);
      }
      innerTables = reads.size;
      for (const [name, list] of innerWrites) problems.push({ code: "inner_write_open", what: `${name} ← ${inner}`, text: `안쪽 읽기 역할이 표를 고칠 수 있어요(읽기만 해야 해요): ${name} · ${list.join(" · ")}` });
      for (const name of reads) if (!wantSelect.has(name)) problems.push({ code: "inner_read_open", what: `${name} ← ${inner}`, text: `목록(db/exposed.json의 inner_select)에 없는 표를 안쪽 읽기 역할이 읽을 수 있어요: ${name}` });
      for (const name of wantSelect) if (!reads.has(name)) problems.push({ code: "inner_read_missing", what: `${name} ← ${inner}`, text: `목록(inner_select)에는 있는데 안쪽 읽기 역할이 읽을 수 없는 표예요: ${name}` });

      const exec = await sql`
        select p.oid
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = any(${OUR_SCHEMAS})
          and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
          and has_function_privilege(${role.oid}::oid, p.oid, 'EXECUTE')`;
      const execOids = new Set(exec.map((e) => String(e.oid)));
      const callable = new Set(fns.filter((f) => execOids.has(String(f.oid))).map((f) => `${f.schema}.${f.name}(${f.args})`));
      for (const key of callable) if (!wantFn.has(key)) problems.push({ code: "inner_function_open", what: `${key} ← ${inner}`, text: `목록(db/exposed.json의 inner_functions)에 없는 함수를 안쪽 읽기 역할이 부를 수 있어요: ${key}` });
      for (const key of wantFn) if (!callable.has(key)) problems.push({ code: "inner_function_missing", what: `${key} ← ${inner}`, text: `목록(inner_functions)에는 있는데 안쪽 읽기 역할이 부를 수 없는 함수예요: ${key}` });

      const [{ make }] = await sql`select has_schema_privilege(${role.oid}::oid, 'app', 'CREATE') as make`;
      if (make) problems.push({ code: "inner_role_power", what: `${inner} · app에 만들기`, text: `안쪽 읽기 역할이 안쪽 방(app)에 표 · 함수를 만들 수 있어요` });
    }
  }

  return {
    ok: problems.length === 0,
    problems,
    counts: {
      tables: tables.length,
      rls_off: problems.filter((p) => p.code === "rls_off").length,
      functions: fns.length,
      policies: policies.length,
      inner_tables: innerTables,
    },
  };
}
