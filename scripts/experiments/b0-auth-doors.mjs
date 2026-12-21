/**
 * B0 실험(로그인 쪽 · 실험 6 · 7 + X1-01) — "로그인 서비스의 문을 바깥에서 바로 두드려도 안 통하게" 하는 후보 셋을 차례로.
 * 자동 시험 안에서 띄운 Supabase 묶음(진짜 로그인 서비스 · 자료 길)에 돌려요. 결과는 D10 3장에.
 *
 * 묻는 것(D7 A16 ~ A18):
 *   A16 바깥에서 바로 가입 → 계정이 안 생겨야
 *   A17 바깥에서 바로 로그인 → 안 돼야(우리 잠금을 돌아가지 못해야)
 *   A18 로그인한 사람이 바깥에서 바로 비밀번호 · 안쪽 주소 바꾸기 → 안 바뀌어야
 *
 * 값은 찍지 않아요(상태 번호와 짧은 까닭만).
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";

const API = process.env.API_URL;
const ANON = process.env.PUBLISHABLE_KEY || process.env.ANON_KEY;
const SERVICE = process.env.SECRET_KEY || process.env.SERVICE_ROLE_KEY;
const JWT_SECRET = process.env.JWT_SECRET;
const DB_URL = process.env.DB_URL;
if (!API || !ANON || !SERVICE || !DB_URL) throw new Error("API_URL · ANON_KEY · SERVICE_ROLE_KEY · DB_URL이 있어야 해요(supabase status -o env)");
if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(API).hostname)) throw new Error("이 컴퓨터에 띄운 묶음에서만 돌려요");

const out = {};
const short = (v) => (typeof v === "string" ? v : JSON.stringify(v ?? "")).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<token>").slice(0, 140);
async function call(method, path, { key = ANON, bearer, body, headers } = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { apikey: key, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text };
  } catch (e) {
    return { status: 0, json: null, text: String(e?.message ?? e) };
  }
}
const say = (r) => `${r.status} ${short(r.json?.error_code ?? r.json?.code ?? r.json?.msg ?? r.json?.message ?? (r.status < 300 ? "ok" : r.text))}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function mint(claims) {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ aud: "authenticated", iat: now, exp: now + 300, ...claims });
  return `${head}.${body}.${createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url")}`;
}
const password = `P-${randomBytes(9).toString("base64url")}`;
const email = () => `u-${randomBytes(12).toString("hex")}@home.invalid`;
const adminCreate = (em, pw) => call("POST", "/auth/v1/admin/users", { key: SERVICE, bearer: SERVICE, body: { email: em, password: pw, email_confirm: true } });
const login = (em, pw) => call("POST", "/auth/v1/token?grant_type=password", { body: { email: em, password: pw } });

/* ── 설정 ── */
const settings = await call("GET", "/auth/v1/settings");
out["0 설정"] = { "새 가입 꺼짐": settings.json?.disable_signup ?? null, 상태: settings.status };

/* ── 후보 ① 새 가입을 끄고, 계정은 서버가 관리자 길로만 만듦(안쪽 주소는 짐작 못 하는 무작위) ── */
{
  const r = {};
  r["A16 바깥에서 바로 가입"] = say(await call("POST", "/auth/v1/signup", { body: { email: email(), password } }));
  const em = email();
  const made = await adminCreate(em, password);
  r["서버가 계정 만들기"] = say(made);
  const direct = await login(em, password);
  r["A17 안쪽 주소 + 비밀번호를 아는 사람이 바깥에서 바로 로그인"] = `${direct.status} ${direct.json?.access_token ? "로그인 됨" : short(direct.json?.error_code ?? direct.text)}`;
  // 로그인 표시 안에 안쪽 주소가 들어 있나(본인은 자기 표시를 읽을 수 있어요)
  const tok = direct.json?.access_token;
  let claims = {};
  try {
    claims = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString());
  } catch {}
  r["로그인 표시에 안쪽 주소가 실려 있나"] = claims.email === em;
  // 틀린 비밀번호를 몰아서 — 로그인 서비스가 스스로 몇 번에 막나
  const tries = await Promise.all(Array.from({ length: 40 }, () => login(em, "wrong-password-000")));
  const hist = {};
  for (const t of tries) hist[t.status] = (hist[t.status] ?? 0) + 1;
  r["A17 틀린 비밀번호 40번을 한꺼번에(상태별 개수)"] = hist;
  const after = await login(em, password);
  r["그 뒤 맞는 비밀번호로"] = `${after.status} ${after.json?.access_token ? "로그인 됨" : short(after.json?.error_code ?? after.text)}`;
  const tok2 = after.json?.access_token ?? tok;
  const newPw = `N-${randomBytes(9).toString("base64url")}`;
  const ch = await call("PUT", "/auth/v1/user", { bearer: tok2, body: { password: newPw } });
  r["A18 로그인한 사람이 바깥에서 바로 비밀번호 바꾸기"] = say(ch);
  r["바꾼 비밀번호로 바깥에서 로그인"] = (await login(em, newPw)).json?.access_token ? "로그인 됨(= 바뀌었어요)" : "안 됨";
  const em2 = email();
  const che = await call("PUT", "/auth/v1/user", { bearer: tok2, body: { email: em2 } });
  r["A18 안쪽 주소 바꾸기"] = `${say(che)} · 바뀐 주소로 로그인: ${(await login(em2, newPw)).json?.access_token ? "됨" : "안 됨"}`;
  const meta = await call("PUT", "/auth/v1/user", { bearer: tok2, body: { data: { role: "owner" } } });
  r["본인이 고칠 수 있는 덧칸에 role=owner 쓰기"] = `${say(meta)} → ${short(meta.json?.user_metadata)}`;
  out["후보 ① 새 가입 끄기 + 관리자 길"] = r;
}

