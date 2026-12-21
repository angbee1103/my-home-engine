/**
 * 가짜 문 — 위젯 · 위젯 서랍 · 지난 배치 · 컬러 세트 · 폴더 아이콘(F16 · D3 6장 · D4 5-2 · 5-3 · 5-6 · D8 18장 I · X1-07).
 *
 * 누가 볼 수 있나 / 못 보나
 * - 꺼낸 위젯(out) = 홈을 보는 **누구나**(손님도 테마를 구경해요). 위젯 안의 내용은 그 내용이 온 글의 권한을 따라요(F17 ~).
 *   주인 쪽(주인 · "테마 · 꾸미기"를 맡은 공동 작성자)이 아니면 cfg의 "가리키는 칸"(게시판 · 태그 · 앨범 글 번호 · 달마다 사진 ·
 *   보일 디데이 · 디데이 사진)을 **빼고** 줘요(X1-07 — 결과만 붙여 줌은 F17 ~ F19가 채워요).
 * - 넣어 둔 위젯 · 지난 배치 · 컬러 세트 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만(D3 8-3 · can "widget.manage").
 *   그 밖의 사람이 부르면 "권한 없음"이에요(손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 안 맡은 공동 작성자).
 * - 바꾸기(꺼내기 · 넣어 두기 · 배치 저장 · 이름 · 레이아웃 · 색 · 지우기 · 복제 · 컬러 세트) = 같은 사람(서버가 can으로 한 번 더).
 * - 지운 위젯은 휴지통으로(D4 3-1 가 · D3 10장 — 되살리기는 trash_restore · 영구 삭제는 trash_purge).
 *
 * 배치는 "서랍을 닫을 때 한 번에" 저장해요(D4 2장 약속 8 "닫을 때 묻기"). 저장하면 저장 전 배치가 지난 배치(`LAYOUT_HISTORY`)에 하나 쌓여요.
 * 이름 · 레이아웃 · 색 · 새 위젯 · 지우기는 누르는 때 바로 저장해요(시안 8-27도 배치만 "원래대로"가 돼요).
 * 새 위젯 · 복제 · 다른 테마에서 가져오기는 **넣어 둔 채로** 만들고, 서랍의 배치(꺼냄)는 화면이 고쳐서 닫을 때 같이 저장해요 —
 * [원래대로]를 눌러도 만든 위젯이 사라지지 않고 서랍에 남아요.
 */

import { can, isOk } from "@/lib/auth/can";
import { LAYOUT_HISTORY, COLOR_SETS, IMG_TYPES, THEME_WIDGETS_MAX } from "@/lib/config/limits";
import { isFrameless, isKind } from "@/lib/widgets/kinds";
import { checkNewWidget, checkPlaces, checkSetColors, checkWidgetPatch, colorSetName, copiedName, newWidgetRow, nextOrd as nextOrdOf, widgetItem, type WidgetPatch } from "../widgetInput";
import type { BoardIcon, ColorSetItem, Fail, FakeDb, LayoutHistoryItem, Result, WidgetItem, WidgetRow, WidgetsResult, WidgetView } from "../types";
import { dropBoardDecor } from "./files";
import { FORBIDDEN, NOT_FOUND, without } from "./read";
import { getDb, mutate } from "./store";
import { sharedThemePics, withPics } from "../themePics";
import { fakeLook, widgetView } from "./widgetContent";
import { boardTarget, currentViewer } from "./targets";
import { guestCfg } from "@/lib/widgets/guestCfg";

export type { WidgetPatch } from "../widgetInput";

const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function manager(d: FakeDb): boolean {
  return isOk(can(currentViewer(d), "widget.manage"));
}

function liveTheme(d: FakeDb, id: unknown): string | null {
  return typeof id === "string" && d.themes.some((t) => t.id === id) ? id : null;
}

function liveWidget(d: FakeDb, id: unknown): WidgetRow | null {
  return (typeof id === "string" && d.widgets.find((w) => w.id === id && w.deleted_at === null)) || null;
}

/**
 * 위젯 안 설정에서 "무엇을 가리키는지"를 빼요(X1-07 · D8 18장 I) — 주인 쪽이 아닌 사람에게 줄 때.
 * **보낼 칸 목록**(lib/widgets/guestCfg.ts의 GUEST_CFG)에 있는 칸만 줘요 — 새 칸은 표에 적기 전까지 안 가요(F23 가-06).
 * 결과(읽을 수 있는 사진 · 디데이)는 widgetContent.ts의 view가 붙여 줘요.
 */
