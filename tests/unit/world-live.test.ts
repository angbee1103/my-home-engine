import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cspPolicy, liveOrigins, supabaseOrigin } from "@/lib/security/headers";
import { startLink, type Deps, type LinkState, type WireOn } from "@/features/world/play/liveLink";
import { LIVE, RT_TOKEN, TYPING } from "@/lib/world/limits";
import { fits, readFix, readLine, readTyping, settle, typingIn, typingOut, typingText } from "@/lib/world/live";
import type { LivePass, MsgLine } from "@/lib/world/types";

/** 세계형 실시간(W2-②)의 셈 — 이어짐 · 쓰는 중 · 다시 잇기. 진짜 서비스는 tests/db/live-real.test.ts */
const l = (at: string, o: Partial<MsgLine> = {}): MsgLine => ({ id: at, kind: "chat", by: "char", char: "c1", name: "하나", text: "글", scope: "room", at, edited: false, gone: null, rev: null, to: [], dice: null, trade: null, media: [], ...o });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("온 줄", () => {
  it("모양이 맞는 것만 받고 모르는 칸은 버려요", () => {
    expect(readLine({ l: { ...l("1"), author: "x" }, prev: null, id: "?" })).toEqual({ l: l("1"), prev: null });
    for (const bad of [null, 3, {}, { l: null }, { l: { ...l("1"), text: 3 }, prev: null }, { l: l("1"), prev: 3 }, { l: { ...l("1"), scope: "all" }, prev: null }, { l: { ...l("1"), to: "c1" }, prev: null }]) expect(readLine(bad)).toBeNull();
    expect(readTyping({ c: "a", on: true, x: 1 })).toEqual({ c: "a", on: true });
    for (const bad of [null, {}, { c: 1, on: true }, { c: "a" }]) expect(readTyping(bad)).toBeNull();
  });
  it("이어짐: 이미 받은 줄 · 바로 다음 · 사이가 빔", () => {
    expect(fits("2", { l: l("2"), prev: "1" })).toBe("have");
    expect(fits("2", { l: l("3"), prev: "2" })).toBe("next");
    expect(fits("2", { l: l("3"), prev: "1" }), "사이의 못 보는 줄까지 받은 때").toBe("next");
    expect(fits("2", { l: l("4"), prev: "3" })).toBe("gap");
    expect(fits(undefined, { l: l("4"), prev: "3" })).toBe("gap");
    expect(fits(undefined, { l: l("1"), prev: null })).toBe("next");
  });
});

describe("차례가 바뀌어 온 줄", () => {
  const g = (at: string, prev: string | null) => ({ l: l(at), prev });
  it("앞 글이 마저 오면 다 이어지고 · 정말 빠진 것만 남아요", () => {
    expect(settle("1", [g("3", "2")])).toEqual({ cursor: "1", held: [g("3", "2")] });
    expect(settle("1", [g("4", "3"), g("3", "2"), g("2", "1")])).toEqual({ cursor: "4", held: [] });
    expect(settle("1", [g("5", "4"), g("2", "1")])).toEqual({ cursor: "2", held: [g("5", "4")] });
    expect(settle("9", [g("5", "4")]), "그사이 서버에서 받았으면").toEqual({ cursor: "9", held: [] });
  });
});

