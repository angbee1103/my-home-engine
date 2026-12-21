/**
 * 게시판 설정(제어판 › 게시판 — F20 ② · 시안 12-3 · D2 4-5 · D4 8장 · D5 15장 C).
 *
 * 화면과 문이 같이 쓰는 값 · 검사예요. 진짜 검사는 늘 문(서버)이 한 번 더 해요.
 * - 기본(이름 · 메뉴에 보이기 · 바탕화면 폴더 · 바깥 링크의 주소와 새 창) · 목록 모양(목록 테마 · 카드 비율 · 투두 / 위시 · 한 쪽 개수 · 목록 글꼴) =
 *   "게시판 설정"(board.manage)
 * - 권한(볼 수 있는 사람 · 쓸 수 있는 사람 · 댓글 · 권한 없는 글 표시) = "게시판 설정" + "게시판 권한 · 지우기"(board.perm)
 * - 볼 수 있는 사람을 "공동 작성자부터"로 좁히면 쓸 수 있는 사람도 "공동 작성자까지"로 따라 좁아져요(볼 수 없는 사람은 쓸 수도 없어서 — 시안 12-3).
 * - 볼 수 있는 사람이 "누구나"가 아니면 멤버 공개 글을 못 볼 사람이 게시판에 못 들어와서, 멤버 공개 글 표시 칸은 흐려져요(값은 그대로 둬요).
 */

import { BASE_FONTS, BOARD_VIEW, BOARD_WRITE, CARD_RATIOS, LIST_THEMES, LOCKED_SHOW, TODO_MODES, type BoardKind, type BoardView, type BoardWrite } from "@/lib/config/keys";
import { BOARD_LIMITS, PER_PAGE, PER_PAGE_0 } from "@/lib/config/limits";
import type { CardFont } from "./card";
import type { BoardRow } from "./types";

const len = (s: string) => [...s].length;
const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** 이 종류의 목록 모양(고를 것이 없으면 빈 목록 — 앨범 · 메모는 모양이 하나) */
export function listThemesOf(kind: BoardKind | null): readonly string[] {
  if (kind === "posting" || kind === "pair" || kind === "todo" || kind === "session") return LIST_THEMES[kind];
  if (kind === "card") return CARD_RATIOS;
  return [];
}

export function defaultListTheme(kind: BoardKind | null): string | null {
  return listThemesOf(kind)[0] ?? null;
}

/** 한 쪽 개수의 처음 값(PC · 모바일 — D1 4-4 `PER_PAGE_0` · 포스팅은 목록 모양마다 다름) */
export function perDefault(kind: BoardKind | null, theme: string | null): { pc: number; mobile: number } {
  if (kind === "posting") return theme === "thumb" ? PER_PAGE_0.postingThumb : theme === "photo" ? PER_PAGE_0.postingPhoto : PER_PAGE_0.postingList;
  if (kind === "album") return PER_PAGE_0.album;
  if (kind === "memo") return PER_PAGE_0.memo;
  if (kind === "pair") return PER_PAGE_0.pair;
  if (kind === "card") return PER_PAGE_0.card;
  if (kind === "todo") return PER_PAGE_0.todo;
  return PER_PAGE_0.postingList;
}

/** 쪽을 나누는 모양인가(TRPG와 페어 띠지형은 쪽 번호 없이 이어서 — D4 3-10) */
export const hasPaging = (kind: BoardKind | null, theme: string | null) => kind !== "session" && !(kind === "pair" && theme === "obi");

/** 이 종류에 권한 탭의 칸이 있나 — 댓글은 포스팅만 · 투두에는 글의 공개 범위가 없어서 표시 칸이 없어요(D4 8장 · R7-52) */
export const hasComments = (kind: BoardKind | null) => kind === "posting";
export const hasLockShow = (kind: BoardKind | null) => kind !== null && kind !== "todo" && kind !== "world";
/** 목록 글꼴을 고르는 종류(프로필 = 이름 · 글 / 페어 = 목록 글자) — 기본 글꼴 넷만(F10 · F11) */
export const hasListFont = (kind: BoardKind | null) => kind === "card" || kind === "pair";

