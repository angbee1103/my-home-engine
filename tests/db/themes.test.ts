import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { COLOR_SETS, LAYOUT_HISTORY, THEME_WIDGETS_MAX, THEMES_MAX } from "@/lib/config/limits";
import { FAKE_SETUP_SECRET } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { THEME_0 } from "@/lib/data/themeInput";
import type { ThemeRow, WidgetRow, WidgetsResult } from "@/lib/data/types";
import { MANIFEST_PATH, _setManifestMarkForTests } from "@/lib/server/appManifest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { allKeys } from "@/lib/server/files/keys";
import { toColorSet, toLayout, toWidget } from "@/lib/server/themeRows";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { CANARY_B1 } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B10(테마 · 홈 정보 · 위젯 틀과 서랍 · 컬러 세트 · 폴더 아이콘)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호 · 만든 때는 두 문이
 *   다르게 지어서 그 칸을 빼고 견줘요. 위젯 안 내용(`view`)은 서버가 B11부터 붙여서 이번에는 빼고 견줘요.
 * - 시험 자료의 표식(seedDb extras — 넣어 둔 위젯 · 지난 배치 · 컬러 세트 · GUEST_CFG 표에 없는 칸 · 가리키는 칸)은 가짜 자료에도 같은 줄로 넣어요.
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 inner 줄은 inner.test.ts). B10에서 켠 줄이 여기 없으면 떨어져요.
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
const COLORS = { line: "#101010", bar: "#202020", bg: "#303030", tx: "#f0f0f0", ac: "#a05030" };

/** 견줄 때 빼는 칸 — 서버가 아직 안 붙이는 것(view — B11) · 판(stamp — 서버만) · 만든 때(가짜 자료는 처음 모습을 만들 때마다 그때 시각) */
const SKIP = new Set(["view", "stamp", "created_at"]);
function norm(x: unknown, drop: ReadonlySet<string> = SKIP): unknown {
  if (Array.isArray(x)) return x.map((v) => norm(v, drop));
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== null && v !== undefined && !drop.has(k)).map(([k, v]) => [k, norm(v, drop)]));
  return x;
}
const NEW_ROW = new Set([...SKIP, "id", "created_at", "theme_id"]);
const text = (x: unknown) => JSON.stringify(x);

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
  if (want !== undefined) expect(norm(s, drop), name).toEqual(want);
  return s;
}

/* ── 처음 모습 ─────────────────────────────────────────────── */

const CONTENT = ["themes", "widgets", "layout_history", "color_sets", "stickers", "placed_stickers", "calendar_stickers", "files", "boards"] as const;
type ContentSnap = Record<(typeof CONTENT)[number], unknown[]> & { home: unknown };
async function snapshotContent(): Promise<ContentSnap> {
  const out = {} as ContentSnap;
  for (const t of CONTENT) out[t] = ((await sql`select coalesce(jsonb_agg(tbl), '[]'::jsonb) as j from ${sql(`app.${t}`)} tbl`)[0]!.j as unknown[]) ?? [];
  out.home = (await sql`select to_jsonb(tbl) as j from app.home_public tbl`)[0]!.j;
  return out;
}
async function restoreContent(s: ContentSnap) {
  await sql.begin(async (tx) => {
    // 위젯 · 지난 배치 · 스티커 보관함 · 붙인 스티커(B12 · 0012)는 테마를 지우면 같이 지워져요(on delete cascade) — 테마부터 다시 넣어요
    await tx`delete from app.color_sets`;
    await tx`delete from app.placed_stickers`;
    await tx`delete from app.stickers`;
    await tx`delete from app.calendar_stickers`;
    await tx`delete from app.layout_history`;
    await tx`delete from app.widgets`;
    await tx`delete from app.themes`;
    for (const t of ["themes", "widgets", "layout_history", "color_sets", "stickers", "placed_stickers", "calendar_stickers"] as const)
      if (s[t].length) await tx`insert into ${tx(`app.${t}`)} select * from jsonb_populate_recordset(null::${tx(`app.${t}`)}, ${tx.json(s[t] as never)})`;
    await tx`delete from app.files where id <> all(${(s.files as { id: string }[]).map((f) => f.id)})`;
    // 테마 지우기가 지운 스티커 그림(0012 — 그 테마의 보관함)은 다시 넣어요
    await tx`
      insert into app.files select * from jsonb_populate_recordset(null::app.files, ${tx.json(s.files as never)})
      on conflict (id) do update set state = excluded.state, board_id = excluded.board_id, post_id = excluded.post_id, widget_id = excluded.widget_id, sticker_id = excluded.sticker_id`;
    await tx`update app.boards b set icon = x.icon, look = x.look from jsonb_populate_recordset(null::app.boards, ${tx.json(s.boards as never)}) x where b.id = x.id`;
    await tx`update app.home_public h set name = x.name, name_en = x.name_en, intro = x.intro, motion_off = x.motion_off, main_theme = x.main_theme,
      logo = x.logo, tab_icon = x.tab_icon, app_name = x.app_name, app_icon = x.app_icon, guest_dday = x.guest_dday
      from jsonb_populate_record(null::app.home_public, ${tx.json(s.home as never)}) x`;
  });
}

