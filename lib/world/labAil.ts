/**
 * 상태이상 · 부활 · 전투 스킬 연습실의 재료(W8-①-나 · D11-W8-1b 9장) — [블록 연습실 열기]를 누르면 그 세계에 같이 놓여요.
 * 상태이상과 적 · 스킬을 넣고 고치는 화면(목록 관리)은 W9-②라서, 그 전까지는 여기 것으로 눌러 봐요. 이름에 하는 일이 그대로 적혀 있어요.
 * 스킬은 이 방에 든 캐릭터 가운데 스킬 글을 안 적었거나 이미 스킬이 하나라도 붙은 사람에게 붙어요(글만 적은 사람은 GM이 하나를 붙인 뒤에 다시 누르기).
 */
import type { LabEntry } from "./labBlocks";

type Raw = Record<string, unknown>;
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number | null, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

export type LabAilKey = "bleed" | "bone" | "poison" | "daze";
/** 넷 — 겹치는 것(턴마다 체력) · 풀 때까지(스탯) · 실제 시간(분마다) · 행동 못 함. gauze = 압박 붕대(전투 준비에서 받아요) */
export function labAils(x: { stat: string; gauze: string; pill: string }): { key: LabAilKey; name: string; data: Raw }[] {
  return [
    { key: "bleed", name: "출혈", data: { mark: "혈", d: "상처가 벌어져 피가 멎지 않아요.", dur: "turn", durN: 3, auto: 0, stack: "up", stackN: 3, tick: "turn", eff: [fx("hp", -3)], cureI: [{ i: x.gauze }], cureA: "상처를 누르고 붕대를 감는다" } },
    { key: "bone", name: "골절", data: { mark: "골", d: "힘을 주면 뼈가 어긋나요.", dur: "cure", auto: 0, stack: "no", tick: "turn", eff: [fx("stat", -2, { pick: x.stat, dur: "always" })], cureI: [{ i: x.pill }], cureA: "부목을 댄다" } },
    { key: "poison", name: "중독", data: { mark: "독", d: "숨을 쉴 때마다 입안이 써요.", dur: "hour", durN: 2, auto: 20, stack: "time", tick: "min", tickN: 30, eff: [fx("hp", -5)], cureI: [{ i: x.pill }], cureA: "" } },
    { key: "daze", name: "기절", data: { mark: "절", d: "눈앞이 하얘져요.", dur: "turn", durN: 1, auto: 0, stack: "no", tick: "turn", eff: [fx("stun", null, { pick: "all", dur: "always" })], cureI: [], cureA: "" } },
  ];
}
export type LabMedKey = "pill" | "syringe" | "glass" | "flash";
/** 만능약(중독과 골절을 풀어요) · 부활약 · 적 두 마리까지에게 피해 · 적 전체를 한 턴 멈춤 */
export function labMeds(ail: (k: LabAilKey) => string): { key: LabMedKey; name: string; data: Raw }[] {
  const base = { cat: "c1", say: "", when: "any", rar: "r2", stack: 10 };
  return [
    { key: "pill", name: "만능약", data: { ...base, d: "고른 캐릭터의 중독이 풀려요. 골절을 푸는 아이템이기도 해요.", eff: ail("poison") ? [fx("ail_cure", null, { pick: ail("poison"), tg: "pick" })] : [], say: "쓴 알약을 삼켰다" } },
    { key: "syringe", name: "부활약", data: { ...base, rar: "r3", d: "이 방의 사망한 캐릭터를 살려요. 전투 중에도 써요.", eff: [fx("revive", null, { tg: "pick" })], say: "바늘을 심장 가까이에 찔러 넣었다" } },
    { key: "glass", name: "유리병 폭탄", data: { ...base, when: "bat", d: "적 두 마리까지에게 피해 8.", eff: [fx("aoe", 8, { tg: "foeN", tgN: 2 })], say: "병이 깨지며 파편이 튀었다" } },
    { key: "flash", name: "섬광탄", data: { ...base, when: "bat", d: "적 모두가 한 턴 동안 못 움직여요.", eff: [fx("stun", null, { pick: "battle", tg: "foes", dur: "turn", durN: 1 })], say: "눈이 멀 것 같은 빛이 터졌다" } },
  ];
}
/** 전투 스킬 일곱 — 도발 · 대신 맞기 · 연속 공격 · 반격 · 적에게 상태이상 · 적 여러 마리 · 부활 */
export function labFightSkills(x: { stat: string; ail: (k: LabAilKey) => string }): { name: string; data: Raw }[] {
  const base = { cntN: 1, cost: "none", stack: 1, use: "any" };
  return [
    { name: "도발", data: { ...base, cnt: "bat", eff: [fx("taunt", null, { dur: "turn", durN: 1 }), fx("dmg_cut", 30, { unit: "p", dur: "turn", durN: 1 })], say: "이쪽이다!" } },
    { name: "감싸기", data: { ...base, cnt: "inf", use: "bat", eff: [fx("cover", null, { tg: "pick", dur: "turn", durN: 2 })] } },
    { name: "몰아치기", data: { ...base, cnt: "inf", cost: "bar", costB: "hp", costN: 5, eff: [fx("multi", 2, { dur: "next", durN: 1 })] } },
    { name: "반격 자세", data: { ...base, cnt: "bat", eff: [fx("counter", 50, { unit: "p", dur: "bat" })] } },
    { name: "베어 가르기", data: { ...base, cnt: "inf", eff: [{ ...fx("hp", null, { tg: "foe1" }), parts: [{ sign: -1, kind: "num", v: 4 }, { sign: -1, kind: "stat", v: x.stat, mul: 1, who: "me" }] }, fx("foe_ail", null, { tg: "foe1", pick: x.ail("bleed") })] } },
    { name: "돌팔매", data: { ...base, cnt: "day", cntN: 3, eff: [{ ...fx("aoe", null, { tg: "foeN", tgN: 2 }), parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] }] } },
    { name: "가슴 압박", data: { ...base, cnt: "world", eff: [fx("revive", null, { tg: "pick" })], say: "일어나, 제발." } },
  ];
}
/** 몸 상태 연습 진입 — 받기 · 걸기 · 실제 시간 · 잠자기 · 쓰러지기 */
export function labAilEntries(x: { ail: (k: LabAilKey) => string; item: (k: LabMedKey | "gauze") => string }, p: string): LabEntry[] {
  const b = (s: string) => `${p}${s}`;
  const T = (id: string, t: string) => ({ id: b(id), t: "text", v: { body: [{ t }] } });
  const gain = (id: string, k: LabMedKey | "gauze", cnt: string) => ({ id: b(id), t: "gain", v: { kind: "item", name: x.item(k), cnt, to: "room" } });
  const eff = (id: string, list: Raw[], who = "presser") => ({ id: b(id), t: "effect", v: { list, who } });
  return [
    { name: "몸 상태 · 약과 폭탄 받기", kind: "act", data: { blocks: [gain("a1", "syringe", "2"), gain("a2", "pill", "2"), gain("a3", "glass", "3"), gain("a4", "flash", "2"), gain("a5", "gauze", "2")] } },
    { name: "몸 상태 · 출혈과 골절", kind: "act", data: { blocks: [T("a6", "발밑이 꺼지며 녹슨 철근 위로 떨어졌어요. 누를 때마다 출혈이 한 겹씩 심해져요."), eff("a7", [fx("ail_add", null, { pick: x.ail("bleed") }), fx("ail_add", null, { pick: x.ail("bone") })])] } },
    { name: "몸 상태 · 중독(실제 30분마다)", kind: "act", data: { blocks: [T("a8", "누런 물을 삼켰어요. 접속하지 않아도 30분마다 체력이 깎여요. 상태 칸 › 연습의 [한 시간 보내기]로 봐요."), eff("a9", [fx("ail_add", null, { pick: x.ail("poison") })])] } },
    { name: "몸 상태 · 기절", kind: "act", data: { blocks: [T("a10", "뒤통수를 세게 맞았어요. 다음 한 번은 아무것도 못 해요."), eff("a11", [fx("ail_add", null, { pick: x.ail("daze") })])] } },
    { name: "몸 상태 · 잠자기", kind: "act", data: { blocks: [{ id: b("a12"), t: "time", v: { mode: "next", sleep: true, msg: "" } }] } },
    { name: "몸 상태 · 쓰러지기(사망)", kind: "act", data: { blocks: [T("a13", "눈앞이 캄캄해져요. 누른 캐릭터가 사망해요."), eff("a14", [fx("hp", -100)])] } },
  ];
}
