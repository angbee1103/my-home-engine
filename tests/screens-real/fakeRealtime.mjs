/**
 * 화면 시험의 흉내 실시간 서버(W2-② · D11-W2-2) — 작업 공간과 자동 시험의 화면 시험에는 진짜 Supabase 실시간이 없어서, 같은 말투로 흉내 내요.
 * **누가 붙고 보내나는 흉내 내지 않고 DB에 물어요**: 진짜 서비스처럼 그 출입증의 사람이 되어 realtime.messages의 규칙을 그대로 봐요(서명 · 끝나는 때도 확인).
 * DB가 보낸 것(app.w_rt_send → realtime.send 흉내)은 notify로 듣고 그 채널에 나눠 줘요. 진짜 서비스로 하는 시험은 tests/db/live-real.test.ts예요.
 *
 * 환경 값: POSTGRES_URL · REALTIME_SIGNING_KEY(시험용) · FAKE_RT_PORT
 * 시험이 쓰는 문: POST /drop = 모두 끊기 · POST /deaf?on=1 = 나눠 주지 않기(글이 사라진 때) · POST /down?on=1 = 새로 붙지 못하게 · POST /slow?ms=1500 = 채널에 붙는 답을 그만큼 늦게(붙는 사이에 방이 바뀌는 때 — 0이면 원래대로)
 */
import { createPublicKey, verify } from "node:crypto";
import { createServer } from "node:http";
import postgres from "postgres";
import { WebSocketServer } from "ws";

const jwk = JSON.parse(process.env.REALTIME_SIGNING_KEY);
const pub = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: "jwk" });
const sql = postgres(process.env.POSTGRES_URL, { max: 6, prepare: false, onnotice: () => {} });
const PRE = "realtime:";
const socks = new Set();
let deaf = false;
let down = false;
let slow = 0;

