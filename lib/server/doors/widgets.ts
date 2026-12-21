import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { COLOR_SETS, IMG_TYPES, LAYOUT_HISTORY, THEME_WIDGETS_MAX } from "@/lib/config/limits";
import { boardTarget } from "@/lib/data/readCore";
import type { BoardIcon, ColorSetItem, LayoutHistoryItem, WidgetItem, WidgetRow, WidgetsResult } from "@/lib/data/types";
import { checkNewWidget, checkPlaces, checkSetColors, checkWidgetPatch, colorSetName, copiedName, newWidgetRow, nextOrd, widgetItem } from "@/lib/data/widgetInput";
import { sharedThemePics, withPics } from "@/lib/data/themePics";
import { widgetView } from "@/lib/data/widgetView";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { checkCfg, cfgImages } from "@/lib/widgets/content";
import type { ThemeWCfg } from "@/lib/widgets/f18Cfg";
import { isFrameless, isKind } from "@/lib/widgets/kinds";
import { toBoard } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { adoptAsBoardDecor, adoptAsWidget, dropBoardDecor, lockFile, pickBoardDecor, type LooseFile } from "../files/attach";
import { isIdLike, newId } from "../ids";
import { insertWidget, toColorSet, toLayout, toWidget } from "../themeRows";
import { serverLook } from "../widgetLook";

/**
 * 위젯 · 위젯 서랍 · 지난 배치 · 컬러 세트 · 폴더 아이콘의 문(F16 · D3 6장 · D4 5-2 · 5-3 · 5-6 · X1-07 · 25 문서 6장 B10) —
 * 가짜 문(lib/data/fake/widgets.ts)과 같은 이름 · 같은 답. 값 검사 · 계산은 같은 함수(lib/data/widgetInput.ts).
 *
 * 누가 볼 수 있나 / 못 보나
 * - 꺼낸 위젯 = 홈을 보는 누구나. 주인 쪽(주인 · "테마 · 꾸미기"를 맡은 공동 작성자)이 아니면 안 설정을 **GUEST_CFG 표의 칸만** 줘요
 *   (X1-07 · D9 5-1 3번 — 표에 없는 칸 · 모르는 위젯 종류는 안 감). 위젯 표의 읽기 규칙은 주인 쪽에게만 줄을 내줘서, 위젯 목록은
 *   **서버 그대로** 읽고 이 문이 걸러요(tests/access/serverReads.ts · 정답지 G10-door · G14-door · G16 · H9).
 *   위젯 안의 내용(`view` — 보는 사람이 읽을 수 있는 사진 · 디데이 · 투두 항목 · 대사 그림)은 B11부터 붙여요(만드는 길은 가짜 문과
 *   같은 lib/data/widgetView.ts · 자료는 lib/server/widgetLook.ts가 읽기 규칙과 같은 함수로 모아요). 배너창의 view(배너 목록 · 내 배너)는 B12부터.
 * - 위젯 안 설정(widget_cfg) = 주인 쪽(can "widget.manage"). 그림은 내가 올린 떠도는 그림 · 이미 위젯에 붙은 같은 갈래의 그림 ·
 *   내가 읽을 수 있는 앨범 글만(X1-15 · Z32) — 배너 · 갤러리 · 대사 그림 = 꾸밈 그림(공개 통) · 디데이 사진 = 비공개 통.
 * - 넣어 둔 위젯 · 지난 배치 · 컬러 세트 · 다른 테마의 위젯 = 주인 쪽만(D3 8-3 · D7 G10).
 * - 바꾸기 = 같은 사람(can "widget.manage" · 컬러 세트는 "colorset.manage" — 둘 다 "테마 · 꾸미기" · D7 H8 · I3-theme).
 * - 폴더 아이콘 = "테마 · 꾸미기" 또는 "게시판 설정"(D9 5-3 F16 · H11).
 * - 지운 위젯은 휴지통으로(되살리기 · 영구 삭제는 휴지통 문 — trash.ts).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

const manager = (v: Parameters<typeof can>[0]) => isOk(can(v, "widget.manage"));

/** 있는 테마(번호 모양이 아니면 묻지 않아요). lock = 그 테마 줄을 붙잡아 같은 테마의 위젯 일을 차례로 */
async function liveTheme(tx: Tx, id: unknown, lock = false): Promise<string | null> {
  if (!isIdLike(id)) return null;
  const r = lock ? await tx`select id from app.themes where id = ${id} for update` : await tx`select id from app.themes where id = ${id}`;
  return r.length ? id : null;
}

