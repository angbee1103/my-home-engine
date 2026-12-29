/**
 * 도주 판정 카드의 모양(W8-②-가 · 시안 World-Cards "[추적자]" · D11-W8-2) — 서버(engine/hunt.ts)와 화면이 같은 모양을 써요.
 * 카드는 겉만: 추적자의 이름과 그림 · 누가 굴렸나와 그 결과. **확률 · 후보 · 따라붙음은 어디에도 안 실어요**(Y13 — GM 쪽에게는 GM만 보이는 줄로).
 */
import type { BLine } from "./battleCard";
import type { TRACK_FAIL } from "./trackers";
import { fitPut, type Shot } from "./fit";

/** how = "민첩 + 1D10 ≥ 8"(결과만 보여 주는 세계는 성공수치 없이) · bad = 실패하면 무엇 · end = 한 명이라도 빠져나갔으면 flee */
export type HuntCard = {
  v: 1; t: "hunt"; run: string; block: string; st: "wait" | "done" | "void"; n: string; pic: string | null; fit?: Shot; how: string; bad: (typeof TRACK_FAIL)[number]; ends: string | null;
  party: { id: string; n: string; st: "think" | "ok" | "fail" | "gone" }[]; res: BLine[]; end: "" | "flee" | "lose";
};
type Raw = Record<string, unknown>;
const str = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");
const one = <T extends string>(x: unknown, l: readonly T[], d: T): T => ((l as readonly unknown[]).includes(x) ? (x as T) : d);
const objs = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).filter((o): o is Raw => !!o && typeof o === "object" && !Array.isArray(o)) : []);

/** 저장된 · 채널로 온 도주 판정 카드를 읽어요(flowCards.ts의 readFlow가 불러요) */
export function readHunt(c: Raw): HuntCard {
  return {
    v: 1, t: "hunt", run: str(c.run, 80), block: str(c.block, 80), st: one(c.st, ["wait", "done", "void"] as const, "void"), n: str(c.n, 40),
    pic: typeof c.pic === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(c.pic) ? c.pic : null, ...fitPut(c.fit), how: str(c.how, 120), bad: one(c.bad, ["dmg", "ail", "drag"] as const, "dmg"), ends: typeof c.ends === "string" ? c.ends : null,
    party: objs(c.party, 60).map((p) => ({ id: str(p.id, 80), n: str(p.n, 40), st: one(p.st, ["think", "ok", "fail", "gone"] as const, "think") })).filter((p) => p.id),
    res: objs(c.res, 60).map((o) => ({ t: str(o.t, 600), ...(o.c === "ok" || o.c === "wn" ? { c: o.c as "ok" | "wn" } : {}) })).filter((l) => l.t), end: one(c.end, ["", "flee", "lose"] as const, ""),
  };
}
