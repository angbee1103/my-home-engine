/**
 * B0 실험(DB 쪽) — 결과는 프로젝트 문서 design/D10-backend-additions.md 3장에 적어요.
 * 돌리는 법: TEST_DATABASE_URL=… node scripts/experiments/b0-db.mjs   (시험용 DB에서만 · 끝나면 만든 것을 지워요)
 *
 *  ① 실험 12 — 쓰기 길 두 가지: (가) 우리 서버가 거래 하나로 / (나) DB 함수 하나로. 같은 일을 시켜 보고 견줘요.
 *  ② 로그인을 우리 서버가 맡을 때의 조각: 비밀번호 해시 한 번의 CPU 시간 · 로그인 표시로 "누구인가"를 읽는 물음 하나의 시간.
 *  ③ 서버가 "그 사람 역할로 내려가서" 잠금 규칙 아래에서 읽기: 되는지 · 얼마나 느려지는지(B1이 정할 것의 재료).
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL이 없어요");
if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname)) throw new Error("이 컴퓨터의 DB에서만 돌려요");
const sql = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
const S = "exp_b0";
const ms = (t) => Math.round((performance.now() - t) * 100) / 100;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const out = {};

await sql.unsafe(`
  drop schema if exists ${S} cascade; create schema ${S};
  create table ${S}.boards (id int primary key, writer text not null, deleted boolean not null default false);
  create table ${S}.posts (id serial primary key, board_id int not null, author text not null, title text not null, vis text not null);
  create table ${S}.audit (id serial primary key, who text, what text);
  insert into ${S}.boards values (1, 'member', false);
`);

/* ── ① 쓰기 길 ───────────────────────────────────────────── */
// 같은 일: 게시판을 읽고(지워졌나 · 누가 쓸 수 있나) → 권한 확인 → 글 한 줄 + 기록 한 줄. title이 "boom"이면 중간에 실패.
const can = (role, board) => !board.deleted && (board.writer === "member" ? ["member", "co", "owner"].includes(role) : role === "owner");

// (가) 우리 서버가 거래 하나로 — 권한 · 값 검사는 화면과 같은 자바스크립트 함수
// DB를 오가는 횟수: begin → 읽기(잠금) → 쓰기 묶음(한 번에 보냄) → commit = 4번
async function wayA(role, title) {
  return sql.begin(async (tx) => {
    const [board] = await tx`select id, writer, deleted from ${sql(S)}.boards where id = 1 for share`;
    if (!board || !can(role, board)) return { ok: false, error: "forbidden" };
    if (title.length < 1 || title.length > 100) return { ok: false, error: "invalid" };
    const [[post]] = await Promise.all([
      tx`insert into ${sql(S)}.posts (board_id, author, title, vis) values (1, ${role}, ${title}, 'all') returning id`,
      tx`insert into ${sql(S)}.audit (who, what) values (${role}, 'post.create')`,
      title === "boom" ? tx`select 1/0` : tx`select 1`,
    ]);
    return { ok: true, data: { id: post.id } };
  });
}

// (나) DB 함수 하나로 — 같은 규칙을 SQL로 한 번 더 써야 해요
await sql.unsafe(`
  create function ${S}.post_create(p_role text, p_title text) returns jsonb language plpgsql security definer set search_path = '' as $$
  declare b ${S}.boards; new_id int;
  begin
    select * into b from ${S}.boards where id = 1 for share;
    if b.id is null or b.deleted or not (case when b.writer = 'member' then p_role in ('member','co','owner') else p_role = 'owner' end) then
      return jsonb_build_object('ok', false, 'error', 'forbidden');
    end if;
    if char_length(p_title) < 1 or char_length(p_title) > 100 then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
    insert into ${S}.posts (board_id, author, title, vis) values (1, p_role, p_title, 'all') returning id into new_id;
    insert into ${S}.audit (who, what) values (p_role, 'post.create');
    if p_title = 'boom' then perform 1/0; end if;
    return jsonb_build_object('ok', true, 'data', jsonb_build_object('id', new_id));
  end $$;
`);
const wayB = async (role, title) => (await sql`select ${sql(S)}.post_create(${role}, ${title}) as r`)[0].r;

const count = async () => (await sql`select (select count(*) from ${sql(S)}.posts)::int as p, (select count(*) from ${sql(S)}.audit)::int as a`)[0];
for (const [name, fn] of [["A", wayA], ["B", wayB]]) {
  await sql.unsafe(`truncate ${S}.posts, ${S}.audit`);
  const okRes = await fn("member", "안녕");
  const denied = await fn("guest", "안녕");
  const boom = await fn("member", "boom").then(() => "no error", (e) => e.code);
  const after = await count();
  const t = [];
  for (let i = 0; i < 200; i++) {
    const s = performance.now();
    await fn("member", `t${i}`);
    t.push(ms(s));
  }
  const s = performance.now();
  await Promise.all(Array.from({ length: 200 }, (_, i) => fn("member", `c${i}`)));
  out[`write_${name}`] = {
    됨: okRes.ok, 거절: denied.error, "성공 1 · 거절 1 · 중간 실패 1 뒤 남은 줄(글 · 기록)": `${after.p} · ${after.a}`, "중간 실패 코드": boom,
    "한 번(가운데 값 ms)": median(t), "200개 동시에(ms)": ms(s), "DB를 오간 횟수": name === "A" ? 4 : 1,
  };
}

