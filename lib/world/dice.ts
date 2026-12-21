/**
 * 주사위(W2-③ · 시안 10-9의 주사위 창과 글로 치는 명령 · D6a 10-3) — 읽기 · 검사 · 굴리기 · 보이는 글.
 * 굴리는 것은 **서버만**이에요(rollDice에 서버의 무작위를 넣어요). 화면은 무엇을 굴릴지만 보내고, 값을 보내도 안 읽어요(Y43).
 */
import { DICE as D } from "./limits";
import { lineText } from "./text-clean";

export type DiceAsk = { t: "num"; n: number; s: number; m: number } | { t: "pick"; items: string[] } | { t: "yn" };
type Seal = {
  /** 비밀로 굴렸나 · 그 뒤 공개했나 */
  secret: boolean;
  opened: boolean;
};
export type DiceCard = { v: 1 } & Seal & ({ t: "num"; n: number; s: number; m: number; rolls: number[] } | { t: "pick"; items: string[]; at: number } | { t: "yn"; yes: boolean });

const int = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
/** 쉼표로 나눈 선택지 — 빈 것은 빼요 */
export const splitItems = (s: string): string[] => s.split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);

/** 무엇을 굴릴지(브라우저가 보낸 것)를 다시 봐요 — 틀리면 null. 값 · 결과 칸은 읽지 않아요 */
export function readAsk(raw: unknown): DiceAsk | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.t === "yn") return { t: "yn" };
  if (o.t === "num") return int(o.n, D.n.min, D.n.max) && int(o.s, D.side.min, D.side.max) && int(o.m, -D.mod, D.mod) ? { t: "num", n: o.n, s: o.s, m: o.m } : null;
  if (o.t !== "pick" || !Array.isArray(o.items) || o.items.length < D.items.min || o.items.length > D.items.max) return null;
  const items = o.items.map((x) => lineText(x, D.item));
  return items.every((x): x is string => !!x) ? { t: "pick", items } : null;
}

/** 저장된 카드 읽기(옛 줄 · 남의 백업도 이 문을 지나요) */
export function readDice(raw: unknown): DiceCard | null {
  const ask = readAsk(raw);
  if (!ask) return null;
  const o = raw as Record<string, unknown>;
  const seal = { v: 1 as const, secret: o.secret === true, opened: o.opened === true };
  if (ask.t === "yn") return typeof o.yes === "boolean" ? { ...seal, t: "yn", yes: o.yes } : null;
  if (ask.t === "pick") return int(o.at, 0, ask.items.length - 1) ? { ...seal, ...ask, at: o.at } : null;
  const rolls = o.rolls;
  return Array.isArray(rolls) && rolls.length === ask.n && rolls.every((x) => int(x, 1, ask.s)) ? { ...seal, ...ask, rolls: rolls as number[] } : null;
}

/** 굴리기 — pick(n) = 0 ~ n-1 가운데 하나(서버의 무작위) */
export function rollDice(ask: DiceAsk, secret: boolean, pick: (n: number) => number): DiceCard {
  const seal = { v: 1 as const, secret, opened: false };
  if (ask.t === "yn") return { ...seal, t: "yn", yes: pick(2) === 1 };
  if (ask.t === "pick") return { ...seal, ...ask, at: pick(ask.items.length) };
  return { ...seal, ...ask, rolls: Array.from({ length: ask.n }, () => 1 + pick(ask.s)) };
}

const signed = (m: number) => (m > 0 ? `+${m}` : m < 0 ? `−${-m}` : "");
export const exprOf = (a: { n: number; s: number; m: number }) => `${a.n}d${a.s}${signed(a.m)}`;
/** 무엇을 굴렸나 · 계산 · 결과(카드의 세 자리) */
export function diceText(c: DiceCard): { what: string; calc: string; result: string } {
  if (c.t === "yn") return { what: "예 · 아니오", calc: "", result: c.yes ? "예" : "아니오" };
  if (c.t === "pick") return { what: "선택지", calc: c.items.join(" · "), result: c.items[c.at]! };
  const sum = c.rolls.reduce((a, b) => a + b, 0);
  return { what: exprOf(c), calc: c.n > 1 || c.m ? `[${c.rolls.join(", ")}]${c.m ? ` ${c.m > 0 ? "+" : "−"} ${Math.abs(c.m)}` : ""}` : "", result: String(sum + c.m) };
}
/** 글로 남는 모습(찾기 · 책) */
export const diceLine = (c: DiceCard): string => {
  const t = diceText(c);
  return `${t.what}${t.calc ? ` · ${t.calc}` : ""} = ${t.result}`;
};

/**
 * 입력 칸에 친 글이 주사위 명령인가 — 글 전체가 명령일 때만(대화 속의 "2d6"은 그냥 글이에요).
 * 2d6 · d20 · 2d6+1 / choice[가,나] · 선택[가,나] · /choice 가, 나 / yn · y/n · 예아니오 — 앞에 s 또는 비밀을 붙이면 비밀로.
 */
export function parseDice(text: string): { ask: DiceAsk; secret: boolean } | null {
  const s = text.trim();
  if (!s || s.length > 1200) return null;
  const m = /^(?:(비밀|s)\s*)?(.+)$/is.exec(s)!;
  const body = (r: string): DiceAsk | null => {
    const num = /^(\d{0,2})d(\d{1,3})\s*(?:([+\-−])\s*(\d{1,3}))?$/i.exec(r);
    if (num) return readAsk({ t: "num", n: num[1] ? Number(num[1]) : 1, s: Number(num[2]), m: num[4] ? (num[3] === "+" ? 1 : -1) * Number(num[4]) + 0 : 0 });
    const list = /^(?:choice|선택)\s*\[([^\]]*)\]$/i.exec(r) ?? /^\/choice\s+(.+)$/is.exec(r);
    if (list) return readAsk({ t: "pick", items: splitItems(list[1]!) });
    return /^(?:yn|y\/n|예\s*\/?\s*아니오)$/i.test(r) ? { t: "yn" } : null;
  };
  const ask = m[1] ? body(m[2]!) : null;
  if (ask) return { ask, secret: true };
  const plain = body(s);
  return plain ? { ask: plain, secret: false } : null;
}
