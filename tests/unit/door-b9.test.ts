import { beforeEach, describe, expect, it } from "vitest";
import { LOG_CHUNK, LOG_LIMITS } from "@/lib/config/limits";
import * as door from "@/lib/data/fake";
import type { LogLine } from "@/lib/data/log";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, setSession } from "@/lib/data/fake/store";
import type { LogDetail, LogParts } from "@/lib/data/types";
import { firstKeys, frontierOf, headBytes, headOf, nextKeys, packLog, visibleLines } from "@/lib/log/parts";
import { logItemsOf } from "@/features/boards/session/log/useLogItems";
import { sendParts } from "@/features/boards/session/log/import/send";

/**
 * 백엔드 B9 — 로그 묶음(lib/log/parts.ts · 24 문서 8장 ⑤) · 가짜 문 쪽.
 * 서버 문과 같은 답인지는 tests/db/logs.test.ts가 봐요. 여기서는 DB 없이 도는 몫(묶는 계산 · 나눠 받는 차례 · 가짜 문의 나눠 받기)을 봐요.
 */
const as = (id: string | null) => {
  setSession({ id, keepLogin: false });
  clearPasses();
};
beforeEach(() => {
  _resetAllForTests();
  as(PEOPLE.member1);
});

/** 지어낸 줄(차례 매김) — 잡담이 대부분 · 장은 메인 · 잡담 줄 둘 다에 · 가끔 아주 긴 줄 */
function lines(n: number, chatShare = 0.85, seed = 3): LogLine[] {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, (_, i) => {
    const chat = rnd() < chatShare;
    const l: LogLine = { ord: i, at: null, tab: chat ? "chat" : "main", who: chat ? "잡" : "KP", kind: "say", text: "가".repeat(chat ? 5 : rnd() < 0.02 ? 3900 : 150) };
    if (i % 250 === 0) l.chapter = `장${i}`;
    return l;
  });
}

describe("묶기(packLog)", () => {
  it("메인 · 잡담을 따로 · 줄 수 · 크기 끝을 지키고 · 다 이으면 처음 줄 그대로", () => {
    const all = lines(4000);
    const p = packLog(all);
    expect(p.total).toBe(4000);
    for (const c of p.chunks) {
      expect(c.lines.every((l) => l.tab === c.tab)).toBe(true);
      expect(c.n).toBe(c.lines.length);
      expect(c.n).toBeLessThanOrEqual(LOG_CHUNK.lines);
      // 한 줄만으로 끝을 넘는 줄은 없으니(줄 하나 ≤ LOG_LIMITS.text) 묶음 크기는 끝 안
      expect(c.bytes).toBeLessThanOrEqual(LOG_CHUNK.bytes);
      expect(c.first).toBe(c.lines[0]!.ord);
      expect(c.last).toBe(c.lines[c.n - 1]!.ord);
    }
    const back = p.chunks.flatMap((c) => c.lines).sort((a, b) => a.ord - b.ord);
    expect(back).toEqual(all);
    // 이름은 메인 → 잡담 · 번호 차례
    const keys = p.chunks.map((c) => c.key);
    const mains = keys.filter((k) => k.startsWith("main:"));
    expect(keys).toEqual([...mains, ...keys.filter((k) => k.startsWith("chat:"))]);
    expect(mains).toEqual(mains.map((_, i) => `main:${i}`));
  });

  it("판: 같은 줄이면 같고 · 한 글자만 달라도 달라요 · 빈 로그는 빈 판", () => {
    const a = lines(500);
    const b = lines(500).map((l, i) => (i === 300 ? { ...l, text: `${l.text}!` } : l));
    expect(packLog(a).rev).toBe(packLog(lines(500)).rev);
    expect(packLog(a).rev).not.toBe(packLog(b).rev);
    expect(packLog([]).rev).toBe("");
  });

  it("목차의 줄 수는 로그 보기가 세는 것(잡담 · 장 머리만 있는 빈 줄 빼고)과 같아요", () => {
    const all = lines(3000);
    all[10] = { ...all[10]!, tab: "main", text: "", chapter: "빈 장 머리" };
    const p = packLog(all);
    const view = logItemsOf(all, [], { chat: "fold" }, "");
    expect(p.toc.map((t) => [`lc-${t.ord}`, t.title, t.n])).toEqual(view.chapters.map((c) => [c.id, c.title, c.n]));
  });
});

