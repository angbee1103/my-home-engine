/**
 * 거점 · 공동 창고의 연습 재료(W7-② · D11-W7-2 8장) — [장소 연습실 열기]가 다른 연습 것과 같이 놓아요(labPlaces.ts). 베이스캠프 = 장터 · 쉼터(· 약초밭 · 벙커 내부).
 * 칸은 시안 KD.fc 그대로(lib/world/bases.ts) + camps. 이름은 지어낸 것이에요.
 */
import type { LabCraftItemKey } from "./labCraft";

type Raw = Record<string, unknown>;
export type LabFacKey = "bench" | "garden" | "clinic" | "hearth";
export const LAB_FAC_KEYS: readonly LabFacKey[] = ["bench", "garden", "clinic", "hearth"];
export const LAB_FAC_NAME: Record<LabFacKey, string> = { bench: "작업대", garden: "텃밭", clinic: "의무실", hearth: "화로" };

const fx = (k: string, v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v }], min: null, max: null, unit: "n", dur: "always", cond: "none", ...o });
type Ids = { item: (k: LabCraftItemKey) => string; look: string; fac: (k: LabFacKey) => string; rest: string };
/**
 * 시설 넷: 작업대(3레벨 · 모든 베이스캠프 · 가방이나 창고에서) · 텃밭(2레벨에 키우기 칸 +1) · 의무실(짓는 조건 = 이곳의 작업대 2레벨 · GM 승인 · 내 가방에서만) · 화로(쉼터에만 · 공동 창고에서만)
 */
export function labFacs(x: Ids): { key: LabFacKey; name: string; data: Raw }[] {
  const I = x.item;
  const list: { key: LabFacKey; data: Raw }[] = [
    {
      key: "bench",
      data: {
        maxLv: 3, who: "all", pay: "both",
        levels: [
          { coin: 0, items: [{ i: I("scrap"), c: 2 }], eff: [fx("craft_rate", 5, { unit: "p" })] },
          { coin: 0, items: [{ i: I("plank"), c: 2 }], eff: [fx("grade_prob", 5, { unit: "p" })] },
          { coin: 10, items: [{ i: I("scrap"), c: 3 }, { i: I("plank"), c: 2 }], eff: [fx("grade_prob", 10, { unit: "p" }), fx("craft_rate", 10, { unit: "p" })] },
        ],
      },
    },
    { key: "garden", data: { maxLv: 2, who: "all", pay: "both", levels: [{ coin: 0, items: [{ i: I("plank"), c: 2 }], eff: [] }, { coin: 5, items: [{ i: I("plank"), c: 1 }], eff: [fx("farm_slots", 1), fx("grow_fast", 20, { unit: "p" })] }] } },
    { key: "clinic", data: { maxLv: 1, who: "gm", pay: "inv", conds: [{ what: "fac", name: x.fac("bench"), st: "", cmp: "ge", val: 2, at: "here" }], levels: [{ coin: 5, items: [{ i: I("cloth"), c: 1 }], eff: [fx("stat", 2, { pick: x.look })] }] } },
    { key: "hearth", data: { maxLv: 1, who: "all", pay: "box", camps: [x.rest], levels: [{ coin: 0, items: [{ i: I("plank"), c: 1 }], eff: [fx("mat_keep", 30, { unit: "p" })] }] } },
  ];
  return list.map((f) => ({ ...f, name: LAB_FAC_NAME[f.key] }));
}
/** [건축 자재를 챙긴다]가 주는 것 — 이름표는 주고받을 수 없는 물건(창고에 못 넣는 것 — Y119) */
export const LAB_TIMBER: readonly (readonly [LabCraftItemKey, number])[] = [["scrap", 8], ["plank", 10], ["sprig", 2], ["tag", 1]];
export const LAB_TIMBER_COIN = 30;
