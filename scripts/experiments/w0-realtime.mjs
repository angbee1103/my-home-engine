/**
 * 실험 W0-③ — 실시간 길 A(28 문서 6-1 · D8 10장 V2-1 · V2-2 · X1-71): "내용을 비공개 실시간 채널에 실어 보내기"가
 * 우리 방식(로그인은 우리 서버 · Supabase의 로그인 서비스에 계정 없음 · 바깥 열쇠에 준 권한 0)에서 **안 새고** 되는지.
 *
 * 자동 시험(GitHub Actions)이 띄운 **진짜 Supabase 묶음**(DB + 실시간 서비스)에 대고 돌려요. 진짜 홈 · 시험용 홈과 상관없어요
 * (이 묶음의 열쇠는 누구나 아는 연습용 값). 배포본에 안 들어가는 실험 대본이에요 — 결과는 프로젝트 문서 design/D11-W0-3.md.
 *
 * 보는 것:
 *  1. DB 주인 역할이 실시간 표(realtime.messages)에 "듣기 규칙"을 달 수 있나(변경 파일이 할 일)
 *  2. 우리 서버가 만든 짧은 표시(JWT — 채널 이름 목록을 표시 안에 적음)로 그 채널에만 붙는가
 *     · 표시 없이 / 다른 방의 표시로 / 틀린 열쇠로 만든 표시로 / 표시에 없는 채널에 = 못 붙어야 해요
 *  3. 서버의 거래 안에서 보낸 글(realtime.send)이 **저장이 끝난 뒤에만** 가고, 없던 일이 된 거래의 글은 안 가는가
 *  4. 귓속말(캐릭터마다의 채널)이 방 채널 · 다른 캐릭터의 채널을 듣는 사람에게 안 가는가
 *  5. 브라우저가 채널에 직접 글을 보내면(보내기 규칙이 없음) 남에게 안 가는가 · 공개 채널로는 아무것도 안 새는가
 *  6. 표시가 끝나면 끊기는가 · 채널이 빠진 새 표시로 바꾸면 그때부터 안 들리는가(방에서 빠진 사람)
 *  8. 지운 글: 실시간 표에 남은 줄을 서버가 지울 수 있나 · 지운 뒤 다시 받기로 안 오나
 *  7. 빠르기(저장 → 도착) · 한꺼번에 200개의 차례 · 놓친 글 다시 받기(replay) · 실시간 표에 쌓이는 크기 · realtime.send 한 번의 시간
 *
 * 환경 값(자동 시험이 `supabase status -o env`로 넣어요): API_URL · DB_URL · ANON_KEY · JWT_SECRET
 */
import { createHmac } from "node:crypto";
import postgres from "postgres";

const { API_URL, DB_URL, ANON_KEY, JWT_SECRET } = process.env;
if (!API_URL || !DB_URL || !ANON_KEY || !JWT_SECRET) {
  console.error("API_URL · DB_URL · ANON_KEY · JWT_SECRET이 있어야 해요(자동 시험의 Supabase 묶음에서 돌려요).");
  process.exit(2);
}
if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(DB_URL).hostname)) {
  console.error("이 실험은 이 컴퓨터(자동 시험 안)의 Supabase 묶음에만 돌려요.");
  process.exit(2);
}

const { RealtimeClient } = await import("@supabase/realtime-js");
let transport;
if (typeof globalThis.WebSocket === "undefined") transport = (await import("ws")).default;

const sql = postgres(DB_URL, { max: 4, prepare: false, onnotice: (n) => notices.push(String(n.message ?? "")) });
const notices = [];
const WS = `${API_URL.replace(/^http/, "ws")}/realtime/v1`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");

/** 우리 서버가 만들 표시의 연습판: 역할 + 사람 + 끝나는 때 + **들을 수 있는 채널 목록(w_t)** */
function mint(topics, { sub = "m_exp_1", ttl = 300, secret = JWT_SECRET, role = "authenticated", extra = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ role, aud: "authenticated", sub, iat: now, exp: now + ttl, w_t: topics, ...extra });
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

const clients = [];
async function connect(token) {
  const box = { token };
  const client = new RealtimeClient(WS, { params: { apikey: ANON_KEY }, accessToken: async () => box.token, ...(transport ? { transport } : {}), timeout: 8000 });
  if (token) await client.setAuth(token);
  clients.push(client);
  return { client, box };
}