describe("나눠 받기의 차례(nextKeys · frontierOf · visibleLines)", () => {
  for (const chat of ["fold", "show", "hide"] as const) {
    it(`잡담 ${chat}: 앞쪽부터 조금씩 받아도 그리는 줄은 늘 앞에서부터 빈틈없고, 다 받으면 전체와 같아요`, () => {
      const all = lines(5000);
      const p = packLog(all);
      const parts = p.chunks.map(headOf);
      const byKey = new Map(p.chunks.map((c) => [c.key, c.lines]));
      const have = new Set(firstKeys(parts, chat));
      let got = [...have].flatMap((k) => byKey.get(k)!);
      const want = chat === "hide" ? all.filter((l) => l.tab === "main") : all;
      let steps = 0;
      for (;;) {
        const vis = visibleLines(got, parts, have, p.toc, chat).filter((l) => !(l.text === "" && l.tab === "chat" && chat === "hide"));
        // 앞에서부터 빈틈없이(전체의 앞부분과 같음)
        expect(vis).toEqual(want.slice(0, vis.length));
        const next = nextKeys(parts, have, chat, { budget: LOG_CHUNK.first });
        if (!next.length) break;
        expect(next.length).toBeLessThanOrEqual(LOG_CHUNK.perCall);
        if (chat === "hide") expect(next.every((k) => k.startsWith("main:"))).toBe(true);
        for (const k of next) {
          have.add(k);
          got = got.concat(byKey.get(k)!);
        }
        steps++;
      }
      expect(frontierOf(parts, have, chat)).toBe(Infinity);
      expect(steps).toBeGreaterThan(1);
    });
  }

  it("잡담 빼기: 잡담 줄에 걸린 장 제목도 목차로 채워 장 머리가 보여요 · upTo는 그 장까지만", () => {
    const all = lines(3000);
    const p = packLog(all);
    const parts = p.chunks.map(headOf);
    const onChat = p.toc.find((t) => all[t.ord]!.tab === "chat");
    expect(onChat).toBeTruthy();
    const keys = nextKeys(parts, new Set(), "hide", { upTo: onChat!.ord });
    const have = new Set(keys);
    const got = keys.flatMap((k) => p.chunks.find((c) => c.key === k)!.lines);
    expect(frontierOf(parts, have, "hide")).toBeGreaterThanOrEqual(onChat!.ord);
    const vis = visibleLines(got, parts, have, p.toc, "hide");
    expect(vis.find((l) => l.ord === onChat!.ord)?.chapter).toBe(onChat!.title);
  });

  it("처음 받는 양은 LOG_CHUNK.first 안팎(묶음 하나만큼 넘을 수 있어요)", () => {
    const p = packLog(lines(8000, 0.87));
    const parts = p.chunks.map(headOf);
    const first = firstKeys(parts, "fold");
    const bytes = first.reduce((a, k) => a + parts.find((x) => x.key === k)!.bytes, 0);
    expect(bytes).toBeLessThanOrEqual(LOG_CHUNK.first + LOG_CHUNK.bytes);
    expect(first.length).toBeLessThan(parts.length);
  });

  it("3만 줄: 처음 받는 묶음 + 머리(묶음 목록 · 목차 · 이름)가 LOG_CHUNK.firstMax 안 · 적어도 하나 · 두 보기 다", () => {
    const p = packLog(lines(LOG_LIMITS.lines, 0.6));
    const parts = p.chunks.map(headOf);
    const extra = headBytes(parts, p.toc, p.names);
    for (const chat of ["fold", "hide"] as const) {
      const first = firstKeys(parts, chat, extra);
      const bytes = first.reduce((a, k) => a + parts.find((x) => x.key === k)!.bytes, 0);
      expect(first.length, chat).toBeGreaterThan(0);
      expect(bytes + extra, chat).toBeLessThanOrEqual(LOG_CHUNK.firstMax);
    }
    // 머리가 끝보다 커도 묶음 하나는 와요
    expect(firstKeys(parts, "fold", LOG_CHUNK.firstMax * 2).length).toBe(1);
  });
});

