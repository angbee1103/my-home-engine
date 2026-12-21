/** 쓰던 글 · 말할 캐릭터(방마다 · 이 탭에만 · 로그아웃하면 지워져요) / 입장 주의사항을 읽은 세계(이 기기). 저장이 막힌 브라우저에서는 그냥 안 남아요 */
import { LOCAL_KEYS } from "@/lib/config/keys";

export type Draft = { t: string; c: string };
const KEEP = 40; // 방 40곳까지(오래된 것부터 버려요)

function readAll(): Record<string, Draft> {
  try {
    const o: unknown = JSON.parse(sessionStorage.getItem(LOCAL_KEYS.playDraft.name) ?? "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, Draft>) : {};
  } catch {
    return {};
  }
}
export function readDraft(room: string): Draft {
  const d = readAll()[room];
  return { t: typeof d?.t === "string" ? d.t : "", c: typeof d?.c === "string" ? d.c : "" };
}
export function saveDraft(room: string, d: Draft): void {
  try {
    const list = Object.entries(readAll())
      .filter(([k]) => k !== room)
      .slice(-(KEEP - 1));
    if (d.t || d.c) list.push([room, d]);
    sessionStorage.setItem(LOCAL_KEYS.playDraft.name, JSON.stringify(Object.fromEntries(list)));
  } catch {
    /* 안 남아도 쓰는 데는 지장이 없어요 */
  }
}

/** 읽은 주의사항 — 세계 번호 + 글의 길이 · 앞뒤로 만든 짧은 표시(GM이 글을 고치면 다시 물어요) */
const mark = (text: string): string => {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
};
function reads(): Record<string, string> {
  try {
    const o: unknown = JSON.parse(localStorage.getItem(LOCAL_KEYS.worldRead.name) ?? "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export const hasRead = (world: string, text: string): boolean => reads()[world] === mark(text);
export function markRead(world: string, text: string): void {
  try {
    localStorage.setItem(LOCAL_KEYS.worldRead.name, JSON.stringify({ ...reads(), [world]: mark(text) }));
  } catch {
    /* 다음에 한 번 더 물어요 */
  }
}

/** 멤버 목록을 접어 뒀나 */
export function membersFolded(): boolean {
  try {
    return localStorage.getItem(LOCAL_KEYS.membersFold.name) === "1";
  } catch {
    return false;
  }
}
export function saveFolded(on: boolean): void {
  try {
    if (on) localStorage.setItem(LOCAL_KEYS.membersFold.name, "1");
    else localStorage.removeItem(LOCAL_KEYS.membersFold.name);
  } catch {
    /* 안 남아도 쓰는 데는 지장이 없어요 */
  }
}
