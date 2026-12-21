import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { CAL_COLORS, CAL_LIMITS } from "@/lib/config/limits";
import {
  CAL_COLOR_FALLBACK,
  STICKER_LOOK_0,
  byOrd,
  byStart,
  calendarItem,
  checkColorPatch,
  checkEventPatch,
  checkNewEvent,
  checkStickerLook,
  cleanCalMemo,
  isBaseSticker,
} from "@/lib/data/calendarInput";
import type { CalendarEventItem, CalendarEventRow, CalendarMonth, CalendarStickerDays, CalendarStickerRow } from "@/lib/data/types";
import type { CalendarResult } from "@/lib/data/typesAdmin";
import { byStickerOrd } from "@/lib/data/stickerInput";
import type { ImageRef } from "@/lib/media/refs";
import { anniversariesIn, inMonth } from "@/lib/widgets/calendarMath";
import { isYm, readCalendar } from "@/lib/widgets/calendarCfg";
import { isDate } from "@/lib/widgets/ddayMath";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { isIdLike, newId } from "../ids";
import { readDdays } from "./ddays";

/**
 * 캘린더의 문(F17 ② · D3 6장 · D4 5-4 · 5-5 · 25 문서 6장 B11) — 가짜 문(lib/data/fake/calendar.ts · read.ts의 calendar_list)과
 * 같은 이름 · 같은 답. 값 검사는 같은 함수(lib/data/calendarInput.ts).
 *
 * 누가 볼 수 있나 / 못 보나 (D7 H1 ~ H5 · H7 · H12)
 * - 일정 · 날짜 스티커 · 이달 메모 · 일정 색 이름 = 멤버부터 · "손님에게 일정 보이기"를 켜면 누구나(can "calendar.view").
 *   읽기 문은 "그 사람으로 내려가서" 읽어요(0010의 읽기 규칙이 같은 조건) — 못 보는 사람에게는 문도 처음부터 안 주고, 규칙도 0줄을 내줘요.
 * - 날짜 스티커만은 위젯마다 따로 열 수 있어요(위젯 설정 stk = "all" · 2026-12-16) — 문 calendar_sticker_days. 일정 · 메모 · 색 이름은 여전히 안 가요.
 * - 디데이 기념일 = "손님에게 디데이 보이기"를 따라요(캘린더 스위치와 따로 · ddays 표의 규칙).
 * - 일정 색(색 넷)은 누구나 — 이름은 일정을 볼 수 있을 때만 문이 실어요.
 * - 만든 사람(made_by)은 어느 답에도 안 실어요(H12) — 물음이 그 칸을 읽지 않아요.
 * - 바꾸기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "calendar.manage"). 일정을 못 보는 사람이 일정을 고치거나 지우려 하면
 *   "없음"(있는지도 안 알려 줘요 — 가짜 문과 같음). 남이 만든 일정도 고쳐요(같이 쓰는 기록 — D3 12장).
 * - 내 스티커(스티커 보관함 "u:<번호>")는 그 스티커를 읽을 수 있는 사람에게만 실어요 · 붙이는 사람도 읽을 수 있는 것만(G21 · G22 — B12).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

type Flags = { calendar: boolean; dday: boolean };
async function flags(tx: Tx): Promise<Flags> {
  const [h] = (await tx`select guest_calendar, guest_dday from app.home_public limit 1`) as unknown as Raw[];
  return { calendar: h?.guest_calendar === true, dday: h?.guest_dday === true };
}
const calVisible = (v: Viewer, f: Flags) => isOk(can(v, "calendar.view", { guest_calendar: f.calendar }));
const ddVisible = (v: Viewer, f: Flags) => isOk(can(v, "dday.view", { guest_dday: f.dday }));
const manager = (v: Viewer) => isOk(can(v, "calendar.manage"));

/** 일정 한 줄(물음은 만든 사람 칸을 안 읽어요 — H12) */
const toEvent = (r: Raw): CalendarEventItem => ({
  id: r.id as string,
  name: r.name as string,
  start: r.start_day as string,
  end: (r.end_day as string | null) ?? null,
  color: Number(r.color),
  alarm: r.alarm as CalendarEventRow["alarm"],
});
const toSticker = (r: Raw): CalendarStickerRow => ({ date: r.day as string, sticker: r.sticker as CalendarStickerRow["sticker"], size: Number(r.size), x: Number(r.x), y: Number(r.y) });

/** 그달의 첫날 · 끝날(글자) */
function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

