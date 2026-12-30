/**
 * 새 세계의 〈기본 세트〉(W9-②-다 · 시안 World-List `BASESET` · Mgr `DATA_BASE`) — "이렇게 쓰는구나" 하고 보는 예시예요.
 *
 * 세계마다 거의 같은 것만 몇 가지씩: 분류 5 · 희귀도 4 · 아이템 3 · 상태이상 4 · 수치 도달 문구 4 · 광기 표 4 · 생존 게이지 3 · 유대 단계 3 · 게시판 1 · 화폐.
 * 적 · MPC · 레시피처럼 세계관마다 다른 것은 비워 둬요. 만든 뒤에는 보통 항목이라 고치고 · 더하고 · 지워요.
 * 그것을 쓰는 시스템(상태이상 · 게이지 · 광기 · 유대 · 퀘스트)과 상태 셋(체력 · 오염도 · 정신력)을 켠 채로 시작해요 — 꺼져 있으면 목록에서 안 보여서.
 */
import type { ListKind } from "./keys";
import { LISTS_0 } from "./items";
import { MAD_SET_0 } from "./minds";
import { BOND_0 } from "./bonds";
import { RULES_0 } from "./rules";

type D = Record<string, unknown>;
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const eff = (k: string, v: number | null, o: D = {}): D => ({ k, pick: "", tg: "me", parts: v === null ? [] : num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

export type BaseRow = { id: string; kind: ListKind; n: string; d: D };
/** 새 번호를 매겨 만들어요 — 서로 가리키는 것(진통제 ↔ 출혈)이 같은 번호로 이어져요 */
export function baseSet(newId: () => string): { rules: D; rows: BaseRow[] } {
  const [band, can, pill, bleed] = [newId(), newId(), newId(), newId()];
  const row = (kind: ListKind, n: string, d: D, id = newId()): BaseRow => ({ id, kind, n, d });
  const item = (id: string, n: string, o: D) => row("item", n, { cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o }, id);
  const ail = (n: string, o: D, id?: string) => row("ailment", n, { mark: [...n][0], d: "", dur: "turn", durN: 3, auto: 10, stack: "time", stackN: 3, tick: "turn", tickN: 30, eff: [], cureI: [], cureA: "", ...o }, id);
  // 민첩(주스탯의 둘째) — 새 세계의 처음 스탯 이름이에요
  const quick = RULES_0.stats[1]!.id;
  const rows: BaseRow[] = [
    item(band, "붕대", { d: "체력 +10.", say: "붕대를 감았다", eff: [eff("hp", 10)], buy: 20, sell: 8 }),
    item(can, "통조림", { d: "체력 +5 · 배고픔 +30.", say: "통조림을 먹었다", eff: [eff("hp", 5)], buy: 10, sell: 4 }),
    item(pill, "진통제", { rar: "r2", d: "출혈을 멈춤.", say: "진통제를 삼켰다", eff: [eff("ail_cure", null, { pick: bleed })], buy: 40, sell: 15 }),
    ail("출혈", { d: "턴마다 체력 감소.", eff: [eff("hp", -2)], cureI: [{ i: pill }, { i: band }] }, bleed),
    ail("독", { d: "턴마다 체력이 조금씩 줄고 오래감.", durN: 6, auto: 5, eff: [eff("hp", -1)] }),
    ail("골절", { d: "민첩 판정이 어려움.", dur: "cure", auto: 0, stack: "no", eff: [eff("roll_stat", -2, { pick: quick, dur: "always" })], cureA: "부목 대기" }),
    ail("기절", { d: "한 턴 동안 행동 불가.", durN: 1, auto: 0, stack: "no", eff: [eff("stun", null, { pick: "all", dur: "always" })] }),
    ...([["hp", 30, "down", "숨이 가빠지기 시작한다."], ["hp", 10, "down", "눈앞이 흐려진다."], ["pol", 50, "up", "손끝이 검게 물들기 시작한다."], ["pol", 80, "up", "거울 속 얼굴이 낯설다."]] as const).map(([bar, at, dir, t]) => row("threshold", `${bar} ${at} ${dir}`, { bar, at, dir, t, eff: [] })),
    ...([["환청", "누군가 이름을 부르는 소리가 들린다.", "hour", 2], ["불면", "눈을 감아도 잠이 오지 않는다.", "cure", 1], ["공포", "어둠 속에서 몸이 굳는다.", "turn", 3], ["기억 흐림", "방금 들은 말이 기억나지 않는다.", "hour", 1]] as const).map(([n, t, dur, durN]) => row("madness", n, { t, dur, durN, eff: [] })),
    ...([["배고픔", 5], ["목마름", 7], ["피로", 4]] as const).map(([n, amt], i) => row("gauge", n, { start: 100, when: "turn", hours: 6, amt, zeroE: [eff("hp", -5)], fill: i === 0 ? [{ i: can, v: 30 }] : [] })),
    ...([["낯섦", 0, "처음 만난 사이"], ["믿음", 30, "등을 맡길 수 있는 사이"], ["공명", 60, "협동 스킬을 쓸 수 있는 사이"]] as const).map(([n, at, d]) => row("bond_stage", n, { at, d })),
  ];
  const on = (k: "hp" | "pol" | "men") => ({ ...RULES_0.bars[k], on: true });
  return {
    rows,
    rules: {
      bars: { hp: on("hp"), pol: on("pol"), men: on("men") },
      sys: { ailment: true, gauge: true, madness: true, bond: true, quest: true },
      lists: { cats: LISTS_0.cats, rars: LISTS_0.rars, coin: LISTS_0.coin, loveW: true, madness: MAD_SET_0, bond: BOND_0, boards: [{ id: "b1", n: "게시판", m: "gm", c: 3, h: 24 }] },
    },
  };
}
