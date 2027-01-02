/**
 * 도감에 적힐 일(W10-①-가 · 기획서 11장 · D6b 6장 "기록" · D11-W10-1) — 정보 얻기 · 핸드아웃 받기 · 적과 추적자를 만남 · 물리침.
 *
 * - 일어난 일은 그 캐릭터의 한 벌에 **쌓아 두고**(Sheet.dex), 판을 적기 직전에 한 번에 내놓아요(takeDex). 그래서 블록 · 아이템 · 퀘스트 보상 · 전투 어느 길로 얻어도 같은 셈이에요.
 * - 아는 정보의 제목 · 받은 핸드아웃은 Sheet.hands가 알아요 → 이미 가진 것은 "바뀐 것 없음"(그래서 그런 아이템은 안 사라져요).
 * - 카드: 정보 = 방 전체에 / 비밀 아닌 핸드아웃 = 방 전체에 / 비밀 핸드아웃 = **받은 사람 · GM 쪽에게만**, 남에게는 줄도 없음(Y216). 블록이 준 것은 그 자리에서 바로, 그 밖은 마지막에.
 * - 얻은 아이템은 여기서 안 적어요 — 가방 표에 들어오는 순간 DB가 적어요(0057).
 */
import type { HandCard, InfoCard } from "../flowCards";
import type { HandoutDef } from "../handouts";
import { DEX } from "../limits";
import { DT } from "../textDex";
import type { DexNew, DexSpot, InfoDef, Kit, Sheet } from "./types";

const keyOf = (k: "info" | "handout", id: string): string => `${k}:${id}`;
/** 그 정보를 아나 · 그 핸드아웃을 받았나 */
export const knows = (s: Pick<Sheet, "hands">, k: "info" | "handout", id: string): boolean => (s.hands ?? []).includes(keyOf(k, id));
export const handKey = keyOf;
const spot = (kit: Kit): DexSpot => kit.dex?.spot?.() ?? { p: "", d: 0 };
const add = (s: Sheet, x: DexNew): Sheet => ({ ...s, dex: [...(s.dex ?? []), x] });

/** 정보 얻기 — 도감을 끈 세계도 카드는 보이고 적어 둬요(나중에 켜면 모여 있게). 이미 아는 것이면 null */
export function gainInfo(s: Sheet, kit: Kit, x: InfoDef, told = false): Sheet | null {
  if (!x.t || knows(s, "info", x.t)) return null;
  return { ...add(s, { k: "info", id: x.t, t: x.t, b: x.b, at: spot(kit), told }), hands: [...(s.hands ?? []), keyOf("info", x.t)].sort() };
}
/** 핸드아웃 받기 — 끈 시스템 · 이미 받은 것이면 null */
export function gainHand(s: Sheet, kit: Kit, h: HandoutDef, told = false): Sheet | null {
  if (!kit.dex?.handOn || knows(s, "handout", h.id)) return null;
  return { ...add(s, { k: "handout", id: h.id, at: spot(kit), told }), hands: [...(s.hands ?? []), keyOf("handout", h.id)].sort() };
}
/** 적 · 추적자를 만남(n = 0) · 물리침(n = 그 수) */
export const metFoe = (s: Sheet, kit: Kit, k: "enemy" | "tracker", id: string, n = 0): Sheet => (kit.dex?.on ? add(s, { k, id, n, at: spot(kit) }) : s);

export const infoCard = (x: InfoDef, who: InfoCard["who"]): InfoCard => ({ v: 1, t: "info", name: x.t, body: x.b, who: [...who] });
/** shown = 받은 사람이 스스로 공개한 카드 */
export const handCard = (h: HandoutDef, who: HandCard["who"], shown = false): HandCard => ({
  v: 1, t: "handout", id: h.id, name: h.n, body: h.body, pic: h.pic, ...(h.fit ? { fit: h.fit } : {}), sec: h.open !== "all" && !shown, how: h.open, self: h.self, shown, who: [...who],
});
/** 대화방에 낼 줄 하나 — to가 비면 방 전체 */
export type DexLine = { kind: "info" | "handout"; to: string[]; text: string; card: InfoCard | HandCard };
/** 정보 카드의 줄 · 핸드아웃 카드의 줄(비밀이면 사람마다 따로 — 누가 같이 받았는지도 비밀이라) */
export const infoLine = (x: InfoDef, who: InfoCard["who"]): DexLine => ({ kind: "info", to: [], text: DT.card.textInfo(who.map((w) => w.n).join(" · "), x.t), card: infoCard(x, who) });
export const handLines = (h: HandoutDef, who: HandCard["who"]): DexLine[] =>
  h.open === "all"
    ? [{ kind: "handout", to: [], text: DT.card.textHand(who.map((w) => w.n).join(" · "), h.n), card: handCard(h, who) }]
    : who.map((w): DexLine => ({ kind: "handout", to: [w.id], text: DT.card.textHand(w.n, h.n), card: handCard(h, [w]) }));

/** 적을 것 하나 — 누구의 것인지까지 */
export type DexOut = DexNew & { char: string };
/**
 * 쌓아 둔 것을 내놓아요 — 한 벌들에서는 비우고(sheets를 고쳐요), 적을 것과 아직 안 보여 준 카드의 줄을 돌려줘요.
 * here = 이 방에 든 캐릭터(줄은 이 사람들 것만 — 다른 방에 있는 사람의 것은 적기만)
 */
export function takeDex(sheets: Map<string, Sheet>, kit: Kit, here: ReadonlySet<string>): { out: DexOut[]; lines: DexLine[] } {
  const out: DexOut[] = [];
  const say = new Map<string, { x: DexNew; who: { id: string; n: string }[] }>();
  for (const [id, s] of sheets) {
    if (!s.dex?.length) continue;
    const { dex, ...rest } = s;
    sheets.set(id, rest);
    for (const x of dex) {
      out.push({ ...x, char: id });
      if ((x.k !== "info" && x.k !== "handout") || x.told || !here.has(id)) continue;
      const k = keyOf(x.k, x.id);
      say.set(k, { x, who: [...(say.get(k)?.who ?? []), { id, n: s.name }] });
    }
  }
  const lines = [...say.values()].flatMap(({ x, who }): DexLine[] => {
    if (x.k === "info") return [infoLine({ t: x.t, b: x.b }, who)];
    const h = x.k === "handout" ? kit.dex?.hand(x.id) : undefined;
    return h ? handLines(h, who) : [];
  });
  return { out, lines };
}
/** 적는 장소 이름의 끝 */
export const cutPlace = (p: string): string => [...p].slice(0, DEX.place).join("");