/**
 * 그달에 붙인 날짜 스티커와, 그 가운데 "내 스티커"("u:<번호>")의 그림 — 보는 사람이 읽을 수 있는 것만(앨범 글 스티커 — G21).
 * app.sticker_ok를 물음에 같이 걸어서, 내려가서 읽는 문(calendar_month)에서도 서버 그대로 읽는 문(calendar_sticker_days)에서도 같은 답이에요.
 * 못 읽는 스티커를 가리키는 날짜 줄도 빼요(번호도 안 감). 보관함은 테마마다라서(0012) 어느 테마의 것이든 그림을 같이 줘요.
 */
async function monthStickers(tx: Tx, ym: string): Promise<Pick<CalendarMonth, "stickers" | "mine">> {
  const { from, to } = monthRange(ym);
  const raw = ((await tx`select day, sticker, size, x, y from app.calendar_stickers where day between ${from} and ${to} order by day`) as unknown as Raw[]).map(toSticker);
  const ids = raw.filter((s) => s.sticker.startsWith("u:")).map((s) => s.sticker.slice(2));
  const rows = ids.length ? ((await tx`select id, name, img, ord from app.stickers where id = any(${ids}) and app.sticker_ok(img)`) as unknown as Raw[]) : [];
  const mine = rows
    .map((r) => ({ id: r.id as string, ord: Number(r.ord), name: r.name as string, img: r.img as ImageRef }))
    .sort(byStickerOrd)
    .map(({ ord: _o, ...it }) => (void _o, it));
  const ok = new Set(mine.map((r) => `u:${r.id}`));
  return { stickers: raw.filter((s) => isBaseSticker(s.sticker) || ok.has(s.sticker)), mine };
}

/* ── 읽기 ─────────────────────────────────────────── */

/** 일정 목록(제어판 · 다른 화면 — 시작한 날 차례) — 못 보면 빈 목록 */
export const calendar_list = defineDoor<null, CalendarResult>({
  name: "calendar_list",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const visible = calVisible(ctx.viewer, await flags(ctx.tx));
    if (!visible) return done({ visible, events: [] });
    const rows = (await ctx.tx`select id, name, start_day, end_day, color, alarm from app.calendar_events order by start_day, id`) as unknown as Raw[];
    return done({ visible, events: rows.map(toEvent).sort(byStart).map(calendarItem) });
  },
});

/** 한 달 — 그달에 걸친 일정 · 날짜 스티커 · 이달 메모 · 디데이 기념일 · 일정 색 */
export const calendar_month = defineDoor<{ ym: unknown }, CalendarMonth>({
  name: "calendar_month",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ym: args[0] } }),
  run: async (ctx, { ym }) => {
    if (!isYm(ym)) return invalid("ym");
    const v = ctx.viewer;
    const f = await flags(ctx.tx);
    const visible = calVisible(v, f);
    const ddays = ddVisible(v, f) ? await readDdays(ctx.tx) : [];
    const anns = anniversariesIn(ym, [...ddays].sort(byOrd));
    const colorRows = (await ctx.tx`select i, color, name from app.calendar_colors`) as unknown as Raw[];
    const colors = Array.from({ length: CAL_COLORS }, (_, i) => {
      const c = colorRows.find((x) => Number(x.i) === i);
      return { color: (c?.color as string | undefined) ?? CAL_COLOR_FALLBACK, name: visible ? ((c?.name as string | undefined) ?? "") : "" };
    });
    if (!visible) return done({ ym, visible, manage: false, events: [], stickers: [], mine: [], memo: null, anns, colors });
    const { from, to } = monthRange(ym);
    const evs = (await ctx.tx`
      select id, name, start_day, end_day, color, alarm from app.calendar_events
      where start_day <= ${to} and coalesce(end_day, start_day) >= ${from}
      order by start_day, id`) as unknown as Raw[];
    const events = evs.map(toEvent).filter((e) => inMonth(e, ym)).sort(byStart);
    const { stickers, mine } = await monthStickers(ctx.tx, ym);
    const [m] = (await ctx.tx`select body from app.calendar_memos where month = ${ym}`) as unknown as Raw[];
    return done({ ym, visible, manage: manager(v), events, stickers, mine, memo: (m?.body as string | undefined) ?? "", anns, colors });
  },
});

