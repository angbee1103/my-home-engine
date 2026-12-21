/**
 * 유튜브 주소 → 영상 번호. 서식 글에는 주소가 아니라 **영상 번호만** 저장해요(D5 11장 11번 · 7-1).
 * 받는 주소는 URL_RULE의 유튜브 주소뿐이에요(https).
 */

import { URL_RULE } from "@/lib/config/limits";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function isVideoId(id: unknown): id is string {
  return typeof id === "string" && VIDEO_ID.test(id);
}

export function youtubeId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !(URL_RULE.bgmHosts as readonly string[]).includes(u.hostname)) return null;
  let id: string | null = null;
  if (u.hostname === "youtu.be") id = u.pathname.slice(1).split("/")[0] ?? null;
  else if (u.pathname === "/watch") id = u.searchParams.get("v");
  else {
    const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname);
    id = m ? m[1]! : null;
  }
  return isVideoId(id) ? id : null;
}

/** 보는 화면에서 재생할 때의 주소(쿠키를 덜 남기는 주소) */
export const youtubeEmbed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}`;
export const youtubeWatch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/* ── 홈 브금 · 글 브금(F5 · D4 6장) ─────────────────────── */

const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

/** 브금 주소가 가리키는 것: 플레이리스트(처음 곡을 같이 적을 수도) 또는 영상 하나 */
export type BgmSource = { kind: "playlist"; list: string; first: string | null } | { kind: "video"; id: string };

/**
 * 브금 주소 → 플레이리스트 · 영상. 유튜브 주소(URL_RULE · https)만 받아요. 아니면 null(저장 전에 막아요 — D4 6장 "주소 검사").
 * 플레이리스트 번호와 영상 번호가 같이 있으면 플레이리스트를 그 영상부터 들어요.
 */
export function bgmSource(raw: unknown): BgmSource | null {
  if (typeof raw !== "string") return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !(URL_RULE.bgmHosts as readonly string[]).includes(u.hostname)) return null;
  const list = u.searchParams.get("list");
  const id = youtubeId(raw);
  if (list !== null) return LIST_ID.test(list) ? { kind: "playlist", list, first: id } : null;
  return id ? { kind: "video", id } : null;
}