function claimsOf(token) {
  try {
    const [h, b, s] = String(token).split(".");
    const head = JSON.parse(Buffer.from(h, "base64url"));
    const c = JSON.parse(Buffer.from(b, "base64url"));
    const good = head.alg === "ES256" && head.kid === jwk.kid && verify("sha256", Buffer.from(`${h}.${b}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
    return good && c.exp * 1000 > Date.now() ? c : null;
  } catch {
    return null;
  }
}
/** 그 사람이 되어 물어봐요(진짜 서비스가 하는 것과 같은 차례 — 줄을 넣어 보고 읽어 보고 없던 일로) */
async function may(claims, topic) {
  const out = { read: false, write: false };
  const undo = new Error("undo");
  await sql
    .begin(async (tx) => {
      await tx`select set_config('realtime.topic', ${topic}, true), set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
      const [m] = await tx`insert into realtime.messages (topic, extension) values (${topic}, 'broadcast') returning id`;
      await tx.unsafe("set local role authenticated");
      out.read = (await tx`select 1 from realtime.messages where id = ${m.id}`).length === 1;
      await tx.savepoint((s) => s`insert into realtime.messages (topic, extension) values (${topic}, 'broadcast')`).then(() => (out.write = true), () => {});
      throw undo;
    })
    .catch((e) => {
      if (e !== undo) console.error("may", e.message);
    });
  return out;
}
const send = (ws, ...m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const fan = (topic, event, payload, but) => {
  if (deaf) return;
  for (const ws of socks) {
    const ch = ws.chans.get(PRE + topic);
    if (ch && ws !== but) send(ws, null, null, PRE + topic, "broadcast", { type: "broadcast", event, payload });
  }
};
/** 보내기(두 번째 판의 묶음 꼴) — [종류 3, joinRef, ref, topic, event, meta 길이, 꼴] + 글 */
function readPush(buf) {
  const n = [buf[1], buf[2], buf[3], buf[4], buf[5]];
  let at = 7;
  const cut = (len) => buf.subarray(at, (at += len)).toString("utf8");
  const [, , topic, event] = [cut(n[0]), cut(n[1]), cut(n[2]), cut(n[3]), cut(n[4])];
  return { topic, event, payload: JSON.parse(buf.subarray(at).toString("utf8")) };
}

const http = createServer((q, r) => {
  const u = new URL(q.url, "http://x");
  if (q.method === "POST" && u.pathname === "/drop") socks.forEach((s) => s.terminate());
  if (q.method === "POST" && u.pathname === "/deaf") deaf = u.searchParams.get("on") === "1";
  if (q.method === "POST" && u.pathname === "/down") down = u.searchParams.get("on") === "1";
  if (q.method === "POST" && u.pathname === "/slow") slow = Math.min(5000, Math.max(0, Number(u.searchParams.get("ms")) || 0));
  r.end(JSON.stringify({ ok: true, socks: socks.size, chans: [...socks].flatMap((s) => [...s.chans.keys()]) }));
});
const wss = new WebSocketServer({ noServer: true });
http.on("upgrade", (q, sock, head) => {
  const u = new URL(q.url, "http://x");
  if (down || u.pathname !== "/realtime/v1/websocket" || !u.searchParams.get("apikey")) return sock.destroy();
  wss.handleUpgrade(q, sock, head, (ws) => {
    ws.chans = new Map();
    socks.add(ws);
    ws.on("close", () => socks.delete(ws));
    ws.on("message", async (raw, bin) => {
      if (bin) {
        const m = readPush(raw);
        const ch = ws.chans.get(m.topic);
        if (ch?.write) fan(m.topic.slice(PRE.length), m.event, m.payload, ws);
        return;
      }
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw.toString());
      const reply = (status, response = {}) => send(ws, joinRef, ref, topic, "phx_reply", { status, response });
      if (event === "heartbeat") return reply("ok");
      if (event === "phx_leave") return ws.chans.delete(topic), reply("ok");
      if (event === "phx_join") {
        if (!payload.config?.private) return reply("error", { reason: "PrivateOnly: This project only allows private channels" });
        if (slow) await new Promise((ok) => setTimeout(ok, slow));
        const c = claimsOf(payload.access_token);
        const can = c && (await may(c, topic.slice(PRE.length)));
        if (!can?.read) return reply("error", { reason: "Unauthorized: You do not have permissions to read from this Channel topic" });
        ws.chans.set(topic, { write: can.write, exp: c.exp, joinRef });
        return reply("ok", { postgres_changes: [] });
      }
      if (event === "access_token") {
        const ch = ws.chans.get(topic);
        const c = claimsOf(payload.access_token);
        const can = ch && c && (await may(c, topic.slice(PRE.length)));
        if (can?.read) return void ws.chans.set(topic, { ...ch, write: can.write, exp: c.exp });
        ws.chans.delete(topic);
        send(ws, ch?.joinRef ?? null, null, topic, "phx_close", {});
      }
    });
  });
});
// 출입증이 끝난 채널은 닫아요
setInterval(() => {
  for (const ws of socks) for (const [t, ch] of ws.chans) {
    if (ch.exp * 1000 >= Date.now()) continue;
    ws.chans.delete(t);
    send(ws, ch.joinRef, null, t, "phx_close", {});
  }
}, 1000);
// DB가 준비될 때까지 기다렸다 들어요
for (;;) {
  try {
    // 저장된 차례대로 하나씩 나눠 줘요(진짜 서비스도 같은 채널의 차례를 지켜요 — D11-W0-3 6장)
    let line = Promise.resolve();
    await sql.listen("v2_realtime", (id) => {
      line = line.then(async () => {
        const [m] = await sql`select topic, event, payload from realtime.messages where id = ${id}`;
        if (m) fan(m.topic, m.event, m.payload);
      });
    });
    break;
  } catch (e) {
    console.error("기다려요", e.message);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
http.listen(Number(process.env.FAKE_RT_PORT ?? 54399), "127.0.0.1", () => console.log("흉내 실시간 서버"));
