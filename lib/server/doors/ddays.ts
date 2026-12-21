import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { byOrd, checkDdayPatch, checkGuestShow, checkNewDday, ddayCfgWithout } from "@/lib/data/calendarInput";
import type { DdayRow } from "@/lib/data/types";
import type { DdayResult } from "@/lib/data/typesAdmin";
import { readDday } from "@/lib/widgets/content";
import { todayKey } from "@/lib/widgets/ddayMath";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor } from "../door";
import { isIdLike, newId } from "../ids";

/**
 * 디데이 · 손님에게 보이기 스위치의 문(F17 · D3 6장 · D4 5-5 · 25 문서 6장 B11) — 가짜 문(lib/data/fake/widgetContent.ts ·
 * read.ts의 dday_list)과 같은 이름 · 같은 답. 값 검사는 같은 함수(lib/data/calendarInput.ts).
 *
 * 누가 볼 수 있나 / 못 보나 (D7 H1 ~ H5 · H8-b)
 * - 디데이(이름 · 날짜 · 한 줄 글) = 멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나(can "dday.view").
 *   읽기는 "그 사람으로 내려가서"(0010 read_ddays가 같은 조건 — 못 보는 사람에게는 규칙도 0줄).
 * - 바꾸기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "dday.manage") · 스위치 = 같은 사람(can "widget.guest_visibility").
 *   스위치를 바꾸면 관리 기록 한 줄(D7 H8-b · D10-B11 — 보낸 스위치만 적어요).
 * - 날짜를 안 주면 오늘 = 홈 시간대(HOME_TZ — 화면의 날 세기와 같은 기준 · todayKey).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const L = WIDGET_CFG_LIMITS;

const toDday = (r: Raw): DdayRow => ({ id: r.id as string, name: r.name as string, since: r.since as string, line: (r.line as string) ?? "", ord: Number(r.ord) });

/** 디데이 전부(차례대로) — 읽기 문(내려가서)에서는 규칙이 못 볼 사람에게 0줄을 내줘요 */
export async function readDdays(tx: Tx): Promise<DdayRow[]> {
  return ((await tx`select id, name, since, line, ord from app.ddays order by ord, id`) as unknown as Raw[]).map(toDday).sort(byOrd);
}

/* ── 읽기 ─────────────────────────────────────────── */

export const dday_list = defineDoor<null, DdayResult>({
  name: "dday_list",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const [h] = (await ctx.tx`select guest_dday from app.home_public limit 1`) as unknown as Raw[];
    const visible = isOk(can(ctx.viewer, "dday.view", { guest_dday: h?.guest_dday === true }));
    return done({ visible, ddays: visible ? await readDdays(ctx.tx) : [] });
  },
});

/* ── 쓰기 ─────────────────────────────────────────── */

/**
 * [+ 디데이 추가] — 디데이 한 줄을 만들고, 위젯 번호를 주면 그 위젯의 "보일 디데이" 끝에 더해요(한 번에).
 * 디데이는 WIDGET_CFG_LIMITS.ddays개까지(홈 설정 줄을 붙잡고 세요 — 둘이 동시에 더해도 한도 안).
 */