describe("가져오기 — 보내는 조각(sendParts)", () => {
  it("줄 수 LOG_LIMITS.part까지 · 크기 LOG_CHUNK.partBytes까지로 끊어요", () => {
    const big = Array.from({ length: 1200 }, (_, i) => ({ text: "가".repeat(i % 3 === 0 ? 3900 : 10) }));
    const ps = sendParts(big);
    expect(ps.flat()).toEqual(big);
    for (const p of ps) {
      expect(p.length).toBeLessThanOrEqual(LOG_LIMITS.part);
      expect(new TextEncoder().encode(JSON.stringify(p)).length).toBeLessThanOrEqual(LOG_CHUNK.partBytes);
    }
  });
});

describe("가짜 문 — 로그 묶음 나눠 받기", () => {
  async function importLog(postId: string, ls: Omit<LogLine, "ord">[]) {
    const b = await door.log_import_begin(postId, { total: ls.length });
    if (!b.ok) throw new Error(JSON.stringify(b));
    for (let i = 0; i < ls.length; i += 500) {
      const r = await door.log_import_part(b.data.token, ls.slice(i, i + 500));
      if (!r.ok) throw new Error(JSON.stringify(r));
    }
    return door.log_import_finish(b.data.token, { speakers: [], from: "paste" });
  }

  it("긴 로그는 처음에 앞쪽만 · 나머지는 get_log_parts로 · 판이 다르면 막힘(stale) · 틀린 이름은 값이 틀림", async () => {
    const ls = lines(3000).map((l) => ({ at: l.at, tab: l.tab, who: l.who, kind: l.kind, text: l.text, ...(l.chapter !== undefined ? { chapter: l.chapter } : {}) }));
    expect(await importLog("p-session-3", ls)).toEqual({ ok: true, data: { count: 3000 } });
    as(null); // 손님도 읽어요(전체 공개 세션)
    const r = (await door.get_log("p-session-3")) as { ok: true; data: LogDetail };
    expect(r.ok).toBe(true);
    expect(r.data.total).toBe(3000);
    expect(r.data.loaded.length).toBeLessThan(r.data.parts.length);
    const rest = r.data.parts.filter((p) => !r.data.loaded.includes(p.key)).map((p) => p.key);
    const p = (await door.get_log_parts("p-session-3", r.data.rev, rest.slice(0, 2))) as { ok: true; data: LogParts };
    expect(p.data.parts.map((x) => x.key)).toEqual(rest.slice(0, 2));
    expect(await door.get_log_parts("p-session-3", "옛판", rest.slice(0, 1))).toEqual({ ok: false, error: "blocked", reason: "stale" });
    expect(await door.get_log_parts("p-session-3", r.data.rev, ["main:abc"])).toEqual({ ok: false, error: "invalid", fields: ["keys"] });
    expect(await door.get_log_parts("p-session-3", r.data.rev, [])).toEqual({ ok: false, error: "invalid", fields: ["keys"] });
    // 못 읽는 세션은 get_log과 같은 답
    expect(await door.get_log_parts("p-세션-member", "x", ["main:0"])).toEqual(await door.get_log("p-세션-member"));
  });

  it("짧은 로그는 처음에 다 와요(나눠 받을 것 없음)", async () => {
    const r = (await door.get_log("p-세션-all")) as { ok: true; data: LogDetail };
    expect(r.data.loaded.sort()).toEqual(r.data.parts.map((p) => p.key).sort());
    expect(r.data.lines.length).toBe(r.data.total);
  });
});
