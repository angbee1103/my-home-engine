/**
 * 가짜 문 — 위젯 안의 내용(F17 · 슬라이드 배너 · 미니갤러리 · D-day · F17 ② 캘린더 사진) · 디데이 · 손님에게 보이기 스위치.
 * 캘린더의 일정 · 스티커 · 메모는 calendar.ts.
 *
 * 누가 볼 수 있나 / 못 보나 (D3 6장 · 8-3 · D4 5-5 · X1-07 · X1-15 · D8 15장 ②)
 * - 위젯 안에 보일 것(view)은 **보는 사람마다** 문이 만들어 붙여요.
 *   · 배너 사진 · 미니갤러리 사진이 앨범 글을 가리키면 그 글을 읽을 수 있는 사람에게만(못 읽으면 그 칸이 빠짐 — 번호도 안 감).
 *   · 미니갤러리 "앨범 게시판 통째로"는 그 게시판을 볼 수 있고 그 글을 읽을 수 있을 때만. 거른 태그 · 게시판 번호는 주인 쪽에만(cfg).
 *   · 위젯에 직접 올린 배너 · 갤러리 사진은 꾸밈 그림(공개 통 — 누구나), 디데이 사진은 비공개 통(디데이를 볼 수 있는 사람만).
 *   · 디데이(이름 · 날짜 · 한 줄 글 · 사진)는 멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나. 꺼져 있으면 D-day 위젯 자체가 안 가요(widgets.ts).
 * - 바꾸기: 위젯 안 설정(widget_cfg) = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(widget.manage) /
 *   디데이 만들기 · 고치기 · 지우기 = 같은 사람(dday.manage) / 손님에게 보이기 스위치 = 같은 사람(widget.guest_visibility).
 * - 그림 붙이기(X1-15와 같은 생각): 내가 올린 아직 안 붙은 그림 · 이미 위젯에 붙은 같은 갈래의 그림 · 내가 읽을 수 있는 앨범 글만
 *   (이 위젯에 원래 있던 그림은 그대로 둘 수 있어요 — 새로 넣는 것만 봐요).
 *   남이 올린 그림 · 글에 붙은 사진 · 게시판 꾸밈 그림 번호를 끼워 넣으면 통째로 거절.
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { IMG_TYPES, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { checkCfg, cfgImages, readDday } from "@/lib/widgets/content";
import type { ThemeWCfg } from "@/lib/widgets/f18Cfg";
import { todayKey } from "@/lib/widgets/ddayMath";
import { isKind } from "@/lib/widgets/kinds";
import { byOrd, checkDdayPatch, checkGuestShow, checkNewDday, ddayCfgWithout, type DdayInput } from "../calendarInput";
import { readTodo } from "../todo";
import type { DdayRow, Fail, FakeDb, Result, WidgetRow, WidgetView } from "../types";
import { widgetView as buildView, type ViewBoard, type ViewLook } from "../widgetView";
import { noteAudit } from "./audit";
import { albumFile, readableFile, readablePost } from "./files";
import { bannerItems, myBannerOf } from "./links";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { withPics } from "../themePics";
import { boardTarget, currentViewer } from "./targets";

const L = WIDGET_CFG_LIMITS;
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const IMAGE_TYPES = IMG_TYPES as readonly string[];

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const ddayVisible = (d: FakeDb, v: Viewer) => isOk(can(v, "dday.view", { guest_dday: d.home_public.guest_dday }));

/* ── 보는 사람마다의 view(만드는 길은 lib/data/widgetView.ts — 서버 문과 같이 써요) ── */

/** 이 브라우저의 자료로 만든 "보는 사람에 맞춘 자료" */
export function fakeLook(d: FakeDb, v: Viewer): ViewLook {
  const live = (kind: "album" | "todo"): ViewBoard[] =>
    d.boards
      .filter((x) => x.t === "board" && x.kind === kind && x.deleted_at === null)
      .map((x) => ({ id: x.id, name: x.name, kind: x.kind ?? "", ord: x.ord, todo_mode: x.todo_mode ?? null, list_theme: x.list_theme ?? null }))
      .sort((a, b) => a.ord - b.ord || a.id.localeCompare(b.id));
  const row = (id: string) => d.boards.find((x) => x.id === id)!;
  const albumOf = (id: string) => {
    const p = readablePost(d, v, id);
    return p && p.kind === "album" && albumFile(d, p) ? { id: p.id, board_id: p.board_id, title: p.title, tags: p.tags, created_at: p.created_at } : null;
  };
  return {
    today: todayKey(),
    readable: (ref: ImageRef) => readableFile(d, v, ref) !== null,
    albumPost: albumOf,
    ddays: ddayVisible(d, v) ? [...d.ddays].sort(byOrd) : null,
    boards: live,
    boardVisible: (b) => isOk(can(v, "board.view", boardTarget(row(b.id)))),
    albumPosts: (boardId) => d.posts.filter((p) => p.board_id === boardId && p.kind === "album" && p.deleted_at === null).flatMap((p) => albumOf(p.id) ?? []),
    todo: (boardId) => {
      const all = d.posts
        .filter((p) => p.board_id === boardId && p.kind === "todo" && p.deleted_at === null && readablePost(d, v, p.id))
        .map((p) => ({ p, t: readTodo(p.data) }));
      const open = all.filter((x) => !x.t.done);
      return { open: open.length, done: all.length - open.length, items: open.map(({ p, t }) => ({ id: p.id, title: p.title, tags: [...p.tags], created_at: p.created_at, link: t.links.length > 0 })) };
    },
    canAddTodo: (b) => isOk(can(v, "todo.item", boardTarget(row(b.id)))),
    links: () => ({ links: bannerItems(d), my_banner: myBannerOf(d) }),
  };
}