describe("쓰는 중", () => {
  it("이름과 조사 · 많으면 사람 수", () => {
    expect(typingText([])).toBe("");
    expect(typingText(["천현월"])).toBe("천현월이 쓰는 중…");
    expect(typingText(["별", "모래"])).toBe("별, 모래가 쓰는 중…");
    expect(typingText(Array.from({ length: TYPING.names + 1 }, (_, i) => `${i}`))).toBe(`${TYPING.names + 1}명이 쓰는 중…`);
  });
  it("보내기: 처음 한 번 · 오래 쓰면 가끔 · 쉬거나 지우면 멈춤 · 글을 보내면 조용히", () => {
    const out: string[] = [];
    const t = typingOut((c, on) => out.push(`${c}${on ? "+" : "-"}`));
    const go = (n: number) => {
      for (let i = 0; i < n; i++) {
        t.write("a", "글자");
        vi.advanceTimersByTime(500);
      }
    };
    go(TYPING.beatSec * 2 - 4);
    expect(out).toEqual(["a+"]);
    go(10);
    expect(out, "오래 쓰면 한 번 더").toEqual(["a+", "a+"]);
    vi.advanceTimersByTime(TYPING.idleSec * 1000);
    expect(out).toEqual(["a+", "a+", "a-"]);
    t.write("a", "x");
    t.write("a", " ");
    t.write("a", "x");
    t.write("b", "x");
    t.sent();
    vi.advanceTimersByTime(60_000);
    expect(out.slice(3)).toEqual(["a+", "a-", "a+", "a-", "b+"]);
  });
  it("받기: 소식이 끊기면 저절로 사라져요 · 다시 오는 사이(beatSec)보다 길어요", () => {
    expect(TYPING.showSec).toBeGreaterThan(TYPING.beatSec);
    const seen: string[][] = [];
    const t = typingIn((c) => seen.push(c));
    for (const [c, on] of [["a", true], ["b", true], ["a", true], ["b", false], ["z", false]] as const) t.got(c, on);
    expect(seen).toEqual([["a"], ["a", "b"], ["a"]]);
    vi.advanceTimersByTime(TYPING.showSec * 1000);
    expect(seen.at(-1)).toEqual([]);
  });
});