/** 쓸 수 있는 사람 가운데 지금 볼 수 있는 사람으로 고를 수 있는 것("공동 작성자부터"면 "멤버까지"는 못 골라요) */
export const writeAllowed = (view: BoardView, write: BoardWrite) => !(view === "co" && write === "member");

/** 볼 수 있는 사람을 바꿀 때 쓸 수 있는 사람이 따라 좁아지는 값 */
export const writeFor = (view: BoardView, write: BoardWrite): BoardWrite => (writeAllowed(view, write) ? write : "co");

/** 이름(게시판 · 바깥 링크) — 앞뒤 빈칸을 빼고 1 ~ BOARD_LIMITS.name자 · 조종 글자 없음 */
export function cleanBoardName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/.test(raw)) return null;
  const v = raw.trim();
  return v && len(v) <= BOARD_LIMITS.name ? v : null;
}

/** 같은 이름인가(앞뒤 빈칸 · 큰 · 작은 영어 글자는 같은 것으로) */
export const sameBoardName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * 휴지통에서 되살리는 게시판의 이름(D3 10장 "같은 이름이 있으면 뒤에 2") — 메뉴에 같은 이름이 있으면 " 2" · " 3" …을 붙여요.
 * taken = 지금 메뉴에 있는(지우지 않은) 게시판 · 바깥 링크 이름. 가짜 문 · 서버 문이 같이 써요(백엔드 B6).
 */
export function restoredName(name: string, taken: readonly string[]): string {
  if (!taken.some((t) => sameBoardName(t, name))) return name;
  for (let n = 2; ; n++) {
    const c = `${name.trim()} ${n}`;
    if (!taken.some((t) => sameBoardName(t, c))) return c;
  }
}

/** 바깥 링크 주소 — https만 · BOARD_LIMITS.url자(D4 15장 D · URL_RULE) */
export function cleanLinkUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || len(raw) > BOARD_LIMITS.url) return null;
  const v = raw.trim();
  if (!/^https:\/\/[^\s/?#]+\.[^\s]+$/i.test(v)) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/** 문이 받는 게시판 고치기 — 보낸 칸만 바꿔요 */
export type BoardPatch = Partial<{
  name: string;
  in_menu: boolean;
  on_desk: boolean;
  list_theme: string;
  todo_mode: "todo" | "wish";
  per_pc: number;
  per_mob: number;
  list_font: CardFont;
  view: BoardView;
  write: BoardWrite;
  comments: "on" | "off";
  show_pw: "lock" | "hide";
  show_member: "lock" | "hide";
  url: string;
  new_tab: boolean;
}>;

/** 권한 탭의 칸(board.perm이 있어야 바꿔요) */
export const PERM_KEYS = ["view", "write", "comments", "show_pw", "show_member"] as const;
const BOARD_KEYS = ["name", "in_menu", "on_desk", "list_theme", "todo_mode", "per_pc", "per_mob", "list_font", ...PERM_KEYS] as const;
const LINK_KEYS = ["name", "in_menu", "on_desk", "url", "new_tab"] as const;

export type PatchCheck = { ok: true; value: BoardPatch; perm: boolean } | { ok: false; field: string };

function checkFont(raw: unknown): CardFont | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== "name" && k !== "body")) return null;
  const pick = (v: unknown) => (v === null || v === undefined ? null : has(BASE_FONTS, v) ? v : undefined);
  const name = pick(r.name);
  const body = pick(r.body);
  return name === undefined || body === undefined ? null : { name, body };
}

/**
 * 고치기 검사(엄하게 — 모르는 칸 · 종류에 없는 칸은 거절). row = 지금 게시판 줄(종류 · 지금 값으로 서로 맞는지 봐요).
 * 이름이 같은지(다른 게시판과)는 문이 봐요(모든 게시판이 필요해서).
 */