/**
 * 한 달의 날짜 스티커만(2026-12-16) — 일정을 못 보는 사람에게도 스티커를 보이게 둔 캘린더 위젯(설정 "붙인 스티커 · 모두에게")이 물어요.
 * 날짜 스티커 표의 읽기 규칙은 "일정을 볼 수 있는 사람"이라 **서버 그대로** 읽고 이 문이 걸러요(tests/access/serverReads.ts · 정답지 H1-stk):
 * - 꺼내 둔 · 지우지 않은 캘린더 위젯이고 그 설정이 "모두에게"일 때(또는 이 사람이 일정을 볼 수 있을 때)만 줘요. 그 밖에는 빈 목록(까닭도 안 알려요).
 * - 답에는 날짜 · 스티커 · 크기 · 자리 · 스티커 그림뿐이에요 — 일정 · 메모 · 일정 색 이름은 이 문이 읽지도 않아요.
 */
export const calendar_sticker_days = defineDoor<{ widget: unknown; ym: unknown }, CalendarStickerDays>({
  name: "calendar_sticker_days",
  mode: "read",
  open: "anyone",
  reads: "server",
  input: (args) => ({ ok: true, value: { widget: args[0], ym: args[1] } }),
  run: async (ctx, { widget, ym }) => {
    if (!isYm(ym)) return invalid("ym");
    const none = done({ ym, stickers: [], mine: [] });
    if (!isIdLike(widget)) return none;
    const [w] = (await ctx.tx`select cfg from app.widgets where id = ${widget} and kind = 'calendar' and out and deleted_at is null`) as unknown as Raw[];
    if (!w) return none;
    if (readCalendar(w.cfg).stk !== "all" && !calVisible(ctx.viewer, await flags(ctx.tx))) return none;
    return done({ ym, ...(await monthStickers(ctx.tx, ym)) });
  },
});

/* ── 일정 ─────────────────────────────────────────── */

/** 일정 하나 넣기 — 이름이 비면 "새 일정" · CAL_LIMITS.events개까지(홈 설정 줄을 붙잡고 세요 — 둘이 동시에 넣어도 한도 안) */
export const calendar_event_create = defineDoor<{ input: unknown }, CalendarEventItem>({
  name: "calendar_event_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { input: args[0] } }),
  run: async (ctx, { input }) => {
    const v = ctx.viewer;
    if (!manager(v) || v.id === null) return FORBIDDEN;
    if (!input || typeof input !== "object") return invalid("input");
    await ctx.tx`select 1 from app.home_public for update`;
    const [n] = (await ctx.tx`select count(*)::int as n from app.calendar_events`) as unknown as Raw[];
    if (Number(n?.n ?? 0) >= CAL_LIMITS.events) return { ok: false, error: "blocked", reason: "calendar_full" };
    const c = checkNewEvent(input);
    if (!c.ok) return c;
    const row = { id: newId(), ...c.value };
    await ctx.tx`
      insert into app.calendar_events (id, name, start_day, end_day, color, alarm, made_by, created_at, updated_at)
      values (${row.id}, ${row.name}, ${row.start}, ${row.end}, ${row.color}, ${row.alarm}, ${v.id}, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    return done(calendarItem(row));
  },
});

/** 일정 고치기(보내지 않은 칸은 그대로 · 남이 만든 일정도) */
export const calendar_event_update = defineDoor<{ id: unknown; patch: unknown }, CalendarEventItem>({
  name: "calendar_event_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], patch: args[1] } }),
  run: async (ctx, { id, patch }) => {
    const v = ctx.viewer;
    if (!manager(v)) return calVisible(v, await flags(ctx.tx)) ? FORBIDDEN : NOT_FOUND;
    if (!isIdLike(id)) return NOT_FOUND;
    const [r] = (await ctx.tx`select id, name, start_day, end_day, color, alarm from app.calendar_events where id = ${id} for update`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const e = toEvent(r);
    const c = checkEventPatch(e, patch);
    if (!c.ok) return c;
    const next = { ...e, ...c.next };
    await ctx.tx`
      update app.calendar_events
         set name = ${next.name}, start_day = ${next.start}, end_day = ${next.end}, color = ${next.color}, alarm = ${next.alarm}, updated_at = ${ctx.now}::timestamptz
       where id = ${e.id}`;
    return done(calendarItem(next));
  },
});

/** 일정 지우기(휴지통에 안 가는 작은 것 — 화면은 알림이 사라질 때 이 문을 불러요 · D4 3-1 나) */
export const calendar_event_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "calendar_event_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const v = ctx.viewer;
    if (!manager(v)) return calVisible(v, await flags(ctx.tx)) ? FORBIDDEN : NOT_FOUND;
    if (!isIdLike(id)) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.calendar_events where id = ${id} returning id`;
    return gone.length ? done({ count: 1 }) : NOT_FOUND;
  },
});