/* ── ② 로그인 조각 ────────────────────────────────────────── */
const scryptAsync = promisify(scrypt);
for (const [label, N] of [["N=2^14", 16384], ["N=2^15", 32768], ["N=2^16", 65536], ["N=2^17", 131072]]) {
  const salt = randomBytes(16);
  const cpu0 = process.cpuUsage();
  const s = performance.now();
  const key = await scryptAsync("practice-password-1234", salt, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const wall = ms(s);
  const cpu = process.cpuUsage(cpu0);
  const again = await scryptAsync("practice-password-1234", salt, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  out[`scrypt_${label}`] = { "걸린 시간(ms)": wall, "CPU(ms)": Math.round((cpu.user + cpu.system) / 1000), "쓰는 메모리(MB)": Math.round((128 * N * 8) / 1024 / 1024), 같은값: timingSafeEqual(key, again) };
}
await sql.unsafe(`
  create table ${S}.members (id uuid primary key default gen_random_uuid(), role text not null, delegate jsonb not null default '{}', valid_after timestamptz not null default '-infinity');
  create table ${S}.sessions (token_hash bytea primary key, member_id uuid not null references ${S}.members(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, keep boolean not null);
  insert into ${S}.members (role) select 'member' from generate_series(1, 30);
  insert into ${S}.sessions (token_hash, member_id, expires_at, keep) select sha256(m.id::text::bytea || g::text::bytea), m.id, now() + interval '30 days', true from ${S}.members m, generate_series(1, 5) g;
`);
const [one] = await sql`select token_hash from ${sql(S)}.sessions limit 1`;
const who = [];
for (let i = 0; i < 300; i++) {
  const s = performance.now();
  await sql`select m.id, m.role, m.delegate, s.keep from ${sql(S)}.sessions s join ${sql(S)}.members m on m.id = s.member_id where s.token_hash = ${one.token_hash} and s.expires_at > now() and s.created_at >= m.valid_after`;
  who.push(ms(s));
}
out.session_lookup = { "누구인가 읽기 한 번(가운데 값 ms)": median(who), "줄 수": "멤버 30 · 로그인 150" };
// 비밀번호를 바꾸면: 그 사람의 로그인 줄을 지우면 다음 요청부터 손님(A12) — 지우는 물음 하나
const [m1] = await sql`select member_id from ${sql(S)}.sessions where token_hash = ${one.token_hash}`;
await sql`delete from ${sql(S)}.sessions where member_id = ${m1.member_id}`;
out.session_revoke = { "지운 뒤 같은 표시로 읽히는 줄": (await sql`select 1 from ${sql(S)}.sessions where token_hash = ${one.token_hash}`).length };

/* ── ③ 역할을 내려서 잠금 규칙 아래에서 읽기 ─────────────────── */
try {
  await sql.unsafe(`
    do $$ begin if not exists (select 1 from pg_roles where rolname = 'exp_b0_reader') then create role exp_b0_reader nologin; end if; end $$;
    grant exp_b0_reader to current_user;
    grant usage on schema ${S} to exp_b0_reader;
    create table ${S}.docs (id serial primary key, author text not null, vis text not null, body text not null);
    insert into ${S}.docs (author, vis, body) select 'u' || (g % 30), (array['all','member','private'])[1 + g % 3], repeat('가', 200) from generate_series(1, 20000) g;
    create index on ${S}.docs (id desc);
    alter table ${S}.docs enable row level security;
    grant select on ${S}.docs to exp_b0_reader;
    create policy read_docs on ${S}.docs for select to exp_b0_reader using (
      vis = 'all'
      or (vis = 'member' and current_setting('app.viewer_role', true) in ('member','co','owner'))
      or author = current_setting('app.viewer_id', true)
      or current_setting('app.viewer_role', true) = 'owner');
    analyze ${S}.docs;
  `);
  const page = (tx) => tx`select id, author, vis from ${sql(S)}.docs order by id desc limit 20`;
  const asServer = [];
  const asReader = [];
  let rowsGuest = 0;
  let rowsMember = 0;
  for (let i = 0; i < 200; i++) {
    let s = performance.now();
    await sql.begin(async (tx) => page(tx));
    asServer.push(ms(s));
    s = performance.now();
    await sql.begin(async (tx) => {
      const [, , rows] = await Promise.all([tx`set local role exp_b0_reader`, tx`select set_config('app.viewer_id', 'u7', true), set_config('app.viewer_role', 'member', true)`, page(tx)]);
      rowsMember = rows.filter((r) => r.vis === "private" && r.author !== "u7").length;
    });
    asReader.push(ms(s));
  }
  await sql.begin(async (tx) => {
    await tx`set local role exp_b0_reader`;
    await tx`select set_config('app.viewer_id', '', true), set_config('app.viewer_role', 'guest', true)`;
    rowsGuest = (await tx`select count(*)::int as n from ${sql(S)}.docs where vis <> 'all'`)[0].n;
    // 내려간 역할로는 설정 값을 바꿔 다른 사람인 척할 수 있나? (set_config는 누구나 부를 수 있어요 → 물음을 서버만 만든다는 것이 전제)
  });
  out.read_under_role = {
    됨: true, "서버 그대로 한 쪽 읽기(가운데 값 ms)": median(asServer), "역할을 내려서 한 쪽 읽기(가운데 값 ms)": median(asReader),
    "손님에게 읽힌 멤버 · 비공개 줄": rowsGuest, "멤버에게 읽힌 남의 비공개 줄": rowsMember,
  };
} catch (e) {
  out.read_under_role = { 됨: false, 코드: e.code, 글: String(e.message).slice(0, 120) };
}

const [{ v, su }] = await sql`select current_setting('server_version') as v, (select rolsuper from pg_roles where rolname = current_user) as su`;
out.where = { PostgreSQL: v, "DB 주인이 최고 관리자인가": su };
await sql.unsafe(`drop schema if exists ${S} cascade; revoke exp_b0_reader from current_user; drop role if exists exp_b0_reader;`).catch(() => {});
await sql.end();
console.log(JSON.stringify(out, null, 1));
