/** 상태 칸의 "무엇을 보여 줄까"(W3-①) — 화면과 떼어 시험해요(tests/unit/world-bag.test.ts). 되고 안 되고의 마지막 답은 늘 서버예요 */
import { FT } from "./textBattle";
import { LV } from "./textPet";
import { UT } from "./textBond";
import { BAG } from "./limits";
import { BT } from "./textBag";
import { BDT } from "./textBody";
import { goodFx } from "./engine/sheet";
import type { BagItem, CharBag, FaceNews, FxView, PlayChar, PlayRoom, PlayView } from "./types";

/** 가방의 쪽 — 빈칸까지 보여 줘요(몇 칸 남았는지 보이게). 제한 없음이면 가진 것 + 줄을 채우는 빈칸 */
export function bagPages(b: Pick<CharBag, "bag" | "max">): number {
  return Math.max(1, Math.ceil(Math.max(b.max, b.bag.length) / BAG.page));
}
export function bagCells(b: Pick<CharBag, "bag" | "max">, page: number): (BagItem | null)[] {
  const from = (page - 1) * BAG.page;
  const total = b.max ? Math.max(b.max, b.bag.length) : Math.max(BAG.page, Math.ceil(b.bag.length / 4) * 4);
  return Array.from({ length: Math.max(0, Math.min(BAG.page, total - from)) }, (_, i) => b.bag[from + i] ?? null);
}

/** 남은 횟수의 글 — 장착 중인 시간제는 끝나는 때에서 지금을 빼요. 새것이면 처음 횟수 */
export function leftText(i: Pick<BagItem, "unit" | "left" | "until" | "full">, now: number): string {
  if (i.until !== null) return BT.left("hour", Math.max(1, Math.floor((Date.parse(i.until) - now) / 1000)));
  return BT.left(i.unit, i.left ?? i.full);
}
/** 걸린 효과가 언제 끝나나(장착 · 계속은 빈 글) */
export function fxEnd(f: Pick<FxView, "ends" | "left" | "until" | "uses"> & { id?: string }, now: number): string {
  // 저장하지 않고 셀 때만 더하는 것(W7-④) — 펫과 함께 있는 동안 · 게이지가 0인 동안
  if (f.id?.startsWith("pet:")) return LV.end.pet;
  if (f.id?.startsWith("gz:")) return LV.end.gauge;
  if (f.id?.startsWith("rch:")) return BDT.box.reachEnd;
  // 늘 붙어 있는 스킬(W7-⑤)
  if (f.id?.startsWith("sk:")) return UT.when.always;
  if (f.ends === "turn") return BT.left("turn", f.left ?? 1);
  if (f.ends === "time") return f.until ? BT.left("hour", Math.max(1, Math.floor((Date.parse(f.until) - now) / 1000))) : "";
  if (f.ends === "next") return BT.nextN(f.uses ?? 1);
  return BT.end[f.ends];
}
/** 걸린 효과의 줄(상태 칸) — 같은 스킬 · 같은 효과(종류 · 무엇에 · 끝나는 법)로 겹친 것은 한 줄로: 값은 모두 더하고, n = 몇 겹(쓴 번). 나머지는 한 줄에 하나 그대로 */
export type FxLine = { key: string; f: FxView; n: number; all: FxView[] };
export function fxLines(fx: readonly FxView[]): FxLine[] {
  const out: FxLine[] = [];
  const at = new Map<string, FxLine>();
  for (const f of fx) {
    const key = f.cast ? [f.cast[0], f.k, f.pick, f.unit, f.ends, f.on].join("|") : f.id;
    const had = at.get(key);
    if (!had) {
      const line: FxLine = { key: f.id, f, n: 1, all: [f] };
      at.set(key, line);
      out.push(line);
      continue;
    }
    had.all.push(f);
    had.f = { ...had.f, amt: Math.round((had.f.amt + f.amt) * 100) / 100 };
    had.f.good = goodFx(f.k, had.f.amt);
    had.n = new Set(had.all.map((x) => x.cast![1])).size;
  }
  return out;
}
/** 묶은 줄이 언제 끝나나 — 겹마다 다르면 "1턴 ~ 3턴"(먼저 끝나는 것부터) */
export function fxLineEnd(l: Pick<FxLine, "all">, now: number): string {
  const when = (f: FxView) => (f.until ? Date.parse(f.until) : (f.left ?? f.uses ?? 1));
  const list = [...l.all].sort((a, b) => when(a) - when(b)).map((f) => fxEnd(f, now));
  const [a, b] = [list[0]!, list[list.length - 1]!];
  return a === b ? a : `${a} ~ ${b}`;
}
/** 이 세계에서 다음에 저절로 끝나는 때(밀리초) — 그때 화면의 자료를 한 번 새로 받아요 */
export function nextEnd(chars: readonly PlayChar[]): number | null {
  const all = chars.flatMap((c) => [...(c.face.end ? [Date.parse(c.face.end)] : []), ...[...(c.face.ails ?? []), ...(c.face.mads ?? []), ...(c.face.mut ? [c.face.mut] : [])].flatMap((a) => (a.until ? [Date.parse(a.until)] : []))]);
  return all.length ? Math.min(...all) : null;
}

