import { describe, expect, it } from "vitest";
import { RUN_LINE } from "@/lib/world/limits";
import { capFor, nextWake, releaseOld, releaseOne, startStagger, takeLines } from "@/lib/world/stagger";
import type { MsgLine } from "@/lib/world/types";

/**
 * 흐름 줄 차례로 띄우기(W4-①) + 기다림의 끝(세계형 봇 시연 2026-12-21 · D11-W5-bot 4장 (가)) — 바쁜 방에서 채팅이 흐름 줄 뒤에 수십 초 밀리지 않게.
 */
const T0 = Date.parse("2026-12-21T10:00:00.000Z");
const line = (id: string, by: "char" | "sys", ms: number): MsgLine => ({ id, by, at: new Date(T0 + ms).toISOString(), kind: by === "char" ? "chat" : "sys" }) as unknown as MsgLine;

describe("흐름 줄 차례로 띄우기", () => {
  const open = takeLines(startStagger(T0 - 10_000), "r", [line("a", "sys", -5000)], T0 - 10_000);

  it("한 거래에서 나온 흐름 줄은 첫 줄만 바로 · 나머지는 줄 서고 1초마다 하나", () => {
    const s = takeLines(open, "r", [line("a", "sys", -5000), line("b", "sys", 0), line("c", "sys", 1), line("d", "sys", 2)], T0);
    expect(s.queue).toEqual(["c", "d"]);
    expect(releaseOne(s).queue).toEqual(["d"]);
    expect(releaseOne(releaseOne(s)).queue).toEqual([]);
  });

  it("줄 선 것 뒤에 온 캐릭터 글은 같이 기다려요", () => {
    const s = takeLines(open, "r", [line("a", "sys", -5000), line("b", "sys", 0), line("c", "sys", 1), line("x", "char", 300)], T0);
    expect(s.queue).toEqual(["c", "x"]);
    expect(releaseOne(s).queue).toEqual([]);
  });

  it("기다림의 끝: 줄 선 지 3초가 지난 줄은 한꺼번에 풀고 · 그 뒤에 선 줄은 그대로", () => {
    const s1 = takeLines(open, "r", [line("a", "sys", -5000), line("b", "sys", 0), line("c", "sys", 1), line("d", "sys", 2)], T0);
    const s2 = takeLines(s1, "r", [...s1.lines, line("x", "char", 2000)], T0 + 2000);
    expect(s2.queue).toEqual(["c", "d", "x"]);
    expect(releaseOld(s2, T0 + RUN_LINE.cap - 1, RUN_LINE.cap)).toBe(s2); // 아직
    expect(releaseOld(s2, T0 + RUN_LINE.cap, RUN_LINE.cap).queue).toEqual(["x"]); // T0에 선 둘만
    expect(releaseOld(s2, T0 + 2000 + RUN_LINE.cap, RUN_LINE.cap).queue).toEqual([]);
  });

  it("바쁜 방 흉내: 흐름이 1초보다 자주 와도 어떤 줄도 3초 넘게 안 기다려요", () => {
    let s = open;
    let all = [...open.lines];
    let worst = 0;
    const since = new Map<string, number>();
    for (let k = 0; k < 40; k++) {
      const now = T0 + k * 700; // 0.7초마다 흐름 하나(줄 셋) + 채팅 하나
      all = [...all, line(`f${k}a`, "sys", k * 700), line(`f${k}b`, "sys", k * 700 + 1), line(`f${k}c`, "sys", k * 700 + 2), line(`m${k}`, "char", k * 700 + 50)];
      s = takeLines(s, "r", all, now);
      for (const id of s.queue) if (!since.has(id)) since.set(id, now);
      s = releaseOld(s, now, RUN_LINE.cap);
      for (const [id, t] of since)
        if (!s.queue.includes(id)) {
          worst = Math.max(worst, now - t);
          since.delete(id);
        }
    }
    expect(worst).toBeLessThanOrEqual(RUN_LINE.cap + 700);
  });

  it("잠깐 멈춤이 막 보였으면 끝도 그만큼 늘어요 · 다음에 깰 때는 1초와 끝 가운데 빠른 쪽", () => {
    expect(capFor(RUN_LINE.gap)).toBe(RUN_LINE.cap);
    expect(capFor(5000)).toBe(5000 + RUN_LINE.gap);
    const s = takeLines(open, "r", [line("a", "sys", -5000), line("b", "sys", 0), line("c", "sys", 1)], T0);
    expect(nextWake(s, T0, 1000, RUN_LINE.cap)).toBe(1000);
    expect(nextWake(s, T0 + 2500, 1000, RUN_LINE.cap)).toBe(500);
    expect(nextWake(s, T0 + 9000, 1000, RUN_LINE.cap)).toBe(0);
  });

  it("방을 처음 열 때 · 다른 방으로 옮기면 기다리지 않아요", () => {
    const s = takeLines(startStagger(T0), "r", [line("b", "sys", 0), line("c", "sys", 1)], T0);
    expect(s.queue).toEqual([]);
    expect(takeLines(s, "r2", [line("z", "sys", 0), line("y", "sys", 1)], T0).queue).toEqual([]);
  });
});
