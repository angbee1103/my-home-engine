/**
 * 브라우저 쪽 테마 목록 문(백엔드 B10) — 이름과 답의 모양은 가짜 문(lib/data/fake/theme.ts list_themes)과 같아요.
 *
 * "바뀌지 않은 것은 기기에 받아 둬요"(24 문서 R10): 지난번에 받은 테마 목록과 그 판(stamp)을 이 기기에 두고, 서버에 판을 같이 보내요.
 * 판이 같으면 서버는 테마 줄을 읽지도 보내지도 않고 `{ same: true }`만 돌려줘요 → 받아 둔 목록을 그대로 써요.
 * 테마는 누구에게나 같은 자료라(숨길 칸이 없음 — D3 8-3) 사람마다 다른 응답이 아니에요(X1-05와 부딪히지 않아요).
 * 받아 둔 것이 없거나 · 틀린 모양이거나 · 저장소가 막혀 있으면 그냥 처음부터 받아요.
 */

import { LOCAL_KEYS } from "@/lib/config/keys";
import type * as Door from "../fake";
import type { Result, ThemesResult } from "../types";
import { remote } from "./remote";

type Answer = (ThemesResult & { stamp: string }) | { same: true; stamp: string };
type Saved = { stamp: string; data: ThemesResult };

const call = remote<(known: string | null) => Promise<Result<Answer>>>("list_themes");

function readSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEYS.themeCache.name);
    if (!raw) return null;
    const o = JSON.parse(raw) as Saved;
    if (!o || typeof o.stamp !== "string" || !o.data || !Array.isArray(o.data.themes) || typeof o.data.main !== "string") return null;
    return o;
  } catch {
    return null;
  }
}

function writeSaved(s: Saved | null): void {
  try {
    if (s) window.localStorage.setItem(LOCAL_KEYS.themeCache.name, JSON.stringify(s));
    else window.localStorage.removeItem(LOCAL_KEYS.themeCache.name);
  } catch {
    /* 저장소가 막혀 있거나 꽉 찼으면 다음에도 처음부터 받아요 */
  }
}

export const list_themes: typeof Door.list_themes = async () => {
  const saved = typeof window === "undefined" ? null : readSaved();
  let res = await call(saved?.stamp ?? null);
  if (res.ok && "same" in res.data) {
    if (saved && saved.stamp === res.data.stamp) return { ok: true, data: saved.data };
    res = await call(null); // 받아 둔 것과 판이 어긋나면(다른 탭이 지움 등) 처음부터
  }
  if (!res.ok) return res;
  if ("same" in res.data) return { ok: false, error: "notfound" };
  const data: ThemesResult = { main: res.data.main, themes: res.data.themes };
  if (typeof window !== "undefined") writeSaved({ stamp: res.data.stamp, data });
  return { ok: true, data };
};