export function publicCfg(kind: string, cfg: Record<string, unknown>): Record<string, unknown> {
  return guestCfg(kind, cfg);
}

function item(w: WidgetRow, full: boolean, view?: WidgetView): WidgetItem {
  return widgetItem(w, full, view);
}

/* ── 읽기 ───────────────────────────────────────────────── */

/** 그 테마의 위젯 — 누구나(꺼낸 것만) · 주인 쪽은 넣어 둔 것까지 */
export async function list_widgets(themeId: unknown): Promise<Result<WidgetsResult>> {
  const d = getDb();
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  const full = manager(d);
  const v = currentViewer(d);
  // "손님에게 디데이 보이기"가 꺼져 있으면 D-day 위젯은 손님 · 승인 대기 · 세계 전용 멤버에게 없는 것처럼(D4 5-5 · 12장 ②)
  const dday = isOk(can(v, "dday.view", { guest_dday: d.home_public.guest_dday }));
  const widgets = d.widgets
    .filter((w) => w.theme_id === theme && w.deleted_at === null && isKind(w.kind) && (w.out || full) && (w.kind !== "dday" || dday))
    .sort((a, b) => a.z - b.z);
  const look = fakeLook(d, v);
  return done({ theme_id: theme, widgets: widgets.map((w) => item(w, full, widgetView(d, v, w, look))), manage: full });
}

/** 지난 배치(새것이 위) — 주인 쪽만 */
export async function layout_history_list(themeId: unknown): Promise<Result<LayoutHistoryItem[]>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  return done(
    d.layout_history
      .filter((h) => h.theme_id === theme)
      .sort((a, b) => b.saved_at.localeCompare(a.saved_at))
      .map((h) => without(h, ["theme_id"])),
  );
}

/** 다른 테마의 위젯 — "다른 테마에서 가져오기"(D4 5-3) · 주인 쪽만 */
export async function list_other_widgets(themeId: unknown): Promise<Result<(WidgetItem & { theme_name: string })[]>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  const name = (id: string) => d.themes.find((t) => t.id === id)?.name ?? "";
  return done(
    d.widgets
      .filter((w) => w.theme_id !== theme && w.deleted_at === null && isKind(w.kind) && d.themes.some((t) => t.id === w.theme_id))
      .sort((a, b) => a.theme_id.localeCompare(b.theme_id) || a.z - b.z)
      .map((w) => ({ ...item(w, true), theme_name: name(w.theme_id) })),
  );
}

/* ── 만들기 · 복사 ──────────────────────────────────────── */

function nextOrd(d: FakeDb, theme: string): { z: number; mobile: number } {
  return nextOrdOf(d.widgets.filter((w) => w.theme_id === theme && w.deleted_at === null));
}

/** 그 테마의 위젯이 THEME_WIDGETS_MAX개에 닿았나 — 휴지통에 있는 것도 세요(서버 문과 같음 · 27 문서 8장 ⑥) */
const themeFull = (d: FakeDb, theme: string) => d.widgets.filter((w) => w.theme_id === theme).length >= THEME_WIDGETS_MAX;
const WIDGET_FULL: Fail = { ok: false, error: "blocked", reason: "widget_full" };

/** [새 위젯 꺼내기] — 종류 · 레이아웃을 골라 만들어요(넣어 둔 채로 · 화면이 꺼내서 배치에 올림) */
export async function widget_create(themeId: unknown, input: { kind: unknown; layout?: unknown }): Promise<Result<WidgetItem>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  const c = checkNewWidget(input);
  if (!c.ok) return c;
  if (themeFull(d, theme)) return WIDGET_FULL;
  const row = newWidgetRow(newId("w"), theme, c.kind, c.layout, nextOrd(d, theme), new Date().toISOString());
  // 테마 위젯은 모든 테마가 같이 쓰는 사진을 처음부터 가져요(D10-B12 193)
  if (row.kind === "theme") {
    const pics = sharedThemePics(d.widgets);
    if (Object.keys(pics).length) row.cfg = withPics(row.cfg, pics);
  }
  mutate((db) => {
    db.widgets.push(row);
  });
  return done(item(row, true));
}

