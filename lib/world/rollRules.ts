/**
 * 판정 · 주사위의 세계 설정과 켠 시스템(W4-① · 기획서 5장 · 시안 World-Set `W0` · D6b 22장 C의 열쇠 그대로).
 * 세계 안쪽 설정의 규칙 묶음(`w_world_private.rules`)에 캐릭터 규칙과 같이 적혀요. 없는 칸은 처음 값이에요.
 * 화면(세계 설정 › 판정 · 주사위)과 서버(블록 엔진)가 같은 함수를 써요.
 */
import { ROLL_COOP, ROLL_KINDS, ROLL_SHOW, SYSTEMS, SYS_ON0, type RollKind, type SysKey } from "./keys";
import { ROLL_RULES as L } from "./limits";

export type RollShow = (typeof ROLL_SHOW)[number];
export type RollCoop = (typeof ROLL_COOP)[number];
/** 주사위 하나 — n개의 m면 */
export type Die = { n: number; m: number };
/**
 * dieN · dieM = 기본 주사위 · succ = 기본 성공수치 · show = 결과 보여 주기 · anim = 주사위 연출
 * perKind = 판정 종류별 주사위(비우면 기본) · critOn · critHi · fumLo = 대성공 · 대실패(주사위 합이 critHi 이상 / fumLo 이하) · coop = 협동 판정
 */
export type RollRules = {
  dieN: number; dieM: number; succ: number; show: RollShow; anim: boolean;
  perKind: Partial<Record<RollKind, Die>>; critOn: boolean; critHi: number; fumLo: number; coop: RollCoop;
};
export const ROLL_KEYS = ["dieN", "dieM", "succ", "show", "anim", "perKind", "critOn", "critHi", "fumLo", "coop"] as const;
export type RollKey = (typeof ROLL_KEYS)[number];
export const ROLL_0: RollRules = { dieN: 1, dieM: 10, succ: 10, show: "calc", anim: true, perKind: {}, critOn: false, critHi: 10, fumLo: 2, coop: "a" };

const int = (x: unknown, lo: number, hi: number): number | null => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null);
const face = (x: unknown): number | null => (typeof x === "number" && (L.faces as readonly number[]).includes(x) ? x : null);

/** "2D6" · "1d10" 같은 글이나 { n, m }을 읽어요(개수 · 면은 limits의 것만) — 틀리면 null */
export function readDie(raw: unknown): Die | null {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const n = int(o.n, L.dieN.min, L.dieN.max);
    const m = face(o.m);
    return n !== null && m !== null ? { n, m } : null;
  }
  const t = typeof raw === "string" ? /^\s*(\d{1,2})\s*[dD]\s*(\d{1,3})\s*$/.exec(raw) : null;
  if (!t) return null;
  return readDie({ n: Number(t[1]), m: Number(t[2]) });
}
export const dieText = (d: Die): string => `${d.n}D${d.m}`;

/** 규칙 묶음에서 판정 · 주사위 칸을 읽어요(모르는 값은 처음 값) */
export function readRoll(raw: unknown): RollRules {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const per: Partial<Record<RollKind, Die>> = {};
  const p = r.perKind && typeof r.perKind === "object" ? (r.perKind as Record<string, unknown>) : {};
  for (const k of ROLL_KINDS) {
    const d = p[k] === "" || p[k] === undefined || p[k] === null ? null : readDie(p[k]);
    if (d) per[k] = d;
  }
  const hi = int(r.critHi, L.crit.min, L.crit.max) ?? ROLL_0.critHi;
  const lo = int(r.fumLo, 0, L.crit.max) ?? ROLL_0.fumLo;
  return {
    dieN: int(r.dieN, L.dieN.min, L.dieN.max) ?? ROLL_0.dieN,
    dieM: face(r.dieM) ?? ROLL_0.dieM,
    succ: int(r.succ, L.succ.min, L.succ.max) ?? ROLL_0.succ,
    show: (ROLL_SHOW as readonly unknown[]).includes(r.show) ? (r.show as RollShow) : ROLL_0.show,
    anim: typeof r.anim === "boolean" ? r.anim : ROLL_0.anim,
    perKind: per,
    critOn: r.critOn === true,
    critHi: hi,
    fumLo: lo < hi ? lo : ROLL_0.fumLo < hi ? ROLL_0.fumLo : 0,
    coop: (ROLL_COOP as readonly unknown[]).includes(r.coop) ? (r.coop as RollCoop) : ROLL_0.coop,
  };
}
/** 대성공 · 대실패의 끝이 주사위와 맞나(대성공 ≤ 주사위 최고값 · 대실패 < 대성공) — 세계 설정을 저장할 때 서버가 봐요 */
export const rollFit = (r: RollRules): boolean => r.critHi >= 2 && r.critHi <= r.dieN * r.dieM && r.fumLo >= 1 && r.fumLo < r.critHi;

/** 칸 하나의 값 검사(세계 설정 저장 — 판정 · 주사위의 열 칸). 됨이면 { value } · 틀리면 null */
export function checkRoll<K extends RollKey>(k: K, raw: unknown): { value: RollRules[K] } | null {
  const wrap = (v: unknown) => (v === null ? null : { value: v as RollRules[K] });
  switch (k as RollKey) {
    case "dieN":
      return wrap(int(raw, L.dieN.min, L.dieN.max));
    case "dieM":
      return wrap(face(raw));
    case "succ":
      return wrap(int(raw, L.succ.min, L.succ.max));
    case "critHi":
    case "fumLo":
      return wrap(int(raw, L.crit.min, L.crit.max));
    case "show":
      return wrap((ROLL_SHOW as readonly unknown[]).includes(raw) ? raw : null);
    case "coop":
      return wrap((ROLL_COOP as readonly unknown[]).includes(raw) ? raw : null);
    case "anim":
    case "critOn":
      return wrap(typeof raw === "boolean" ? raw : null);
    case "perKind": {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const out: Partial<Record<RollKind, Die>> = {};
      for (const [kind, v] of Object.entries(raw as Record<string, unknown>)) {
        if (!(ROLL_KINDS as readonly string[]).includes(kind)) return null;
        if (v === null || v === "") continue;
        const d = readDie(v);
        if (!d) return null;
        out[kind as RollKind] = d;
      }
      return { value: out as RollRules[K] };
    }
    default:
      return null;
  }
}
/** 그 종류의 판정에 쓰는 주사위(블록이 바꿨으면 그것) */
export const dieOf = (r: RollRules, kind: RollKind, override: Die | null): Die => override ?? r.perKind[kind] ?? { n: r.dieN, m: r.dieM };

/** 켠 시스템(규칙 묶음의 sys — 켬 / 끔). 칸이 없으면 새 세계의 처음 값 */
export type SysRules = Record<SysKey, boolean>;
/**
 * 세계 설정 › 시스템 › 켜기의 값 검사(W4-③ · Y63) — 29가지 열쇠만 · 켬/끔만 · 빠진 열쇠는 처음 값.
 * 대련은 전투가 켜져야 해요(시안 World-Set). 정신력 · 광기가 정신력 상태를 보는 것은 저장하는 문이 규칙과 같이 봐요.
 */
export function checkSys(raw: unknown): { value: SysRules } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => !(SYSTEMS as readonly string[]).includes(k) || typeof r[k] !== "boolean")) return null;
  const v = readSys(r);
  return v.spar && !v.battle ? null : { value: v };
}
export function readSys(raw: unknown): SysRules {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  return Object.fromEntries(SYSTEMS.map((k) => [k, r && typeof r[k] === "boolean" ? (r[k] as boolean) : SYS_ON0.includes(k)])) as SysRules;
}
