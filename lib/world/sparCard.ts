/**
 * 대련 신청 카드의 모양(W8-③-나 · 시안 World-Battle "대련 신청" · D11-W8-3 1-3) — 서버(engine/sparAsk.ts)와 화면이 같은 모양을 써요.
 * 카드 · 진행 · 결과 · 걸린 것은 이 방을 보는 모두에게 보여요(시안).
 */

/**
 * st: wait 대답을 기다림 · on 대련 중 · no 거절(시간 끝도) · cancel 신청 취소 · end 대련 끝 · void 결과 없이 끝남.
 * bets = 두 사람이 건 것의 글(me 신청한 사람 · to 상대 — 수락하기 전에는 null) · max = 턴 수(0 = 없음) · win = 이긴 사람(끝났을 때 · 무승부면 빈 글)
 */
export type SparAskCard = {
  v: 1; t: "sparask"; run: string; block: string; st: "wait" | "on" | "no" | "cancel" | "end" | "void"; me: { id: string; n: string }; to: { id: string; n: string };
  real: boolean; max: number; memo: string; bets: { me: string; to: string | null }; ends: string | null; win: string | null;
};
type Raw = Record<string, unknown>;
const str = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const ST = ["wait", "on", "no", "cancel", "end", "void"] as const;
/** 저장된 · 채널로 온 신청 카드를 읽어요(flowCards.ts의 readFlow가 불러요) */
export function readSparCard(c: Raw): SparAskCard {
  const [me, to, bets] = [obj(c.me), obj(c.to), obj(c.bets)];
  return {
    v: 1, t: "sparask", run: str(c.run, 80), block: str(c.block, 80), st: (ST as readonly unknown[]).includes(c.st) ? (c.st as SparAskCard["st"]) : "void",
    me: { id: str(me.id, 80), n: str(me.n, 40) }, to: { id: str(to.id, 80), n: str(to.n, 40) }, real: c.real === true, max: typeof c.max === "number" && Number.isFinite(c.max) ? Math.max(0, Math.floor(c.max)) : 0,
    memo: str(c.memo, 200), bets: { me: str(bets.me, 120), to: typeof bets.to === "string" ? str(bets.to, 120) : null }, ends: typeof c.ends === "string" ? c.ends : null, win: typeof c.win === "string" ? str(c.win, 40) : null,
  };
}