/** 복제(같은 테마 — "○○ 복사") · 다른 테마에서 가져오기(그 이름 그대로) — 사진 · 글 · 색 설정을 그대로 베껴요(넣어 둔 채로) */
export async function widget_copy(id: unknown, themeId: unknown): Promise<Result<WidgetItem>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  const src = liveWidget(d, id);
  if (!theme || !src || !isKind(src.kind)) return NOT_FOUND;
  if (themeFull(d, theme)) return WIDGET_FULL;
  const ord = nextOrd(d, theme);
  const name = copiedName(src.name, src.theme_id === theme);
  const row: WidgetRow = { ...structuredClone(src), id: newId("w"), theme_id: theme, name, out: false, z: ord.z, mobile_ord: ord.mobile, created_at: new Date().toISOString() };
  mutate((db) => {
    db.widgets.push(row);
  });
  return done(item(row, true));
}

/* ── 고치기 ─────────────────────────────────────────────── */

/** 이름 · 레이아웃 · 색(서랍을 연 동안 · 누르는 때 바로 저장) */
export async function widget_update(id: unknown, patch: WidgetPatch): Promise<Result<WidgetItem>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const w = liveWidget(d, id);
  if (!w || !isKind(w.kind)) return NOT_FOUND;
  const c = checkWidgetPatch(w, patch);
  if (!c.ok) return c;
  const saved = mutate((db) => {
    const row = db.widgets.find((x) => x.id === w.id)!;
    Object.assign(row, c.next);
    return row;
  });
  return done(item(saved, true));
}

/** [모든 위젯을 이 색으로] — 이 테마의 모든 위젯(창이 없는 대사 이미지 · 바탕화면에 붙인 공지 · 상단 띠는 빼고)을 같은 다섯 줄로 */
export async function widget_colors_all(themeId: unknown, colors: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  const c = checkSetColors(colors);
  if (!c) return invalid("colors");
  const count = mutate((db) => {
    let n = 0;
    for (const w of db.widgets) {
      if (w.theme_id !== theme || w.deleted_at !== null || !isKind(w.kind) || isFrameless(w.kind, w.layout)) continue;
      w.color_mode = "custom";
      w.colors = { ...c };
      n++;
    }
    return n;
  });
  return done({ count });
}

/* ── 배치 저장 · 지난 배치 ──────────────────────────────── */

/**
 * 서랍을 닫을 때 [저장] — 이 테마 위젯의 자리 · 크기 · 겹침 · 꺼냄 / 넣어 둠 · 모바일 홈을 한 번에.
 * 보낸 칸만 바꾸고(모르는 위젯 번호 · 다른 테마의 위젯이 섞이면 통째로 거절), 바뀐 게 있으면 저장 전 배치를 지난 배치에 쌓아요.
 */
export async function widget_layout_save(themeId: unknown, places: unknown): Promise<Result<{ changed: boolean }>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const theme = liveTheme(d, themeId);
  if (!theme) return NOT_FOUND;
  const mine = d.widgets.filter((w) => w.theme_id === theme && w.deleted_at === null);
  const got = checkPlaces(mine, places);
  if (!got) return invalid("places");
  const { clean, before, changed } = got;
  if (!changed) return done({ changed: false });
  mutate((db) => {
    for (const c of clean) {
      const row = db.widgets.find((w) => w.id === c.id);
      if (row) Object.assign(row, c);
    }
    db.layout_history.push({ id: newId("lh"), theme_id: theme, saved_at: new Date().toISOString(), items: before });
    const list = db.layout_history.filter((h) => h.theme_id === theme).sort((a, b) => a.saved_at.localeCompare(b.saved_at));
    const drop = new Set(list.slice(0, Math.max(0, list.length - LAYOUT_HISTORY)).map((h) => h.id));
    db.layout_history = db.layout_history.filter((h) => !drop.has(h.id));
  });
  return done({ changed: true });
}

/* ── 지우기 ─────────────────────────────────────────────── */

/** [지우기] — 휴지통으로(D4 3-1 가 · 30일). 되살리기는 trash_restore([번호]) */
export async function widget_trash(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(d)) return FORBIDDEN;
  const w = liveWidget(d, id);
  if (!w) return NOT_FOUND;
  mutate((db) => {
    const row = db.widgets.find((x) => x.id === w.id);
    if (row) Object.assign(row, { deleted_at: new Date().toISOString(), deleted_by: v.id });
  });
  return done({ count: 1 });
}

/* ── 컬러 세트(모든 위젯 · 모든 테마가 같이 — D3 6장) ───── */

export async function color_sets_list(): Promise<Result<ColorSetItem[]>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  return done([...d.color_sets].sort((a, b) => a.ord - b.ord));
}