/** 위젯 하나의 view(F17 ~ F19) */
export function widgetView(d: FakeDb, v: Viewer, w: WidgetRow, look: ViewLook = fakeLook(d, v)): WidgetView | undefined {
  return buildView(look, w);
}

/* ── 위젯 안 설정 저장 ───────────────────────────────── */

/**
 * 그림 붙이기 규칙 — 배너 · 갤러리 = 꾸밈 그림(decor · 공개 통), D-day = 디데이 사진(dday · 비공개 통).
 * 됨: ① 내가 올린 아직 안 붙은 그림(temp) → 이 위젯에 붙여요 ② 이미 위젯에 붙은 같은 갈래의 그림(복제한 위젯 · 다른 테마에서 가져온 위젯)
 * ③ 내가 읽을 수 있는 앨범 글. 그 밖은 하나라도 있으면 통째로 거절.
 */
function checkWidgetRefs(d: FakeDb, v: Viewer, w: WidgetRow, refs: ImageRef[]): { adopt: string[] } | null {
  const state = w.kind === "dday" ? "dday" : "decor";
  // 이미 이 위젯에 들어 있던 그림은 그대로 둘 수 있어요(공동 작성자가 못 읽는 주인의 앨범 사진이 들어 있어도 다른 칸을 고칠 수 있게)
  const had = new Set(cfgImages(w.kind, w.cfg).map(refKey));
  const adopt: string[] = [];
  for (const ref of refs) {
    if (had.has(refKey(ref))) continue;
    if ("file" in ref) {
      const f = d.files.find((x) => x.id === ref.file);
      if (!f || !IMAGE_TYPES.includes(f.type)) return null;
      if (f.state === state && f.widget_id) continue;
      if (f.state === "temp" && v.id !== null && f.owner_id === v.id) {
        adopt.push(f.id);
        continue;
      }
      return null;
    }
    const p = readablePost(d, v, ref.album_post);
    if (!p || !albumFile(d, p)) return null;
  }
  return { adopt };
}

/** 위젯 안 설정을 통째로 저장(설정 › 내용 · 위젯 안에서 바로 고친 글자) — 주인 쪽만 */
export async function widget_cfg(id: unknown, raw: unknown): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "widget.manage"))) return FORBIDDEN;
  const w = typeof id === "string" ? d.widgets.find((x) => x.id === id && x.deleted_at === null) : undefined;
  if (!w || !isKind(w.kind)) return NOT_FOUND;
  const cfg = checkCfg(w.kind, raw);
  if (!cfg) return invalid("cfg");
  if (w.kind === "gallery" || w.kind === "calendar") {
    const g = cfg as { board: string | null };
    // 고른 게시판은 내가 볼 수 있는 앨범 게시판이어야 해요(남이 못 보는 게시판 번호를 끼워 넣지 않게)
    if (g.board !== null) {
      const b = d.boards.find((x) => x.id === g.board && x.t === "board" && x.kind === "album" && x.deleted_at === null);
      if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return invalid("board");
    }
  }
  if (w.kind === "todo") {
    // 고른 게시판은 내가 볼 수 있는 투두 / 위시 게시판이어야 해요
    const g = cfg as { board: string | null };
    if (g.board !== null) {
      const b = d.boards.find((x) => x.id === g.board && x.t === "board" && x.kind === "todo" && x.deleted_at === null);
      if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return invalid("board");
    }
  }
  if (w.kind === "theme") {
    // 사진은 있는 테마에만(지운 테마 칸은 조용히 버려요 — 서랍에서 지우는 사이 옛 값을 다시 보내도 막히지 않게)
    // 이 묶음은 모든 테마 위젯이 같이 써요(아래 저장에서 같이 적음 — D10-B12 193)
    const pics = (cfg as ThemeWCfg).pics;
    for (const k of Object.keys(pics)) if (!d.themes.some((t) => t.id === k)) delete pics[k];
  }
  const refs = checkWidgetRefs(d, v, w, cfgImages(w.kind, cfg));
  if (!refs) return invalid("image");
  const state = w.kind === "dday" ? "dday" : "decor";
  mutate((db) => {
    const row = db.widgets.find((x) => x.id === w.id);
    if (row) row.cfg = structuredClone(cfg);
    // 테마 위젯 사진은 모든 테마의 테마 위젯이 같이(D10-B12 193) — 다른 테마 위젯(휴지통 것까지)에도 같은 묶음을 적어요
    if (w.kind === "theme") {
      const pics = (cfg as ThemeWCfg).pics;
      for (const o of db.widgets) if (o.kind === "theme" && o.id !== w.id) o.cfg = withPics(o.cfg ?? {}, pics);
    }
    for (const fid of refs.adopt) {
      const f = db.files.find((x) => x.id === fid);
      if (f) Object.assign(f, { state, widget_id: w.id, post_id: null, draft_id: null });
    }
  });
  return done({ id: w.id });
}

