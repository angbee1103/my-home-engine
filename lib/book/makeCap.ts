/**
 * 리플레이북 PDF를 한 번에 만들 수 있나(백엔드 B9 · D10-B9 — 값은 BOOK_MAKE).
 * 만드는 동안 쪽마다 메모리가 들어서, 이 기기의 끝(폰 · 태블릿 400쪽 · 그 밖 1,000쪽)보다 길면 한꺼번에 만들지 않아요.
 * - all: 그대로 다 만들어요.
 * - pick: 권들의 합이 끝을 넘어요 → 권을 하나씩 골라 만들어요(만든 파일은 다음 권을 만들 때 지워 메모리를 비워요).
 * - big: 권 하나가 끝을 넘어요 → [권 나누기]를 먼저(장 하나가 아주 길면 로그 편집에서 장을 더 나눠요).
 */

import { BOOK_MAKE } from "@/lib/config/limits";
import type { OutFile } from "./plan";

export type MakeWay = { k: "all" } | { k: "pick" } | { k: "big"; pages: number; cap: number };

/** 이 기기의 끝 — 손가락이 주된 기기(폰 · 태블릿)는 더 작게 */
export function makeCap(): number {
  try {
    if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) return BOOK_MAKE.touch;
  } catch {
    /* 모르면 PC로 */
  }
  return BOOK_MAKE.pc;
}

export function makeWay(files: readonly OutFile[], cap: number): MakeWay {
  const inner = files.filter((f) => f.kind === "interior");
  const biggest = inner.reduce((m, f) => Math.max(m, f.pages), 0);
  if (biggest > cap) return { k: "big", pages: biggest, cap };
  const sum = inner.reduce((a, f) => a + f.pages, 0);
  return sum > cap ? { k: "pick" } : { k: "all" };
}

/** 하나씩 고를 때의 묶음 — 권마다 하나 + 표지 파일들은 한 묶음(표지는 가벼워요) */
export function pickItems(files: readonly OutFile[]): { label: string; idx: number[]; pages: number; cover: boolean }[] {
  const out: { label: string; idx: number[]; pages: number; cover: boolean }[] = [];
  const covers: number[] = [];
  files.forEach((f, i) => {
    if (f.kind === "interior") out.push({ label: f.name, idx: [i], pages: f.pages, cover: false });
    else if (f.kind !== "sample") covers.push(i);
  });
  if (covers.length) out.push({ label: covers.map((i) => files[i]!.name).join(" · "), idx: covers, pages: covers.length, cover: true });
  return out;
}
