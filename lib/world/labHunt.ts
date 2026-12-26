/**
 * 추적자 · 드롭 연습실의 재료(W8-②-가 · D11-W8-2) — [블록 연습실 열기]를 누르면 그 세계에 같이 놓여요.
 * 추적자와 드롭을 넣고 고치는 화면(목록 관리)은 W9-②라서, 그 전까지는 여기 것으로 눌러 봐요. 이름에 하는 일이 그대로 적혀 있어요.
 * **저절로 나타나는 것은 연습 추적자 플래그를 켠 동안만**이에요(처음엔 꺼짐 — 장소 연습을 하다가 갑자기 막히지 않게). 끌려갈 곳 · 고른 장소는 장소 연습실의 곳을 가리켜서, 두 연습실을 다 열면 이어져요.
 */
import type { LabEntry } from "./labBlocks";
import type { LabPlaceKey } from "./labPlaces";

type Raw = Record<string, unknown>;
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const dice = (n: number, m: number) => ({ sign: 1, kind: "dice", v: n, m });

/** 저절로 나타나게 하는 플래그 — 세계 전체 */
export const LAB_HUNT_FLAG = { name: "연습 추적자", scope: "world" } as const;
/** 떨어뜨리는 적 하나 — 아이템(붕대 · 확실) · 분류에서 하나(탄환) · 화폐 · 보상 유대 */
export const LAB_DROP_FOE = "배낭 멘 좀비";
export const labDropFoe = (x: { gauze: string; ammo: string }): Raw => ({
  hp: 20, atk: [dice(1, 4), ...num(3)], atkN: 1, inT: "배낭 끈이 바닥에 끌리는 소리가 나요.", atkT: [{ t: "배낭을 휘둘러요" }], dieT: "배낭이 툭, 떨어져요", hitE: [], meetE: [], meet1: true, spE: [], weak: [],
  drops: [{ kind: "item", ref: x.gauze, min: 1, max: 2, pct: 100 }, { kind: "cat", ref: x.ammo, min: 1, max: 1, pct: 50 }, { kind: "coin", min: 3, max: 8, pct: 100 }], rewB: 2,
});
export type LabHuntKey = "step" | "hand" | "hunter";
/** 고른 장소 · 끌려갈 곳(장소 연습실의 열쇠) — 장소 연습실을 안 열었으면 고른 장소는 "모든 위험 지역" · 끌려갈 곳은 없음 */
export const LAB_HUNT_AT: Record<LabHuntKey, { places: readonly LabPlaceKey[]; to: LabPlaceKey | null }> = { step: { places: ["alley", "swamp"], to: null }, hand: { places: ["rad"], to: "iso" }, hunter: { places: [], to: null } };
/** 추적자 셋 — 도주만(피해 · 턴으로 따라붙음) · 도주만(끌려감) · 싸울 수도(상태이상 · 장소 옮기기로 따라붙음) */
export function labTrackers(x: { flag: string; stat: string; foe: string; bleed: string }): { key: LabHuntKey; name: string; data: Raw }[] {
  const conds = [{ what: "flag", name: x.flag, st: "on", cmp: "eq", val: 0 }];
  const base = { conds, places: [], rs: x.stat };
  return [
    { key: "step", name: "따라오는 발소리", data: { ...base, inT: "등 뒤에서 젖은 발소리가 한 박자 늦게 따라와요.", when: "enter", pct: 100, deal: "run", rv: 9, fail: "dmg", fDmg: [dice(1, 6), ...num(4)], chase: { on: true, n: 3, unit: "turn" } } },
    { key: "hand", name: "끌고 가는 손", data: { ...base, inT: "바닥의 틈에서 희고 긴 손이 발목을 잡아요.", when: "enter", pct: 70, deal: "run", rv: 12, fail: "drag", fPl: "", chase: { on: false } } },
    { key: "hunter", name: "굶주린 사냥개", data: { ...base, inT: "낮게 으르렁거리는 소리가 가까워져요.", when: "pturn", pct: 50, deal: "fight", foe: x.foe, rv: 8, fail: "ail", fAil: x.bleed, chase: { on: true, n: 2, unit: "move" } } },
  ];
}
/** 추적자 · 드롭 연습 진입 — 블록으로 부르기 셋 · 드롭 · 저절로 나타나기 켜고 끄기 */
export function labHuntEntries(x: { tk: (k: LabHuntKey) => string; foe: string; flag: string }, p: string): LabEntry[] {
  const b = (s: string) => `${p}${s}`;
  const T = (id: string, t: string) => ({ id: b(id), t: "text", v: { body: [{ t }] } });
  const br = (id: string, win: boolean) => [
    ...(win ? [{ k: "win", ch: [T(`${id}w`, "쫓던 것이 멈췄어요. 이기면 갈래예요.")] }] : []),
    { k: "lose", ch: [T(`${id}l`, "붙잡혔어요. 지면 갈래예요.")] }, { k: "flee", ch: [T(`${id}f`, "겨우 따돌렸어요. 도주하면 갈래예요.")] },
  ];
  const call = (id: string, k: LabHuntKey, win: boolean) => ({ id: b(id), t: "battle", v: { foes: [{ n: x.tk(k), c: "1" }], fstat: "", fdc: 0, intro: "" }, br: br(id, win) });
  const flag = (id: string, on: boolean) => ({ id: b(id), t: "flag", v: { name: x.flag, on } });
  return [
    { name: "추적자 · 도주만(실패하면 피해)", kind: "act", data: { blocks: [call("k1", "step", false)] } },
    { name: "추적자 · 도주만(실패하면 격리실로)", kind: "act", data: { blocks: [call("k2", "hand", false)] } },
    { name: "추적자 · 싸울 수도(실패하면 출혈)", kind: "act", data: { blocks: [call("k3", "hunter", true)] } },
    { name: "드롭 · 배낭 멘 좀비", kind: "act", data: { blocks: [{ id: b("k4"), t: "battle", v: { foes: [{ n: x.foe, c: "1" }], fstat: "", fdc: 6, intro: "" }, br: [] }] } },
    { name: "추적자 · 저절로 나타나기 켜고 끄기", kind: "act", data: { blocks: [{ id: b("k5"), t: "cond", v: { what: "flag", name: x.flag, st: "on", cmp: "eq", val: 0 }, br: [{ k: "yes", ch: [flag("k5y", false), T("k5yt", "발소리가 멎었어요. 이제 저절로 안 나타나요.")] }, { k: "no", ch: [flag("k5n", true), T("k5nt", "어디선가 발소리가 들려요. 위험 지역에 들어가거나 머물면 나타나요.")] }] }] } },
  ];
}