function listen(client, topic, { priv = true, replay = null } = {}) {
  const got = [];
  const broadcast = { self: false, ack: false, ...(replay ? { replay } : {}) };
  const ch = client.channel(topic, { config: { private: priv, broadcast } });
  ch.on("broadcast", { event: "msg" }, (m) => got.push({ at: performance.now(), payload: m.payload, meta: m.meta ?? null }));
  let states = [];
  const status = new Promise((res) => {
    const t = setTimeout(() => res(`TIMEOUT(${states.join(">")})`), 12000);
    ch.subscribe((s, err) => {
      states.push(s);
      if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
        clearTimeout(t);
        res(s + (err ? ` · ${String(err.message ?? err).slice(0, 160)}` : ""));
      }
    });
  });
  return { ch, got, status, states };
}

/** 서버가 거래 안에서 보내는 것과 같은 일 */
const send = (tx, topic, payload) => tx`select realtime.send(${tx.json(payload)}, 'msg', ${topic}, true)`;
const waitFor = async (pred, ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (pred()) return true;
    await sleep(25);
  }
  return pred();
};

const results = [];
const note = (id, must, ok, text) => {
  results.push({ id, must, ok, text });
  console.log(`${ok ? "✔" : must ? "✗" : "△"} ${id} ${text}`);
};

const ROOM = "w:r_exp_A";
const A = `${ROOM}:a`; // 방 전체 채널
const C1 = `${ROOM}:c:c_one`; // 캐릭터 c_one의 채널(귓속말)
const C2 = `${ROOM}:c:c_two`;
const G = `${ROOM}:g`; // GM 쪽 채널
const OTHER = "w:r_exp_B:a";