describe("이어져 있기", () => {
  const P = (o: object = {}): LivePass => ({ on: true, url: "u", key: "k", token: "t1", ttl: RT_TOKEN.ttlSec, hear: ["w:1:a", "w:1:t"], say: "w:1:t", marks: { a: null }, touch: null, rooms: [], ...o }) as LivePass;
  function kit(answers: (LivePass | "none" | "net")[]) {
    const log: string[] = [];
    const states: LinkState[] = [];
    let now: WireOn | null = null;
    let asked = 0;
    const d: Deps = {
      pass: async () => {
        const a = answers[Math.min(asked++, answers.length - 1)]!;
        return a === "net" ? null : a === "none" ? { ok: false, error: "notfound" } : { ok: true, data: a };
      },
      open: async (_p, on) => {
        now = on;
        log.push("open");
        return { auth: (p) => log.push(`auth ${p.token}`), say: (e, p) => log.push(`say ${e} ${JSON.stringify(p)}`), close: () => log.push("close") };
      },
      state: (s) => states.push(s),
      joined: () => log.push("joined"),
      last: (m, touch) => log.push(`last ${m.a} ${touch}`),
      line: (s, x) => log.push(`line ${s} ${x.l.id}`),
      fix: (x) => log.push(`fix ${x.id} ${x.rev}`),
      bump: (r) => log.push(`bump ${r}`),
      typing: (c, on) => log.push(`typing ${c} ${on}`),
      faces: (n) => log.push(`faces ${n.map((x) => x.id).join()}`),
      room: () => log.push("room"),
      gone: () => log.push("gone"),
    };
    return { log, states, link: startLink(d), on: () => now!, asked: () => asked, tick: (sec = 0) => vi.advanceTimersByTimeAsync(sec * 1000) };
  }

  it("붙으면 놓친 글 한 번 · 줄과 쓰는 중을 넘기고 · 끝나기 전에 새 출입증으로 갈아 끼워요", async () => {
    const k = kit([P(), P(), P({ token: "t2", marks: { a: "9" }, touch: "8" })]);
    await k.tick();
    k.on().joined();
    k.on().got("line", { l: l("1"), prev: null }, "a");
    k.on().got("typing", { c: "a", on: true }, "t");
    k.on().got("line", "엉뚱한 것", "a");
    k.link.say("c", true);
    expect(k.log).toEqual(["open", "joined", "line a 1", "typing a true", 'say typing {"c":"c","on":true}']);
    expect(k.states).toEqual(["wait", "on"]);
    await k.tick(RT_TOKEN.ttlSec - RT_TOKEN.renewBeforeSec);
    expect(k.log.slice(5)).toEqual(["auth t2", "last 9 8"]);
    k.link.stop();
  });
  it("귓속말 · 바뀐 줄 · 다른 방의 신호 — 온 채널과 같이 넘기고, 바뀐 때가 없는 '바뀐 줄'은 버려요", async () => {
    const k = kit([P()]);
    await k.tick();
    k.on().joined();
    k.on().got("line", { l: l("1", { scope: "chars", to: ["c1"] }), prev: null }, "c:c1");
    k.on().got("fix", { l: l("1", { rev: "5" }) }, "a");
    k.on().got("fix", { l: l("1") }, "a");
    k.on().bump("r2");
    expect(k.log.slice(2)).toEqual(["line c:c1 1", "fix 1 5", "bump r2"]);
    expect(readFix({ l: l("1", { rev: "5", text: "", gone: "gm" }) })).toMatchObject({ gone: "gm", text: "" });
    k.link.stop();
    k.on().bump("r3");
    expect(k.log.includes("bump r3"), "끊은 뒤의 신호").toBe(false);
  });
  it("구경꾼은 쓰는 중을 안 보내요 · 안 쓰는 홈은 한 번 묻고 끝", async () => {
    const a = kit([P({ say: null })]);
    await a.tick();
    a.on().joined();
    a.link.say("c", true);
    expect(a.log).toEqual(["open", "joined"]);
    a.link.stop();
    const b = kit([{ on: false }]);
    await b.tick(600);
    b.link.wake(true);
    await b.tick(600);
    expect([b.states, b.asked(), b.log]).toEqual([["wait", "off"], 1, []]);
  });
  it("방 소식: 화면을 새로 · 채널이 바뀌었으면 끊고 새로 붙고 · 빠졌으면 그만", async () => {
    const k = kit([P(), P(), P({ token: "t2" }), P({ hear: ["w:2:a", "w:2:t"] }), P({ hear: ["w:2:a", "w:2:t"] }), P({ hear: ["w:2:a", "w:2:t"] }), "none"]);
    await k.tick();
    const first = k.on();
    first.joined();
    first.got("room", {}, "a");
    await k.tick();
    expect(k.log.slice(2)).toEqual(["room", "auth t2", "last null null"]);
    first.got("room", {}, "a");
    await k.tick();
    expect(k.log.slice(5)).toEqual(["room", "close", "open"]);
    first.got("line", { l: l("늦은 옛 줄"), prev: null }, "a");
    first.down();
    k.on().joined();
    k.on().got("room", {}, "a");
    await k.tick();
    expect(k.log.slice(8), "새 채널에 붙은 뒤 방의 모습을 한 번 더").toEqual(["joined", "room", "room", "close", "gone"]);
    expect(k.states.at(-1)).toBe("off");
  });
  it("붙는 사이에 채널이 또 바뀌면: 붙은 뒤 한 번 더 보고 새 채널로 · 그대로면 이어진 채 · 못 물었으면 한 번만 다시", async () => {
    const two = { hear: ["w:2:a", "w:2:t"] };
    const k = kit([P(), P(two), P(two), P(two)]);
    await k.tick();
    k.on().joined(); // 옛 채널에 붙음 — 이 채널로는 이제 아무 소식도 안 와요
    await k.tick();
    expect(k.log).toEqual(["open", "joined", "close", "open"]);
    k.on().joined();
    await k.tick();
    expect([k.log.slice(4), k.asked(), k.states], "못 들은 방 소식의 몫도 한 번 · 그대로면 더 안 물어요").toEqual([["joined", "room"], 4, ["wait", "on", "wait", "on"]]);
    k.link.stop();
    // 다른 방의 신호 채널만 바뀌었으면 끊지 않고 맞춰요
    const b = kit([P(), P({ token: "t2", rooms: [{ id: "r2", topic: "w:9:b" }] })]);
    await b.tick();
    b.on().joined();
    await b.tick();
    expect(b.log).toEqual(["open", "joined", "auth t2"]);
    b.link.stop();
    const c = kit([P(), "net", P(two)]);
    await c.tick();
    c.on().joined();
    await c.tick(LIVE.checkSec);
    expect(c.log).toEqual(["open", "joined", "close", "open"]);
    c.link.stop();
    // 붙는 사이에 방에서 빠졌으면 그만
    const e = kit([P(), "none"]);
    await e.tick();
    e.on().joined();
    await e.tick();
    expect([e.log, e.states.at(-1)]).toEqual([["open", "joined", "close", "gone"], "off"]);
  });
  it("끊기면 점점 길게 다시 잇고 · 잠깐이면 [새 글 보기]가 안 나오고 · 계속 안 되면 멈춰요 · 돌아오면 다시", async () => {
    const k = kit([P()]);
    await k.tick();
    k.on().joined();
    k.on().down();
    await k.tick(1.3);
    k.on().joined();
    expect(k.states, "잠깐 끊긴 것").toEqual(["wait", "on", "wait", "on"]);
    for (let i = 0; i < 40; i++) {
      k.on().down();
      await k.tick(80);
    }
    expect(k.states.slice(4)).toEqual(["wait", "lost"]);
    const n = k.asked();
    expect(n).toBeLessThanOrEqual(LIVE.retrySec.length + 4); // 붙은 두 번은 채널을 한 번씩 더 봐요
    await k.tick(3600);
    expect(k.asked(), "멈춘 뒤에는 안 두드려요").toBe(n);
    k.link.wake(false);
    await k.tick();
    expect(k.asked()).toBe(n + 1);
    k.link.stop();
    await k.tick(3600);
    expect(k.asked()).toBe(n + 1);
  });
  it("붙기에 답이 없어도(멈춘 서버) 기다림에 끝이 있고 · 뒤로 간 탭은 끊어 둬요", async () => {
    const k = kit([P()]);
    await k.tick(LIVE.joinSec + 2);
    expect(k.asked()).toBe(2);
    k.on().joined();
    expect(k.asked(), "붙은 뒤 한 번 더").toBe(3);
    k.link.sleep();
    await k.tick(3600);
    expect(k.asked()).toBe(3);
    k.link.wake(false);
    await k.tick();
    expect(k.asked()).toBe(4);
    k.link.stop();
  });
});