/** 처음에 보여 줄 캐릭터 — 이 방의 내 캐릭터 → 내 캐릭터 → 이 방의 첫 캐릭터 → 아무나 */
export function firstShown(v: PlayView, room: PlayRoom | null): PlayChar | undefined {
  const all = v.chars.filter((c) => !c.gone);
  const here = (room?.chars ?? []).flatMap((id) => all.filter((c) => c.id === id));
  return here.find((c) => c.mine) ?? all.find((c) => c.mine) ?? here[0] ?? all[0];
}
/** 멤버 목록 — where = 이 방(방에 넣은 차례) / 세계 전체(들어온 차례). 내 캐릭터가 먼저 · 떠난 캐릭터는 빼요 */
export function membersOf(v: PlayView, room: PlayRoom | null, where: "room" | "world", q: string): PlayChar[] {
  const all = v.chars.filter((c) => !c.gone);
  const list = where === "room" ? (room?.chars ?? []).flatMap((id) => all.filter((c) => c.id === id)) : all;
  const k = q.trim().toLowerCase();
  const got = k ? list.filter((c) => c.name.toLowerCase().includes(k)) : list;
  return [...got.filter((c) => c.mine), ...got.filter((c) => !c.mine)];
}

/** 이 방에서 그 캐릭터로 무엇을 할 수 있나 — 내 것 · 살아 있음 · 이 방에 있음 · 열린 방 · 완결 안 된 세계 */
export const canAct = (v: PlayView, room: PlayRoom | null, c: PlayChar): boolean => c.mine && c.body !== "dead" && !!room && !room.done_at && room.chars.includes(c.id) && v.world.status !== "done";

export type Doing = { kind: "use" | "wear" | null; /** 지금 못 하는 까닭(보이되 막힘) */ why: string | null; drop: boolean };
/** 고른 물건으로 무엇을 할 수 있나 — 남의 가방(GM이 볼 때) · 읽기만 하는 방이면 버튼이 안 보여요 */
export function doingOf(v: PlayView, room: PlayRoom | null, c: PlayChar, i: BagItem): Doing {
  const none = (why: string): Doing => ({ kind: null, why, drop: false });
  if (!c.mine) return none(BT.hint.other);
  if (c.body === "dead") return none(BT.hint.dead);
  if (!canAct(v, room, c)) return none(v.world.status !== "done" && !room?.done_at ? BT.hint.away : BT.hint.closed);
  const why = i.when === "bat" ? BT.hint.bat : null; // 전투 중에는 행동 줄에서 써요 — 가방에서 누르면 서버가 막고 까닭이 떠요(Y155)
  if (i.m === "ammo") return { kind: null, why: FT.bag.ammoNote, drop: true };
  if (i.m === "mat") return { kind: null, why: BT.hint.mat, drop: true };
  if (i.m === "key") return { kind: null, why: BT.hint.key, drop: false };
  return { kind: i.m === "equip" || i.m === "gun" ? "wear" : "use", why, drop: true };
}

/** 실시간 · 내 행동으로 바뀐 겉을 얹은 캐릭터들 */
export const withFaces = (chars: readonly PlayChar[], news: ReadonlyMap<string, FaceNews>): PlayChar[] =>
  news.size ? chars.map((c) => (news.has(c.id) ? { ...c, ...bodyOf(c, news.get(c.id)!), face: news.get(c.id)!.face, stats: news.get(c.id)!.stats, traits: news.get(c.id)!.traits } : c)) : [...chars];
/** 사망 · 부활(W8-①-나) · 변이(W8-②-나) — 소식에 몸 상태가 있을 때만 바꿔요 */
const bodyOf = (c: PlayChar, n: FaceNews): Partial<PlayChar> => { const body = n.dead ? "dead" : n.face.mut ? "mutated" : "ok"; return n.dead === undefined || body === c.body ? {} : { body }; };
