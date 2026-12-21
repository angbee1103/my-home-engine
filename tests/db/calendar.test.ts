import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CAL_LIMITS, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { readablePost } from "@/lib/data/fake/files";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { currentViewer } from "@/lib/data/fake/targets";
import type { CalendarMonth, WidgetItem, WidgetsResult } from "@/lib/data/types";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { allKeys } from "@/lib/server/files/keys";
import { toWidget } from "@/lib/server/themeRows";
import { todayKey } from "@/lib/widgets/ddayMath";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { CANARY_B1, PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B11(위젯 안 설정 · 디데이 · 손님에게 보이기 스위치 둘 · 캘린더 · 위젯 안 내용 view)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호는 두 문이 다르게 지어서 빼고 견줘요.
 * - 위젯 목록은 **안 내용(view)까지** 견줘요(배너창의 view는 B12부터 같이).
 * - 표식 낱말: 정답지의 "CANARY-cal"(일정 이름 · 이달 메모) · "CANARY-dday"(디데이 이름 · 한 줄 글) · "CANARY-todo"(할 일 게시판의 항목 제목)는
 *   시험 자료에서 그 자리의 글을 모아 진짜 낱말로 바꿔요.
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 inner 줄은 inner.test.ts). B11에서 켠 줄이 여기 없으면 떨어져요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
let store: MemStore = memoryStore();
_setStorageForTests(store);

let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const NOTFOUND = { ok: false, error: "notfound" };
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;
const OUTSIDE = [...GUESTY, "left"] as const;
const YM = todayKey().slice(0, 7);
const text = (x: unknown) => JSON.stringify(x);

/** 견줄 때 빼는 칸 — 만든 때(가짜 자료는 처음 모습을 만들 때마다 그때 시각) · 판(stamp — 서버만). 배너창의 view도 B12부터 같이 견줘요 */
const SKIP = new Set(["stamp", "created_at"]);
function norm(x: unknown, drop: ReadonlySet<string> = SKIP): unknown {
  if (Array.isArray(x)) return x.map((v) => norm(v, drop));
  if (x && typeof x === "object")
    return Object.fromEntries(
      Object.entries(x as Record<string, unknown>)
        .filter(([k, v]) => v !== null && v !== undefined && !drop.has(k))
        .map(([k, v]) => [k, norm(v, drop)]),
    );
  return x;
}
const NEW_ROW = new Set([...SKIP, "id"]);

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}
async function as(who: Person, spec: Spec = "all"): Promise<Browser> {
  await setDelegates(spec);
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN);
  if (who !== "co2") fakeAs(who);
  return b;
}
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  return [s, f];
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown, drop: ReadonlySet<string> = SKIP): Promise<R> {
  const [s, f] = await both(b, name, ...args);
  expect(norm(s, drop), `서버 ${name}(${text(args).slice(0, 120)})`).toEqual(norm(f, drop));
  if (want !== undefined) expect(norm(s, drop), name).toEqual(norm(want, drop));
  return s;
}

/** 두 스위치(손님에게 일정 · 디데이 보이기) — 서버 DB · 가짜 자료를 같이 */
async function flags(calendar: boolean, dday: boolean) {
  await sql`update app.home_public set guest_calendar = ${calendar}, guest_dday = ${dday}`;
  mutate((db) => {
    db.home_public.guest_calendar = calendar;
    db.home_public.guest_dday = dday;
  });
}

/** 시험 자료의 표식(정답지의 이름 → 진짜 낱말) */
function words(kind: "cal" | "dday" | "todo"): string[] {
  const d = getDb();
  const grab = (xs: string[]) => [...new Set(xs.flatMap((t) => t.match(/CANARY-\d+/g) ?? []))];
  if (kind === "cal") return grab([...d.calendar_events.map((e) => e.name), ...d.calendar_memos.map((m) => m.body)]);
  if (kind === "dday") return grab(d.ddays.flatMap((x) => [x.name, x.line]));
  return d.posts.filter((p) => p.board_id === "b-todo" && p.deleted_at === null).map((p) => p.title);
}

/* ── 처음 모습 ─────────────────────────────────────────────── */

const CONTENT = ["calendar_events", "calendar_colors", "calendar_stickers", "calendar_memos", "ddays", "widgets", "layout_history", "files", "boards", "posts"] as const;
type ContentSnap = Record<(typeof CONTENT)[number], unknown[]> & { home: unknown };
async function snapshotContent(): Promise<ContentSnap> {
  const out = {} as ContentSnap;
  for (const t of CONTENT) out[t] = ((await sql`select coalesce(jsonb_agg(tbl), '[]'::jsonb) as j from ${sql(`app.${t}`)} tbl`)[0]!.j as unknown[]) ?? [];
  out.home = (await sql`select to_jsonb(tbl) as j from app.home_public tbl`)[0]!.j;
  return out;
}
async function restoreContent(s: ContentSnap) {
  await sql.begin(async (tx) => {
    for (const t of ["calendar_events", "calendar_colors", "calendar_stickers", "calendar_memos", "ddays"] as const) {
      await tx`delete from ${tx(`app.${t}`)}`;
      if (s[t].length) await tx`insert into ${tx(`app.${t}`)} select * from jsonb_populate_recordset(null::${tx(`app.${t}`)}, ${tx.json(s[t] as never)})`;
    }
    await tx`delete from app.widgets`;
    await tx`insert into app.widgets select * from jsonb_populate_recordset(null::app.widgets, ${tx.json(s.widgets as never)})`;
    await tx`delete from app.layout_history`;
    if (s.layout_history.length) await tx`insert into app.layout_history select * from jsonb_populate_recordset(null::app.layout_history, ${tx.json(s.layout_history as never)})`;
    await tx`
      insert into app.files select * from jsonb_populate_recordset(null::app.files, ${tx.json(s.files as never)})
      on conflict (id) do update set state = excluded.state, widget_id = excluded.widget_id, board_id = excluded.board_id, post_id = excluded.post_id`;
    await tx`delete from app.files where id <> all(${(s.files as { id: string }[]).map((f) => f.id)})`;
    await tx`update app.boards b set view = x.view from jsonb_populate_recordset(null::app.boards, ${tx.json(s.boards as never)}) x where b.id = x.id`;
    await tx`update app.posts p set vis = x.vis, deleted_at = x.deleted_at from jsonb_populate_recordset(null::app.posts, ${tx.json(s.posts as never)}) x where p.id = x.id`;
    await tx`update app.home_public h set guest_calendar = x.guest_calendar, guest_dday = x.guest_dday from jsonb_populate_record(null::app.home_public, ${tx.json(s.home as never)}) x`;
  });
}