export const dday_create = defineDoor<{ input: unknown; widget: unknown }, DdayRow>({
  name: "dday_create",
  mode: "write",
  open: "anyone",
  // 브라우저가 빈 칸(undefined)을 보내면 null로 와요 — 둘 다 "안 줌"
  input: (args) => ({ ok: true, value: { input: args[0] ?? {}, widget: args[1] ?? undefined } }),
  run: async (ctx, { input, widget }) => {
    if (!isOk(can(ctx.viewer, "dday.manage"))) return FORBIDDEN;
    await ctx.tx`select 1 from app.home_public for update`;
    const rows = (await ctx.tx`select id, ord from app.ddays`) as unknown as Raw[];
    if (rows.length >= L.ddays) return { ok: false, error: "blocked", reason: "dday_full" };
    const c = checkNewDday(input, todayKey(ctx.now));
    if (!c.ok) return c;
    let w: { id: string; cfg: Record<string, unknown> } | null = null;
    if (widget !== undefined) {
      const [r] = isIdLike(widget) ? ((await ctx.tx`select id, cfg from app.widgets where id = ${widget} and kind = 'dday' and deleted_at is null for update`) as unknown as Raw[]) : [];
      if (!r) return NOT_FOUND;
      w = { id: r.id as string, cfg: (r.cfg as Record<string, unknown>) ?? {} };
    }
    const row: DdayRow = { id: newId(), ...c.value, ord: Math.max(0, ...rows.map((x) => Number(x.ord))) + 1 };
    await ctx.tx`
      insert into app.ddays (id, name, since, line, ord, created_at, updated_at)
      values (${row.id}, ${row.name}, ${row.since}, ${row.line}, ${row.ord}, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (w) {
      const dc = readDday(w.cfg);
      if (dc.show !== null && dc.show.length < L.ddays) {
        const cfg = { ...w.cfg, show: [...dc.show, row.id] };
        await ctx.tx`update app.widgets set cfg = ${ctx.tx.json(cfg as never)}, updated_at = ${ctx.now}::timestamptz where id = ${w.id}`;
      }
    }
    return done(row);
  },
});

/** 이름 · 시작한 날 · 한 줄 글(보내지 않은 칸은 그대로) */
export const dday_update = defineDoor<{ id: unknown; patch: unknown }, DdayRow>({
  name: "dday_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], patch: args[1] } }),
  run: async (ctx, { id, patch }) => {
    if (!isOk(can(ctx.viewer, "dday.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const [r] = (await ctx.tx`select id, name, since, line, ord from app.ddays where id = ${id} for update`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const c = checkDdayPatch(patch);
    if (!c.ok) return c;
    const next = { ...toDday(r), ...c.next };
    await ctx.tx`update app.ddays set name = ${next.name}, since = ${next.since}, line = ${next.line}, updated_at = ${ctx.now}::timestamptz where id = ${next.id}`;
    return done(next);
  },
});

/** 디데이 지우기 — 모든 D-day 위젯(휴지통의 위젯도)의 "보일 디데이" · 사진 칸에서도 빼요 */
export const dday_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "dday_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!isOk(can(ctx.viewer, "dday.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.ddays where id = ${id} returning id`;
    if (!gone.length) return NOT_FOUND;
    const ws = (await ctx.tx`select id, cfg from app.widgets where kind = 'dday' for update`) as unknown as Raw[];
    for (const w of ws) {
      const next = ddayCfgWithout((w.cfg as Record<string, unknown>) ?? {}, id);
      if (next) await ctx.tx`update app.widgets set cfg = ${ctx.tx.json(next as never)}, updated_at = ${ctx.now}::timestamptz where id = ${w.id as string}`;
    }
    return done({ count: 1 });
  },
});

/** "손님에게 디데이 보이기" · "손님에게 일정 보이기" — 모든 테마의 위젯에 같이 · 바꾸면 관리 기록 */
export const guest_show_set = defineDoor<{ input: unknown }, { guest_dday: boolean; guest_calendar: boolean }>({
  name: "guest_show_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { input: args[0] } }),
  run: async (ctx, { input }) => {
    const v = ctx.viewer;
    if (!isOk(can(v, "widget.guest_visibility"))) return FORBIDDEN;
    const c = checkGuestShow(input);
    if (!c.ok) return c;
    const changed = c.dday !== undefined || c.calendar !== undefined;
    const [h] = (
      changed
        ? await ctx.tx`
            update app.home_public
               set guest_dday = ${c.dday !== undefined ? c.dday : ctx.tx`guest_dday`},
                   guest_calendar = ${c.calendar !== undefined ? c.calendar : ctx.tx`guest_calendar`},
                   updated_at = ${ctx.now}::timestamptz
            returning guest_dday, guest_calendar`
        : await ctx.tx`select guest_dday, guest_calendar from app.home_public limit 1`
    ) as unknown as Raw[];
    if (changed)
      await writeAudit(ctx.tx, ctx.now, v.id, "guest.show", null, { ...(c.dday !== undefined ? { dday: c.dday } : {}), ...(c.calendar !== undefined ? { calendar: c.calendar } : {}) });
    return done({ guest_dday: h?.guest_dday === true, guest_calendar: h?.guest_calendar === true });
  },
});