/** 지우지 않은 위젯 한 줄(붙잡고) */
async function liveWidget(tx: Tx, id: unknown): Promise<WidgetRow | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select * from app.widgets where id = ${id} and deleted_at is null for update`) as unknown as Raw[];
  return r ? toWidget(r) : null;
}

async function themeWidgets(tx: Tx, theme: string, lock = false): Promise<WidgetRow[]> {
  const rows = lock
    ? await tx`select * from app.widgets where theme_id = ${theme} and deleted_at is null order by z, created_at, id for update`
    : await tx`select * from app.widgets where theme_id = ${theme} and deleted_at is null order by z, created_at, id`;
  return (rows as unknown as Raw[]).map(toWidget);
}

/**
 * 그 테마의 위젯이 THEME_WIDGETS_MAX개에 닿았나 — 휴지통에 있는 것도 세요(되살리면 다시 그 테마의 것). 테마 줄을 붙잡은 뒤에 불러요
 * (둘이 동시에 만들어도 안 넘게 · 27 문서 8장 ⑥).
 */
async function themeFull(tx: Tx, theme: string): Promise<boolean> {
  const [r] = (await tx`select count(*)::int as n from app.widgets where theme_id = ${theme}`) as unknown as Raw[];
  return Number(r?.n ?? 0) >= THEME_WIDGETS_MAX;
}
const WIDGET_FULL = { ok: false as const, error: "blocked" as const, reason: "widget_full" };

/* ── 읽기 ───────────────────────────────────────────────── */

/** 그 테마의 위젯 — 누구나(꺼낸 것만 · 안 설정은 GUEST_CFG 칸만) · 주인 쪽은 넣어 둔 것까지 전부 */
export const list_widgets = defineDoor<{ theme: unknown }, WidgetsResult>({
  name: "list_widgets",
  mode: "read",
  open: "anyone",
  reads: "server", // 위젯 표의 규칙은 주인 쪽에게만 줄을 내줘요 — 그 밖의 사람 몫은 이 문이 골라 걸러요(serverReads.ts)
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    const v = ctx.viewer;
    const theme = await liveTheme(ctx.tx, raw);
    if (!theme) return NOT_FOUND;
    const full = manager(v);
    const [h] = await ctx.tx`select guest_dday from app.home_public limit 1`;
    // "손님에게 디데이 보이기"가 꺼져 있으면 D-day 위젯은 손님 · 승인 대기 · 세계 전용 멤버에게 없는 것처럼(D4 5-5 · 12장 ②)
    const dday = isOk(can(v, "dday.view", { guest_dday: h?.guest_dday === true }));
    const rows = full
      ? await themeWidgets(ctx.tx, theme)
      : // 손님 쪽 몫은 보내는 칸만 읽어요(고친 때 · 지운 칸은 안 받아요 — 24 문서 R2)
        ((await ctx.tx`
          select id, theme_id, kind, layout, name, out, x, y, w, z, color_mode, colors, on_mobile, mobile_ord, cfg, created_at
          from app.widgets where theme_id = ${theme} and deleted_at is null and out order by z, created_at, id`) as unknown as Raw[]).map(toWidget);
    const shown = rows.filter((w) => isKind(w.kind) && (w.out || full) && (w.kind !== "dday" || dday));
    // 위젯 안 내용(view) — 보는 사람마다 · 못 보는 것은 처음부터 안 줘요(B11)
    const look = await serverLook(ctx.tx, v, shown, dday, ctx.now);
    const widgets = shown.map((w) => widgetItem(w, full, widgetView(look, w)));
    return done({ theme_id: theme, widgets, manage: full });
  },
});

/** 지난 배치(새것이 위) — 주인 쪽만 */
export const layout_history_list = defineDoor<{ theme: unknown }, LayoutHistoryItem[]>({
  name: "layout_history_list",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw);
    if (!theme) return NOT_FOUND;
    const rows = ((await ctx.tx`select * from app.layout_history where theme_id = ${theme} order by saved_at desc, id desc`) as unknown as Raw[]).map(toLayout);
    return done(rows.map(({ theme_id: _t, ...rest }) => (void _t, rest)));
  },
});

/** 다른 테마의 위젯 — "다른 테마에서 가져오기"(D4 5-3) · 주인 쪽만 */
export const list_other_widgets = defineDoor<{ theme: unknown }, (WidgetItem & { theme_name: string })[]>({
  name: "list_other_widgets",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw);
    if (!theme) return NOT_FOUND;
    const rows = (await ctx.tx`
      select w.*, t.name as theme_name from app.widgets w join app.themes t on t.id = w.theme_id
      where w.theme_id <> ${theme} and w.deleted_at is null`) as unknown as Raw[];
    const list = rows
      .map((r) => ({ w: toWidget(r), name: r.theme_name as string }))
      .filter((x) => isKind(x.w.kind))
      .sort((a, b) => a.w.theme_id.localeCompare(b.w.theme_id) || a.w.z - b.w.z || a.w.id.localeCompare(b.w.id));
    return done(list.map((x) => ({ ...widgetItem(x.w, true), theme_name: x.name })));
  },
});

/* ── 만들기 · 복사 ──────────────────────────────────────── */

/** [새 위젯 꺼내기] — 넣어 둔 채로 만들어요(화면이 꺼내서 배치에 올리고 닫을 때 같이 저장) */
export const widget_create = defineDoor<{ theme: unknown; input: unknown }, WidgetItem>({
  name: "widget_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0], input: args[1] } }),
  run: async (ctx, { theme: raw, input }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    const c = checkNewWidget(input);
    if (!c.ok) return c;
    if (await themeFull(ctx.tx, theme)) return WIDGET_FULL;
    const row = newWidgetRow(newId(), theme, c.kind, c.layout, nextOrd(await themeWidgets(ctx.tx, theme)), ctx.now.toISOString());
    // 테마 위젯은 모든 테마가 같이 쓰는 사진을 처음부터 가져요(D10-B12 193 — 가짜 문과 같음)
    if (row.kind === "theme") {
      const others = ((await ctx.tx`select id, kind, cfg from app.widgets where kind = 'theme'`) as unknown as Raw[]).map((r) => ({ id: r.id as string, kind: "theme" as const, cfg: r.cfg as Record<string, unknown> }));
      const pics = sharedThemePics(others);
      if (Object.keys(pics).length) row.cfg = withPics(row.cfg, pics);
    }
    await insertWidget(ctx.tx, row, ctx.now);
    return done(widgetItem(row, true));
  },
});

/** 복제(같은 테마 — "○○ 복사") · 다른 테마에서 가져오기(그 이름 그대로) — 안 설정 · 색을 그대로(넣어 둔 채로) */
export const widget_copy = defineDoor<{ id: unknown; theme: unknown }, WidgetItem>({
  name: "widget_copy",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], theme: args[1] } }),
  run: async (ctx, { id, theme: raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    const src = theme ? await liveWidget(ctx.tx, id) : null;
    if (!theme || !src || !isKind(src.kind)) return NOT_FOUND;
    if (await themeFull(ctx.tx, theme)) return WIDGET_FULL;
    const ord = nextOrd(await themeWidgets(ctx.tx, theme));
    const row: WidgetRow = { ...structuredClone(src), id: newId(), theme_id: theme, name: copiedName(src.name, src.theme_id === theme), out: false, z: ord.z, mobile_ord: ord.mobile, created_at: ctx.now.toISOString() };
    await insertWidget(ctx.tx, row, ctx.now);
    return done(widgetItem(row, true));
  },
});

/* ── 고치기 ─────────────────────────────────────────────── */

/** 이름 · 레이아웃 · 색(서랍을 연 동안 · 누르는 때 바로 저장) */
export const widget_update = defineDoor<{ id: unknown; patch: unknown }, WidgetItem>({
  name: "widget_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], patch: args[1] } }),
  run: async (ctx, { id, patch }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const w = await liveWidget(ctx.tx, id);
    if (!w || !isKind(w.kind)) return NOT_FOUND;
    const c = checkWidgetPatch(w, patch as never);
    if (!c.ok) return c;
    const next = { ...w, ...c.next };
    await ctx.tx`
      update app.widgets set name = ${next.name}, layout = ${next.layout}, cfg = ${ctx.tx.json(next.cfg as never)}, color_mode = ${next.color_mode},
        colors = ${next.colors ? ctx.tx.json(next.colors as never) : null}, updated_at = ${ctx.now}::timestamptz
      where id = ${w.id}`;
    return done(widgetItem(next, true));
  },
});

/**
 * 위젯 안 설정을 통째로 저장(설정 › 내용 · 위젯 안에서 바로 고친 글자 — 가짜 문 widget_cfg와 같은 차례 · 같은 답).
 * 고른 게시판은 내가 볼 수 있는 그 종류의 게시판만 · 테마 위젯 사진은 있는 테마에만 · 그림은 붙일 수 있는 것만(Z32).
 */
export const widget_cfg = defineDoor<{ id: unknown; raw: unknown }, { id: string }>({
  name: "widget_cfg",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1] } }),
  run: async (ctx, { id, raw }) => {
    const v = ctx.viewer;
    if (!manager(v)) return FORBIDDEN;
    // 테마 위젯이면 모든 테마 위젯 줄을 번호 차례로 먼저 붙잡아요 — 사진을 같이 적는 동안 둘이 엇갈려 기다리지 않게(D10-B12 193)
    const [k] = isIdLike(id) ? ((await ctx.tx`select kind from app.widgets where id = ${id}`) as unknown as Raw[]) : [];
    if (k?.kind === "theme") await ctx.tx`select id from app.widgets where kind = 'theme' order by id for update`;
    const w = await liveWidget(ctx.tx, id);
    if (!w || !isKind(w.kind)) return NOT_FOUND;
    const cfg = checkCfg(w.kind, raw);
    if (!cfg) return invalid("cfg");
    const boardKind = w.kind === "gallery" || w.kind === "calendar" ? "album" : w.kind === "todo" ? "todo" : null;
    if (boardKind) {
      // 고른 게시판은 내가 볼 수 있는 그 종류의 게시판이어야 해요(남이 못 보는 게시판 번호를 끼워 넣지 않게)
      const g = cfg as { board: string | null };
      if (g.board !== null) {
        const [r] = isIdLike(g.board) ? ((await ctx.tx`select * from app.boards where id = ${g.board} and t = 'board' and kind = ${boardKind} and deleted_at is null`) as unknown as Raw[]) : [];
        if (!r || !isOk(can(v, "board.view", boardTarget(toBoard(r))))) return invalid("board");
      }
    }
    if (w.kind === "theme") {
      // 사진은 있는 테마에만(지운 테마 칸은 조용히 버려요 — 서랍에서 지우는 사이 옛 값을 다시 보내도 막히지 않게)
      const pics = (cfg as ThemeWCfg).pics;
      const keys = Object.keys(pics).filter(isIdLike);
      const live = new Set(((await ctx.tx`select id from app.themes where id = any(${keys})`) as unknown as Raw[]).map((r) => r.id as string));
      for (const k of Object.keys(pics)) if (!live.has(k)) delete pics[k];
    }
    const state = w.kind === "dday" ? "dday" : "decor";
    const adopt = await widgetRefs(ctx.tx, v.id, w, cfgImages(w.kind, cfg), state);
    if (!adopt) return invalid("image");
    for (const f of adopt) await adoptAsWidget(ctx.tx, ctx.store(), f, w.id, state, ctx.afterCommit);
    await ctx.tx`update app.widgets set cfg = ${ctx.tx.json(cfg as never)}, updated_at = ${ctx.now}::timestamptz where id = ${w.id}`;
    if (w.kind === "theme") {
      // 테마 위젯 사진은 모든 테마의 테마 위젯이 같이(휴지통 것까지 — 가짜 문과 같음 · D10-B12 193)
      const pics = (cfg as ThemeWCfg).pics;
      await ctx.tx`
        update app.widgets set cfg = jsonb_set(case when jsonb_typeof(cfg) = 'object' then cfg else '{}'::jsonb end, '{pics}', ${ctx.tx.json(pics as never)}, true),
          updated_at = ${ctx.now}::timestamptz
        where kind = 'theme' and id <> ${w.id}`;
    }
    return done({ id: w.id });
  },
});

/**
 * 그림 붙이기 규칙(가짜 문 checkWidgetRefs와 같은 차례) — 이 위젯에 원래 있던 그림은 그대로 둘 수 있어요.
 * 새로 넣는 것: ① 그림 파일이어야 하고 ② 이미 위젯에 붙은 같은 갈래(decor / dday)면 됨 ③ 내가 올린 떠도는 그림이면 붙임
 * ④ 앨범 글이면 내가 읽을 수 있고 사진이 있는 글. 하나라도 아니면 null(통째로 거절). 붙일 파일 줄은 붙잡아요.
 */
async function widgetRefs(tx: Tx, me: string | null, w: WidgetRow, refs: ImageRef[], state: "decor" | "dday"): Promise<LooseFile[] | null> {
  const had = new Set(cfgImages(w.kind, w.cfg).map(refKey));
  const adopt = new Map<string, LooseFile>();
  for (const ref of refs) {
    if (had.has(refKey(ref))) continue;
    if ("file" in ref) {
      if (!isIdLike(ref.file)) return null;
      const f = await lockFile(tx, ref.file);
      if (!f || !(IMG_TYPES as readonly string[]).includes(f.type)) return null;
      if (f.state === state) {
        const [r] = (await tx`select widget_id from app.files where id = ${f.id}`) as unknown as Raw[];
        if (r?.widget_id) continue;
      }
      if (f.state === "temp" && me !== null && f.owner_id === me) {
        adopt.set(f.id, f);
        continue;
      }
      return null;
    }
    if (!isIdLike(ref.album_post)) return null;
    const [p] = (await tx`
      select p.id from app.posts p
      where p.id = ${ref.album_post} and p.kind = 'album' and app.can_read_post(p.id)
        and exists (select 1 from app.files f where f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id)`) as unknown as Raw[];
    if (!p) return null;
  }
  return [...adopt.values()];
}

/** [모든 위젯을 이 색으로] — 이 테마의 모든 위젯(창이 없는 대사 이미지 · 바탕화면에 붙인 공지 · 상단 띠는 빼고)을 같은 다섯 줄로 */
export const widget_colors_all = defineDoor<{ theme: unknown; colors: unknown }, { count: number }>({
  name: "widget_colors_all",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0], colors: args[1] } }),
  run: async (ctx, { theme: raw, colors }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    const c = checkSetColors(colors);
    if (!c) return invalid("colors");
    const ids = (await themeWidgets(ctx.tx, theme, true)).filter((w) => isKind(w.kind) && !isFrameless(w.kind, w.layout)).map((w) => w.id);
    if (ids.length) await ctx.tx`update app.widgets set color_mode = 'custom', colors = ${ctx.tx.json(c as never)}, updated_at = ${ctx.now}::timestamptz where id = any(${ids})`;
    return done({ count: ids.length });
  },
});

/* ── 배치 저장 · 지난 배치 ──────────────────────────────── */

/**
 * 서랍을 닫을 때 [저장] — 이 테마 위젯의 자리 · 크기 · 겹침 · 꺼냄 / 넣어 둠 · 모바일 홈을 한 번에.
 * 보낸 칸만 바꾸고(모르는 위젯 번호 · 다른 테마의 위젯이 섞이면 통째로 거절), 바뀐 게 있으면 저장 전 배치를 지난 배치에 쌓아요(LAYOUT_HISTORY개까지).
 * 테마 줄 · 그 테마의 위젯 줄을 붙잡아요 — 두 기기에서 동시에 저장해도 한쪽씩 차례로.
 */
export const widget_layout_save = defineDoor<{ theme: unknown; places: unknown }, { changed: boolean }>({
  name: "widget_layout_save",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0], places: args[1] } }),
  run: async (ctx, { theme: raw, places }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    const got = checkPlaces(await themeWidgets(ctx.tx, theme, true), places);
    if (!got) return invalid("places");
    if (!got.changed) return done({ changed: false });
    for (const c of got.clean)
      await ctx.tx`
        update app.widgets set out = ${c.out}, x = ${c.x}, y = ${c.y}, w = ${c.w}, z = ${c.z}, on_mobile = ${c.on_mobile}, mobile_ord = ${c.mobile_ord},
          updated_at = ${ctx.now}::timestamptz
        where id = ${c.id}`;
    await ctx.tx`insert into app.layout_history (id, theme_id, saved_at, items) values (${newId()}, ${theme}, ${ctx.now}::timestamptz, ${ctx.tx.json(got.before as never)})`;
    await ctx.tx`
      delete from app.layout_history where theme_id = ${theme}
        and id not in (select id from app.layout_history where theme_id = ${theme} order by saved_at desc, id desc limit ${LAYOUT_HISTORY})`;
    return done({ changed: true });
  },
});

/* ── 지우기 ─────────────────────────────────────────────── */

/** [지우기] — 휴지통으로(D4 3-1 가 · 30일). 되살리기는 trash_restore([번호]) */
export const widget_trash = defineDoor<{ id: unknown }, { count: number }>({
  name: "widget_trash",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const w = await liveWidget(ctx.tx, id);
    if (!w) return NOT_FOUND;
    await ctx.tx`update app.widgets set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${ctx.viewer.id}, updated_at = ${ctx.now}::timestamptz where id = ${w.id}`;
    return done({ count: 1 });
  },
});

/* ── 컬러 세트(모든 위젯 · 모든 테마가 같이 — D3 6장) ───── */

export const color_sets_list = defineDoor<null, ColorSetItem[]>({
  name: "color_sets_list",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    return done(((await ctx.tx`select * from app.color_sets order by ord, id`) as unknown as Raw[]).map(toColorSet));
  },
});

/** [지금 색 저장] — 이름을 안 주면 "내 세트 N" · 같은 이름이면 덮어써요 · COLOR_SETS.max개까지(홈 설정 줄을 붙잡아 차례로) */
export const color_set_save = defineDoor<{ input: unknown }, ColorSetItem>({
  name: "color_set_save",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { input: args[0] } }),
  run: async (ctx, { input }) => {
    if (!isOk(can(ctx.viewer, "colorset.manage"))) return FORBIDDEN;
    const o = (input && typeof input === "object" ? input : {}) as { name?: unknown; colors?: unknown };
    const colors = checkSetColors(o.colors);
    if (!colors) return invalid("colors");
    await ctx.tx`select 1 from app.home_public for update`;
    const sets = ((await ctx.tx`select * from app.color_sets order by ord, id`) as unknown as Raw[]).map(toColorSet);
    const name = colorSetName(
      o.name,
      sets.map((x) => x.name),
    );
    if (!name) return invalid("name");
    const same = sets.find((x) => x.name === name);
    if (same) {
      await ctx.tx`update app.color_sets set colors = ${ctx.tx.json(colors as never)} where id = ${same.id}`;
      return done({ ...same, colors: { ...colors } });
    }
    if (sets.length >= COLOR_SETS.max) return { ok: false, error: "blocked", reason: "colorset_full" };
    const fresh: ColorSetItem = { id: newId(), name, colors: { ...colors }, ord: Math.max(0, ...sets.map((x) => x.ord)) + 1 };
    await ctx.tx`insert into app.color_sets (id, name, colors, ord) values (${fresh.id}, ${fresh.name}, ${ctx.tx.json(fresh.colors as never)}, ${fresh.ord})`;
    return done(fresh);
  },
});

/** 세트 지우기(화면은 알림이 떠 있는 동안 숨기기만 하고, 알림이 사라질 때 이 문을 불러요) */
export const color_set_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "color_set_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!isOk(can(ctx.viewer, "colorset.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.color_sets where id = ${id} returning id`;
    return gone.length ? done({ count: 1 }) : NOT_FOUND;
  },
});

