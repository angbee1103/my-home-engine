/**
 * 쪽 · 표지 → PDF 시트(F15). 낱장 = 쪽마다 한 장 · 스프레드 = 펼친 두 쪽을 한 장에(첫 쪽은 오른쪽 혼자).
 */

import { singleCoverOps, spreadCoverOps, type CoverGeo } from "./cover";
import type { BookPlan, OutFile } from "./plan";
import type { BookSettings, CoverState } from "./settings";
import type { BookPage, Measure, Op } from "./types";
import type { Sheet } from "./pdf";

export function pageOps(p: BookPage, cover: CoverState, g: CoverGeo, measure: Measure): Op[] {
  if (p.kind === "cover-front") return singleCoverOps("front", cover, g, measure);
  if (p.kind === "cover-back") return singleCoverOps("back", cover, g, measure);
  return p.ops;
}

export function pagesToSheets(pages: BookPage[], s: BookSettings, W: number, H: number, cover: CoverState, g: CoverGeo, measure: Measure): Sheet[] {
  if (s.out === "single") return pages.map((p) => ({ w: W, h: H, parts: [{ dx: 0, ops: pageOps(p, cover, g, measure) }] }));
  const sheets: Sheet[] = [];
  // 스프레드: (빈 왼쪽 | 1) (2 | 3) …
  for (let i = -1; i < pages.length; i += 2) {
    const left = i >= 0 ? pages[i] : undefined;
    const right = pages[i + 1];
    const parts: Sheet["parts"] = [];
    if (left) parts.push({ dx: 0, ops: pageOps(left, cover, g, measure) });
    if (right) parts.push({ dx: W, ops: pageOps(right, cover, g, measure) });
    sheets.push({ w: 2 * W, h: H, parts });
  }
  return sheets;
}

export function sheetsFor(file: OutFile, plan: BookPlan, s: BookSettings, cover: CoverState, g: CoverGeo, measure: Measure): Sheet[] {
  const { W, H } = plan;
  if (file.kind === "cover") return [{ w: plan.covW, h: H, parts: [{ dx: 0, ops: spreadCoverOps(cover, g, measure) }], folds: [W, W + plan.spine] }];
  if (file.kind === "cover-front") return [{ w: W, h: H, parts: [{ dx: 0, ops: singleCoverOps("front", cover, g, measure) }] }];
  if (file.kind === "cover-back") return [{ w: W, h: H, parts: [{ dx: 0, ops: singleCoverOps("back", cover, g, measure) }] }];
  if (file.kind === "sample") return pagesToSheets(plan.volumes[0]!.layout.pages.slice(0, file.pages), s, W, H, cover, g, measure);
  const v = plan.volumes.find((x) => x.no === file.vol) ?? plan.volumes[0]!;
  return pagesToSheets(v.pages, s, W, H, cover, g, measure);
}
