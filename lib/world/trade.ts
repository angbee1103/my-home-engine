/**
 * 교환 카드(W3-② · 시안 10-9의 교환 카드 · 10-11 카드 모음 7번) — 대화의 줄 하나에 실리는 카드의 모양 · 읽기 · 보이는 글.
 * 카드는 **그 두 캐릭터에게만 간 줄**이라(받는 이 = 두 캐릭터) 읽기 규칙 · 실시간 · 알림이 귓속말과 같은 길로 걸러요(N7-trade · Y51).
 * 카드에는 이름 · 물건 이름 · 개수 · "받고 싶은 것"만 실려요. 가방 줄의 번호 · 남의 가방 속은 안 실려요.
 */
import { TRADE } from "./limits";
import { lineText } from "./text-clean";

/** 기다리는 중 · 교환 완료 · 거절됨 · 취소됨(보낸 쪽) · 저절로 취소(둘 중 하나가 방에서 빠짐 · 세계에서 나감 · 방 완료) */
export const TRADE_ST = ["wait", "ok", "no", "cancel", "void"] as const;
export type TradeSt = (typeof TRADE_ST)[number];
type Who = { id: string; n: string };
export type TradeCard = {
  v: 1;
  /** 교환 번호(수락 · 거절 · 취소에 써요) */
  id: string;
  st: TradeSt;
  from: Who;
  to: Who;
  item: string;
  n: number;
  want: string;
  /** 받는 쪽이 돌려준 것(교환 완료일 때만 · 없으면 null) */
  got: { item: string; n: number } | null;
};

const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120;
const cnt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= TRADE.count.min && x <= TRADE.count.max;
const who = (x: unknown): Who | null => {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const n = lineText(o.n, 64);
  return okId(o.id) && n ? { id: o.id, n } : null;
};

/** 저장된 카드 읽기(옛 줄 · 남의 백업도 이 문을 지나요) — 틀리면 null */
export function readTrade(raw: unknown): TradeCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const [from, to] = [who(o.from), who(o.to)];
  const item = lineText(o.item, 64);
  const want = o.want === "" ? "" : (lineText(o.want, TRADE.want) ?? null);
  if (o.v !== 1 || !okId(o.id) || !(TRADE_ST as readonly unknown[]).includes(o.st) || !from || !to || !item || !cnt(o.n) || want === null) return null;
  let got: TradeCard["got"] = null;
  if (o.got !== null && o.got !== undefined) {
    const g = o.got as Record<string, unknown>;
    const gi = lineText(g?.item, 64);
    if (!gi || !cnt(g.n)) return null;
    got = { item: gi, n: g.n };
  }
  return { v: 1, id: o.id, st: o.st as TradeSt, from, to, item, n: o.n, want, got: o.st === "ok" ? got : null };
}

/** 백업에서 들여온 카드 — 기다리던 교환은 백업에 없어서(그 순간의 상태 · D6b 15-5) 저절로 취소된 모습으로 */
export const restTrade = (raw: unknown): TradeCard | null => {
  const t = readTrade(raw);
  return t && t.st === "wait" ? { ...t, st: "void" } : t;
};