export function checkBoardPatch(row: Pick<BoardRow, "t" | "kind" | "view" | "write" | "list_theme">, raw: unknown): PatchCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "patch" };
  const r = raw as Record<string, unknown>;
  const keys = Object.keys(r);
  const allowed: readonly string[] = row.t === "link" ? LINK_KEYS : BOARD_KEYS;
  const bad = keys.find((k) => !allowed.includes(k));
  if (bad) return { ok: false, field: bad };
  const out: BoardPatch = {};
  const kind = row.kind;
  if ("name" in r) {
    const v = cleanBoardName(r.name);
    if (v === null) return { ok: false, field: "name" };
    out.name = v;
  }
  for (const k of ["in_menu", "on_desk", "new_tab"] as const) {
    if (k in r) {
      if (typeof r[k] !== "boolean") return { ok: false, field: k };
      out[k] = r[k] as boolean;
    }
  }
  if ("url" in r) {
    const v = cleanLinkUrl(r.url);
    if (v === null) return { ok: false, field: "url" };
    out.url = v;
  }
  if ("list_theme" in r) {
    if (!listThemesOf(kind).includes(r.list_theme as string)) return { ok: false, field: "list_theme" };
    out.list_theme = r.list_theme as string;
  }
  if ("todo_mode" in r) {
    if (kind !== "todo" || !has(TODO_MODES, r.todo_mode)) return { ok: false, field: "todo_mode" };
    out.todo_mode = r.todo_mode;
  }
  for (const k of ["per_pc", "per_mob"] as const) {
    if (k in r) {
      const n = r[k];
      if (typeof n !== "number" || !Number.isInteger(n) || n < PER_PAGE.min || n > PER_PAGE.max) return { ok: false, field: k };
      out[k] = n;
    }
  }
  if ("list_font" in r) {
    const f = hasListFont(kind) ? checkFont(r.list_font) : null;
    if (!f) return { ok: false, field: "list_font" };
    out.list_font = f;
  }
  if ("view" in r) {
    if (!has(BOARD_VIEW, r.view)) return { ok: false, field: "view" };
    out.view = r.view;
  }
  if ("write" in r) {
    if (!has(BOARD_WRITE, r.write)) return { ok: false, field: "write" };
    out.write = r.write;
  }
  if ("comments" in r) {
    if (!hasComments(kind) || (r.comments !== "on" && r.comments !== "off")) return { ok: false, field: "comments" };
    out.comments = r.comments;
  }
  for (const k of ["show_pw", "show_member"] as const) {
    if (k in r) {
      if (!hasLockShow(kind) || !has(LOCKED_SHOW, r[k])) return { ok: false, field: k };
      out[k] = r[k] as "lock" | "hide";
    }
  }
  // 볼 수 있는 사람 · 쓸 수 있는 사람이 서로 맞나(바뀐 뒤의 값으로)
  const view = out.view ?? row.view;
  const write = out.write ?? row.write;
  if (row.t === "board" && !writeAllowed(view, write)) return { ok: false, field: "write" };
  const perm = PERM_KEYS.some((k) => k in out);
  return { ok: true, value: out, perm };
}

/** 새 게시판 한 줄의 처음 값(D4 8장 "게시판 만들기" · 시안 mkB · 권한 없는 글 표시 = 잠금 표시 — 17 문서 5장 4번) */
export function newBoardDefaults(kind: BoardKind): Omit<BoardRow, "id" | "name" | "ord" | "deleted_at" | "deleted_by"> {
  const theme = defaultListTheme(kind);
  const per = perDefault(kind, theme);
  return {
    t: "board",
    kind,
    in_menu: true,
    on_desk: true,
    view: "all",
    write: "co",
    comments: kind === "posting" ? "on" : "off",
    show_pw: "lock",
    show_member: "lock",
    list_theme: theme,
    per_pc: per.pc,
    per_mob: per.mobile,
    todo_mode: kind === "todo" ? "todo" : null,
    url: null,
    new_tab: false,
  };
}
