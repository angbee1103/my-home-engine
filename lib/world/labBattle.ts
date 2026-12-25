/**
 * 전투 연습실의 재료(W8-① · 28 문서 8-2 · D11-W8-1) — [블록 연습실 열기]를 누르면 그 세계에 같이 놓여요.
 * 총 · 탄환을 넣고 고치는 화면(목록 관리)은 W9-②라서, 그 전까지는 여기 것으로 눌러 봐요. 이름에 하는 일이 그대로 적혀 있어요.
 * 총과 탄환은 "총"과 "탄환" 분류가 있어야 해서, 없는 세계에는 분류 둘을 더해요(있으면 그것을 써요).
 */
import type { CatDef } from "./items";
import type { LabEntry } from "./labBlocks";

type Raw = Record<string, unknown>;
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

/** 더할 분류 — 번호는 ★ 아이템이 가리켜요 */
export const LAB_CATS: readonly CatDef[] = [{ id: "cgun", n: "총", m: "gun", a: "" }, { id: "cammo", n: "탄환", m: "ammo", a: "" }];
export type LabArmKey = "pistol" | "round" | "pierce" | "shell" | "bat" | "gauze";
/** 총 하나에 맞는 탄환 두 가지 · 안 맞는 탄환 하나 · 공격 보너스 무기 · 전투 중 쓰는 붕대 — cats = 이 세계의 총 · 탄환 분류 번호 · arm = 첫 장비칸 */
export function labArms(cats: { gun: string; ammo: string }, arm: string, item: (k: LabArmKey) => string): { key: LabArmKey; name: string; data: Raw }[] {
  const base = { say: "", eff: [], when: "any", rar: "r2" };
  return [
    { key: "round", name: "권총 탄환", data: { ...base, cat: cats.ammo, d: "권총에 맞아요. 피해 10 + 1D30.", stack: 30, sell: 1, ammo: { dmg: { n: 1, m: 30, add: 10 } } } },
    { key: "pierce", name: "관통탄", data: { ...base, cat: cats.ammo, rar: "r3", d: "권총에 맞아요. 피해 25 + 1D10.", stack: 30, sell: 3, ammo: { dmg: { n: 1, m: 10, add: 25 } } } },
    { key: "shell", name: "산탄", data: { ...base, cat: cats.ammo, d: "권총에는 안 맞아요.", stack: 30, sell: 1, ammo: { dmg: { n: 0, m: 0, add: 40 } } } },
    { key: "pistol", name: "연습 권총", data: { ...base, cat: cats.gun, d: "탄환이 없으면 때려요(2 + 1D4).", stack: 1, gun: { am: [item("round"), item("pierce")], hit: { n: 1, m: 4, add: 2 } } } },
    { key: "bat", name: "못 박은 방망이", data: { ...base, cat: "c2", d: "무기 · 공격값 +4 · 9턴.", stack: 1, left: 9, unit: "turn", slot: arm, eff: [fx("atk", 4, { dur: "always" })] } },
    { key: "gauze", name: "압박 붕대", data: { ...base, cat: "c1", d: "고른 캐릭터의 체력 +15. 전투 중에도 써요.", stack: 10, eff: [fx("hp", 15, { tg: "pick" })], say: "상처를 눌러 감았다" } },
  ];
}
export type LabFoeKey = "zombie" | "giant" | "wall";
/** 적 셋 — 약한 것(약점) · 센 것(맞으면 · 마주치면 · 특수 행동 · 두 번 때림) · 한 대에 쓰러뜨리는 것 */
export function labFoes(stat: string): { key: LabFoeKey; name: string; data: Raw }[] {
  return [
    { key: "zombie", name: "비틀거리는 좀비", data: { hp: 25, atk: [{ sign: 1, kind: "dice", v: 1, m: 6 }, ...num(6)], atkN: 1, inT: "문틈으로 팔이 불쑥 들어와요.", atkT: [{ t: "팔을 마구 휘둘러요" }, { t: "어깨를 물려고 달려들어요" }], dieT: "힘없이 주저앉아요", hitE: [], meetE: [], meet1: true, spE: [], weak: [{ x: stat, m: 1.5 }] } },
    {
      key: "giant", name: "덩치 큰 감염자",
      data: {
        hp: 90, atk: [{ sign: 1, kind: "dice", v: 2, m: 6 }, ...num(12)], atkN: 2, inT: "벽이 울리고, 커다란 그림자가 복도를 막아요.", atkT: [{ t: "두 주먹을 내리찍어요" }], dieT: "쿵, 바닥이 흔들려요",
        hitE: [fx("men", -5, { tg: "pick", pct: 50 })], meetE: [fx("men", -10, { tg: "room", pct: 100 })], meet1: true, spE: [fx("hp", 10, { tg: "me", pct: 30 }), fx("hp", -8, { tg: "room", pct: 20 })], weak: [],
      },
    },
    { key: "wall", name: "막을 수 없는 것", data: { hp: 9999, atk: num(300), atkN: 5, inT: "숨을 쉴 수 없어요.", atkT: [{ t: "모든 것을 짓눌러요" }], dieT: "", hitE: [], meetE: [], meet1: true, spE: [], weak: [] } },
  ];
}
/** 전투 연습 진입 — 물건 받기 · 갈래 셋이 다 있는 전투 · 센 적(도주 쉬움) · "지면" 갈래가 빈 전투(세계 설정 "전멸하면") */
export function labBattleEntries(x: { foe: (k: LabFoeKey) => string; item: (k: LabArmKey) => string }, p: string, stat: string): LabEntry[] {
  const b = (s: string) => `${p}${s}`;
  const T = (id: string, body: string) => ({ id, t: "text", v: { body: [{ t: body }] } });
  const gain = (id: string, k: LabArmKey, cnt: string) => ({ id: b(id), t: "gain", v: { kind: "item", name: x.item(k), cnt, to: "room" } });
  const br = (id: string) => [{ k: "win", ch: [T(b(`${id}w`), "조용해졌어요. 이기면 갈래예요.")] }, { k: "lose", ch: [T(b(`${id}l`), "모두 쓰러졌어요. 지면 갈래예요.")] }, { k: "flee", ch: [T(b(`${id}f`), "겨우 빠져나왔어요. 도주하면 갈래예요.")] }];
  return [
    { name: "전투 준비 · 총과 탄환 받기", kind: "act", data: { blocks: [gain("h1", "pistol", "1"), gain("h2", "round", "6"), gain("h3", "pierce", "2"), gain("h4", "shell", "3"), gain("h5", "bat", "1"), gain("h6", "gauze", "3")] } },
    { name: "전투 · 좀비 둘", kind: "act", data: { blocks: [{ id: b("e1"), t: "battle", v: { foes: [{ n: x.foe("zombie"), c: "2" }], fstat: stat, fdc: 9, intro: "발밑에서 끌리는 소리가 나요." }, br: br("e1") }] } },
    { name: "전투 · 센 적(도주 쉬움)", kind: "act", data: { blocks: [{ id: b("e2"), t: "battle", v: { foes: [{ n: x.foe("giant"), c: "1" }, { n: x.foe("zombie"), c: "1d2" }], fstat: stat, fdc: 4, intro: "" }, br: br("e2") }] } },
    { name: "전투 · 꼭 짐(전멸하면 규칙)", kind: "act", data: { blocks: [{ id: b("e3"), t: "battle", v: { foes: [{ n: x.foe("wall"), c: "1" }], fstat: stat, fdc: 99, intro: "이길 수 없는 싸움이에요." }, br: [] }, T(b("e3n"), "전투 다음 글이에요.")] } },
  ];
}