/* ── 디데이(모든 테마가 같이 — D3 6장) ───────────────── */

export type { DdayInput };

/**
 * [+ 디데이 추가] — 디데이 한 줄을 만들고, 위젯 번호를 주면 그 위젯의 "보일 디데이" 끝에 더해요(한 번에).
 * 이름을 안 주면 "새 디데이" · 날짜를 안 주면 오늘(홈 시간대).
 */
export async function dday_create(input: DdayInput = {}, widgetId?: unknown): Promise<Result<DdayRow>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "dday.manage"))) return FORBIDDEN;
  if (d.ddays.length >= L.ddays) return { ok: false, error: "blocked", reason: "dday_full" };
  const c = checkNewDday(input ?? {}, todayKey());
  if (!c.ok) return c;
  const w = typeof widgetId === "string" ? d.widgets.find((x) => x.id === widgetId && x.kind === "dday" && x.deleted_at === null) : undefined;
  if (widgetId !== undefined && widgetId !== null && !w) return NOT_FOUND;
  const row: DdayRow = { id: newId("d"), ...c.value, ord: Math.max(0, ...d.ddays.map((x) => x.ord)) + 1 };
  mutate((db) => {
    db.ddays.push(row);
    const wr = w ? db.widgets.find((x) => x.id === w.id) : undefined;
    if (wr) {
      const dc = readDday(wr.cfg);
      if (dc.show !== null && dc.show.length < L.ddays) wr.cfg = { ...wr.cfg, show: [...dc.show, row.id] };
    }
  });
  return done(row);
}

/** 이름 · 시작한 날 · 한 줄 글(보내지 않은 칸은 그대로) — 위젯 안에서 바로 고치기 · 설정 › 디데이 */
export async function dday_update(id: unknown, patch: DdayInput): Promise<Result<DdayRow>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "dday.manage"))) return FORBIDDEN;
  const r = typeof id === "string" ? d.ddays.find((x) => x.id === id) : undefined;
  if (!r) return NOT_FOUND;
  const c = checkDdayPatch(patch);
  if (!c.ok) return c;
  const saved = mutate((db) => {
    const row = db.ddays.find((x) => x.id === r.id)!;
    Object.assign(row, c.next);
    return row;
  });
  return done(saved);
}

/** 디데이 지우기(모든 위젯 · 캘린더 기념일에서 빠져요 — 화면은 알림이 사라질 때 이 문을 불러요 · D4 3-1 나) */
export async function dday_delete(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "dday.manage"))) return FORBIDDEN;
  if (typeof id !== "string" || !d.ddays.some((x) => x.id === id)) return NOT_FOUND;
  mutate((db) => {
    db.ddays = db.ddays.filter((x) => x.id !== id);
    // 위젯의 "보일 디데이" · 사진 칸에서도 빼요(남은 번호가 쌓이지 않게 — 휴지통의 위젯도)
    for (const w of db.widgets) {
      if (w.kind !== "dday") continue;
      const next = ddayCfgWithout(w.cfg, id);
      if (next) w.cfg = next;
    }
  });
  return done({ count: 1 });
}

/* ── 손님에게 보이기(홈 전체 스위치 둘 — D3 6장 · D4 5-5) ── */

/**
 * "손님에게 디데이 보이기" · "손님에게 일정 보이기"(캘린더 — F17 ②) — 모든 테마의 위젯에 같이.
 * 바꾸면 관리 기록 한 줄(D7 H8-b · D10-B11 — 보낸 스위치만 meta에).
 */
export async function guest_show_set(input: { dday?: unknown; calendar?: unknown }): Promise<Result<{ guest_dday: boolean; guest_calendar: boolean }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "widget.guest_visibility"))) return FORBIDDEN;
  const c = checkGuestShow(input);
  if (!c.ok) return c;
  const out = mutate((db) => {
    if (c.dday !== undefined) db.home_public.guest_dday = c.dday;
    if (c.calendar !== undefined) db.home_public.guest_calendar = c.calendar;
    if (c.dday !== undefined || c.calendar !== undefined) noteAudit(db, v.id, "guest.show", null, { ...(c.dday !== undefined ? { dday: c.dday } : {}), ...(c.calendar !== undefined ? { calendar: c.calendar } : {}) });
    return { guest_dday: db.home_public.guest_dday, guest_calendar: db.home_public.guest_calendar };
  });
  return done(out);
}
