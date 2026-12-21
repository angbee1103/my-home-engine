/**
 * 페어틀 "틀에만 있는 칸"을 읽을 때 같이 쓰는 작은 손잡이(F12 — pairFrames.ts · pairFrames2.ts).
 * pair.ts와 서로 부르지 않게 모양을 여기 다시 적어요.
 */

import { PAIR_LIMITS } from "@/lib/config/limits";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";

export type CharKey = "A" | "B" | "C" | "D" | "E" | "F";
/** 칸마다 맞춤이 여럿인 그림(pair.ts의 PairImg와 같은 모양) */
export type Img = { img: ImageRef; crops: Record<string, Crop> };

export const KEYS: readonly CharKey[] = ["A", "B", "C", "D", "E", "F"];

export const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
export const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** 글자(조종 글자는 빼고 잘라 담음) */
export const str = (x: unknown, max: number = PAIR_LIMITS.field) => (typeof x === "string" ? x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max) : "");

/** 끝을 넘는 글자인가(올리기 · 고치기 검사) */
export const long = (v: unknown, n: number = PAIR_LIMITS.field) => typeof v === "string" && v.length > n;

/** 그림 + 맞춤(틀린 가리키기는 null) */
export function img(x: unknown): Img | null {
  const o = obj(x);
  const ref = toImageRef(o.img);
  if (!ref) return null;
  const crops: Record<string, Crop> = {};
  for (const [k, c] of Object.entries(obj(o.crops)).slice(0, 8)) if (/^[a-z0-9]{1,8}$/.test(k)) crops[k] = toCrop(c);
  return { img: ref, crops };
}

/** 그림 목록(틀린 것은 빼고 · 끝까지) */
export function imgs(x: unknown, max: number): Img[] {
  return arr(x)
    .map(img)
    .filter((v): v is Img => !!v)
    .slice(0, max);
}

/** 캐릭터 열쇠인가(지금 있는 캐릭터 가운데) */
export const isKey = (x: unknown, chars: readonly string[] = KEYS): x is CharKey => typeof x === "string" && chars.includes(x);

/** 캐릭터마다의 칸(있는 캐릭터만 · read로 다듬음) */
export function perChar<T>(x: unknown, chars: readonly string[], read: (v: unknown) => T): Partial<Record<CharKey, T>> {
  const o = obj(x);
  const out: Partial<Record<CharKey, T>> = {};
  for (const k of KEYS) if (chars.includes(k) && o[k] !== undefined) out[k] = read(o[k]);
  return out;
}
