/**
 * 메모형 글의 "내용" 칸과 메모 낱장(D5 7-4 · 15장 E memo · D3 5-4 메모 낱장) — 문(검사 · 저장)과 화면(읽기)이 같이 써요.
 *
 * - 타래(글 한 줄) data = { v, status: open | done, align? } — 진행 중 / 완결 · 글 정렬(타래 전체 · 2026-12-16 — 왼쪽이면 칸을 안 적어요).
 * - 낱장(따로 표 memo_entries) = 어느 타래 · 쓴 사람 · 내용(굵게만 — D5 7-1 끝줄) · 사진(MEMO_PHOTOS) · 바탕색 · 쓴 때 · 고친 때 · 지운 때.
 *   타래의 첫 낱장 = 첫 메모(따로 못 지움 — 타래째 지움 · D4 4-3).
 * - 바탕은 MEMO_BG_COLORS 가운데 하나 또는 없음(null = 테마의 면 색). 저장하는 값은 견본 색 그대로이고,
 *   화면에 깔 때만 흰색을 섞어 연하게 해요(softBg — 견본은 알아보기 쉽게 진하고 글 바탕은 읽기 쉽게 · 2026-12-16).
 * - 찾기용 글(search_text) = 제목 · 낱장 글자 · 태그(D4 3-10 메모의 검색은 제목 · 내용 · 태그).
 */

import { MEMO_ALIGNS, MEMO_STATUS } from "@/lib/config/keys";
import { MEMO_BG_SOFT, MEMO_MAX, MEMO_PHOTOS } from "@/lib/config/limits";
import { MEMO_BG_COLORS } from "@/lib/config/swatches";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { normalizeBlocks, plainText, type Blocks } from "@/lib/richtext/blocks";

export type MemoStatus = (typeof MEMO_STATUS)[number];
export type MemoAlign = (typeof MEMO_ALIGNS)[number];

/** 타래의 내용 — 옛 글 · 모르는 값은 처음 값(진행 중 · 왼쪽 정렬) */
export function readMemo(data: unknown): { status: MemoStatus; align: MemoAlign } {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return { status: o.status === "done" ? "done" : "open", align: (MEMO_ALIGNS as readonly unknown[]).includes(o.align) ? (o.align as MemoAlign) : "left" };
}

export function memoData(status: MemoStatus, align: MemoAlign = "left"): Record<string, unknown> & { v: 1 } {
  return { v: 1, status, ...(align === "left" ? {} : { align }) };
}

export function checkAlign(raw: unknown): { ok: true; value: MemoAlign } | { ok: false; field: "align" } {
  return (MEMO_ALIGNS as readonly unknown[]).includes(raw) ? { ok: true, value: raw as MemoAlign } : { ok: false, field: "align" };
}

export function checkStatus(raw: unknown): { ok: true; value: MemoStatus } | { ok: false; field: "status" } {
  return typeof raw === "string" && (MEMO_STATUS as readonly string[]).includes(raw) ? { ok: true, value: raw as MemoStatus } : { ok: false, field: "status" };
}

/** 바탕 — 견본 여섯 가운데 하나 또는 null(면 색) */
export function checkMemoBg(raw: unknown): { ok: true; value: string | null } | { ok: false; field: "bg" } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, field: "bg" };
  const v = raw.toLowerCase();
  return (MEMO_BG_COLORS as readonly string[]).includes(v) ? { ok: true, value: v } : { ok: false, field: "bg" };
}

/** 낱장 내용 — 굵게만 · MEMO_MAX · 사진 MEMO_PHOTOS. 글자와 사진이 둘 다 비면 안 돼요 */
export type EntryContent = { body: Blocks; plain: string; photos: ImageRef[]; bg: string | null };
export function checkEntry(raw: { body?: unknown; photos?: unknown; bg?: unknown }): { ok: true; value: EntryContent } | { ok: false; field: string } {
  const body = normalizeBlocks(raw.body ?? { v: 1, blocks: [] }, "bold");
  if (!body) return { ok: false, field: "body" };
  const plain = plainText(body);
  if ([...plain].length > MEMO_MAX) return { ok: false, field: "body" };
  const photos: ImageRef[] = [];
  if (raw.photos !== undefined) {
    if (!Array.isArray(raw.photos) || raw.photos.length > MEMO_PHOTOS) return { ok: false, field: "photos" };
    for (const x of raw.photos) {
      const ref = toImageRef(x);
      if (!ref) return { ok: false, field: "photos" };
      photos.push(ref);
    }
  }
  const bg = checkMemoBg(raw.bg);
  if (!bg.ok) return bg;
  if (!plain.trim() && photos.length === 0) return { ok: false, field: "body" };
  return { ok: true, value: { body, plain, photos, bg: bg.value } };
}

/** 찾기용 글 */
export function memoSearchText(title: string, entries: string[], tags: string[]): string {
  return [title, ...entries, ...tags].join(" ");
}

/** 낱장에 까는 바탕 — 견본 색에 흰색을 섞어 연하게(MEMO_BG_SOFT = 견본 색이 남는 비율) */
export function softBg(bg: string): string {
  const n = bg.replace("#", "").slice(0, 6);
  const mix = (at: number) => Math.round(parseInt(n.slice(at, at + 2), 16) * MEMO_BG_SOFT + 255 * (1 - MEMO_BG_SOFT));
  return `#${[0, 2, 4].map((at) => mix(at).toString(16).padStart(2, "0")).join("")}`;
}

/** 바탕 위 글자 색(바탕 밝기로 — 시안 4-1 lum > 0.4면 검정) */
export function inkOn(bg: string): "#111111" | "#ffffff" {
  const n = bg.replace("#", "").slice(0, 6);
  const L = (h: string) => {
    const v = parseInt(h, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * L(n.slice(0, 2)) + 0.7152 * L(n.slice(2, 4)) + 0.0722 * L(n.slice(4, 6));
  return lum > 0.4 ? "#111111" : "#ffffff";
}