/** 시험 자료의 표식 줄(seedDb extras · DB에만 있는 것)을 가짜 자료에도 같은 값으로(두 문이 같은 처음 모습) */
async function syncExtras() {
  const ws = ((await sql`select * from app.widgets where id like 't-%'`) as unknown as Record<string, unknown>[]).map(toWidget);
  const lh = ((await sql`select * from app.layout_history`) as unknown as Record<string, unknown>[]).map(toLayout);
  const cs = ((await sql`select * from app.color_sets where id like 't-%'`) as unknown as Record<string, unknown>[]).map(toColorSet);
  mutate((db) => {
    db.widgets.push(...ws);
    db.layout_history = lh;
    db.color_sets.push(...cs);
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

/** 바뀌면 안 되는 것의 모습(테마 · 위젯 · 지난 배치 · 컬러 세트 · 대표 테마 · 아이콘) */
async function decorNow() {
  return {
    themes: await sql`select id, name, colors, font, main from (select t.*, h.main_theme as main from app.themes t, app.home_public h) x order by id`,
    widgets: await sql`select id, name, out, x, z, colors, deleted_at from app.widgets order by id`,
    history: await sql`select id from app.layout_history order by id`,
    sets: await sql`select id, name, colors from app.color_sets order by id`,
    icons: await sql`select id, icon from app.boards order by id`,
    home: await sql`select name, logo, motion_off from app.home_public`,
  };
}

/** 주인 쪽이 아닌 사람이 부르면 거절되는 쓰기 문들(H8-a) */
const CONTROL: [string, unknown[]][] = [
  ["theme_set_main", ["t-night"]],
  ["theme_update", ["t-paper", { name: "바꿔 봄" }]],
  ["theme_copy", ["t-paper"]],
  ["theme_delete", ["t-spring"]],
  ["widget_create", ["t-paper", { kind: "notice" }]],
  ["widget_copy", ["w-paper-1", "t-paper"]],
  ["widget_update", ["w-paper-1", { name: "바꿔 봄" }]],
  ["widget_colors_all", ["t-paper", COLORS]],
  ["widget_layout_save", ["t-paper", [{ id: "w-paper-1", out: false, x: 1, y: 1, w: 280, z: 1, on_mobile: true, mobile_ord: 1 }]]],
  ["widget_trash", ["w-paper-1"]],
  ["color_set_save", [{ name: "새 세트", colors: COLORS }]],
  ["color_set_delete", ["cs-seed-1"]],
];
const H8_WHO = [...GUESTY, "member1", "co", "left"] as const;

async function deniedAll(doors: [string, unknown[]][], who: readonly Person[] = H8_WHO, spec: Spec = "except:theme") {
  const before = await decorNow();
  for (const w of who) {
    const b = await as(w, spec);
    for (const [door, args] of doors) await sameAnswer(b, door, args, DENY);
  }
  expect(await decorNow(), "아무것도 안 바뀜").toEqual(before);
}
const one = (door: string) => async () => deniedAll(CONTROL.filter(([d]) => d === door));

/** 주인 쪽이 아닌 사람이 받는 종이 테마의 위젯 목록(두 문이 같은 답 · 표식 0) */
async function guestWidgets(who: Person, leaks: string[]) {
  const b = await as(who, "except:theme");
  const s = await sameAnswer(b, "list_widgets", ["t-paper"]);
  const data = s.data as WidgetsResult;
  expect(data.manage, who).toBe(false);
  expect(data.widgets.every((w) => w.out), `${who} — 꺼낸 위젯만`).toBe(true);
  for (const c of leaks) expect(text(s), `${who} 표식 ${c}`).not.toContain(c);
  return data;
}

const PROBES: Record<string, () => Promise<void>> = {
  "G10-door": async () => {
    for (const w of [...GUESTY, "member1", "co", "left"] as const) {
      const b = await as(w, "except:theme");
      await sameAnswer(b, "layout_history_list", ["t-paper"], DENY);
      await guestWidgets(w, [CANARY_B1.widget, CANARY_B1.layout, CANARY_B1.colorSet]);
    }
  },
  "G10-other": async () => {
    for (const w of [...GUESTY, "member1", "co", "left"] as const) await sameAnswer(await as(w, "except:theme"), "list_other_widgets", ["t-paper"], DENY);
  },
  "G10-sets": async () => {
    for (const w of [...GUESTY, "member1", "co", "left"] as const) {
      const s = await sameAnswer(await as(w, "except:theme"), "color_sets_list", [], DENY);
      expect(text(s)).not.toContain(CANARY_B1.colorSet);
    }
  },
  "G14-door": async () => {
    for (const w of [...GUESTY, "member1", "co"] as const) {
      const data = await guestWidgets(w, [CANARY_B1.pointer]);
      const cal = data.widgets.find((x) => x.id === "t-w-cal")!;
      expect(cal, "꺼낸 표식 캘린더는 와요").toBeTruthy();
      for (const k of ["board", "tag", "months"]) expect(k in cal.cfg, `${w} — 가리키는 칸 ${k}`).toBe(false);
    }
    // 주인 쪽은 전부(고쳐야 하니까)
    const o = (await (await as("owner")).call("list_widgets", "t-paper")).body.data as WidgetsResult;
    expect(o.manage).toBe(true);
    expect(text(o)).toContain(CANARY_B1.pointer);
    expect(o.widgets.some((x) => x.id === "t-w-stored")).toBe(true);
  },
  G16: async () => {
    // 모르는 위젯 종류(떼어 낸 종류)도 꺼내 둠 — 주인 쪽이 아니면 줄째 0
    await sql`insert into app.widgets (id, theme_id, kind, name, out, cfg) values ('t-w-gone', 't-paper', 'gone_kind', ${`떼어 낸 위젯 ${CANARY_B1.guestCfg}`}, true, '{}'::jsonb)`;
    mutate((db) => {
      db.widgets.push({ ...structuredClone(db.widgets.find((x) => x.id === "t-w-cal")!), id: "t-w-gone", kind: "gone_kind" as never, name: `떼어 낸 위젯 ${CANARY_B1.guestCfg}`, cfg: {} });
    });
    for (const w of [...GUESTY, "member1", "co"] as const) {
      const data = await guestWidgets(w, [CANARY_B1.guestCfg]);
      const cal = data.widgets.find((x) => x.id === "t-w-cal")!;
      expect(Object.keys(cal.cfg).sort(), `${w} — GUEST_CFG의 keep · clean 칸만`).toEqual(["ws"]);
      expect(data.widgets.some((x) => x.id === "t-w-gone")).toBe(false);
    }
  },
  "H8-a": async () => deniedAll(CONTROL),
  "I1-tcopy": one("theme_copy"),
  "I1-tdelete": one("theme_delete"),
  "I1-wcreate": one("widget_create"),
  "I1-wcopy": one("widget_copy"),
  "I1-wupdate": one("widget_update"),
  "I1-wcolors": one("widget_colors_all"),
  "I1-wsave": one("widget_layout_save"),
  "I1-wtrash": one("widget_trash"),
  "I1-setsave": one("color_set_save"),
  "I1-setdel": one("color_set_delete"),
  H9: async () => {
    const before = await decorNow();
    for (const w of ["guest", "member1"] as const) {
      const b = await as(w);
      await sameAnswer(b, "theme_set_main", ["t-night"], DENY);
      await sameAnswer(b, "widget_layout_save", ["t-paper", [{ id: "w-paper-1", out: false, x: 150, y: 24, w: 280, z: 1, on_mobile: true, mobile_ord: 1 }]], DENY);
      const t = (await b.call("list_themes")).body.data as { main: string };
      expect(t.main, `${w} — 대표 테마 그대로`).toBe("t-paper");
    }
    expect(await decorNow()).toEqual(before);
  },
  H11: async () => {
    const folder = { type: "folder" };
    // "게시판 설정"만 맡은(테마는 끈) 공동 작성자 → 됨 · "테마 · 꾸미기"만 맡은(게시판 설정은 끈) 공동 작성자 → 됨
    await sameAnswer(await as("co", "except:theme"), "board_icon", ["b-diary", folder], { ok: true, data: { board_id: "b-diary", icon: folder } });
    await sameAnswer(await as("co", "except:boards"), "board_icon", ["b-diary", folder], { ok: true, data: { board_id: "b-diary", icon: folder } });
    // 둘 다 끈 공동 작성자 · 멤버 · 손님 쪽 → 거절 / 못 보는 게시판 → 없음
    await sameAnswer(await as("co", "only:info"), "board_icon", ["b-diary", folder], DENY);
    for (const w of ["member1", ...GUESTY] as const) await sameAnswer(await as(w), "board_icon", ["b-diary", folder], DENY);
    await sameAnswer(await as("guest"), "board_icon", ["b-album", folder], NOTFOUND);
    // 그림: 내가 올린 떠도는 그림 → 이 게시판의 꾸밈 그림(공개 통) / 남이 올린 그림 → 거절
    const mine = await looseFile("u-co");
    const other = await looseFile("u-mem1");
    const co = await as("co", "except:theme");
    await sameAnswer(co, "board_icon", ["b-diary", { type: "image", file: other }], bad("icon"));
    await sameAnswer(co, "board_icon", ["b-diary", { type: "image", file: mine }], { ok: true, data: { board_id: "b-diary", icon: { type: "image", file: mine } } });
    expect((await sql`select state, board_id from app.files where id = ${mine}`)[0]).toEqual({ state: "decor", board_id: "b-diary" });
    expect(store.objects.has(`pub/` + `d/${mine}/orig.png`), "공개 통으로 옮김").toBe(true);
    expect(store.objects.has(`priv/` + `f/${mine}/orig.png`), "비공개 통의 것은 지움").toBe(false);
    // 다시 폴더로 바꾸면 안 쓰게 된 아이콘 그림은 지워요
    await sameAnswer(co, "board_icon", ["b-diary", folder]);
    expect(await sql`select 1 from app.files where id = ${mine}`).toHaveLength(0);
  },
  "I3-info": async () => {
    const co = await as("co", "except:info");
    const before = await sql`select name, motion_off from app.home_public`;
    await sameAnswer(co, "home_update", [{ name: "바꿔 봄" }], DENY);
    await sameAnswer(co, "home_update", [{ motion_off: true }], DENY);
    expect(await sql`select name, motion_off from app.home_public`).toEqual(before);
    expect((await co.call("theme_update", "t-paper", { name: "다른 스위치" })).body.ok, "테마는 됨").toBe(true);
  },
  "I3-theme": async () => {
    await deniedAll(
      [...CONTROL, ["layout_history_list", ["t-paper"]], ["list_other_widgets", ["t-paper"]], ["color_sets_list", []]],
      ["co"],
      "except:theme",
    );
    const co = await as("co", "except:theme");
    expect((await co.call("home_update", { motion_off: true })).body.ok, "홈 정보는 됨").toBe(true);
    expect((await co.call("board_icon", "b-diary", { type: "folder" })).body.ok, "폴더 아이콘은 '게시판 설정'으로 됨(H11)").toBe(true);
  },
  S23: async () => {
    const album = (await sql`select id from app.files where state = 'post' and type like 'image/%' limit 1`)[0]!.id as string;
    const others = await looseFile("u-mem1");
    const video = await looseFile("u-owner", "video/mp4");
    const font = await looseFile("u-owner", "font/woff2");
    for (const w of ["owner", "co"] as const) {
      const b = await as(w);
      await sameAnswer(b, "theme_update", ["t-paper", { wall_photos: [{ file: others }] }], bad("wall_photos"));
      await sameAnswer(b, "theme_update", ["t-paper", { wall_photos: [{ file: album }] }], bad("wall_photos"));
      await sameAnswer(b, "theme_update", ["t-paper", { wall_photos: [{ album_post: "p-사진-all" }] }], bad("wall_photos"));
      await sameAnswer(b, "theme_update", ["t-paper", { wall_photos: [{ file: video }] }], bad("wall_photos"));
      await sameAnswer(b, "theme_update", ["t-paper", { font: { body: { file: video } } }], bad("font.body"));
      await sameAnswer(b, "theme_update", ["t-paper", { sfx_file: { file: font } }], bad("sfx_file"));
      await sameAnswer(b, "theme_update", ["t-paper", { bgm_covers: { abcdefghijk: { file: others } } }], bad("bgm_covers"));
      await sameAnswer(b, "theme_update", ["t-paper", { fx: { mine: { file: font } } }], bad("effect_files"));
      await sameAnswer(b, "home_update", [{ logo: { mode: "image", img: { file: others } } }], bad("logo"));
      await sameAnswer(b, "home_update", [{ app_icon: { mode: "own", img: { file: album } } }], bad("app_icon"));
      await sameAnswer(b, "board_icon", ["b-diary", { type: "image", file: album }], bad("icon"));
    }
    expect((await sql`select state from app.files where id = any(${[others, video, font]})`).map((r) => r.state)).toEqual(["temp", "temp", "temp"]);
    // 내가 올린 그림은 됨 → 꾸밈 그림(공개 통) · 손님도 그 테마를 읽어요
    const mine = await looseFile("u-owner");
    const o = await as("owner");
    const got = await sameAnswer(o, "theme_update", ["t-paper", { wall: "photo", wall_photos: [{ file: mine }] }]);
    expect(got.ok).toBe(true);
    expect((await sql`select state, board_id from app.files where id = ${mine}`)[0]).toEqual({ state: "decor", board_id: null });
    expect(store.objects.has(`pub/` + `d/${mine}/orig.png`)).toBe(true);
    const logo = await looseFile("u-owner");
    await sameAnswer(o, "home_update", [{ logo: { mode: "image", img: { file: logo } } }]);
    expect((await sql`select state from app.files where id = ${logo}`)[0]!.state).toBe("decor");
  },
  Z31: async () => {
    const stamps = new Set<string>();
    for (const w of ["guest", "pending", "member1", "co", "owner"] as const) {
      const b = await as(w);
      const s = await sameAnswer(b, "list_themes", []);
      stamps.add((s.data as { stamp: string }).stamp);
    }
    expect(stamps.size, "누구나 같은 판").toBe(1);
    const [stamp] = [...stamps];
    const g = await as("guest");
    expect((await g.call("list_themes", stamp)).body).toEqual({ ok: true, data: { same: true, stamp } });
    // 테마를 고치면 · 대표를 바꾸면 판이 바뀌어요
    const o = await as("owner");
    await o.call("theme_update", "t-night", { name: "밤 산책 2" });
    const s2 = ((await g.call("list_themes", stamp)).body.data as { stamp: string; themes: ThemeRow[] });
    expect(s2.stamp).not.toBe(stamp);
    expect(s2.themes.find((t) => t.id === "t-night")!.name).toBe("밤 산책 2");
    await o.call("theme_set_main", "t-night");
    const s3 = (await g.call("list_themes", s2.stamp)).body.data as { stamp: string; main: string };
    expect(s3.main).toBe("t-night");
  },
};

describe("정답지 — B10 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B10" && !l.via.includes("inner"));
  it("B10에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

/* ── 되는 쪽 — 두 문이 같은 답 ─────────────────────────────── */

describe("되는 쪽(B10) — 서버 문과 가짜 문이 같은 답", () => {
  it("테마 목록 · 위젯 목록: 사람마다 · 테마마다 같아요(위젯 안 내용 view는 B11)", async () => {
    for (const w of ["guest", "pending", "member1", "co", "owner"] as const) {
      const b = await as(w);
      await sameAnswer(b, "list_themes", []);
      for (const t of ["t-paper", "t-night", "t-spring", "t-없는-테마"]) await sameAnswer(b, "list_widgets", [t]);
    }
    const o = await as("owner");
    await sameAnswer(o, "layout_history_list", ["t-paper"]);
    await sameAnswer(o, "list_other_widgets", ["t-paper"]);
    await sameAnswer(o, "color_sets_list", []);
  });

  it("손님에게 디데이 보이기가 꺼져 있으면 D-day 위젯은 손님 쪽에 없어요(켜면 와요)", async () => {
    for (const on of [false, true]) {
      await sql`update app.home_public set guest_dday = ${on}`;
      mutate((db) => {
        db.home_public.guest_dday = on;
      });
      for (const w of ["guest", "member1"] as const) {
        const s = await sameAnswer(await as(w), "list_widgets", ["t-paper"]);
        const has = (s.data as WidgetsResult).widgets.some((x) => x.kind === "dday");
        expect(has, `${w} · 스위치 ${on}`).toBe(w === "member1" || on);
      }
    }
  });

  it("테마 고치기: 이름 · 색 · 글꼴(구글 폰트 이름 검사 X1-78) · 브금 · 그림자 · 바탕 · 아이콘 크기 · 화면 효과 · 커서의 누르는 점 — 두 문이 같은 줄 · 틀린 값은 같은 칸", async () => {
    const o = await as("owner");
    await sameAnswer(o, "theme_update", ["t-paper", { name: "새 종이", colors: { ac: "#ABCDEF" }, font: { body: { google: "Noto Sans KR" }, title: "hand" }, bgm_url: "https://www.youtube.com/watch?v=abcdefghijk", shadow: "6", wall: "dots", icon_size: 120, fx: { p: "snow" } }]);
    await sameAnswer(o, "theme_update", ["t-paper", { font: { body: { google: "<script>" } } }], bad("font.body"));
    await sameAnswer(o, "theme_update", ["t-paper", { colors: { ac: "red" }, shadow: "9", name: "" }], bad("name", "shadow", "colors"));
    await sameAnswer(o, "theme_update", ["t-없는-테마", { name: "x" }], NOTFOUND);
    await sameAnswer(o, "theme_update", ["t-paper", "그냥 글자"], bad("patch"));
    // 내 그림 커서의 누르는 점(B10 뒤 커서 고침 — 더한 칸 mine_hot)
    await sameAnswer(o, "theme_update", ["t-paper", { cursor: { mine_hot: { n: [0.5, 0], h: [0, 0], p: [1, 0.25] } } }]);
    await sameAnswer(o, "theme_update", ["t-paper", { cursor: { mine_hot: { n: [0.5, 0], h: [0, 0] } } }], bad("cursor.mine_hot"));
    await sameAnswer(o, "list_themes", []);
  });

  it("테마 복사 · 대표 · 지우기: 위젯이 따라가고 · 대표 · 마지막은 못 지우고 · 지우면 위젯 · 지난 배치 · 테마 위젯의 사진 칸도", async () => {
    const o = await as("owner");
    const s = await sameAnswer(o, "theme_copy", ["t-night"], undefined, NEW_ROW);
    const id = (s.data as ThemeRow).id;
    const f = getDb().themes.find((t) => t.name === "밤 산책 복사")!.id;
    const sw = ((await o.call("list_widgets", id)).body.data as WidgetsResult).widgets;
    const fw = ((await fake("list_widgets", f)).data as WidgetsResult).widgets;
    expect(norm(sw, NEW_ROW)).toEqual(norm(fw, NEW_ROW));
    expect(sw.length).toBe(4);
    await sameAnswer(o, "theme_delete", ["t-paper"], { ok: false, error: "blocked", reason: "theme_main" });
    // 테마 위젯(봄 나들이)이 밤 산책에 넣어 둔 사진 칸 → 밤 산책을 지우면 그 칸도
    const pics = { "t-night": { file: "f-decor-1" } };
    await sql`update app.widgets set cfg = ${sql.json({ pics } as never)} where id = 'w-spring-1'`;
    mutate((db) => {
      db.widgets.find((w) => w.id === "w-spring-1")!.cfg = { pics: structuredClone(pics) };
    });
    await sameAnswer(o, "theme_delete", ["t-night"]);
    expect(await sql`select 1 from app.widgets where theme_id = 't-night'`).toHaveLength(0);
    expect((await sql`select cfg from app.widgets where id = 'w-spring-1'`)[0]!.cfg).toEqual({ pics: {} });
    expect(getDb().widgets.find((w) => w.id === "w-spring-1")!.cfg).toEqual({ pics: {} });
    await sameAnswer(o, "theme_set_main", ["t-spring"]);
    await sameAnswer(o, "theme_delete", ["t-paper"]);
  });

  it("테마는 THEMES_MAX개까지 — 둘이 동시에 복사해도 넘지 않아요", async () => {
    const o = await as("owner");
    const n = Number((await sql`select count(*) from app.themes`)[0]!.count);
    for (let i = n; i < THEMES_MAX - 1; i++) expect((await o.call("theme_copy", "t-paper")).body.ok).toBe(true);
    const o2 = await as("owner");
    const got = await Promise.all([o.call("theme_copy", "t-paper"), o2.call("theme_copy", "t-paper")]);
    expect(got.map((r) => r.body.ok).sort()).toEqual([false, true]);
    expect(got.find((r) => !r.body.ok)!.body).toEqual({ ok: false, error: "blocked", reason: "theme_full" });
    expect(Number((await sql`select count(*) from app.themes`)[0]!.count)).toBe(THEMES_MAX);
  });

  it("위젯은 테마 하나에 THEME_WIDGETS_MAX개까지(휴지통에 있는 것도 셈) — 둘이 동시에 만들어도 안 넘어요 · 가짜 문도 같은 답(SEC1 · 27 문서 8장 ⑥)", async () => {
    const FULL = { ok: false, error: "blocked", reason: "widget_full" };
    const count = async (t: string) => Number((await sql`select count(*) from app.widgets where theme_id = ${t}`)[0]!.count);
    const o = await as("owner");
    const fill = Array.from({ length: THEME_WIDGETS_MAX - 1 - (await count("t-paper")) }, (_, i) => i);
    await sql`
      insert into app.widgets (id, theme_id, kind, layout, name, out, z, cfg)
      select 'cap-w-' || i, 't-paper', 'notice', 'bar', '채움 ' || i, false, 100 + i, '{}'::jsonb from unnest(${fill}::int[]) as i`;
    await sql`update app.widgets set deleted_at = now() where id in ('cap-w-0', 'cap-w-1')`; // 휴지통에 둘 — 그래도 세요
    const o2 = await as("owner");
    const got = await Promise.all([o.call("widget_create", "t-paper", { kind: "notice" }), o2.call("widget_copy", "w-paper-1", "t-paper")]);
    expect(got.map((r) => r.body.ok).sort()).toEqual([false, true]);
    expect(got.find((r) => !r.body.ok)!.body).toEqual(FULL);
    expect(await count("t-paper")).toBe(THEME_WIDGETS_MAX);
    expect((await o.call("widget_create", "t-paper", { kind: "notice" })).body).toEqual(FULL);
    expect((await o.call("widget_copy", "w-paper-1", "t-paper")).body).toEqual(FULL);
    // 다른 테마는 그대로 · 다른 테마로 가져가는 복사도
    expect((await o.call("widget_create", "t-night", { kind: "notice" })).body.ok).toBe(true);
    expect((await o.call("widget_copy", "w-paper-1", "t-night")).body.ok).toBe(true);
    // 휴지통의 것을 영구 삭제하면 자리가 나요
    await sql`delete from app.widgets where id = 'cap-w-0'`;
    expect((await o.call("widget_create", "t-paper", { kind: "notice" })).body.ok).toBe(true);

    // 가짜 문
    const src = getDb().widgets.find((w) => w.id === "w-paper-1")!;
    const have = getDb().widgets.filter((w) => w.theme_id === "t-paper").length;
    mutate((db) => {
      for (let i = have; i < THEME_WIDGETS_MAX - 1; i++) db.widgets.push({ ...structuredClone(src), id: `cap-w-${i}`, out: false, deleted_at: i === have ? new Date().toISOString() : null });
    });
    expect(((await fake("widget_create", "t-paper", { kind: "notice" })) as R).ok).toBe(true);
    expect(await fake("widget_create", "t-paper", { kind: "notice" })).toEqual(FULL);
    expect(await fake("widget_copy", "w-paper-1", "t-paper")).toEqual(FULL);
    expect(((await fake("widget_create", "t-night", { kind: "notice" })) as R).ok).toBe(true);
  });

  it("테마 팩에 위젯이 THEME_WIDGETS_MAX개보다 많으면 그만큼만 들이고 알려요 — 두 문이 같은 알림(SEC1 · 27 문서 8장 ⑥)", async () => {
    const o = await as("owner");
    const widgets = Array.from({ length: THEME_WIDGETS_MAX + 5 }, (_, i) => ({ kind: "notice", layout: "bar", name: `팩 ${i}` }));
    const input = { data: { v: 1, theme: { name: "많은 팩" }, widgets, stickers: [], placed_stickers: [] }, title: "많은 팩", files: {} };
    const api = (await o.call("theme_import", input)).body as R;
    const fk = (await fake("theme_import", input)) as R;
    expect(api.ok && fk.ok).toBe(true);
    const NOTE = { kind: "widgets", n: 5 };
    expect((api.data as { notes: unknown[] }).notes).toContainEqual(NOTE);
    expect((fk.data as { notes: unknown[] }).notes).toContainEqual(NOTE);
    const id = (api.data as { theme: { id: string } }).theme.id;
    expect(Number((await sql`select count(*) from app.widgets where theme_id = ${id}`)[0]!.count)).toBe(THEME_WIDGETS_MAX);
    const fid = (fk.data as { theme: { id: string } }).theme.id;
    expect(getDb().widgets.filter((w) => w.theme_id === fid)).toHaveLength(THEME_WIDGETS_MAX);
    // 가득 찬 테마에는 더 못 만들어요
    expect((await o.call("widget_create", id, { kind: "notice" })).body).toEqual({ ok: false, error: "blocked", reason: "widget_full" });
  });

  it("위젯 서랍: 꺼내기 → 복제 → 이름 · 색 → 배치 저장(지난 배치) → 지우기 → 휴지통 → 되살리기 → 영구 삭제", async () => {
    const o = await as("owner");
    const c = await sameAnswer(o, "widget_create", ["t-paper", { kind: "notice", layout: "bar" }], undefined, NEW_ROW);
    const sid = (c.data as WidgetRow).id;
    const fid = getDb().widgets.at(-1)!.id;
    await sameAnswer(o, "widget_create", ["t-paper", { kind: "없는-종류" }], bad("kind"));
    const cp = await o.call("widget_copy", "w-paper-1", "t-paper");
    const fcp = await fake("widget_copy", "w-paper-1", "t-paper");
    expect(norm(cp.body, NEW_ROW)).toEqual(norm(fcp, NEW_ROW));
    expect((cp.body.data as WidgetRow).name).toBe("배너 복사");
    await sameAnswer(o, "widget_update", ["w-paper-1", { name: "새 배너", color_mode: "custom", colors: COLORS }]);
    await sameAnswer(o, "widget_update", ["w-paper-1", { color_mode: "custom", colors: null }], bad("colors"));
    await sameAnswer(o, "widget_colors_all", ["t-paper", COLORS], undefined, NEW_ROW);
    // 배치 저장: 새 위젯 꺼내기 + 자리 옮김 → 지난 배치 한 줄
    const place = (id: string, x: number) => ({ id, out: true, x, y: 10, w: 280, z: 5, on_mobile: true, mobile_ord: 3 });
    const s1 = await o.call("widget_layout_save", "t-paper", [place(sid, 40), place("w-paper-1", 70)]);
    const f1 = await fake("widget_layout_save", "t-paper", [place(fid, 40), place("w-paper-1", 70)]);
    expect(s1.body).toEqual(f1);
    expect(s1.body).toEqual({ ok: true, data: { changed: true } });
    await sameAnswer(o, "widget_layout_save", ["t-paper", [place("w-paper-1", 70)]], { ok: true, data: { changed: false } });
    await sameAnswer(o, "widget_layout_save", ["t-paper", [place("w-night-1", 70)]], bad("places"));
    const h = (await o.call("layout_history_list", "t-paper")).body.data as { items: unknown[] }[];
    expect(h.length).toBe(2); // 시험 자료의 한 줄 + 방금
    // 지우기 → 휴지통에 위젯 줄 → 되살리기 → 다시 지우기 → 영구 삭제
    await sameAnswer(o, "widget_trash", ["w-paper-2"]);
    // 같은 때 지운 줄의 차례는 두 문이 다를 수 있어요(D10-B6 93) — 줄 모음으로 견줘요
    const byId = (r: R) => (norm(r.data, new Set([...SKIP, "deleted_at"])) as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
    const [tl, ftl] = await both(o, "trash_list");
    expect(byId(tl)).toEqual(byId(ftl));
    expect(text(tl)).toContain("w-paper-2");
    await sameAnswer(o, "trash_restore", [["w-paper-2"]]);
    expect((await sql`select deleted_at from app.widgets where id = 'w-paper-2'`)[0]!.deleted_at).toBeNull();
    await sameAnswer(o, "widget_trash", ["w-paper-2"]);
    await sameAnswer(o, "trash_purge", [["w-paper-2"]]);
    expect(await sql`select 1 from app.widgets where id = 'w-paper-2'`).toHaveLength(0);
    // 지운 사람이 아닌 멤버는 그 위젯 줄을 안 봐요 · 휴지통을 맡은 공동 작성자는 봐요
    await sameAnswer(o, "widget_trash", ["w-paper-3"]);
    expect(text((await (await as("member1")).call("trash_list")).body)).not.toContain("w-paper-3");
    expect(text((await (await as("co", "all")).call("trash_list")).body)).toContain("w-paper-3");
  });

  it("배치 저장을 두 기기에서 동시에: 둘 다 되고 지난 배치는 LAYOUT_HISTORY개까지", async () => {
    const o = await as("owner");
    const o2 = await as("owner");
    const place = (x: number) => [{ id: "w-paper-1", out: true, x, y: 24, w: 280, z: 1, on_mobile: true, mobile_ord: 1 }];
    for (let i = 0; i < LAYOUT_HISTORY + 2; i++) expect((await o.call("widget_layout_save", "t-paper", place(200 + i))).body.ok).toBe(true);
    const got = await Promise.all([o.call("widget_layout_save", "t-paper", place(500)), o2.call("widget_layout_save", "t-paper", place(600))]);
    expect(got.every((r) => r.body.ok)).toBe(true);
    expect(Number((await sql`select count(*) from app.layout_history where theme_id = 't-paper'`)[0]!.count)).toBe(LAYOUT_HISTORY);
    expect([500, 600]).toContain((await sql`select x from app.widgets where id = 'w-paper-1'`)[0]!.x);
  });

  it("컬러 세트: 이름 없이 → 내 세트 N · 같은 이름 덮어쓰기 · COLOR_SETS.max · 지우기 · 동시에 같은 새 이름은 한 줄", async () => {
    const o = await as("owner");
    await sameAnswer(o, "color_set_save", [{ colors: COLORS }], undefined, NEW_ROW);
    await sameAnswer(o, "color_set_save", [{ name: "봄 세트", colors: COLORS }], undefined, NEW_ROW);
    await sameAnswer(o, "color_set_save", [{ name: "봄 세트", colors: { ...COLORS, ac: "#000000" } }], undefined, NEW_ROW);
    await sameAnswer(o, "color_set_save", [{ name: "봄 세트", colors: { ...COLORS, ac: "검정" } }], bad("colors"));
    await sameAnswer(o, "color_set_delete", ["cs-seed-1"]);
    await sameAnswer(o, "color_set_delete", ["cs-seed-1"], NOTFOUND);
    const o2 = await as("owner");
    const two = await Promise.all([o.call("color_set_save", { name: "같이", colors: COLORS }), o2.call("color_set_save", { name: "같이", colors: COLORS })]);
    expect(two.every((r) => r.body.ok)).toBe(true);
    expect(await sql`select 1 from app.color_sets where name = '같이'`).toHaveLength(1);
    let n = Number((await sql`select count(*) from app.color_sets`)[0]!.count);
    while (n < COLOR_SETS.max) {
      expect((await o.call("color_set_save", { name: `세트 ${n}`, colors: COLORS })).body.ok).toBe(true);
      n++;
    }
    expect((await o.call("color_set_save", { name: "하나 더", colors: COLORS })).body).toEqual({ ok: false, error: "blocked", reason: "colorset_full" });
    expect((await o.call("color_set_save", { name: "같이", colors: COLORS })).body.ok, "같은 이름 덮어쓰기는 꽉 차도 됨").toBe(true);
  });

  it("홈 정보 고치기: 이름 · 영어 표기 · 소개 · 앱 이름 · 모션 끄기 · 틀린 값은 같은 칸", async () => {
    const o = await as("owner");
    await sameAnswer(o, "home_update", [{ name: "새 홈", name_en: "New Home", intro: "한 줄 소개", app_name: "새앱", motion_off: true }]);
    await sameAnswer(o, "home_update", [{ name: "", name_en: "한글", motion_off: "yes" }], bad("motion_off", "name", "name_en"));
    await sameAnswer(o, "get_home", []);
  });

  it("웹 앱 설명서(Z40) — 홈 정보 · 대표 테마 · 포인트 색을 바꾸면 바로 새로 만들게 하고, 안 바뀌거나 거절된 일은 안 해요", async () => {
    const o = await as("owner");
    const g = await as("guest");
    const marks: string[] = [];
    _setManifestMarkForTests((p) => marks.push(p));
    const count = async (f: () => Promise<{ body: R }>, ok: boolean) => {
      marks.length = 0;
      expect((await f()).body.ok).toBe(ok);
      return [...marks];
    };
    try {
      const t = (await o.call("list_themes")).body.data as { main: string; themes: ThemeRow[] };
      const row = t.themes.find((x) => x.id === t.main)!;
      expect(await count(() => o.call("home_update", { app_name: "새앱" }), true)).toEqual([MANIFEST_PATH]);
      expect(await count(() => o.call("home_update", { name: "" }), false), "틀린 값").toEqual([]);
      expect(await count(() => g.call("home_update", { app_name: "남" }), false), "손님").toEqual([]);
      expect(await count(() => o.call("theme_set_main", t.main), true)).toEqual([MANIFEST_PATH]);
      expect(await count(() => o.call("theme_update", t.main, { colors: { ...row.colors, ac: "#123456" } }), true)).toEqual([MANIFEST_PATH]);
      expect(await count(() => o.call("theme_update", t.main, { name: "이름만" }), true), "색이 그대로").toEqual([]);
    } finally {
      _setManifestMarkForTests(null);
    }
  });

  it("설치하면 처음 테마 한 벌(THEME_0)이 대표로 생겨요 · 위젯 서랍이 그 테마로 열려요", async () => {
    // 테마가 하나도 없는 설치 전 홈(B10 전에 설치한 홈과 같은 모습)
    await sql`delete from app.themes`;
    await sql`update app.home_public set main_theme = null`;
    await sql`update app.members set role = 'member' where role = 'owner'`;
    await sql`update app.home_private set installed_at = null`;
    const was = process.env.SETUP_SECRET;
    process.env.SETUP_SECRET = FAKE_SETUP_SECRET;
    const marks: string[] = [];
    _setManifestMarkForTests((p) => marks.push(p));
    const b = new Browser();
    const made = await b.call("setup_create", { secret: FAKE_SETUP_SECRET, nickname: "새주인", login_id: "zznewowner", password: "ownerpassword1", password2: "ownerpassword1", home_name: "새 홈" });
    if (was === undefined) delete process.env.SETUP_SECRET;
    else process.env.SETUP_SECRET = was;
    _setManifestMarkForTests(null);
    expect(made.body, "설치").toMatchObject({ ok: true });
    expect(marks, "설치를 마치면 웹 앱 설명서를 바로 새로(Z40)").toEqual([MANIFEST_PATH]);
    const t = (await b.call("list_themes")).body.data as { main: string; themes: ThemeRow[] };
    expect(t.themes).toHaveLength(1);
    expect(t.main).toBe(t.themes[0]!.id);
    const { id: _i, ord: _o, ...rest } = t.themes[0]!;
    void _i;
    void _o;
    expect(rest).toEqual(THEME_0);
    expect((await b.call("get_home")).body.data).toMatchObject({ main_theme: t.main });
    expect((await b.call("list_widgets", t.main)).body).toEqual({ ok: true, data: { theme_id: t.main, widgets: [], manage: true } });
    expect((await b.call("widget_create", t.main, { kind: "notice" })).body.ok).toBe(true);
  });

  it("실험 13 덧(B10) — 위젯을 걸러 주는 길의 빠르기: 위젯 200개 테마를 손님이 열어도 빨라요", async () => {
    const rows = Array.from({ length: 200 }, (_, i) => i);
    await sql`
      insert into app.widgets (id, theme_id, kind, layout, name, out, z, cfg)
      select 'exp-w-' || i, 't-paper', 'calendar', 'dots', '실험 ' || i, true, 100 + i,
             jsonb_build_object('ws', 0, 'board', 'b-album', 'tag', '태그', 'months', jsonb_build_object('2026-01', jsonb_build_object('file', 'f-x')))
      from unnest(${rows}::int[]) as i`;
    const g = await as("guest");
    const ms: number[] = [];
    let bytes = 0;
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      const r = await g.call("list_widgets", "t-paper");
      ms.push(performance.now() - t0);
      bytes = JSON.stringify(r.body).length;
      expect((r.body.data as WidgetsResult).widgets.length).toBeGreaterThan(200);
    }
    ms.sort((a, b) => a - b);
    const mid = ms[15]!;
    console.log(`[실험 13 덧 · B10] 손님 위젯 목록(꺼낸 위젯 ${rows.length + 7}개 · 안 설정 거르기): 가운데 ${mid.toFixed(1)}ms · 90% ${ms[27]!.toFixed(1)}ms · 답 ${(bytes / KB).toFixed(1)}KB`);
    expect(mid).toBeLessThan(100);
  });
});

describe("예산(24 문서 5-1) — B10의 화면 · 버튼", () => {
  it("홈 첫 화면(보는 사람 · 홈 · 테마 · 메뉴 · 위젯)은 호출 5번 · 다시 올 때는 테마 줄을 안 받아요 · 서랍 버튼은 호출 1번", async () => {
    const g = await as("guest");
    const m = doorMeter();
    metering = m;
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    await g.call("get_viewer");
    await g.call("get_home");
    const t = (await g.call("list_themes")).body.data as { stamp: string };
    await g.call("list_boards");
    await g.call("list_widgets", "t-paper");
    take("홈 첫 화면(손님)");
    await g.call("get_viewer");
    await g.call("get_home");
    await g.call("list_themes", t.stamp);
    await g.call("list_boards");
    await g.call("list_widgets", "t-paper");
    take("같은 날 다시(손님 · 테마는 판만)");
    const o = await as("owner");
    m.reset();
    await o.call("list_widgets", "t-paper");
    take("서랍 열기(주인 · 넣어 둔 것까지)");
    await o.call("widget_layout_save", "t-paper", [{ id: "w-paper-1", out: true, x: 151, y: 24, w: 280, z: 1, on_mobile: true, mobile_ord: 1 }]);
    take("배치 저장");
    await o.call("theme_update", "t-paper", { name: "새 이름" });
    take("테마 고치기");
    metering = null;
    console.log(`[예산 B10] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(1)}KB`).join(" / ")}`);
    expect(overBudget(used[0]![1], BUDGET.home, "홈 첫 화면")).toEqual([]);
    expect(used[1]![1].dbBytes, "다시 올 때 DB에서 받는 양").toBeLessThan(used[0]![1].dbBytes);
    for (const [n, u] of used.slice(2)) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });
});