/* ── 후보 ② 저장하는 비밀번호 = HMAC(서버만 아는 값, 친 비밀번호) ── */
{
  const r = {};
  const pepper = randomBytes(32);
  const stored = createHmac("sha256", pepper).update(password).digest("base64url");
  const em = email();
  r["서버가 계정 만들기"] = say(await adminCreate(em, stored));
  r["A17 바깥에서 진짜 비밀번호로 바로 로그인"] = (await login(em, password)).json?.access_token ? "로그인 됨" : "안 됨(통과)";
  const viaServer = await login(em, stored); // 우리 서버가 하는 일을 흉내
  r["우리 서버를 거친 로그인"] = viaServer.json?.access_token ? "됨" : "안 됨";
  const tok = viaServer.json?.access_token;
  const newPw = `N-${randomBytes(9).toString("base64url")}`;
  r["A18 그 로그인 표시로 바깥에서 바로 비밀번호 바꾸기"] = say(await call("PUT", "/auth/v1/user", { bearer: tok, body: { password: newPw } }));
  r["그 뒤 바깥에서 새 비밀번호로 바로 로그인(우리 잠금 · 기록을 다 건너뜀)"] = (await login(em, newPw)).json?.access_token ? "로그인 됨(= 뚫려요)" : "안 됨";
  r["그 뒤 우리 서버를 거친 로그인(옛 비밀번호)"] = (await login(em, stored)).json?.access_token ? "됨" : "안 됨(본인이 못 들어와요)";
  out["후보 ② 비밀번호에 서버 값 섞기"] = r;
}

/* ── 후보 ③ 로그인을 우리 서버가 직접 맡음(로그인 서비스에는 계정이 없음) ── */
{
  const r = {};
  r["A16 바깥에서 바로 가입"] = say(await call("POST", "/auth/v1/signup", { body: { email: email(), password } }));
  r["A17 바깥에서 바로 로그인(계정이 없음)"] = say(await login(email(), password));
  if (JWT_SECRET) {
    const mine = mint({ sub: randomUUID(), role: "authenticated" });
    r["우리 서버가 만든 표시로 로그인 서비스의 '내 정보' 읽기"] = say(await call("GET", "/auth/v1/user", { bearer: mine }));
    r["A18 우리 서버가 만든 표시로 비밀번호 바꾸기"] = say(await call("PUT", "/auth/v1/user", { bearer: mine, body: { password: "whatever-123456" } }));
    // 자료 길은 우리 서버가 만든 표시를 받아 주나(V2에서 브라우저가 DB 함수를 바로 부를 때 쓸 길)
    const sql = postgres(DB_URL, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await sql.unsafe(`
        create or replace function public.exp_b0_whoami() returns json language sql stable set search_path = '' as
          $$ select json_build_object('role', current_user, 'sub', current_setting('request.jwt.claims', true)::json ->> 'sub') $$;
        revoke all on function public.exp_b0_whoami() from public, anon;
        grant execute on function public.exp_b0_whoami() to authenticated;
        notify pgrst, 'reload schema';`);
      await new Promise((ok) => setTimeout(ok, 1500));
      const sub = randomUUID();
      const who = await call("POST", "/rest/v1/rpc/exp_b0_whoami", { bearer: mint({ sub, role: "authenticated" }), body: {} });
      r["자료 길이 우리 표시를 받아 주나(함수 부르기)"] = `${who.status} ${who.json?.role ?? short(who.text)} · sub 그대로: ${who.json?.sub === sub}`;
      r["표시 없이(손님) 같은 함수"] = say(await call("POST", "/rest/v1/rpc/exp_b0_whoami", { body: {} }));
      r["끝난 표시(exp 지남)로 같은 함수"] = say(await call("POST", "/rest/v1/rpc/exp_b0_whoami", { bearer: mint({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) - 60 }), body: {} }));
      r["역할을 service_role이라고 적은 표시(서명은 맞음)"] = (() => "서명 열쇠를 아는 서버만 만들 수 있어요 — 열쇠는 서버에만")();
    } finally {
      await sql.unsafe("drop function if exists public.exp_b0_whoami(); notify pgrst, 'reload schema';").catch(() => {});
      await sql.end();
    }
  } else r["표시 만들기"] = "JWT_SECRET이 없어서 건너뜀";
  out["후보 ③ 우리 서버가 로그인을 맡음"] = r;
}

/* ── 자료 길(Data API)로 안쪽 방(app)에 닿나 — 변경을 적용한 DB에서 ── */
{
  const r = {};
  const mine = JWT_SECRET ? mint({ sub: randomUUID(), role: "authenticated" }) : null;
  const probes = [["브라우저 열쇠(손님)", { key: ANON }], ...(mine ? [["로그인한 사람의 표시", { key: ANON, bearer: mine }]] : []), ["서버 열쇠(secret)", { key: SERVICE, bearer: SERVICE }]];
  for (const [label, opt] of probes) {
    r[`${label} → 안쪽 방의 변경 번호 표 읽기`] = say(await call("GET", "/rest/v1/schema_migrations?select=*", { ...opt, headers: { "accept-profile": "app" } }));
    r[`${label} → 바깥 방 이름으로 같은 표`] = say(await call("GET", "/rest/v1/schema_migrations?select=*", opt));
    r[`${label} → 안쪽 방에 넣기`] = say(await call("POST", "/rest/v1/schema_migrations", { ...opt, body: { id: 999, name: "x", checksum: "x", engine: "x" }, headers: { "content-profile": "app" } }));
  }
  out["자료 길로 안쪽 방 두드리기"] = r;
}

console.log(JSON.stringify(out, null, 1));