describe("브라우저가 붙을 수 있는 주소(CSP)", () => {
  const env = { POSTGRES_URL: "postgres://postgres.abcdefghijklmnopqrst:p%40w@aws-0-x.pooler.supabase.com:6543/postgres" };
  it("공개 열쇠를 넣은 홈에서만 그 프로젝트의 wss 하나", () => {
    expect(supabaseOrigin(env)).toBe("https://abcdefghijklmnopqrst.supabase.co");
    expect(supabaseOrigin({ POSTGRES_URL: "postgres://postgres:x@db.abcdefghijklmnopqrst.supabase.co:5432/postgres" })).toBe("https://abcdefghijklmnopqrst.supabase.co");
    for (const bad of [{}, { POSTGRES_URL: "x" }, { SUPABASE_URL: "http://evil.example" }, { SUPABASE_URL: "javascript:1" }]) expect(supabaseOrigin(bad)).toBeNull();
    expect(liveOrigins(env)).toEqual([]);
    const o = liveOrigins({ ...env, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" });
    expect(o).toEqual(["wss://abcdefghijklmnopqrst.supabase.co"]);
    expect(cspPolicy(false, [], o)).toContain("connect-src 'self' blob: data: wss://abcdefghijklmnopqrst.supabase.co");
    expect(cspPolicy(false, [])).not.toContain("supabase");
  });
});
