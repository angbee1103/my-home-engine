"use client";

/**
 * 고른 글꼴을 이 화면에 불러와요(페어 글꼴 창 · 목록 카드 이름 폰트 — F11).
 *
 * - 기본 글꼴 넷은 이미 홈이 내려줘서 할 일이 없어요.
 * - 구글 폰트는 이름을 검사(X1-78)한 뒤 엔진이 만든 주소 하나로 `<link>`를 한 번만 붙여요(같은 글꼴은 다시 안 붙임).
 * - 올린 글꼴은 문(file_url)이 준 주소로 FontFace를 만들어 붙여요. 글꼴 이름은 파일 번호로 만든 안쪽 이름이에요.
 *   못 읽는 파일(권한 없음)이면 문이 주소를 안 줘서 그냥 테마 글꼴로 보여요.
 */

import { useEffect } from "react";
import { file_url } from "@/lib/data";
import { fileFamily, googleCssUrl, type FontPick } from "@/lib/media/fonts";

const loadedGoogle = new Set<string>();
const loadedFiles = new Map<string, Promise<void>>();

function addGoogle(name: string): void {
  if (typeof document === "undefined" || loadedGoogle.has(name)) return;
  const href = googleCssUrl(name);
  if (!href) return;
  loadedGoogle.add(name);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.fontPick = "google";
  document.head.appendChild(link);
}

function addFile(id: string): Promise<void> {
  const had = loadedFiles.get(id);
  if (had) return had;
  const job = (async () => {
    if (typeof document === "undefined" || typeof FontFace === "undefined") return;
    const res = await file_url({ file: id });
    if (!res.ok) return;
    try {
      const face = new FontFace(fileFamily(id), `url(${JSON.stringify(res.data.url)})`);
      await face.load();
      document.fonts.add(face);
    } catch {
      /* 글꼴로 읽을 수 없으면 테마 글꼴로 보여요 */
    }
  })();
  loadedFiles.set(id, job);
  return job;
}

/** 글꼴 하나를 불러와요(창의 미리보기에서도 씀) */
export function loadFont(pick: FontPick | null | undefined): void {
  if (!pick) return;
  if ("google" in pick) addGoogle(pick.google);
  else if ("file" in pick) void addFile(pick.file);
}

/** 이 글꼴들을 화면에 불러와요(바뀔 때만) */
export function useFontFaces(picks: (FontPick | null | undefined)[]): void {
  const key = JSON.stringify(picks.filter(Boolean));
  useEffect(() => {
    for (const p of JSON.parse(key) as FontPick[]) loadFont(p);
  }, [key]);
}