/** 일정 색 하나 — 색(#rrggbb) · 이름(모든 테마의 캘린더가 같이 써요) */
export const calendar_color_set = defineDoor<{ i: unknown; patch: unknown }, { i: number; color: string; name: string }>({
  name: "calendar_color_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { i: args[0], patch: args[1] } }),
  run: async (ctx, { i, patch }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const c = checkColorPatch(i, patch);
    if (!c.ok) return c;
    const [r] = (await ctx.tx`
      insert into app.calendar_colors (i, color, name)
      values (${c.i}, ${c.color ?? CAL_COLOR_FALLBACK}, ${c.name ?? ""})
      on conflict (i) do update set
        color = ${c.color !== undefined ? ctx.tx`excluded.color` : ctx.tx`app.calendar_colors.color`},
        name = ${c.name !== undefined ? ctx.tx`excluded.name` : ctx.tx`app.calendar_colors.name`}
      returning i, color, name`) as unknown as Raw[];
    return done({ i: Number(r!.i), color: r!.color as string, name: r!.name as string });
  },
});

/* ── 날짜 스티커 · 이달 메모 ─────────────────────── */

/** 그날의 스티커를 붙이거나(기본 이름 · "u:<번호>") 떼요(null) — 날짜마다 하나 · 같은 날 바꾸면 맞춘 크기 · 자리는 그대로 */
export const calendar_sticker_set = defineDoor<{ date: unknown; sticker: unknown }, { date: string; sticker: string | null }>({
  name: "calendar_sticker_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { date: args[0], sticker: args[1] } }),
  run: async (ctx, { date, sticker }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (!isDate(date)) return invalid("date");
    // 내 스티커("u:<번호>") = 보관함에 있고 붙이는 사람이 읽을 수 있는 것만(G22 — 쓰기 문은 서버 그대로라 읽기 규칙과 같은 함수로 봐요)
    if (sticker !== null && !isBaseSticker(sticker)) {
      const id = typeof sticker === "string" && sticker.startsWith("u:") ? sticker.slice(2) : "";
      const [hit] = isIdLike(id) ? ((await ctx.tx`select 1 as ok from app.stickers where id = ${id} and app.sticker_ok(img)`) as unknown as Raw[]) : [];
      if (!hit) return invalid("sticker");
    }
    if (sticker === null) await ctx.tx`delete from app.calendar_stickers where day = ${date}`;
    else
      await ctx.tx`
        insert into app.calendar_stickers (day, sticker, size, x, y) values (${date}, ${sticker as string}, ${STICKER_LOOK_0.size}, ${STICKER_LOOK_0.x}, ${STICKER_LOOK_0.y})
        on conflict (day) do update set sticker = excluded.sticker`;
    return done({ date, sticker: sticker as string | null });
  },
});

/** 붙인 스티커의 크기 · 자리 맞추기 — 붙인 스티커가 없는 날이면 없는 것 */
export const calendar_sticker_look = defineDoor<{ date: unknown; look: unknown }, { date: string; size: number; x: number; y: number }>({
  name: "calendar_sticker_look",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { date: args[0], look: args[1] } }),
  run: async (ctx, { date, look }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (!isDate(date)) return invalid("date");
    const next = checkStickerLook(look);
    if (!next) return invalid("look");
    const hit = await ctx.tx`update app.calendar_stickers set size = ${next.size}, x = ${next.x}, y = ${next.y} where day = ${date} returning day`;
    return hit.length ? done({ date, ...next }) : NOT_FOUND;
  },
});

/** 플래너의 이달 메모(달마다 따로 · 홈 전체에 한 벌 — D8) — 비우면 그 달의 줄을 지워요 */
export const calendar_memo_set = defineDoor<{ ym: unknown; body: unknown }, { ym: string; memo: string }>({
  name: "calendar_memo_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ym: args[0], body: args[1] } }),
  run: async (ctx, { ym, body }) => {
    const v = ctx.viewer;
    if (!manager(v) || v.id === null) return FORBIDDEN;
    if (!isYm(ym)) return invalid("ym");
    const memo = cleanCalMemo(body);
    if (memo === null) return invalid("memo");
    if (memo.trim())
      await ctx.tx`
        insert into app.calendar_memos (month, body, updated_by, updated_at) values (${ym}, ${memo}, ${v.id}, ${ctx.now}::timestamptz)
        on conflict (month) do update set body = excluded.body, updated_by = excluded.updated_by, updated_at = excluded.updated_at`;
    else await ctx.tx`delete from app.calendar_memos where month = ${ym}`;
    return done({ ym, memo });
  },
});
