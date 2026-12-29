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

/* ── 목록의 그림(W9-②-나 고침) — 적 · MPC · 펫 …의 그림마다 "어떻게 보일지" ── */

/** 고를 수 있는 모양 — 소개 그림의 넷 + 세로 */
export const SHOT_SHAPES = [...INTRO_SHAPES, "tall"] as const;
export type ShotShape = (typeof SHOT_SHAPES)[number];
export const SHOT_RATIO: Record<ShotShape, number | null> = { ...INTRO_RATIO, tall: 3 / 4 };
/** ★ 저장되는 모양(그림 열쇠 옆의 `pic_fit` · 줄 안이면 `p_fit`) — 손대지 않은 그림에는 없어요(원본 비율 · 자리가 정해진 그림이면 꽉 채움 · 한가운데) */
export type Shot = { shape: ShotShape; crop: Crop };
/** 보이는 자리의 모양 — free = GM이 고름 · 나머지 = 자리가 정해져 있어서 [맞추기]만 */
export type Frame = "free" | Exclude<ShotShape, "orig">;

export function shotOf(raw: unknown, frame: Frame = "free"): Shot | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = obj(raw);
  const shape = frame !== "free" ? frame : (SHOT_SHAPES as readonly unknown[]).includes(r.shape) ? (r.shape as ShotShape) : "orig";
  const crop = toCrop(r.crop);
  if (shape === "orig" || (frame !== "free" && crop.zoom === DEFAULT_CROP.zoom && crop.x === DEFAULT_CROP.x && crop.y === DEFAULT_CROP.y)) return undefined;
  return { shape, crop };
}
export const shotRatio = (fit: Shot | undefined, frame: Frame = "free"): number | null => SHOT_RATIO[frame === "free" ? (fit?.shape ?? "orig") : frame];
/** 플레이 화면의 배경 그림(확정 2026-12-30) — PC와 폰 화면에 따로 맞춰요. 손대지 않은 쪽은 칸이 없어요(가득 · 한가운데) */
export type BackPic = { file: string; pc?: Crop; mob?: Crop };
export const BACK_RATIO = { pc: 16 / 9, mob: 9 / 16 } as const;
export function backPic(file: string, raw: unknown): BackPic {
  const r = obj(raw);
  const one = (k: "pc" | "mob"): Partial<BackPic> => {
    const c = r[k] && typeof r[k] === "object" ? toCrop(r[k]) : DEFAULT_CROP;
    return c.zoom === DEFAULT_CROP.zoom && c.x === DEFAULT_CROP.x && c.y === DEFAULT_CROP.y ? {} : { [k]: c };
  };
  return { file, ...one("pc"), ...one("mob") };
}
/** 카드 · 창에 실을 칸 — 있을 때만 */
export const fitPut = (raw: unknown): { fit?: Shot } => {
  const fit = shotOf(raw);
  return fit ? { fit } : {};
};
/** 단계의 그림 — 그 단계에 그림이 있으면 그것(맞춤도 그것의 것), 없으면 대표 그림 */
export const shotFace = (def: { pic: string | null; fit?: Shot } | undefined, stage?: { p: string | null; fit?: Shot }): { pic: string | null; fit?: Shot } => {
  const from = stage?.p ? { pic: stage.p, fit: stage.fit } : { pic: def?.pic ?? null, fit: def?.pic ? def.fit : undefined };
  return { pic: from.pic, ...(from.fit ? { fit: from.fit } : {}) };
};
