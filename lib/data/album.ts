/**
 * 앨범형 글의 "내용" 칸(D5 7-3 · 15장 E album) — 문(검사 · 저장)과 화면(읽기)이 같이 써요.
 *
 * 글 한 줄 = 사진 한 장(D3 5-3). data = { v, img, thumb: { zoom, x, y }, desc, group, group_ord }
 * - img = 올린 파일({ file }) — 앨범 사진은 앨범 글을 가리키지 않아요(자기 자신이 앨범이라서)
 * - thumb = 목록에 보일 정방형 부분(D4 3-11 "앨범 미리보기 영역")
 * - desc = 설명(검색에 쓰여요 — ALBUM_DESC_MAX)
 * - group = 같이 올린 묶음의 번호(묶음이 아니면 null) · group_ord = 묶음 안의 순서(0부터)
 *
 * 앨범 글의 제목 칸은 화면에 따로 쓰는 칸이 없어서 설명의 첫 줄로 채워요(잠금 줄 · 휴지통 · 앨범에서 고르기에 보이는 이름).
 * 설명이 비면 "사진"이에요.
 */

import { ALBUM_DESC_MAX, TITLE_MAX } from "@/lib/config/limits";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";

export type AlbumData = { img: ImageRef | null; thumb: Crop; desc: string; group: string | null; group_ord: number };

/** 화면이 읽을 때 — 옛 글 · 모르는 값은 처음 값으로(D5 2장 6번) */
export function readAlbum(data: unknown): AlbumData {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    img: toImageRef(o.img),
    thumb: toCrop(o.thumb),
    desc: typeof o.desc === "string" ? o.desc : "",
    group: typeof o.group === "string" && o.group ? o.group : null,
    group_ord: typeof o.group_ord === "number" && Number.isFinite(o.group_ord) ? o.group_ord : 0,
  };
}

/** 저장하는 모양 */
export function albumData(a: AlbumData): Record<string, unknown> & { v: 1 } {
  return { v: 1, img: a.img, thumb: a.thumb, desc: a.desc, group: a.group, group_ord: a.group_ord };
}

/** 앨범 글의 제목 = 설명의 첫 줄(TITLE_MAX까지) · 비면 "사진" */
export const ALBUM_TITLE_EMPTY = "사진";
export function albumTitle(desc: string): string {
  const first = desc.split(/\r?\n/)[0]?.trim() ?? "";
  return first ? [...first].slice(0, TITLE_MAX).join("") : ALBUM_TITLE_EMPTY;
}

/** 설명 검사(문이 써요) — 줄바꿈은 빈칸으로 · 앞뒤 빈칸 빼기 · ALBUM_DESC_MAX */
export function checkDesc(raw: unknown): { ok: true; value: string } | { ok: false; field: "desc" } {
  if (raw === undefined) return { ok: true, value: "" };
  if (typeof raw !== "string") return { ok: false, field: "desc" };
  const v = raw.replace(/[\r\n\t]+/g, " ").trim();
  return [...v].length <= ALBUM_DESC_MAX ? { ok: true, value: v } : { ok: false, field: "desc" };
}

/** 앨범 글의 찾기용 글 = 설명 · 태그(D4 3-10 — 앨범의 검색은 태그 · 설명) */
export function albumSearchText(desc: string, tags: string[]): string {
  return [desc, ...tags].join(" ");
}
