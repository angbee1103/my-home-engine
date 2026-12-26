/**
 * 변이 전투 신청 카드의 모양(W8-②-나 · 시안 World-Cards "멤버끼리 전투" · D11-W8-2 2장 ②) — 서버(engine/mutBattle.ts)와 화면이 같은 모양을 써요.
 * 누가 신청했고 누가 수락 · 거절했나는 이 방을 보는 모두에게 보여요(대련 신청 카드와 같게).
 */

/** st: wait 대답을 기다림 · done 전투 시작 · none 수락한 사람 없음 · cancel 신청 취소 · void 결과 없이 끝남 / mut = 변이 이름 */
export type MutAskCard = {
  v: 1; t: "mutask"; run: string; block: string; st: "wait" | "done" | "none" | "cancel" | "void"; me: { id: string; n: string }; mut: string; ends: string | null;
  party: { id: string; n: string; st: "think" | "yes" | "no" | "gone" }[];
};
type Raw = Record<string, unknown>;
const str = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");
const one = <T extends string>(x: unknown, l: readonly T[], d: T): T => ((l as readonly unknown[]).includes(x) ? (x as T) : d);
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});

/** 저장된 · 채널로 온 신청 카드를 읽어요(flowCards.ts의 readFlow가 불러요) */
export function readMutAsk(c: Raw): MutAskCard {
  const me = obj(c.me);
  return {
    v: 1, t: "mutask", run: str(c.run, 80), block: str(c.block, 80), st: one(c.st, ["wait", "done", "none", "cancel", "void"] as const, "void"), me: { id: str(me.id, 80), n: str(me.n, 40) }, mut: str(c.mut, 24),
    ends: typeof c.ends === "string" ? c.ends : null,
    party: (Array.isArray(c.party) ? c.party.slice(0, 60) : []).map(obj).map((p) => ({ id: str(p.id, 80), n: str(p.n, 40), st: one(p.st, ["think", "yes", "no", "gone"] as const, "think") })).filter((p) => p.id),
  };
}
