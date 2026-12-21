/**
 * 위젯 안 설정(cfg)을 읽고 검사하는 작은 손잡이 — content.ts(배너 · 미니갤러리 · D-day)와 calendarCfg.ts(캘린더)가 같이 써요.
 * 읽기는 너그럽게(틀린 값은 처음 값) · 검사는 엄하게(모르는 칸 · 범위 밖은 거절)의 바탕이에요.
 */

import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";

const L = WIDGET_CFG_LIMITS;

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const len = (s: string) => [...s].length;

/**
 * 조종 글자 · 줄바꿈 · 방향 바꾸는 글자는 빈칸으로(한 줄 글). 앞뒤 빈칸은 그대로 둬요 —
 * 쓰는 동안 잠깐 멈춰 저장돼도 "낱말 뒤 빈칸"이 사라져 다음 낱말과 붙지 않게(보일 때는 CSS가 앞뒤 빈칸을 안 보여요).
 */
export function cleanLine(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, " ");
  return len(t) <= max ? t : null;
}

export const clampNum = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : d);
export const inRange = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
export const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
/** 모르는 칸이 있으면 거절 */
export const onlyKeys = (o: Obj, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));

export type Fit = "cover" | "contain";
export const FITS = ["cover", "contain"] as const;

/** 게시판 · 디데이 · 글 번호(가짜 자료의 한글 번호도 받아요) */
export const ID = /^[\p{L}\p{N}._:-]{1,80}$/u;

/** 태그 칸: "#"은 떼고 한 낱말(빈칸 없음) */
export function cleanTag(v: unknown): string | null {
  if (v === "" || v === undefined || v === null) return "";
  const t = cleanLine(v, L.tag + 1);
  if (t === null) return null;
  const s = t.trim().replace(/^#/, "");
  return len(s) <= L.tag && !/\s/.test(s) ? s : null;
}

export function readTx<K extends string>(raw: unknown, keys: readonly K[]): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  if (!isObj(raw)) return out;
  for (const k of keys) {
    const v = cleanLine(raw[k], L.tx);
    if (v && v.trim()) out[k] = v;
  }
  return out;
}

export function checkTx<K extends string>(raw: unknown, keys: readonly K[]): Partial<Record<K, string>> | null {
  if (!isObj(raw) || !onlyKeys(raw, keys)) return null;
  const out: Partial<Record<K, string>> = {};
  for (const k of Object.keys(raw) as K[]) {
    const v = cleanLine(raw[k], L.tx);
    if (v === null) return null;
    if (v.trim()) out[k] = v;
  }
  return out;
}