/** 시험 자료의 표식 줄(seedDb extras — 넣어 둔 위젯 · 표식 캘린더)을 가짜 자료에도 같은 값으로(두 문이 같은 처음 모습) */
async function syncExtras() {
  const ws = ((await sql`select * from app.widgets where id like 't-%'`) as unknown as Record<string, unknown>[]).map(toWidget);
  mutate((db) => {
    db.widgets.push(...ws);
  });
}

let snap: Snap;
let content: ContentSnap;
beforeAll(async () => {
  snap = await snapshotDb(sql);
  content = await snapshotContent();
});
beforeEach(async () => {
  _resetAllForTests();
  fakeAs("guest");
  store = memoryStore();
  _setStorageForTests(store);
  await syncExtras();
  await flags(false, false);
});
afterEach(async () => {
  metering = null;
  await restoreContent(content);
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await restoreContent(content);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 시험용 떠도는 파일(그 사람이 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseFile(owner: string, type = "image/png", id = `f-t-${Math.random().toString(36).slice(2, 8)}`) {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', ${type}, 10, 4, 3, 'a.png', '{orig}')`;
  for (const k of allKeys({ id, state: "temp", type, variants: ["orig"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}

/** 바뀌면 안 되는 것의 모습(일정 · 색 · 스티커 · 메모 · 디데이 · 위젯 안 설정 · 스위치) */
async function calNow() {
  return {
    events: await sql`select id, name, start_day, end_day, color, alarm from app.calendar_events order by id`,
    colors: await sql`select * from app.calendar_colors order by i`,
    stickers: await sql`select * from app.calendar_stickers order by day`,
    memos: await sql`select month, body from app.calendar_memos order by month`,
    ddays: await sql`select id, name, since, line, ord from app.ddays order by id`,
    cfg: await sql`select id, cfg from app.widgets order by id`,
    home: await sql`select guest_calendar, guest_dday from app.home_public`,
  };
}

/** 주인 쪽이 아닌 사람이 부르면 거절되는 쓰기 문들(H8-b) — 일정 고치기 · 지우기는 일정을 못 보는 사람에게 "없음" */
const CONTROL: [string, unknown[]][] = [
  ["guest_show_set", [{ dday: true, calendar: true }]],
  ["widget_cfg", ["w-paper-4", { show: null, photo: {}, from1: true, fmt: "dplus", ann: "both", tx: {} }]],
  ["dday_create", [{ name: "새 날" }, "w-paper-4"]],
  ["dday_update", ["d-2", { name: "바꿔 봄" }]],
  ["dday_delete", ["d-2"]],
  ["calendar_event_create", [{ start: `${YM}-09`, name: "새 일정" }]],
  ["calendar_event_update", ["e-3", { name: "바꿔 봄" }]],
  ["calendar_event_delete", ["e-3"]],
  ["calendar_color_set", [0, { name: "바꿈" }]],
  ["calendar_sticker_set", [`${YM}-09`, "star"]],
  ["calendar_sticker_look", [`${YM}-05`, { size: 120, x: 40, y: 40 }]],
  ["calendar_memo_set", [YM, "바꿔 봄"]],
];
const H8_WHO = [...GUESTY, "member1", "co", "left"] as const;

async function deniedAll(doors: [string, unknown[]][], who: readonly Person[] = H8_WHO, spec: Spec = "except:theme") {
  const before = await calNow();
  for (const w of who) {
    const b = await as(w, spec);
    for (const [door, args] of doors) {
      const s = await sameAnswer(b, door, args);
      const hidden = (door === "calendar_event_update" || door === "calendar_event_delete") && (GUESTY as readonly string[]).concat("left").includes(w);
      expect(norm(s), `${w} ${door}`).toEqual(hidden ? NOTFOUND : DENY);
    }
  }
  expect(await calNow(), "아무것도 안 바뀜").toEqual(before);
}
const one = (door: string) => async () => deniedAll(CONTROL.filter(([d]) => d === door));

/** 위젯 목록 — 두 문이 같은 답(view까지)이고 표식이 없나 */
async function widgetsOf(b: Browser, theme: string, leaks: string[] = [], who = "", drop: ReadonlySet<string> = SKIP): Promise<WidgetsResult> {
  const s = await sameAnswer(b, "list_widgets", [theme], undefined, drop);
  for (const c of leaks) expect(text(s), `${who} ${theme} 표식 ${c}`).not.toContain(c);
  return s.data as WidgetsResult;
}
const kindOf = (data: WidgetsResult, kind: string) => data.widgets.find((w) => w.kind === kind);

/** 한 달 받기 · 일정 목록 · 디데이 목록 — 두 문이 같은 답 */
async function calendarOf(b: Browser, leaks: string[] = [], who = "") {
  const month = (await sameAnswer(b, "calendar_month", [YM])).data as CalendarMonth;
  const list = (await sameAnswer(b, "calendar_list", [])).data as { visible: boolean; events: unknown[] };
  const dd = (await sameAnswer(b, "dday_list", [])).data as { visible: boolean; ddays: unknown[] };
  for (const c of leaks) expect(text([month, list, dd]), `${who} 표식 ${c}`).not.toContain(c);
  return { month, list, dd };
}

const PROBES: Record<string, () => Promise<void>> = {
  H1: async () => {
    const leaks = [...words("cal"), ...words("dday")];
    expect(leaks.length).toBeGreaterThan(2);
    for (const w of OUTSIDE) {
      const b = await as(w);
      const { month, list, dd } = await calendarOf(b, leaks, w);
      expect(month.visible).toBe(false);
      expect([month.events, month.stickers, month.anns, month.memo]).toEqual([[], [], [], null]);
      expect(month.colors.every((c) => c.name === "") && month.colors.length > 0, `${w} 색 이름 0`).toBe(true);
      expect(list).toEqual({ visible: false, events: [] });
      expect(dd).toEqual({ visible: false, ddays: [] });
      const ws = await widgetsOf(b, "t-paper", leaks, w);
      expect(kindOf(ws, "dday"), `${w} D-day 위젯 없음`).toBeUndefined();
    }
  },
  H2: async () => {
    await flags(true, false);
    const leaks = words("dday");
    for (const w of OUTSIDE) {
      const b = await as(w);
      const { month, list, dd } = await calendarOf(b, leaks, w);
      expect(month.visible && month.events.length > 0 && month.stickers.length > 0, `${w} 일정 · 스티커`).toBe(true);
      expect(month.colors.some((c) => c.name !== ""), `${w} 색 이름`).toBe(true);
      expect(month.anns).toEqual([]);
      expect(month.manage).toBe(false);
      expect(list.visible && list.events.length > 0).toBe(true);
      expect(dd).toEqual({ visible: false, ddays: [] });
      expect(kindOf(await widgetsOf(b, "t-paper", leaks, w), "dday")).toBeUndefined();
    }
  },
  H3: async () => {
    await flags(false, true);
    const leaks = words("cal");
    for (const w of OUTSIDE) {
      const b = await as(w);
      const { month, list, dd } = await calendarOf(b, leaks, w);
      expect(month.visible).toBe(false);
      expect([month.events, month.stickers, month.memo]).toEqual([[], [], null]);
      expect(list).toEqual({ visible: false, events: [] });
      expect(dd.visible && dd.ddays.length > 0, `${w} 디데이`).toBe(true);
      const dw = kindOf(await widgetsOf(b, "t-paper", leaks, w), "dday");
      expect(dw?.view?.ddays?.length, `${w} D-day 위젯의 디데이`).toBeGreaterThan(0);
    }
    // 기념일은 D-day 스위치를 따라요(100일째가 오는 달)
    const g = await as("guest");
    const m = (await sameAnswer(g, "calendar_month", ["2025-06"])).data as CalendarMonth;
    expect(m.anns.length, "2025-06의 기념일(처음 만난 날 100일)").toBeGreaterThan(0);
    await flags(false, false);
    expect(((await sameAnswer(g, "calendar_month", ["2025-06"])).data as CalendarMonth).anns).toEqual([]);
  },
  H4: async () => {
    const leaks = [...words("cal"), ...words("dday")];
    for (const w of ["guest", "pending"] as const) {
      const b = await as(w);
      for (const t of ["t-paper", "t-night", "t-spring"]) {
        const ws = await widgetsOf(b, t, leaks, w);
        expect(kindOf(ws, "dday"), `${w} ${t} D-day 위젯 없음`).toBeUndefined();
      }
      const before = await calendarOf(b, leaks, w);
      await sameAnswer(b, "theme_set_main", ["t-night"], DENY);
      expect(await calendarOf(b, leaks, w)).toEqual(before);
    }
  },
  H5: async () => {
    for (const w of ["member1", "member2", "co", "owner"] as const) {
      const b = await as(w);
      const { month, list, dd } = await calendarOf(b);
      expect(month.visible && month.events.length > 0 && typeof month.memo === "string" && month.memo.length > 0, `${w} 한 달`).toBe(true);
      expect(text(month)).toContain(words("cal")[0]!);
      expect(list.visible && dd.visible && dd.ddays.length > 0).toBe(true);
      expect(kindOf(await widgetsOf(b, "t-paper"), "dday")?.view?.ddays?.length, `${w} D-day 위젯`).toBeGreaterThan(0);
    }
  },
  H7: async () => {
    await flags(false, true);
    for (const w of OUTSIDE) {
      const b = await as(w);
      const m = (await sameAnswer(b, "calendar_month", [YM])).data as CalendarMonth;
      expect(m.memo, `${w} 이달 메모`).toBeNull();
      for (const c of words("cal")) expect(text(m)).not.toContain(c);
    }
  },
  "H1-stk": async () => {
    await flags(false, false);
    const leaks = [...words("cal"), ...words("dday")];
    const CAL = getDb().widgets.find((w) => w.theme_id === "t-paper" && w.kind === "calendar")!.id;
    const OTHER = getDb().widgets.find((w) => w.theme_id === "t-paper" && w.kind === "banner")!.id;
    const put = async (patch: { stk?: string; out?: boolean; gone?: boolean }, id = CAL) => {
      const { stk, out = true, gone = false } = patch;
      await sql`update app.widgets set cfg = cfg || ${sql.json(stk ? { stk } : {})}, out = ${out}, deleted_at = ${gone ? new Date() : null} where id = ${id}`;
      mutate((db) => {
        const w = db.widgets.find((x) => x.id === id)!;
        Object.assign(w, { cfg: { ...w.cfg, ...(stk ? { stk } : {}) }, out, deleted_at: gone ? new Date().toISOString() : null });
      });
    };
    const NONE = { ok: true, data: { ym: YM, stickers: [], mine: [] } };
    type Days = { stickers: { date: string; sticker: string }[]; mine: unknown[] };
    // 남이 못 읽는 앨범 글(비공개)을 가리키는 스티커를 날짜에 붙여 둬요 — 손님에게는 그 날짜 줄째 빠져야 해요
    const FREE = ["28", "27", "26", "24"].find((d) => !getDb().calendar_stickers.some((x) => x.date === `${YM}-${d}`))!;
    const priv = getDb().posts.find((p) => p.kind === "album" && p.vis === "private" && p.deleted_at === null)!;
    await sql`insert into app.stickers (id, theme_id, name, img, ord) values ('t-stk-priv', 't-paper', '비공개 사진', ${sql.json({ album_post: priv.id })}, 900)`;
    await sql`insert into app.calendar_stickers (day, sticker) values (${`${YM}-${FREE}`}, 'u:t-stk-priv')`;
    mutate((db) => {
      db.stickers.push({ ...db.stickers[0]!, id: "t-stk-priv", theme_id: "t-paper", name: "비공개 사진", img: { album_post: priv.id }, ord: 900 });
      db.calendar_stickers.push({ date: `${YM}-${FREE}`, sticker: "u:t-stk-priv", size: 100, x: 50, y: 50 });
    });
    try {
      for (const w of OUTSIDE) {
        const b = await as(w);
        await put({ stk: "with" });
        await sameAnswer(b, "calendar_sticker_days", [CAL, YM], NONE);
        await put({ stk: "off" });
        await sameAnswer(b, "calendar_sticker_days", [CAL, YM], NONE);
        await put({ stk: "all" });
        const s = await sameAnswer(b, "calendar_sticker_days", [CAL, YM]);
        const got = s.data as Days;
        expect(got.stickers.length, `${w} 스티커`).toBeGreaterThan(0);
        expect(Object.keys(s.data as object).sort()).toEqual(["mine", "stickers", "ym"]);
        expect(text(s), `${w} 못 읽는 앨범 글 스티커`).not.toContain("t-stk-priv");
        for (const c of leaks) expect(text(s), `${w} 표식 ${c}`).not.toContain(c);
        // 한 달 받기는 그대로 0
        const m = (await sameAnswer(b, "calendar_month", [YM])).data as CalendarMonth;
        expect([m.visible, m.events, m.stickers, m.memo]).toEqual([false, [], [], null]);
        // 넣어 둔 위젯 · 지운 위젯 · 다른 종류 · 없는 번호 · 틀린 달
        await put({ out: false });
        await sameAnswer(b, "calendar_sticker_days", [CAL, YM], NONE);
        await put({ gone: true });
        await sameAnswer(b, "calendar_sticker_days", [CAL, YM], NONE);
        await put({});
        await sameAnswer(b, "calendar_sticker_days", [OTHER, YM], NONE);
        await sameAnswer(b, "calendar_sticker_days", ["w-없음", YM], NONE);
        await sameAnswer(b, "calendar_sticker_days", [{ a: 1 }, YM], NONE);
        await sameAnswer(b, "calendar_sticker_days", [CAL, "2026-13"], { ok: false, error: "invalid", fields: ["ym"] });
      }
      // 쓴 사람 · 주인은 자기가 읽을 수 있는 스티커라 그 날짜도 와요
      const o = await as("owner");
      expect(text(await sameAnswer(o, "calendar_sticker_days", [CAL, YM]))).toContain("t-stk-priv");
    } finally {
      await put({ stk: "with" });
      await sql`delete from app.calendar_stickers where sticker = 'u:t-stk-priv'`;
      await sql`delete from app.stickers where id = 't-stk-priv'`;
      mutate((db) => {
        db.calendar_stickers = db.calendar_stickers.filter((x) => x.sticker !== "u:t-stk-priv");
        db.stickers = db.stickers.filter((x) => x.id !== "t-stk-priv");
      });
    }
  },
  "H8-b": async () => {
    await deniedAll(CONTROL);
    // 주인 쪽이 스위치를 바꾸면 관리 기록 한 줄(보낸 스위치만)
    const n0 = Number((await sql`select count(*)::int as n from app.audit_log`)[0]!.n);
    const co = await as("co", "only:theme");
    await sameAnswer(co, "guest_show_set", [{ dday: true }], { ok: true, data: { guest_dday: true, guest_calendar: false } });
    const rows = await sql`select action, actor_id, meta from app.audit_log order by id desc limit 1`;
    expect(Number((await sql`select count(*)::int as n from app.audit_log`)[0]!.n)).toBe(n0 + 1);
    expect(rows[0]).toEqual({ action: "guest.show", actor_id: PERSON_ID.co, meta: { dday: true } });
    expect(getDb().audit_log.at(-1)).toMatchObject({ action: "guest.show", meta: { dday: true } });
    // 아무 스위치도 안 보내면 기록 0
    await sameAnswer(co, "guest_show_set", [{}], { ok: true, data: { guest_dday: true, guest_calendar: false } });
    expect(Number((await sql`select count(*)::int as n from app.audit_log`)[0]!.n)).toBe(n0 + 1);
  },
  "I1-wcfg": one("widget_cfg"),
  "I1-ddnew": one("dday_create"),
  "I1-ddedit": one("dday_update"),
  "I1-dddel": one("dday_delete"),
  "I1-evnew": one("calendar_event_create"),
  "I1-evedit": one("calendar_event_update"),
  "I1-evdel": one("calendar_event_delete"),
  "I1-calcolor": one("calendar_color_set"),
  "I1-calstk": one("calendar_sticker_set"),
  "I1-callook": one("calendar_sticker_look"),
  "I1-calmemo": one("calendar_memo_set"),
  H10: async () => {
    const photo = { file: "f-w-dday-1" };
    expect((await sql`select state from app.files where id = 'f-w-dday-1'`)[0]?.state).toBe("dday");
    for (const w of OUTSIDE) {
      const b = await as(w);
      await sameAnswer(b, "file_url", [photo], NOTFOUND);
      await sameAnswer(b, "file_original", [photo], NOTFOUND);
    }
    await flags(false, true);
    for (const w of OUTSIDE) {
      const b = await as(w);
      const [s] = await both(b, "file_url", photo);
      expect(s.ok, `${w} 켜면 열려요`).toBe(true);
      const dw = kindOf(await widgetsOf(b, "t-paper"), "dday");
      expect(text(dw?.view)).toContain("f-w-dday-1");
    }
    // 디데이 사진은 비공개 통(공개 통에 0) — 주소는 잠깐 쓰는 서명 주소
    expect(allKeys({ id: "f-w-dday-1", state: "dday", type: "image/png", variants: ["orig"] }).every((k) => k.bucket === "priv")).toBe(true);
  },
  S14: async () => PROBES.H10!(),
  H12: async () => {
    const ids = Object.values(PERSON_ID).filter((x): x is string => !!x);
    await flags(true, false);
    for (const w of ["guest", "member1", "co", "owner"] as const) {
      const b = await as(w);
      const got = await calendarOf(b);
      for (const e of [...got.list.events, ...got.month.events] as Record<string, unknown>[]) expect(Object.keys(e).sort()).toEqual(["alarm", "color", "end", "id", "name", "start"]);
      for (const id of ids) expect(text(got), `${w} 사람 번호 ${id}`).not.toContain(`"${id}"`);
    }
    const o = await as("owner");
    const made = await sameAnswer(o, "calendar_event_create", [{ start: `${YM}-11`, name: "만든 사람 시험" }], undefined, NEW_ROW);
    expect(Object.keys(made.data as object).sort()).toEqual(["alarm", "color", "end", "id", "name", "start"]);
    const up = (await o.call("calendar_event_update", "e-3", { name: "고침" })).body;
    expect(Object.keys(up.data as object).sort()).toEqual(["alarm", "color", "end", "id", "name", "start"]);
    expect((await sql`select made_by from app.calendar_events where id = ${(made.data as { id: string }).id}`)[0]?.made_by, "DB에는 남아요(B13 '나만' 알림)").toBe(PERSON_ID.owner);
  },
  "G3-widget": async () => {
    // 종이 테마 배너: 앨범에서 고른 사진 둘(멤버 1의 전체 공개 앨범 글 · 멤버 1의 비공개 앨범 글 — 사진첩은 멤버부터)
    const slides = (who: Person, data: WidgetsResult) => (kindOf(data, "banner")?.view?.slides ?? []).map((s) => ("album_post" in s.img ? s.img.album_post : s.img.file));
    for (const w of [...GUESTY, "member2"] as const) {
      const got = slides(w, await widgetsOf(await as(w), "t-paper", [], w));
      const d = getDb();
      const v = currentViewer(d);
      for (const id of got) if (id.startsWith("p-")) expect(readablePost(d, v, id), `${w} 읽을 수 있는 앨범 글만 (${id})`).not.toBeNull();
      expect(got, `${w} 비공개 앨범 글 0`).not.toContain("p-사진-private");
    }
    const owner = slides("owner", await widgetsOf(await as("owner"), "t-paper"));
    expect(owner).toContain("p-사진-private");
    // 그 앨범 글을 휴지통으로 보낸 다음 요청부터 그 칸만 빠져요(주인도)
    await sql`update app.posts set deleted_at = now() where id = 'p-사진-private'`;
    mutate((db) => {
      db.posts.find((p) => p.id === "p-사진-private")!.deleted_at = new Date().toISOString();
    });
    const after = slides("owner", await widgetsOf(await as("owner"), "t-paper"));
    expect(after).not.toContain("p-사진-private");
    expect(after.length).toBe(owner.length - 1);
  },
  "G4-widget": async () => {
    // 종이 테마에 넣어 둔 미니갤러리를 "사진첩 통째로"로(주인) · 사진첩을 누구나 보게
    const o = await as("owner");
    const gal = { src: "album", board: "b-album", tag: "", ord: "new", num: 12, mine: [], cap_mode: "split", cap_icon: "person", tap: "big", tx: {} };
    await sameAnswer(o, "widget_cfg", ["w-paper-8", gal], { ok: true, data: { id: "w-paper-8" } });
    await sameAnswer(o, "widget_layout_save", ["t-paper", [{ id: "w-paper-8", out: true, x: 10, y: 10, w: 300, z: 8, on_mobile: true, mobile_ord: 8 }]]);
    const photosOf = async (w: Person) => (kindOf(await widgetsOf(await as(w), "t-paper", [], w), "gallery")?.view?.photos ?? []).map((p) => (p.post ? p.post.id : ""));
    // 사진첩이 멤버부터인 동안: 손님 쪽 0장
    for (const w of OUTSIDE) expect(await photosOf(w), `${w} 게시판을 못 봄`).toEqual([]);
    const all = await photosOf("member1");
    expect(all.length).toBeGreaterThan(0);
    await sql`update app.boards set view = 'all' where id = 'b-album'`;
    mutate((db) => {
      db.boards.find((b) => b.id === "b-album")!.view = "all";
    });
    for (const w of OUTSIDE) {
      const got = await photosOf(w);
      const d = getDb();
      for (const id of got) expect(d.posts.find((p) => p.id === id)?.vis, `${w} 전체 공개만 (${id})`).toBe("all");
      expect(got.length).toBeGreaterThan(0);
    }
  },
  G6: async () => {
    // 할 일 게시판을 멤버부터로 — 손님 쪽에게 투두 위젯의 항목 · 수 · 이름 0
    await sql`update app.boards set view = 'member' where id = 'b-todo'`;
    mutate((db) => {
      db.boards.find((b) => b.id === "b-todo")!.view = "member";
    });
    const leaks = words("todo");
    for (const w of OUTSIDE) {
      const tw = kindOf(await widgetsOf(await as(w), "t-paper", leaks, w), "todo");
      expect(tw, `${w} 투두 위젯은 와요(틀)`).toBeTruthy();
      expect(tw!.view?.todo, `${w} 안은 null`).toBeNull();
    }
    const m = kindOf(await widgetsOf(await as("member1"), "t-paper"), "todo")!.view!.todo!;
    expect(m.board.id).toBe("b-todo");
    expect(m.open + m.done).toBeGreaterThan(0);
  },
  Z32: async () => {
    const banner = (await (await as("owner")).call("list_widgets", "t-paper")).body.data as WidgetsResult;
    const cfg = kindOf(banner, "banner")!.cfg as { slides: Record<string, unknown>[] };
    const slide = (img: unknown) => ({ img, cap: "", link: "", fit: "cover", zoom: 100, x: 50, y: 50 });
    const withSlide = (img: unknown) => ({ ...cfg, slides: [...cfg.slides, slide(img)] });
    const postFile = (await sql`select id from app.files where state = 'post' and type like 'image/%' limit 1`)[0]!.id as string;
    for (const w of ["owner", "co"] as const) {
      const others = await looseFile("u-mem1");
      const video = await looseFile(PERSON_ID[w]!, "video/mp4");
      const b = await as(w);
      await sameAnswer(b, "widget_cfg", ["w-paper-1", withSlide({ file: others })], bad("image"));
      await sameAnswer(b, "widget_cfg", ["w-paper-1", withSlide({ file: postFile })], bad("image"));
      await sameAnswer(b, "widget_cfg", ["w-paper-1", withSlide({ file: video })], bad("image"));
      await sameAnswer(b, "widget_cfg", ["w-paper-1", withSlide({ file: "f-nope" })], bad("image"));
    }
    // 공동 작성자는 남(멤버 1)의 비공개 앨범 글을 못 읽어요 — 새로 넣으면 거절(이미 들어 있던 것은 그대로 둘 수 있어요)
    const co = await as("co");
    await sameAnswer(co, "widget_cfg", ["w-paper-1", { ...cfg, slides: [slide({ album_post: "p-사진-owner-private" })] }], bad("image"));
    await sameAnswer(co, "widget_cfg", ["w-paper-1", cfg], { ok: true, data: { id: "w-paper-1" } });
    // 못 보는 게시판을 고른 갤러리 · 다른 종류 게시판 — 값이 틀림
    await sql`update app.boards set view = 'co' where id = 'b-album'`;
    mutate((db) => {
      db.boards.find((x) => x.id === "b-album")!.view = "co";
    });
    const gal = { src: "album", board: "b-album", tag: "", ord: "new", num: 12, mine: [], cap_mode: "split", cap_icon: "person", tap: "big", tx: {} };
    await sameAnswer(await as("co", "only:theme"), "widget_cfg", ["w-paper-8", gal], { ok: true, data: { id: "w-paper-8" } });
    await sameAnswer(await as("owner"), "widget_cfg", ["w-paper-8", { ...gal, board: "b-diary" }], bad("board"));
    expect((await sql`select state from app.files where state = 'temp' and owner_id = 'u-mem1'`).length, "거절된 그림은 그대로").toBeGreaterThan(0);

    // 됨: 내 떠도는 그림 → 배너(꾸밈 그림 · 공개 통) / D-day 사진(비공개 통) — 붙은 위젯을 적어요
    const o = await as("owner");
    const pic = await looseFile("u-owner");
    await sameAnswer(o, "widget_cfg", ["w-paper-1", withSlide({ file: pic })], { ok: true, data: { id: "w-paper-1" } });
    expect((await sql`select state, widget_id from app.files where id = ${pic}`)[0]).toEqual({ state: "decor", widget_id: "w-paper-1" });
    expect(store.objects.has(`pub/d/${pic}/orig.png`), "공개 통으로 옮김").toBe(true);
    expect(store.objects.has(`priv/f/${pic}/orig.png`), "비공개 통의 것은 지움").toBe(false);
    const dpic = await looseFile("u-owner");
    const dcfg = { show: null, photo: { "d-3": { on: true, img: { file: dpic }, fit: "cover", zoom: 100, x: 50, y: 50, rule: true } }, from1: true, fmt: "dplus", ann: "both", tx: {} };
    await sameAnswer(o, "widget_cfg", ["w-paper-4", dcfg], { ok: true, data: { id: "w-paper-4" } });
    expect((await sql`select state, widget_id from app.files where id = ${dpic}`)[0]).toEqual({ state: "dday", widget_id: "w-paper-4" });
    expect(store.objects.has(`priv/f/${dpic}/orig.png`), "디데이 사진은 비공개 통에 그대로").toBe(true);
    expect([...store.objects.keys()].some((k) => k.startsWith("pub/") && k.includes(dpic))).toBe(false);
    // 이미 위젯에 붙은 같은 갈래의 그림은 다른 위젯에도(복제 · 가져온 위젯처럼) · 다른 갈래(디데이 사진을 배너에)는 거절
    await sameAnswer(o, "widget_cfg", ["w-night-2", { show: null, photo: { "d-3": { ...dcfg.photo["d-3"] } }, from1: true, fmt: "dplus", ann: "both", tx: {} }], { ok: true, data: { id: "w-night-2" } });
    await sameAnswer(o, "widget_cfg", ["w-paper-1", withSlide({ file: dpic })], bad("image"));

    // 영구 삭제: 다른 위젯이 쓰는 그림은 그 위젯으로 옮겨 적고 남겨요 · 아무도 안 쓰면 지워요(서버 · 가짜 같은 함수)
    const copy = (await o.call("widget_copy", "w-paper-1", "t-paper")).body.data as WidgetItem;
    await o.call("widget_trash", "w-paper-1");
    await o.call("trash_purge", ["w-paper-1"]);
    expect((await sql`select widget_id from app.files where id = ${pic}`)[0]?.widget_id, "복제한 위젯이 써서 남아요").toBe(copy.id);
    await o.call("widget_trash", copy.id);
    await o.call("trash_purge", [copy.id]);
    expect(await sql`select 1 from app.files where id = ${pic}`, "아무도 안 쓰면 지워요").toHaveLength(0);
    expect(await sql`select 1 from app.files where id = 'f-w-banner-1'`, "처음 모습의 배너 그림도").toHaveLength(0);
    // 가짜 문도 같은 일(같은 함수 widgetFilesAfterPurge)
    fakeAs("owner");
    await fake("widget_trash", "w-paper-4");
    await fake("trash_purge", ["w-paper-4"]);
    expect(getDb().files.find((f) => f.id === dpic)?.widget_id, "가짜 문: 밤 테마 D-day가 써서 남아요").toBe("w-night-2");
    expect(getDb().files.some((f) => f.id === "f-w-dday-1"), "가짜 문: 아무도 안 쓰는 디데이 사진은 지움").toBe(false);
  },
};

describe("정답지 — B11 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B11" && !l.via.includes("inner"));
  it("B11에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B11) — 서버 문과 가짜 문이 같은 답", () => {
  it("위젯 목록의 안 내용(view): 사람마다 · 테마마다 · 스위치마다 같아요", async () => {
    for (const [cal, dd] of [
      [false, false],
      [true, true],
    ] as const) {
      await flags(cal, dd);
      for (const w of ["guest", "pending", "world_only", "member1", "member2", "co", "owner", "left"] as const)
        for (const t of ["t-paper", "t-night", "t-spring"]) await widgetsOf(await as(w), t, [], w);
    }
  });

  it("일정: 넣기 · 고치기 · 지우기 · 틀린 값은 같은 칸 · 끝나는 날이 앞이면 하루만", async () => {
    const o = await as("owner");
    const [s, f] = await both(o, "calendar_event_create", { start: `${YM}-15`, end: `${YM}-17`, name: "  모임\n준비 ", color: 2, alarm: "me" });
    expect(norm(s, NEW_ROW)).toEqual(norm(f, NEW_ROW));
    expect((s.data as { name: string }).name).toBe("모임 준비");
    const sid = (s.data as { id: string }).id;
    const fid = (f.data as { id: string }).id;
    const up = async (patch: unknown) => {
      const a = (await o.call("calendar_event_update", sid, patch)).body;
      const b = await fake("calendar_event_update", fid, patch);
      expect(norm(a, NEW_ROW), text(patch)).toEqual(norm(b, NEW_ROW));
      return a;
    };
    await up({ start: `${YM}-20` }); // 끝나는 날(17일)보다 뒤로 → 하루만
    await up({ end: `${YM}-25`, name: "", color: 3, alarm: "all" }); // 빈 이름 → "새 일정"
    for (const patch of [{ start: "2026-02-30" }, { end: "어제" }, { name: "가".repeat(CAL_LIMITS.name + 1) }, { color: 9 }, { color: 1.5 }, { alarm: "loud" }, null]) await up(patch);
    for (const input of [{}, { start: `${YM}-01`, color: -1 }, { start: `${YM}-01`, alarm: "x" }, { start: `${YM}-01`, name: 5 }, "글자"]) await sameAnswer(o, "calendar_event_create", [input], undefined, NEW_ROW);
    await sameAnswer(o, "calendar_event_update", ["e-없음", { name: "x" }], NOTFOUND);
    const del1 = (await o.call("calendar_event_delete", sid)).body;
    expect(del1).toEqual(await fake("calendar_event_delete", fid));
    await sameAnswer(o, "calendar_event_delete", [sid], NOTFOUND);
    // 한 달 받기는 지운 뒤에도 같아요
    await calendarOf(o);
    await sameAnswer(o, "calendar_month", ["2026-13"], bad("ym"));
  });

  it("일정 색 · 날짜 스티커 · 크기와 자리 · 이달 메모: 같은 답 · 같은 날 스티커를 바꾸면 맞춘 크기는 그대로", async () => {
    const co = await as("co", "only:theme");
    await sameAnswer(co, "calendar_color_set", [1, { color: "#ABCDEF", name: " 마감\t일 " }], { ok: true, data: { i: 1, color: "#abcdef", name: "마감 일" } });
    for (const [i, patch, field] of [[4, {}, "i"], [0, { color: "red" }, "color"], [0, { name: "가".repeat(CAL_LIMITS.colorName + 1) }, "name"], [0, null, "patch"]] as const)
      await sameAnswer(co, "calendar_color_set", [i, patch], bad(field));
    const day = `${YM}-05`;
    await sameAnswer(co, "calendar_sticker_look", [day, { size: 160, x: 10, y: 90 }], { ok: true, data: { date: day, size: 160, x: 10, y: 90 } });
    await sameAnswer(co, "calendar_sticker_set", [day, "spark"], { ok: true, data: { date: day, sticker: "spark" } });
    expect(((await sameAnswer(co, "calendar_month", [YM])).data as CalendarMonth).stickers.find((s) => s.date === day)).toEqual({ date: day, sticker: "spark", size: 160, x: 10, y: 90 });
    await sameAnswer(co, "calendar_sticker_set", [day, null], { ok: true, data: { date: day, sticker: null } });
    await sameAnswer(co, "calendar_sticker_look", [day, { size: 100, x: 50, y: 50 }], NOTFOUND);
    for (const [date, s, field] of [[day, "unicorn", "sticker"], ["2026-02-31", "star", "date"], [day, "u:s-없음", "sticker"]] as const) await sameAnswer(co, "calendar_sticker_set", [date, s], bad(field));
    for (const look of [{ size: 10, x: 1, y: 1 }, { size: 100, x: 101, y: 1 }, { size: 100, x: 1, y: 1, z: 1 }, [1]]) await sameAnswer(co, "calendar_sticker_look", [`${YM}-03`, look], bad("look"));
    await sameAnswer(co, "calendar_memo_set", [YM, "줄 하나\r\n줄 둘"], { ok: true, data: { ym: YM, memo: "줄 하나\n줄 둘" } });
    expect(((await sameAnswer(co, "calendar_month", [YM])).data as CalendarMonth).memo).toBe("줄 하나\n줄 둘");
    await sameAnswer(co, "calendar_memo_set", [YM, "   "], { ok: true, data: { ym: YM, memo: "   " } });
    expect(await sql`select 1 from app.calendar_memos where month = ${YM}`, "비우면 그 달의 줄을 지워요").toHaveLength(0);
    await sameAnswer(co, "calendar_memo_set", [YM, "가".repeat(CAL_LIMITS.memo + 1)], bad("memo"));
    await sameAnswer(co, "calendar_memo_set", ["2026-1", "x"], bad("ym"));
  });

  it("디데이: 만들기(위젯의 보일 디데이 끝에) · 고치기 · 지우기(모든 D-day 위젯에서 빠짐) · 손님에게 보이기", async () => {
    const o = await as("owner");
    // 보일 디데이를 고른 D-day 위젯(밤 테마) — 새 디데이가 끝에 붙어요
    await sameAnswer(o, "widget_cfg", ["w-night-2", { show: ["d-1", "d-2"], photo: {}, from1: true, fmt: "nth", ann: "year", tx: {} }]);
    const [s, f] = await both(o, "dday_create", { name: "새 날", since: "2026-01-02", line: "한 줄" }, "w-night-2");
    expect(norm(s, NEW_ROW)).toEqual(norm(f, NEW_ROW));
    const sid = (s.data as { id: string }).id;
    const fid = (f.data as { id: string }).id;
    const showOf = async () => (await sql`select cfg -> 'show' as s from app.widgets where id = 'w-night-2'`)[0]!.s as string[];
    expect(await showOf()).toEqual(["d-1", "d-2", sid]);
    expect((getDb().widgets.find((w) => w.id === "w-night-2")!.cfg as { show: string[] }).show).toEqual(["d-1", "d-2", fid]);
    // 이름 · 날짜를 안 주면 "새 디데이" · 오늘 / 브라우저가 빈 칸을 보내면(null) 안 준 것과 같음
    const [s2, f2] = await both(o, "dday_create", null, null);
    expect(norm(s2, NEW_ROW)).toEqual(norm(f2, NEW_ROW));
    expect((s2.data as { name: string; since: string }).since).toBe(todayKey());
    await sameAnswer(o, "dday_create", [{}, "w-없음"], NOTFOUND);
    for (const input of [{ name: "" }, { since: "2026-02-30" }, { line: "가".repeat(WIDGET_CFG_LIMITS.ddayLine + 1) }]) await sameAnswer(o, "dday_create", [input], undefined, NEW_ROW);
    const up = async (patch: unknown) => {
      const a = (await o.call("dday_update", sid, patch)).body;
      expect(norm(a, NEW_ROW), text(patch)).toEqual(norm(await fake("dday_update", fid, patch), NEW_ROW));
    };
    await up({ name: " 고친 날 ", line: null });
    await up({ since: "2025-12-25" });
    for (const patch of [{ name: "" }, { since: 3 }, null]) await up(patch);
    // 지우기 — 보일 디데이에서 빠져요 · 사진 칸도(종이 D-day의 d-1 사진)
    const a = (await o.call("dday_delete", "d-1")).body;
    expect(a).toEqual(await fake("dday_delete", "d-1"));
    expect(await showOf()).toEqual(["d-2", sid]);
    expect(((await sql`select cfg -> 'photo' as p from app.widgets where id = 'w-paper-4'`)[0]!.p as Record<string, unknown>)["d-1"]).toBeUndefined();
    await widgetsOf(o, "t-paper", [], "owner", NEW_ROW); // 새 디데이의 번호는 두 문이 달라요
    await sameAnswer(o, "dday_delete", ["d-1"], NOTFOUND);
    // 스위치
    for (const input of [{ dday: "yes" }, { calendar: 1 }, null]) await sameAnswer(o, "guest_show_set", [input]);
    await sameAnswer(o, "guest_show_set", [{ calendar: true }], { ok: true, data: { guest_dday: false, guest_calendar: true } });
  });

  it("디데이는 WIDGET_CFG_LIMITS.ddays개까지 — 둘이 동시에 마지막 자리를 더해도 하나만", async () => {
    const n = Number((await sql`select count(*)::int as n from app.ddays`)[0]!.n);
    for (let i = n; i < WIDGET_CFG_LIMITS.ddays - 1; i++) await sql`insert into app.ddays (id, name, since, ord) values (${`d-fill-${i}`}, ${`채움 ${i}`}, '2026-01-01', ${100 + i})`;
    const [a, b] = [await as("owner"), await as("co", "only:theme")];
    const got = await Promise.all([a.call("dday_create", { name: "하나" }), b.call("dday_create", { name: "둘" })]);
    const oks = got.filter((g) => g.body.ok).length;
    expect(oks).toBe(1);
    expect(got.map((g) => g.body).find((x) => !x.ok)).toEqual({ ok: false, error: "blocked", reason: "dday_full" });
    expect(Number((await sql`select count(*)::int as n from app.ddays`)[0]!.n)).toBe(WIDGET_CFG_LIMITS.ddays);
  });

  it("휴지통의 D-day 위젯도 디데이를 지우면 그 칸이 빠져요(되살려도 남은 번호 없음)", async () => {
    const o = await as("owner");
    await o.call("widget_trash", "w-paper-4");
    await o.call("dday_delete", "d-1");
    expect(((await sql`select cfg -> 'photo' as p from app.widgets where id = 'w-paper-4'`)[0]!.p as Record<string, unknown>)["d-1"]).toBeUndefined();
  });
});

describe("예산(24 문서 5-1) — B11의 화면 · 버튼", () => {
  it("홈 첫 화면(위젯 안 내용까지) · 캘린더 한 달 넘기기 · 일정 넣기 · 디데이 고치기", async () => {
    const m = doorMeter();
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    await flags(true, true);
    for (const who of ["guest", "member1"] as const) {
      const b = await as(who);
      metering = m;
      m.reset();
      await b.call("get_viewer");
      await b.call("get_home");
      await b.call("list_themes");
      await b.call("list_boards");
      await b.call("list_widgets", "t-paper");
      await b.call("calendar_month", YM);
      take(`홈 첫 화면(${who} · 캘린더 한 달 포함)`);
      await b.call("list_widgets", "t-paper");
      take(`위젯 목록만(${who})`);
      metering = null;
    }
    const o = await as("owner");
    metering = m;
    m.reset();
    await o.call("calendar_month", "2027-01");
    take("캘린더 다음 달");
    await o.call("calendar_event_create", { start: `${YM}-21`, name: "예산" });
    take("일정 넣기");
    await o.call("dday_update", "d-2", { line: "고침" });
    take("디데이 고치기");
    await o.call("widget_cfg", "w-paper-5", {});
    take("위젯 안 설정 저장");
    metering = null;
    console.log(`[예산 B11] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(1)}KB`).join(" / ")}`);
    // 홈 첫 화면은 캘린더 한 달까지 호출 6번(위젯 목록 + 캘린더 — 캘린더 위젯이 있는 테마만) · DB에서 받는 양은 예산 안
    expect(used[0]![1].dbBytes).toBeLessThan(BUDGET.home.dbBytes);
    expect(used[2]![1].dbBytes).toBeLessThan(BUDGET.home.dbBytes);
    for (const [n, u] of used.slice(4)) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });

  it("실험 13 덧 — 위젯 안 내용을 만드는 길의 빠르기(손님 · 종이 테마)", async () => {
    await flags(true, true);
    const g = await as("guest");
    const ms: number[] = [];
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      await g.call("list_widgets", "t-paper");
      ms.push(performance.now() - t0);
    }
    ms.sort((a, b) => a - b);
    console.log(`[실험 13 덧 · B11] 손님 위젯 목록(view까지): 가운데 ${ms[15]!.toFixed(1)}ms · 90% ${ms[27]!.toFixed(1)}ms`);
    expect(ms[15]!).toBeLessThan(100);
  });
});

// 표식 이름이 정답지 줄과 같은지(정답지의 "CANARY-…" 별명이 이 파일에서 진짜 낱말로 바뀌는 것)
describe("표식 별명", () => {
  it("정답지의 B11 줄이 쓰는 별명은 cal · dday · todo뿐이고, 시험 자료에 진짜 낱말이 있어요", () => {
    const alias = new Set(SHEET.filter((l) => l.since === "B11").flatMap((l) => l.leak ?? []));
    expect([...alias].sort()).toEqual(["CANARY-cal", "CANARY-dday", "CANARY-todo"]);
    expect(words("cal").length).toBeGreaterThan(1);
    expect(words("dday").length).toBeGreaterThan(0);
    expect(CANARY_B1.pointer).toMatch(/^CANARY-/);
  });
});
