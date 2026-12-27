/**
 * 유대(W7-⑤ · 기획서 2장 · D11 5장 · D11-W7-5) — 상대마다 하나 · 두 캐릭터의 값은 늘 같아요. DB도 시계도 몰라요.
 *
 * - 한 벌(Sheet)의 `bonds`에 상대 → 값. 바꿀 때는 두 사람의 한 벌을 같이 고쳐요(표에는 쌍마다 한 줄).
 * - 0 밑으로도, 세계 설정의 끝(max) 위로도 안 가요. 단계가 바뀌거나 협동 스킬이 열리면 그것까지 돌려줘요.
 * - 누구에게나 보이는 값이라(D11 5장) 대화방 줄은 방 전체에. 같이 판정으로 오른 것은 단계 · 협동 스킬이 바뀔 때만 한 줄(D11-W7-4 5장).
 */
import { bondStageAt } from "../bonds";
import { UT } from "../textBond";
import { round } from "./sheet";
import type { Change, Kit, Sheet } from "./types";

type BondKit = Pick<Kit, "bond">;
export const bondOn = (kit: BondKit): boolean => kit.bond?.on === true;
/** 두 캐릭터의 지금 유대(시스템을 끈 세계면 0) */
export const bondOf = (s: Pick<Sheet, "bonds">, other: string, kit: BondKit): number => (bondOn(kit) ? Math.min(kit.bond!.set.max, Math.max(0, s.bonds?.[other] ?? 0)) : 0);
/** 그 유대로 열린 협동 스킬(기준이 낮은 것부터) */
export const coopsAt = (kit: BondKit, n: number) => (bondOn(kit) ? kit.bond!.coops.filter((c) => n >= c.bond) : []);
export type BondChange = Extract<Change, { t: "bond" }>;

/** 두 사람의 유대를 by만큼 — sheets를 그 자리에서 고쳐요. 바뀐 것이 없으면 null */
export function moveBond(sheets: Map<string, Sheet>, kit: BondKit, x: string, y: string, by: number): BondChange | null {
  const [a, b] = [sheets.get(x), sheets.get(y)];
  if (!bondOn(kit) || !a || !b || x === y) return null;
  const K = kit.bond!;
  const was = bondOf(a, y, kit);
  const to = Math.min(K.set.max, Math.max(0, was + round(by)));
  if (to === was) return null;
  sheets.set(x, { ...a, bonds: { ...(a.bonds ?? {}), [y]: to } });
  sheets.set(y, { ...b, bonds: { ...(b.bonds ?? {}), [x]: to } });
  const [s0, s1] = [bondStageAt(K.stages, was), bondStageAt(K.stages, to)];
  const had = new Set(coopsAt(kit, was).map((c) => c.id));
  return { t: "bond", who: x, mate: y, by: to - was, to, stage: s0 === s1 ? null : { n: s1 >= 0 ? K.stages[s1]!.n : "", up: s1 > s0 }, open: coopsAt(kit, to).filter((c) => !had.has(c.id)).map((c) => c.n) };
}
/** 고른 사람들끼리 모두(번호 차례 — 몇 번을 돌려도 같은 차례) */
export function bondAll(sheets: Map<string, Sheet>, kit: BondKit, ids: readonly string[], by: number): BondChange[] {
  const list = [...new Set(ids)].filter((id) => sheets.has(id));
  const out: BondChange[] = [];
  list.forEach((x, i) => list.slice(i + 1).forEach((y) => { const c = moveBond(sheets, kit, x, y, by); if (c) out.push(c); }));
  return out;
}
/**
 * 회복해 줬어요(W8-①-나 · 기획서 2장 "회복해 주면 +N") — 바뀐 것 가운데 **다른 사람의 상태가 실제로 나아진** 사람마다 한 번. 회복 행동 · 아이템 · 스킬이 같이 써요.
 * 대화방 줄은 단계나 협동 스킬이 바뀔 때만(quiet)
 */
export function bondHeal(sheets: Map<string, Sheet>, kit: BondKit, me: string, changes: readonly Change[]): BondChange[] {
  const up = bondOn(kit) ? kit.bond!.set.upHeal : 0;
  const who = changes.flatMap((c) => (c.who !== me && ((c.t === "bar" && (c.k === "pol" ? c.by < 0 : c.by > 0)) || c.t === "revive") ? [c.who] : []));
  return up ? bondWith(sheets, kit, me, who, up).map((c) => ({ ...c, quiet: true as const })) : [];
}
/** 한 사람과 나머지 사람들 */
export const bondWith = (sheets: Map<string, Sheet>, kit: BondKit, me: string, others: readonly string[], by: number): BondChange[] =>
  [...new Set(others)].flatMap((o) => moveBond(sheets, kit, me, o, by) ?? []);

/** 한 줄 — "가온 · 이슬 유대 +5 (52) · 협동 스킬 "공명"이 열렸어요" */
export const bondLine = (c: BondChange, name: (id: string) => string, kit: BondKit): string => UT.line.move(name(c.who), name(c.mate), kit.bond!.set.name, c.by, c.to, c.stage, c.open);
/** 같은 양만큼 바뀐 쌍이 많으면 줄이 길어져요 — 셋 넘게 바뀌었고 단계 · 스킬이 바뀐 것이 없으면 한 줄로 */
export function bondLines(all: readonly BondChange[], name: (id: string) => string, kit: BondKit): string[] {
  const cs = all.filter((c) => !c.quiet || c.stage || c.open.length); // 회복해 줘서 오른 것은 단계 · 협동 스킬이 바뀔 때만
  const loud = cs.filter((c) => c.stage || c.open.length);
  const plain = cs.filter((c) => !c.stage && !c.open.length);
  if (plain.length <= 3) return cs.map((c) => bondLine(c, name, kit));
  const who = [...new Set(plain.flatMap((c) => [c.who, c.mate]))];
  const same = plain.every((c) => c.by === plain[0]!.by) ? plain[0]!.by : null;
  return [UT.line.many(who.map(name), kit.bond!.set.name, same), ...loud.map((c) => bondLine(c, name, kit))];
}
/** 둘이 페어인가(시스템을 끈 세계면 아무도 아님) */
export const isPair = (kit: Pick<Kit, "pair">, a: string, b: string): boolean => kit.pair?.on === true && kit.pair.of.get(a)?.has(b) === true;
/** 두 사람이 이 협동 스킬로 이어지나 — 유대가 기준에 닿고, "페어끼리만"인 세계면 페어일 때(페어를 끈 세계는 누구나). 이어지면 그 유대 */
export function coopEdge(sheets: ReadonlyMap<string, Sheet>, kit: Pick<Kit, "bond" | "pair">, need: number) {
  return (a: string, b: string): number | null => {
    if (kit.pair?.on && kit.pair.set.coop === "pair" && !isPair(kit, a, b)) return null;
    const s = sheets.get(a);
    const n = s ? bondOf(s, b, kit) : 0;
    return bondOn(kit) && s && n >= need ? n : null;
  };
}
/** 조건 "유대"의 `room` — 같은 방의 다른 사람들과의 유대 가운데 가장 높은 값(아무도 없으면 null = 안 맞음) */
export function bondTop(s: Pick<Sheet, "id" | "bonds">, mates: readonly string[], kit: BondKit): number | null {
  const list = mates.filter((m) => m !== s.id);
  return bondOn(kit) && list.length ? Math.max(...list.map((m) => bondOf(s, m, kit))) : null;
}
