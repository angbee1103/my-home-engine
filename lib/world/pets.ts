/**
 * 펫 · 생존 게이지(목록 "펫" · "생존 게이지" — W7-④ · 기획서 10장 · 시안 11-3 `KD.pt` · `KD.gg` · D11 13-4 · D11-W7-4 3장 · 4장).
 * 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로 + D11 13-4가 정한 것.
 *   생존 게이지(`gauge`): start · when(turn 그 캐릭터의 턴마다 · hour 실제 N시간마다 · day 세계 일차마다 · sleep 잠자기마다) · hours · amt · zeroE(효과) · fill[{ i, v }](i = 아이템 번호 · `cat:분류`)
 *   펫(`pet`): pic · hp · role(atk 직접 공격 · buff 버프만 · none 전투 제외) · atk · buff(효과) · stages[{ n, a, h, p, atk, buff }] · byS(단계마다 효과 따로) · withN(함께하면 성장 +N) ·
 *     get(reward 바로 · summon 소환 판정) · ss · sv(소환의 스탯 · 성공수치) · hunger{ when(turn · hour · day · none), every, amt } · feeds[{ item, hp, grow }]
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 스탯이 있나)는 쓸 때 엔진이 해요(시설과 같게).
 */
import { EFFECT, GAUGE as G, PET as P } from "./limits";
import type { Part } from "./engine/types";
import { lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export const GAUGE_WHEN = ["turn", "hour", "day", "sleep"] as const;
export type GaugeWhen = (typeof GAUGE_WHEN)[number];
export type GaugeDef = { id: string; n: string; start: number; when: GaugeWhen; hours: number; amt: number; zeroE: unknown[]; fill: { i: string; v: number }[] };
export const HUNGER_WHEN = ["none", "turn", "hour", "day"] as const;
export type HungerWhen = (typeof HUNGER_WHEN)[number];
export const PET_ROLES = ["atk", "buff", "none"] as const;
export type PetRole = (typeof PET_ROLES)[number];
/** atk = 전투에서 때리는 힘(숫자 · 주사위 조각 — W8-①-나) */
export type PetStage = { n: string; a: number; h: string; p: string | null; fit?: Shot; atk: Part[]; buff: unknown[] };
export type PetDef = {
  id: string; n: string; pic: string | null; fit?: Shot; hp: number; role: PetRole; atk: Part[]; buff: unknown[]; stages: PetStage[]; byS: boolean; withN: number;
  get: "reward" | "summon"; ss: string; sv: number; hunger: { when: HungerWhen; every: number; amt: number }; feeds: { item: string; hp: number; grow: number }[]; hidden: boolean;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const REF = /^(cat:)?[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const rows = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const ref = (x: unknown): string => (typeof x === "string" && REF.test(x) ? x : "");
const file = (x: unknown): string | null => (typeof x === "string" && FILE.test(x) ? x : null);
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");
const effs = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, P.eff) : []);

/** 공격 조각 — 숫자 · 주사위만(적의 공격력과 같은 모양 · lib/world/enemies.ts도 써요) */
export function atkParts(x: unknown): Part[] {
  return rows(x, EFFECT.parts).flatMap((p): Part[] => {
    const sign = p.sign === -1 ? -1 : 1;
    if (p.kind === "num" && typeof p.v === "number" && Number.isFinite(p.v)) return [{ sign, kind: "num", v: Math.min(EFFECT.num, Math.max(0, Math.round(p.v))) }];
    if (p.kind === "dice" && (EFFECT.sides as readonly unknown[]).includes(p.m)) return [{ sign, kind: "dice", v: num(p.v, EFFECT.dice, 1), m: p.m as number }];
    return [];
  });
}

/** 저장된 생존 게이지 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readGauge(gid: string, name: string, raw: unknown): GaugeDef {
  const d = obj(raw);
  const fill: GaugeDef["fill"] = [];
  for (const f of rows(d.fill, G.fill)) {
    const i = ref(f.i);
    if (i && !fill.some((x) => x.i === i)) fill.push({ i, v: num(f.v, G.fillV, 1) });
  }
  return { id: gid, n: text(name, G.name), start: num(d.start, G.v, G.v.max), when: one(d.when, GAUGE_WHEN, "turn"), hours: num(d.hours, G.hours, 6), amt: num(d.amt, G.amt, 5), zeroE: effs(d.zeroE), fill };
}
/** 저장된 펫(종류) 하나를 읽어요 — 단계는 기준이 낮은 것부터 */
export function readPet(pid: string, name: string, raw: unknown, hidden = false): PetDef {
  const d = obj(raw);
  const h = obj(d.hunger);
  const feeds: PetDef["feeds"] = [];
  for (const f of rows(d.feeds, P.feeds)) {
    const item = ref(f.item);
    const row = { item, hp: num(f.hp, P.feedHp, 0), grow: num(f.grow, P.feedGrow, 0) };
    if (item && (row.hp || row.grow) && !feeds.some((x) => x.item === item)) feeds.push(row);
  }
  const when = one(h.when, HUNGER_WHEN, "none");
  return {
    id: pid, n: text(name, P.name), pic: file(d.pic), ...fitPut(d.pic_fit), hp: num(d.hp, P.hp, 10), role: one(d.role, PET_ROLES, "buff"), atk: atkParts(d.atk), buff: effs(d.buff),
    stages: rows(d.stages, P.stages).map((s) => ({ n: text(s.n, P.stageN), a: num(s.a, P.stageA, 0), h: text(s.h, P.stageH), p: file(s.p), ...fitPut(s.p_fit), atk: atkParts(s.atk), buff: effs(s.buff) })).sort((a, b) => a.a - b.a),
    byS: d.byS === true, withN: num(d.withN, P.withN, 0), get: d.get === "summon" ? "summon" : "reward", ss: id(d.ss), sv: num(d.sv, P.dc, 10),
    hunger: { when, every: num(h.every, G.hours, 6), amt: when === "none" ? 0 : num(h.amt, P.hungerAmt, 1) }, feeds, hidden,
  };
}
/** 아이템에 맞는 줄 — 아이템을 따로 고른 줄이 먼저, 없으면 분류 전체 줄(시안) */
export const refRow = <T>(list: readonly T[], of: (x: T) => string, it: { id: string; cat: string }): T | undefined => list.find((x) => of(x) === it.id) ?? list.find((x) => of(x) === `cat:${it.cat}`);
export const fillOf = (g: Pick<GaugeDef, "fill">, it: { id: string; cat: string }): number => refRow(g.fill, (x) => x.i, it)?.v ?? 0;
export const feedOf = (p: Pick<PetDef, "feeds">, it: { id: string; cat: string }): PetDef["feeds"][number] | undefined => refRow(p.feeds, (x) => x.item, it);
/** 지금 성장 단계의 차례(단계가 없거나 첫 단계의 기준에 못 미치면 −1 — 그동안은 기본 값 · 시안) */
export function stageAt(p: Pick<PetDef, "stages">, grow: number): number {
  let at = -1;
  p.stages.forEach((s, i) => { if (grow >= s.a) at = i; });
  return at;
}
/** 성장의 끝 — 마지막 단계의 기준(다 자란 뒤로는 안 올라가요 · 단계가 없으면 0) */
export const growMax = (p: Pick<PetDef, "stages">): number => p.stages.at(-1)?.a ?? 0;
