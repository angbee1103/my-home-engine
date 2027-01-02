/** 글 칸 다듬기(화면과 서버가 같은 함수) — 보이지 않는 조작 글자를 떼고 글자 수를 봐요. 넘치면 null. 글은 늘 글자로만 다뤄요(서식 · 링크 없음) */
export const len = (s: string) => [...s].length;
/** 앞에서부터 max글자만(엔진이 만든 글을 표의 끝에 맞출 때) */
export const cutText = (s: string, max: number): string => (len(s) > max ? [...s].slice(0, max).join("") : s);
/** 보이지 않는 조작 글자(줄바꿈 · 탭은 남김) */
export const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** 한 줄 글 — 줄바꿈은 빈칸으로 · 앞뒤 빈칸 없이 */
export function lineText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string" || raw.length > max * 8 + 64) return null;
  const s = raw.replace(CTRL, "").replace(/\s+/g, " ").trim();
  return len(s) <= max ? s : null;
}
/** 여러 줄 글 — 끝의 빈 줄은 떼요 */
export function bodyText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string" || raw.length > max * 8 + 64) return null;
  const s = raw.replace(/\r\n?/g, "\n").replace(CTRL, "").replace(/\s+$/, "");
  return len(s) <= max ? s : null;
}
