import { NOTICE_MAX } from "@/lib/config/limits";

/**
 * 앱 안 공지 파일 읽기(D8 7-3 · 18장 D · D7 S13) — 가짜 문과 서버 문이 같이 써요(같은 파일에서 같은 공지).
 *
 * 파일 모양: `{ latest: "1.0.1", items: [{ id, tag: "sec" | "info", date: "YYYY-MM-DD", title, body }] }`.
 * - **글자로만**: 모양 밖의 칸은 버리고, 글자 칸은 제어 문자를 빈칸으로 바꾸고 길이를 잘라요(NOTICE_MAX). 꼬리표는 "보안"이 아니면 "안내".
 *   주소 · `<script>` 같은 글이 들어 있어도 그대로 글자예요 — 화면은 링크로 만들지 않고 글자로만 그려요(S13).
 * - 번호가 없거나 같은 번호가 두 번이면 버려요. 최근 날짜부터 NOTICE_MAX.keep개만.
 * - 최신 버전 번호는 `0.1.2` 모양일 때만(아니면 없음).
 */
export type NoticeFileItem = { id: string; tag: "sec" | "info"; date: string; title: string; body: string };
export type NoticeFile = { latest: string | null; items: NoticeFileItem[] };

export const EMPTY_NOTICE: NoticeFile = Object.freeze({ latest: null, items: [] }) as NoticeFile;

export function readNoticeFile(raw: unknown): NoticeFile {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const cut = (s: unknown, n: number) => (typeof s === "string" ? [...s.replace(/[\u0000-\u001f\u007f]/g, " ")].slice(0, n).join("") : "");
  const items: NoticeFileItem[] = [];
  for (const it of Array.isArray(o.items) ? o.items.slice(0, 200) : []) {
    if (!it || typeof it !== "object") continue;
    const x = it as Record<string, unknown>;
    const id = cut(x.id, 40).trim();
    const title = cut(x.title, NOTICE_MAX.title);
    if (!id || !title || items.some((y) => y.id === id)) continue;
    items.push({ id, tag: x.tag === "sec" ? "sec" : "info", date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date)) ? String(x.date) : "", title, body: cut(x.body, NOTICE_MAX.body) });
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  const latest = typeof o.latest === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(o.latest) ? o.latest : null;
  return { latest, items: items.slice(0, NOTICE_MAX.keep) };
}

/** a가 b보다 새 버전인가(0.1.2 모양) */
export function newerVersion(a: string, b: string): boolean {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** 버전 카드의 "새 버전"(지금보다 새것일 때만) · 그 버전의 공지가 보안 공지면 "sec" */
export function latestOf(file: NoticeFile, engine: string): { latest: string | null; note: string | null } {
  const latest = file.latest && newerVersion(file.latest, engine) ? file.latest : null;
  const note = latest ? (file.items.find((n) => n.title.startsWith(latest))?.tag === "sec" ? "sec" : null) : null;
  return { latest, note };
}