/* ── 폴더 아이콘(아이콘 꾸미기 — D4 5-1 · D9 5-3 F16) ────── */

/**
 * 바탕화면 폴더 · 모바일 바로가기의 아이콘 — 폴더(기본) / 그림.
 * 누가: "테마 · 꾸미기"(widget.manage) 또는 "게시판 설정"(board.manage)을 맡은 사람 · 주인(H11). 못 보는 게시판은 없음.
 * 그림: 내가 올린 떠도는 그림이면 이 게시판의 꾸밈 그림으로 붙이고(공개 통) · 이미 이 게시판의 꾸밈 그림이면 그대로.
 * 남이 올린 그림 · 글에 붙은 사진 · 다른 게시판의 그림 · 영상은 거절(X1-15 · S23). 안 쓰게 된 옛 아이콘 그림은 지워요(뒷배경 사진은 남김).
 */
export const board_icon = defineDoor<{ board: unknown; raw: unknown }, { board_id: string; icon: BoardIcon }>({
  name: "board_icon",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0], raw: args[1] } }),
  run: async (ctx, { board, raw }) => {
    const v = ctx.viewer;
    if (!isIdLike(board)) return NOT_FOUND;
    const [r] = (await ctx.tx`select * from app.boards where id = ${board} and t = 'board' and deleted_at is null for update`) as unknown as Raw[];
    const b = r ? toBoard(r) : null;
    if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
    if (!isOk(can(v, "widget.manage")) && !isOk(can(v, "board.manage"))) return FORBIDDEN;
    if (!raw || typeof raw !== "object") return invalid("icon");
    const o = raw as Record<string, unknown>;
    let icon: BoardIcon;
    if (o.type === "folder" && Object.keys(o).length === 1) icon = { type: "folder" };
    else if (o.type === "image" && typeof o.file === "string" && Object.keys(o).length === 2) {
      const pick = isIdLike(o.file) ? await pickBoardDecor(ctx.tx, v.id, b.id, o.file) : null;
      if (!pick) return invalid("icon");
      if (pick.adopt) await adoptAsBoardDecor(ctx.tx, ctx.store(), pick.adopt, b.id, ctx.afterCommit);
      icon = { type: "image", file: o.file };
    } else return invalid("icon");
    await ctx.tx`update app.boards set icon = ${ctx.tx.json(icon as never)} where id = ${b.id}`;
    // 게시판 꾸밈의 뒷배경 사진은 남기고, 안 쓰게 된 옛 아이콘 그림만 지워요(지금 아이콘은 dropBoardDecor가 스스로 남겨요)
    const look = b.look?.back.mode === "photo" && b.look.back.img && "file" in b.look.back.img ? b.look.back.img.file : null;
    await dropBoardDecor(ctx.tx, ctx.store(), b.id, [look], ctx.afterCommit);
    return done({ board_id: b.id, icon });
  },
});