try {
  // ── 0. 이 묶음의 모양 ──
  const [v] = await sql`select version() as v, current_user as u, (select rolsuper from pg_roles where rolname = current_user) as su`;
  console.log(`DB: ${String(v.v).split(" ").slice(0, 2).join(" ")} · 역할 ${v.u}${v.su ? "(superuser)" : ""}`);
  const fns = await sql`select p.proname, pg_get_function_identity_arguments(p.oid) as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'realtime' and p.proname in ('send', 'topic', 'broadcast_changes', 'send_binary') order by 1`;
  console.log(`실시간 함수: ${fns.map((f) => `${f.proname}(${f.args})`).join(" · ") || "없음"}`);
  const pre = await sql`select policyname, cmd, roles::text as roles from pg_policies where schemaname = 'realtime' and tablename = 'messages'`;
  console.log(`실시간 표에 처음부터 있는 규칙: ${pre.map((p) => `${p.policyname}/${p.cmd}/${p.roles}`).join(" · ") || "0개"}`);
  const grants = await sql`select grantee, string_agg(privilege_type, ',' order by privilege_type) as p from information_schema.role_table_grants where table_schema = 'realtime' and table_name = 'messages' group by 1 order by 1`;
  console.log(`실시간 표의 권한: ${grants.map((g) => `${g.grantee}=${g.p}`).join(" · ")}`);

  // ── 1. 듣기 규칙 달기(DB 주인 역할로 · 두 번 돌려도 같은 결과) ──
  const POLICY = `
    do $$
    begin
      if not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'w_listen') then
        create policy w_listen on realtime.messages for select to authenticated
          using (
            realtime.messages.extension = 'broadcast'
            and (select realtime.topic()) in (
              select jsonb_array_elements_text(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'w_t', '[]'::jsonb))
            )
          );
      end if;
    end
    $$;`;
  let policyOk = true;
  try {
    await sql.unsafe(POLICY);
    await sql.unsafe(POLICY);
  } catch (e) {
    policyOk = false;
    console.log(`규칙 달기 오류: ${e.code} ${String(e.message).slice(0, 200)}`);
  }
  note("1 규칙", true, policyOk, "DB 주인 역할이 실시간 표에 듣기 규칙을 달 수 있어요(두 번 돌려도 같은 결과) · 보내기 규칙은 안 달아요");
  const [canSend] = await sql`select has_function_privilege(current_user, 'realtime.send(jsonb, text, text, boolean)', 'execute') as ok`;
  note("1 보내기", true, canSend.ok === true, "DB 주인 역할이 realtime.send를 부를 수 있어요");

  // ── 2. 붙기: 되는 것 · 안 되는 것 ──
  const tokA = mint([A, C1]); // 참여자(캐릭터 c_one의 주인)
  const tokB = mint([A, C2], { sub: "m_exp_2" }); // 같은 방의 다른 참여자
  const tokW = mint([A], { sub: "" }); // 구경꾼(손님 — 사람 번호 없음)
  const tokG = mint([A, G], { sub: "m_exp_gm" });
  const tokOther = mint([OTHER], { sub: "m_exp_3" }); // 다른 방의 사람

  const cA = await connect(tokA);
  const cB = await connect(tokB);
  const cW = await connect(tokW);
  const cG = await connect(tokG);
  const lA = listen(cA.client, A);
  const lA1 = listen(cA.client, C1);
  const lB = listen(cB.client, A);
  const lB2 = listen(cB.client, C2);
  const lW = listen(cW.client, A);
  const lG = listen(cG.client, A);
  const lGg = listen(cG.client, G);
  const st = await Promise.all([lA.status, lA1.status, lB.status, lB2.status, lW.status, lG.status, lGg.status]);
  console.log(`붙기: ${st.join(" | ")}`);
  note("2 되는 것", true, st.every((s) => s.startsWith("SUBSCRIBED")), "표시에 적힌 채널에는 붙어요(참여자 · 다른 참여자 · 구경꾼(사람 번호 없는 표시) · GM)");

  const deny = async (label, token, topic, opt) => {
    const c = await connect(token);
    const l = listen(c.client, topic, opt);
    const s = await l.status;
    return { label, s, l, c };
  };
  const d1 = await deny("표시에 없는 채널(다른 캐릭터의 귓속말)", tokA, C2);
  const d2 = await deny("표시에 없는 채널(GM 채널)", tokA, G);
  const d3 = await deny("다른 방의 표시", tokOther, A);
  const d4 = await deny("표시 없이(공개 열쇠만)", null, A);
  const d5 = await deny("틀린 열쇠로 만든 표시", mint([A], { secret: "wrong-secret-wrong-secret-wrong-secret-xx" }), A);
  const d6 = await deny("끝난 표시", mint([A], { ttl: -30 }), A);
  const d7 = await deny("역할을 anon으로 적은 표시", mint([A], { role: "anon" }), A);
  for (const d of [d1, d2, d3, d4, d5, d6, d7]) console.log(`  못 붙어야 함 — ${d.label}: ${d.s}`);
  note("2 안 되는 것", true, [d1, d2, d3, d4, d5, d6, d7].every((d) => !d.s.startsWith("SUBSCRIBED")), "표시에 없는 채널 · 다른 방의 표시 · 표시 없이 · 틀린 열쇠 · 끝난 표시 · anon 역할 = 못 붙어요");

  // ── 3. 저장이 끝난 뒤에만 · 없던 일이 된 거래의 글은 안 감 ──
  let gate;
  const hold = new Promise((r) => (gate = r));
  let committedAt = 0;
  const txp = sql.begin(async (tx) => {
    await send(tx, A, { n: "commit-1", body: "저장 뒤에만 가는 글" });
    await hold;
  });
  await sleep(1500);
  const early = lA.got.some((m) => m.payload?.n === "commit-1");
  gate();
  await txp;
  committedAt = performance.now();
  const arrived = await waitFor(() => lA.got.some((m) => m.payload?.n === "commit-1"), 8000);
  const lat = arrived ? Math.round(lA.got.find((m) => m.payload?.n === "commit-1").at - committedAt) : -1;
  note("3 저장 뒤", true, !early && arrived, `거래가 끝나기 전에는 안 가고(1.5초 기다림) 끝난 뒤에 가요 — 저장 → 도착 ${lat}ms`);
  try {
    await sql.begin(async (tx) => {
      await send(tx, A, { n: "rollback-1", body: "없던 일이 된 거래의 글" });
      throw new Error("undo");
    });
  } catch {}
  await sleep(2500);
  note("3 없던 일", true, !lA.got.some((m) => m.payload?.n === "rollback-1") && !lG.got.some((m) => m.payload?.n === "rollback-1"), "없던 일이 된 거래의 글은 아무에게도 안 가요");

  // ── 4. 귓속말: 받는 캐릭터의 채널 + GM 채널에만 ──
  await sql.begin(async (tx) => {
    await send(tx, C1, { n: "whisper-1", body: "CANARY-W0-귓속말" });
    await send(tx, G, { n: "whisper-1", body: "CANARY-W0-귓속말" });
  });
  const wOk = await waitFor(() => lA1.got.some((m) => m.payload?.n === "whisper-1") && lGg.got.some((m) => m.payload?.n === "whisper-1"), 8000);
  await sleep(1500);
  const leaked = [lA, lB, lB2, lW, lG, d1.l, d2.l, d3.l, d4.l, d5.l].filter((l) => l.got.some((m) => JSON.stringify(m.payload).includes("CANARY-W0-귓속말"))).length;
  note("4 귓속말", true, wOk && leaked === 0, `귓속말은 받는 캐릭터의 채널 · GM 채널에만 가요(방 채널 · 다른 캐릭터 · 구경꾼 · 못 붙은 연결에 실린 수 ${leaked})`);

  // ── 5. 브라우저가 직접 보내기 · 공개 채널 ──
  const before5 = lA.got.length + lB.got.length + lG.got.length;
  let sendRes = "";
  try {
    sendRes = String(await lW.ch.send({ type: "broadcast", event: "msg", payload: { n: "client-1", body: "CANARY-W0-브라우저가-보냄" } }));
  } catch (e) {
    sendRes = `오류 ${String(e.message).slice(0, 80)}`;
  }
  // 공개 채널(같은 이름): 누구나 붙을 수 있지만 서버는 거기로 아무것도 안 보내요 — 붙어서 듣기 · 거기에 보내기
  const cPub = await connect(null);
  const lPub = listen(cPub.client, A, { priv: false });
  const pubStatus = await lPub.status;
  try {
    await lPub.ch.send({ type: "broadcast", event: "msg", payload: { n: "public-1", body: "CANARY-W0-공개-채널" } });
  } catch {}
  await sql.begin((tx) => send(tx, A, { n: "after-public", body: "비공개 채널로 간 글" }));
  await waitFor(() => lA.got.some((m) => m.payload?.n === "after-public"), 8000);
  await sleep(1500);
  // 실시간 서비스의 HTTP 보내기 길로도(표시를 가진 참여자가 · 공개 열쇠만으로) — 보내기 규칙이 없으니 비공개 채널에는 못 실려야 해요
  const httpSend = async (token, priv, tag) => {
    try {
      const r = await fetch(`${API_URL}/realtime/v1/api/broadcast`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: ANON_KEY, authorization: `Bearer ${token ?? ANON_KEY}` },
        body: JSON.stringify({ messages: [{ topic: A, event: "msg", payload: { n: tag, body: "CANARY-W0-HTTP로-보냄" }, private: priv }] }),
      });
      return r.status;
    } catch (e) {
      return `오류 ${String(e.message).slice(0, 60)}`;
    }
  };
  const http = [await httpSend(tokA, true, "http-1"), await httpSend(null, true, "http-2"), await httpSend(tokA, false, "http-3")];
  await sleep(1500);
  const forgedHttp = [lA, lB, lG, lA1, lW].filter((l) => l.got.some((m) => JSON.stringify(m.payload).includes("CANARY-W0-HTTP로-보냄"))).length;
  note("5 HTTP로 보내기", true, forgedHttp === 0, `HTTP 보내기 길(참여자의 표시로 비공개 · 공개 열쇠만으로 비공개 · 참여자의 표시로 공개)의 답 ${http.join(" · ")} — 비공개 채널을 듣는 사람에게 실린 수 ${forgedHttp}`);

  const forged = [lA, lB, lG, lA1].filter((l) => l.got.some((m) => /CANARY-W0-(브라우저가-보냄|공개-채널)/.test(JSON.stringify(m.payload)))).length;
  // 공개 채널에서는 브라우저끼리 보낸 글(public-1 · http-3)이 서로 들려요(공개 채널이니까) — 볼 것은 "서버가 비공개로 보낸 글"이 거기로 새는지
  const pubTags = lPub.got.map((m) => String(m.payload?.n));
  const pubHeard = pubTags.filter((t) => t !== "public-1" && t !== "http-3").length;
  console.log(`  공개 채널에서 들린 것: ${pubTags.join(" · ") || "없음"}`);
  note("5 직접 보내기", true, forged === 0, `브라우저가 비공개 채널 · 공개 채널에 보낸 글은 비공개 채널을 듣는 사람에게 안 가요(send의 답: ${sendRes} · 실린 수 ${forged} · 그사이 정상 글 ${lA.got.length + lB.got.length + lG.got.length - before5}개)`);
  note("5 공개 채널", true, pubHeard === 0, `같은 이름의 공개 채널(붙기: ${pubStatus})에는 서버가 보낸 글이 하나도 안 가요(서버 글이 들린 수 ${pubHeard}) — 다만 공개 채널은 공개 열쇠만 있으면 누구나 서로 보내고 들어요 → 진짜 프로젝트에서는 공개 채널을 꺼요`);

  // ── 6. 방에서 빠진 사람: 채널이 빠진 새 표시로 바꾸면 · 표시가 끝나면 ──
  const cR = await connect(mint([A], { sub: "m_exp_r", ttl: 300 }));
  const lR = listen(cR.client, A);
  const rs = await lR.status;
  await sql.begin((tx) => send(tx, A, { n: "r-before" }));
  const rBefore = await waitFor(() => lR.got.some((m) => m.payload?.n === "r-before"), 8000);
  cR.box.token = mint([], { sub: "m_exp_r", ttl: 300 }); // 방이 빠진 새 표시
  await cR.client.setAuth(cR.box.token);
  await sleep(2500);
  await sql.begin((tx) => send(tx, A, { n: "r-after" }));
  await waitFor(() => lA.got.some((m) => m.payload?.n === "r-after"), 8000);
  await sleep(2000);
  const rAfter = lR.got.some((m) => m.payload?.n === "r-after");
  note("6 새 표시", false, rs.startsWith("SUBSCRIBED") && rBefore && !rAfter, `채널이 빠진 새 표시로 바꾸면 그때부터 안 들려요(바꾸기 전 들림 ${rBefore} · 바꾼 뒤 들림 ${rAfter} · 채널 상태 ${lR.states.join(">")})`);

  const TTL = 20;
  const cE = await connect(mint([A], { sub: "m_exp_e", ttl: TTL }));
  // 이 연결은 표시를 새로 받지 않아요(방에서 빠진 사람은 서버가 새 표시를 안 줘요)
  const lE = listen(cE.client, A);
  const es = await lE.status;
  const t0 = performance.now();
  await sql.begin((tx) => send(tx, A, { n: "e-before" }));
  const eBefore = await waitFor(() => lE.got.some((m) => m.payload?.n === "e-before"), 8000);
  let cutAfter = -1;
  for (let i = 0; i < 16; i++) {
    await sleep(5000);
    const tag = `e-${i}`;
    await sql.begin((tx) => send(tx, A, { n: tag }));
    await waitFor(() => lA.got.some((m) => m.payload?.n === tag), 5000);
    await sleep(700);
    if (!lE.got.some((m) => m.payload?.n === tag)) {
      cutAfter = Math.round((performance.now() - t0) / 1000);
      break;
    }
  }
  note("6 끝난 표시", false, es.startsWith("SUBSCRIBED") && eBefore && cutAfter > 0, `${TTL}초짜리 표시: 붙은 지 ${cutAfter}초 무렵부터 안 들려요(-1이면 80초 넘게 들림 · 채널 상태 ${lE.states.join(">")})`);

  // ── 7. 빠르기 · 차례 · 크기 ──
  const lats = [];
  for (let i = 0; i < 30; i++) {
    const tag = `lat-${i}`;
    await sql.begin((tx) => send(tx, A, { n: tag, body: "가".repeat(200) }));
    const at = performance.now();
    await waitFor(() => lA.got.some((m) => m.payload?.n === tag), 5000);
    const m = lA.got.find((x) => x.payload?.n === tag);
    if (m) lats.push(m.at - at);
    await sleep(60);
  }
  lats.sort((a, b) => a - b);
  note("7 빠르기", false, lats.length === 30, `저장 → 도착(200자 글 30번): 가운데 ${Math.round(lats[Math.floor(lats.length / 2)] ?? -1)}ms · 가장 느린 ${Math.round(lats[lats.length - 1] ?? -1)}ms · 받은 수 ${lats.length}/30`);

  const start = lA.got.length;
  const sendT0 = performance.now();
  for (let i = 0; i < 200; i++) await sql.begin((tx) => send(tx, A, { n: `seq-${i}`, i }));
  const sendMs = (performance.now() - sendT0) / 200;
  await waitFor(() => lA.got.filter((m) => String(m.payload?.n).startsWith("seq-")).length >= 200, 15000);
  const seqs = lA.got.slice(start).filter((m) => String(m.payload?.n).startsWith("seq-")).map((m) => m.payload.i);
  const inOrder = seqs.every((x, i) => i === 0 || x > seqs[i - 1]);
  note("7 차례", false, seqs.length === 200 && inOrder, `연달아 200개: 받은 수 ${seqs.length}/200 · 보낸 차례대로 ${inOrder} · 거래 하나(보내기 포함) ${sendMs.toFixed(2)}ms`);

  const oneT0 = performance.now();
  await sql.begin(async (tx) => {
    for (let i = 0; i < 200; i++) await tx`select 1`;
  });
  const base = (performance.now() - oneT0) / 200;
  const callT0 = performance.now();
  await sql.begin(async (tx) => {
    for (let i = 0; i < 200; i++) await send(tx, `${ROOM}:void`, { i });
  });
  const per = (performance.now() - callT0) / 200;
  console.log(`realtime.send 한 번 ${per.toFixed(2)}ms(빈 물음 ${base.toFixed(2)}ms)`);

  const [size] = await sql`select count(*)::int as n, coalesce(avg(pg_column_size(m.*)), 0)::int as row, pg_total_relation_size('realtime.messages')::int as total from realtime.messages m`;
  const parts = await sql`select c.relname, pg_total_relation_size(c.oid)::int as bytes from pg_inherits i join pg_class c on c.oid = i.inhrelid where i.inhparent = 'realtime.messages'::regclass order by 1`;
  console.log(`실시간 표: ${size.n}줄 · 줄 평균 ${size.row}B · 조각(하루마다) ${parts.map((p) => `${p.relname}=${Math.round(p.bytes / 1024)}KB`).join(" · ")}`);

  // 놓친 글 다시 받기(replay): 새 연결이 "방금 전부터"를 달라고 하면
  const since = Date.now() - 60_000;
  const cP = await connect(mint([A], { sub: "m_exp_p" }));
  const lP = listen(cP.client, A, { replay: { since, limit: 25 } });
  const ps = await lP.status;
  await sleep(2500);
  const replayed = lP.got.filter((m) => m.meta?.replayed).length;
  note("7 다시 받기", false, ps.startsWith("SUBSCRIBED") && replayed > 0, `새로 붙으며 지난 1분의 글을 달라고 함(replay): 붙기 ${ps} · 다시 받은 수 ${replayed}(끝 25) · 받은 것 전체 ${lP.got.length}`);
  // 못 붙는 사람이 replay로 지난 글을 받아 가지 못하는지
  const cQ = await connect(tokOther);
  const lQ = listen(cQ.client, A, { replay: { since, limit: 25 } });
  const qs = await lQ.status;
  await sleep(1500);
  note("7 다시 받기(막힘)", true, !qs.startsWith("SUBSCRIBED") && lQ.got.length === 0, `다른 방의 표시로 replay를 달라고 하면 못 붙고 받은 글 0(붙기 ${qs} · 받은 수 ${lQ.got.length})`);

  // 지운 글(D7 N9 "지운 메시지의 글은 서버에도 없음"): 실시간 표는 보낸 글을 며칠 보관해요 → 지우는 문이 그 줄도 같이 지워야 해요
  await sql.begin((tx) => send(tx, A, { n: "del-1", id: "m_del_1", body: "CANARY-W0-지운-글" }));
  await waitFor(() => lA.got.some((m) => m.payload?.n === "del-1"), 8000);
  let delCount = -1;
  try {
    delCount = (await sql`delete from realtime.messages where topic = ${A} and extension = 'broadcast' and payload ->> 'id' = 'm_del_1'`).count;
  } catch (e) {
    console.log(`실시간 표에서 지우기 오류: ${e.code} ${String(e.message).slice(0, 160)}`);
  }
  const cD = await connect(mint([A], { sub: "m_exp_d" }));
  const lD = listen(cD.client, A, { replay: { since: Date.now() - 30_000, limit: 100 } });
  const ds = await lD.status;
  await sleep(2500);
  const delSeen = lD.got.some((m) => JSON.stringify(m.payload).includes("CANARY-W0-지운-글"));
  note("8 지운 글", true, delCount >= 1 && ds.startsWith("SUBSCRIBED") && !delSeen, `DB 주인 역할이 실시간 표의 그 줄을 지울 수 있고(지운 줄 ${delCount}) · 지운 뒤에는 다시 받기(replay)로도 안 와요(받은 것 ${lD.got.length}개 가운데 지운 글 ${delSeen ? "있음" : "없음"})`);

  // 크기: 200자 글 500개가 실시간 표에 차지하는 자리(보관하는 며칠 동안 DB 크기에 얹혀요)
  let hs = 4242;
  const hangul = (len) => {
    let out = "";
    for (let k = 0; k < len; k++) {
      hs = (hs * 1103515245 + 12345) & 0x7fffffff;
      out += k % 7 === 6 ? " " : String.fromCharCode(0xac00 + (hs % 11172));
    }
    return out;
  };
  const sizeOf = async () => (await sql`select coalesce(sum(pg_total_relation_size(i.inhrelid)), 0)::bigint as b from pg_inherits i where i.inhparent = 'realtime.messages'::regclass`)[0].b;
  const b0 = Number(await sizeOf());
  await sql.begin(async (tx) => {
    for (let i = 0; i < 500; i++) await send(tx, `${ROOM}:size`, { id: `m_size_${i}`, k: "chat", who: "c_one", name: "이름", at: new Date().toISOString(), body: hangul(200) });
  });
  const b1 = Number(await sizeOf());
  console.log(`실시간 표의 자리: 200자 글 한 줄에 약 ${Math.round((b1 - b0) / 500)}B(색인 포함 · 500줄 평균)`);

  // 실시간 표를 표시의 역할로 직접 읽기(자료 길이 꺼져 있어 길은 없지만, 규칙 자체가 무엇을 내주는지)
  const direct = await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ role: "authenticated", w_t: [A] })}, true)`;
    await tx.unsafe("set local role authenticated");
    try {
      return (await tx`select count(*)::int as n from realtime.messages`)[0].n;
    } catch (e) {
      return `거절(${e.code})`;
    }
  });
  console.log(`표시의 역할로 실시간 표를 직접 읽으면: ${direct}(realtime.topic()이 비어 있을 때의 답 — 채널에 붙는 길 밖에서는 규칙이 아무 줄도 안 내줘야 해요)`);
  note("7 직접 읽기", true, direct === 0 || String(direct).startsWith("거절"), `채널에 붙는 길 밖에서 실시간 표를 직접 읽으면 0줄 또는 거절(${direct})`);

  if (notices.length) console.log(`DB가 알린 말(${notices.length}): ${[...new Set(notices)].slice(0, 5).join(" | ").slice(0, 400)}`);
} catch (e) {
  console.log(`실험이 중간에 멈췄어요: ${e?.code ?? ""} ${String(e?.stack ?? e).slice(0, 600)}`);
  results.push({ id: "실험", must: true, ok: false, text: "중간에 멈춤" });
} finally {
  for (const c of clients) {
    try {
      c.disconnect();
    } catch {}
  }
  await sql.end({ timeout: 2 }).catch(() => {});
}

const bad = results.filter((r) => r.must && !r.ok);
const soft = results.filter((r) => !r.must && !r.ok);
console.log(`\n결과: 꼭 지켜야 하는 줄 ${results.filter((r) => r.must).length}개 가운데 ${bad.length}개 실패 · 재 본 줄 ${results.filter((r) => !r.must).length}개 가운데 ${soft.length}개가 기대와 다름`);
process.exit(bad.length ? 1 : 0);
