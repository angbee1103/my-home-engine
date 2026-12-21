/**
 * 세계 그림의 맞춤(0020) — 대표 그림은 자리마다(목록 카드 · 소개 칸 맨 위) 따로, 소개 그림은 모양 하나 + 맞춤.
 * 원본은 그대로 두고 "어디를 얼마나 크게 보일지"만 적어요(홈의 그림 넣기 창과 같은 셈 — lib/media/crop.ts).
 * 모르는 값 · 빠진 칸은 처음 값(꽉 채움 · 한가운데 / 원본 비율 그대로).
 */
import { DEFAULT_CROP, toCrop, type Crop } from "@/lib/media/refs";

/** 대표 그림의 칸 비율(목록 카드 · 소개 칸 맨 위 — 맞추기 창과 화면이 같이 써요) */
export const PIC_RATIO = 16 / 9;
export type PicFit = { card: Crop; hero: Crop };

export const INTRO_SHAPES = ["orig", "wide", "std", "sq"] as const;
export type IntroShape = (typeof INTRO_SHAPES)[number];
/** 소개 그림의 모양 → 비율(null = 원본 비율 그대로) */
export const INTRO_RATIO: Record<IntroShape, number | null> = { orig: null, wide: 16 / 9, std: 4 / 3, sq: 1 };
export type IntroFit = { shape: IntroShape; crop: Crop };

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

export const readPicFit = (raw: unknown): PicFit => ({ card: toCrop(obj(raw).card), hero: toCrop(obj(raw).hero) });
export function readIntroFit(raw: unknown): IntroFit {
  const r = obj(raw);
  return { shape: (INTRO_SHAPES as readonly unknown[]).includes(r.shape) ? (r.shape as IntroShape) : "orig", crop: toCrop(r.crop) };
}
export const picFit0 = (): PicFit => ({ card: { ...DEFAULT_CROP }, hero: { ...DEFAULT_CROP } });
export const introFit0 = (shape: IntroShape = "orig"): IntroFit => ({ shape, crop: { ...DEFAULT_CROP } });