/** [지금 색 저장] — 이름을 안 주면 "내 세트 N"(시안 8-27) · 같은 이름이면 덮어써요 */
export async function color_set_save(input: { name?: unknown; colors: unknown }): Promise<Result<ColorSetItem>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "colorset.manage"))) return FORBIDDEN;
  const colors = checkSetColors(input?.colors);
  if (!colors) return invalid("colors");
  const name = colorSetName(input.name, d.color_sets.map((x) => x.name));
  if (!name) return invalid("name");
  const same = d.color_sets.find((s) => s.name === name);
  if (!same && d.color_sets.length >= COLOR_SETS.max) return { ok: false, error: "blocked", reason: "colorset_full" };
  const saved = mutate((db) => {
    const row = db.color_sets.find((s) => s.name === name);
    if (row) {
      row.colors = { ...colors };
      return row;
    }
    const fresh = { id: newId("cs"), name, colors: { ...colors }, ord: Math.max(0, ...db.color_sets.map((s) => s.ord)) + 1 };
    db.color_sets.push(fresh);
    return fresh;
  });
  return done(saved);
}

/** 세트 지우기(D4 3-1 나 — 화면은 알림이 떠 있는 동안 숨기기만 하고, 알림이 사라질 때 이 문을 불러요) */
export async function color_set_delete(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "colorset.manage"))) return FORBIDDEN;
  if (typeof id !== "string" || !d.color_sets.some((s) => s.id === id)) return NOT_FOUND;
  mutate((db) => {
    db.color_sets = db.color_sets.filter((s) => s.id !== id);
  });
  return done({ count: 1 });
}

/* ── 폴더 아이콘(아이콘 꾸미기 — D4 5-1) ────────────────── */

const IMAGE_TYPES = IMG_TYPES as readonly string[];

/**
 * 바탕화면 폴더 · 모바일 바로가기의 아이콘 — 폴더 (기본) / 그림.
 * 누가: 서랍을 연 사람(주인 · "테마 · 꾸미기"를 맡은 공동 작성자 — widget.manage) 또는 게시판을 맡은 사람(board.manage — 제어판 › 게시판 › 기본, F20).
 * 그림: 내가 올린 떠도는 그림(temp)이면 이 게시판의 꾸밈 그림(decor · 공개 통)으로 붙이고 · 이미 이 게시판의 꾸밈 그림이면 그대로.
 * 남이 올린 그림 · 글에 붙은 사진 · 다른 게시판의 그림 · 영상은 거절(X1-15). 안 쓰게 된 옛 아이콘 그림은 지워요.
 */
export async function board_icon(boardId: unknown, raw: unknown): Promise<Result<BoardItemIcon>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  if (!isOk(can(v, "widget.manage")) && !isOk(can(v, "board.manage"))) return FORBIDDEN;
  if (!raw || typeof raw !== "object") return invalid("icon");
  const r = raw as Record<string, unknown>;
  let icon: BoardIcon;
  let adopt: string | null = null;
  if (r.type === "folder" && Object.keys(r).length === 1) icon = { type: "folder" };
  else if (r.type === "image" && typeof r.file === "string" && Object.keys(r).length === 2) {
    const f = d.files.find((x) => x.id === r.file);
    if (!f || !IMAGE_TYPES.includes(f.type)) return invalid("icon");
    if (f.state === "decor" && f.board_id === b.id) icon = { type: "image", file: f.id };
    else if (f.state === "temp" && v.id !== null && f.owner_id === v.id) {
      icon = { type: "image", file: f.id };
      adopt = f.id;
    } else return invalid("icon");
  } else return invalid("icon");
  mutate((db) => {
    const row = db.boards.find((x) => x.id === b.id);
    if (!row) return;
    if (adopt) {
      const f = db.files.find((x) => x.id === adopt);
      if (f) Object.assign(f, { state: "decor", board_id: b.id, post_id: null, draft_id: null });
    }
    row.icon = icon;
    // 게시판 꾸밈의 뒷배경 사진은 남기고, 안 쓰게 된 옛 아이콘 그림만 지워요
    const look = row.look?.back.mode === "photo" && row.look.back.img && "file" in row.look.back.img ? row.look.back.img.file : null;
    dropBoardDecor(db, b.id, look);
  });
  return done({ board_id: b.id, icon });
}

export type BoardItemIcon = { board_id: string; icon: BoardIcon };
