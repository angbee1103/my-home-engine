/**
 * 세계 브금의 들리는 차례(W4-② · D6b 14장 · 21 문서 3장) — 서버(겉 읽기)와 화면(플레이어에 넣기)이 같은 함수를 써요.
 *
 * 들리는 차례: ① 이 기기에서 브금을 껐으면 조용함 ② 지금 보는 방에 블록이 바꾼 값이 있으면 그것 ③ 세계에 블록이 바꾼 값이 있으면 그것
 * ④ 세계 브금이 켜져 있으면 그것 ⑤ 아니면 조용함. 세계 안이 조용해도 홈 브금을 다시 틀지 않아요(D6b 17장 20번).
 */
import type { WorldBgm } from "./design";
import { ENTRY_LIMITS, HAPPEN } from "./limits";
import type { BgmNow } from "./types";

const YT = /^[A-Za-z0-9_-]{11}$/;
const LIST = /^[A-Za-z0-9_-]{10,64}$/;

/** 저장된 브금 값(w_world_state · w_room_marks의 bgm)을 읽어요 — 모르는 모양이면 null(= 바꾼 것 없음) */
export function readBgmNow(raw: unknown): BgmNow | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const fade = r.fade === "now" ? "now" : "slow";
  const by = typeof r.by === "string" ? r.by.slice(0, ENTRY_LIMITS.name) : "";
  if (r.off === true) return { off: true, by, fade };
  const yt = typeof r.yt === "string" && YT.test(r.yt) ? r.yt : "";
  const list = typeof r.list === "string" && LIST.test(r.list) ? r.list : "";
  if (!yt && !list) return null;
  return { yt, list, title: typeof r.title === "string" ? r.title.slice(0, HAPPEN.bgmTitle) : "", by, fade };
}

/** 영상 · 플리 번호 → 플레이어에 넣을 주소(홈 브금 플레이어가 읽는 모양) */
export const ytUrl = (yt: string, list: string): string => (list ? `https://www.youtube.com/watch?${yt ? `v=${yt}&` : ""}list=${list}` : `https://www.youtube.com/watch?v=${yt}`);

export type BgmFrom = "room" | "block" | "world" | "off" | "none";
/** 지금 들릴 것 — url이 null이면 조용함(from이 까닭) */
/** by = 블록이 바꿨으면 그 진입의 이름 */
export type BgmPick = { url: string | null; title: string; vol: number; from: BgmFrom; by: string; fade: "now" | "slow" };

export function bgmPick(design: WorldBgm, now: { world: BgmNow | null; rooms: Record<string, BgmNow> }, room: string | null): BgmPick {
  const vol = design.bgmVol;
  const at = (b: BgmNow, from: "room" | "block"): BgmPick => (b.off ? { url: null, title: "", vol, from: "off", by: b.by, fade: b.fade } : { url: ytUrl(b.yt, b.list), title: b.title, vol, from, by: b.by, fade: b.fade });
  const r = room ? now.rooms[room] : undefined;
  if (r) return at(r, "room");
  if (now.world) return at(now.world, "block");
  if (design.bgmOn && (design.bgmYt || design.bgmList)) return { url: ytUrl(design.bgmYt, design.bgmList), title: design.bgmT, vol, from: "world", by: "", fade: "slow" };
  return { url: null, title: "", vol, from: "none", by: "", fade: "now" };
}
