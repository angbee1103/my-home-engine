import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CAL_LIMITS, LINK_BANNER_LIMITS, MY_BANNER_CACHE, SIGNED_URL_TTL, SIGNED_URL_WINDOW, STICKER_PLACE } from "@/lib/config/limits";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { LinkBannerItem, PlacedStickerItem, StickerItem, WidgetsResult } from "@/lib/data/types";
import { myBannerResponse } from "@/lib/server/myBanner";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { allKeys } from "@/lib/server/files/keys";
import { toWidget } from "@/lib/server/themeRows";
import { todayKey } from "@/lib/widgets/ddayMath";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B12(스티커 보관함 · 붙인 스티커 · 배너창의 배너 목록 · 내 배너 · 내 배너 그림의 고정 길)의 줄을
 * **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호는 두 문이 다르게 지어서 빼고 견줘요.
 * - 앨범 글 스티커: 주인만 읽는 앨범 글(주인의 비공개 사진 `p-사진-owner-private`)로 만든 스티커를 두 DB에 같은 번호로 넣고 봐요.
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 inner 줄 G21-rows는 inner.test.ts). B12에서 켠 줄이 여기 없으면 떨어져요.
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
const EVERYONE = ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "co2", "owner", "left"] as const;
const YM = todayKey().slice(0, 7);
const DAY = `${YM}-23`; // 시험 자료의 날짜 스티커(3 · 5 · 27일)와 안 겹치는 날
const text = (x: unknown) => JSON.stringify(x);

/** 견줄 때 빼는 칸 — 만든 때 · 판(서버만) */
const SKIP = new Set(["stamp", "created_at"]);
const NEW_ROW = new Set([...SKIP, "id"]);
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

/** "손님에게 일정 보이기" — 서버 DB · 가짜 자료를 같이 */
async function calendarFlag(on: boolean) {
  await sql`update app.home_public set guest_calendar = ${on}`;
  mutate((db) => {
    db.home_public.guest_calendar = on;
  });
}

/* ── 처음 모습 ─────────────────────────────────────────────── */

const TABLES = ["stickers", "placed_stickers", "link_banners", "calendar_stickers"] as const;
type ContentSnap = Record<(typeof TABLES)[number] | "files" | "themes" | "posts" | "widgets", unknown[]> & { home: unknown };
async function snapshotContent(): Promise<ContentSnap> {
  const out = {} as ContentSnap;
  for (const t of [...TABLES, "files", "themes", "posts", "widgets"] as const) out[t] = ((await sql`select coalesce(jsonb_agg(tbl), '[]'::jsonb) as j from ${sql(`app.${t}`)} tbl`)[0]!.j as unknown[]) ?? [];
  out.home = (await sql`select to_jsonb(tbl) as j from app.home_public tbl`)[0]!.j;
  return out;
}
async function restoreContent(s: ContentSnap) {
  await sql.begin(async (tx) => {
    // 시험이 만든 테마(복사)는 지워요 — 그 테마의 위젯 · 붙인 스티커도 DB가 같이 지워요
    await tx`delete from app.themes where id <> all(${(s.themes as { id: string }[]).map((t) => t.id)})`;
    for (const t of ["placed_stickers", "calendar_stickers", "stickers", "link_banners"] as const) await tx`delete from ${tx(`app.${t}`)}`;
    for (const t of ["stickers", "placed_stickers", "link_banners", "calendar_stickers"] as const)
      if (s[t].length) await tx`insert into ${tx(`app.${t}`)} select * from jsonb_populate_recordset(null::${tx(`app.${t}`)}, ${tx.json(s[t] as never)})`;
    await tx`
      insert into app.files select * from jsonb_populate_recordset(null::app.files, ${tx.json(s.files as never)})
      on conflict (id) do update set state = excluded.state, widget_id = excluded.widget_id, board_id = excluded.board_id, post_id = excluded.post_id,
        sticker_id = excluded.sticker_id, link_banner_id = excluded.link_banner_id`;
    await tx`delete from app.files where id <> all(${(s.files as { id: string }[]).map((f) => f.id)})`;
    await tx`update app.posts p set vis = x.vis, deleted_at = x.deleted_at from jsonb_populate_recordset(null::app.posts, ${tx.json(s.posts as never)}) x where p.id = x.id`;
    // 시험이 만든 위젯은 지우고 · 고친 안 설정(테마 위젯 사진 — Z35)은 되돌려요
    await tx`delete from app.widgets where id <> all(${(s.widgets as { id: string }[]).map((w) => w.id)})`;
    await tx`update app.widgets w set cfg = x.cfg, updated_at = x.updated_at from jsonb_populate_recordset(null::app.widgets, ${tx.json(s.widgets as never)}) x where w.id = x.id`;
    await tx`
      update app.home_public h set my_banner = x.my_banner, guest_calendar = x.guest_calendar, main_theme = x.main_theme
      from jsonb_populate_record(null::app.home_public, ${tx.json(s.home as never)}) x`;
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
  await calendarFlag(false);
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

/** 시험 자료의 표식 줄(seedDb extras — 넣어 둔 위젯 · 표식 캘린더)을 가짜 자료에도 같은 값으로(두 문이 같은 처음 모습) */
async function syncExtras() {
  const ws = ((await sql`select * from app.widgets where id like 't-%'`) as unknown as Record<string, unknown>[]).map(toWidget);
  mutate((db) => {
    db.widgets.push(...ws);
  });
}

/** 시험용 떠도는 파일(그 사람이 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseFile(owner: string, type = "image/png", id = `f-t-${Math.random().toString(36).slice(2, 8)}`) {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', ${type}, 10, 4, 3, 'a.png', '{orig}')`;
  for (const k of allKeys({ id, state: "temp", type, variants: ["orig"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}

/** 주인만 읽는 앨범 글(주인의 비공개 사진)로 만든 스티커 — 보관함 · 종이 테마 바탕화면 · 캘린더 날짜에(두 DB에 같은 번호로) */
const ALBUM_POST = "p-사진-owner-private";
async function albumSticker() {
  const now = new Date().toISOString();
  await sql`insert into app.stickers (id, theme_id, img, name, ord) values ('t-stk-album', 't-paper', ${sql.json({ album_post: ALBUM_POST })}, '앨범 스티커', 90)`;
  await sql`insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, rot, z) values ('t-ps-album', 't-paper', 't-stk-album', 10, 10, 80, 0, 50)`;
  await sql`insert into app.calendar_stickers (day, sticker) values (${DAY}, 'u:t-stk-album')`;
  mutate((db) => {
    db.stickers.push({ id: "t-stk-album", theme_id: "t-paper", img: { album_post: ALBUM_POST }, name: "앨범 스티커", ord: 90, created_at: now });
    db.placed_stickers.push({ id: "t-ps-album", theme_id: "t-paper", sticker_id: "t-stk-album", x: 10, y: 10, w: 80, rot: 0, flip: false, z: 50, created_at: now });
    db.calendar_stickers.push({ date: DAY, sticker: "u:t-stk-album", size: 100, x: 50, y: 50 });
  });
}
/** 앨범 글을 휴지통으로(두 DB) */
async function trashPost(id: string) {
  await sql`update app.posts set deleted_at = now() where id = ${id}`;
  mutate((db) => {
    db.posts.find((p) => p.id === id)!.deleted_at = new Date().toISOString();
  });
}

/** 스티커 · 배너 쪽의 지금 모습(바뀌면 안 되는 것) */
async function decoNow() {
  return {
    stickers: await sql`select id, img, name, ord from app.stickers order by id`,
    placed: await sql`select id, theme_id, sticker_id, x, y, w, rot, flip, z from app.placed_stickers order by id`,
    banners: await sql`select id, img, name, url, bc, ord from app.link_banners order by id`,
    cal: await sql`select * from app.calendar_stickers order by day`,
    my: await sql`select my_banner from app.home_public`,
    files: await sql`select id, state, sticker_id, link_banner_id from app.files order by id`,
  };
}

/** 주인 쪽이 아닌 사람이 부르면 거절되는 쓰기 문들(H8-c) */
const CONTROL: [string, unknown[]][] = [
  ["sticker_add", ["t-paper", { file: "f-t-none" }]],
  ["sticker_delete", ["stk-1"]],
  ["placed_sticker_add", ["t-paper", { sticker_id: "stk-1", x: 10, y: 10, w: 80, rot: 0 }]],
  ["placed_sticker_update", ["ps-paper-1", { x: 20 }]],
  ["placed_sticker_order", ["ps-paper-1", "front"]],
  ["placed_sticker_remove", ["ps-paper-1"]],
  ["placed_sticker_clear", ["t-paper"]],
  ["link_banner_create", [{ img: null, name: "새 배너", url: "", bc: "#888888" }]],
  ["link_banner_update", ["lb-3", { img: null, name: "바꿈", url: "", bc: "#888888" }]],
  ["link_banner_move", ["lb-3", "up"]],
  ["link_banner_delete", ["lb-3"]],
  ["my_banner_set", [{ show: false, img: null, size: "small", name: "", copy: "" }]],
];
const H8_WHO = [...GUESTY, "member1", "co", "left"] as const;

async function deniedAll(doors: [string, unknown[]][], who: readonly Person[] = H8_WHO, spec: Spec = "except:theme") {
  const before = await decoNow();
  for (const w of who) {
    const b = await as(w, spec);
    for (const [door, args] of doors) expect(norm(await sameAnswer(b, door, args)), `${w} ${door}`).toEqual(DENY);
  }
  expect(await decoNow(), "아무것도 안 바뀜").toEqual(before);
}
const one = (door: string) => async () => deniedAll(CONTROL.filter(([d]) => d === door));

/** 보관함 · 붙인 스티커 · 한 달 받기 — 두 문이 같은 답 */
async function stickersOf(b: Browser, theme = "t-paper") {
  const box = (await sameAnswer(b, "sticker_list", [theme])).data as StickerItem[];
  const desk = (await sameAnswer(b, "placed_sticker_list", [theme])).data as PlacedStickerItem[];
  const month = (await sameAnswer(b, "calendar_month", [YM])).data as { stickers: { sticker: string }[]; mine: StickerItem[] };
  return { box, desk, month };
}
async function widgetsOf(b: Browser, theme: string, drop: ReadonlySet<string> = SKIP): Promise<WidgetsResult> {
  return (await sameAnswer(b, "list_widgets", [theme], undefined, drop)).data as WidgetsResult;
}
const linksView = (data: WidgetsResult) => data.widgets.find((w) => w.kind === "links")?.view;

const PROBES: Record<string, () => Promise<void>> = {
  G21: async () => {
    await albumSticker();
    await calendarFlag(true); // 손님 쪽도 날짜 스티커를 보는 모습에서(앨범 스티커만 빠지는지)
    for (const w of [...GUESTY, "left", "member1", "member2", "co"] as const) {
      const got = await stickersOf(await as(w));
      expect(text(got), `${w} 앨범 스티커 0`).not.toContain("t-stk-album");
      expect(text(got), `${w} 글 번호 0`).not.toContain(ALBUM_POST);
      expect(got.box.length, `${w} 꾸밈 그림 스티커는 와요`).toBeGreaterThan(0);
      expect(got.desk.length, `${w} 붙인 꾸밈 스티커는 와요`).toBeGreaterThan(0);
    }
    // 그 글을 읽는 주인은 셋 다 봐요
    const own = await stickersOf(await as("owner"));
    expect(own.box.some((s) => s.id === "t-stk-album") && own.desk.some((p) => p.sticker_id === "t-stk-album") && own.month.stickers.some((s) => s.sticker === "u:t-stk-album")).toBe(true);
    // 글을 휴지통으로 보낸 다음 요청부터 주인에게도 빠져요
    await trashPost(ALBUM_POST);
    expect(text(await stickersOf(await as("owner")))).not.toContain("t-stk-album");
  },
  G22: async () => {
    await albumSticker();
    const before = await decoNow();
    const co = await as("co");
    await sameAnswer(co, "placed_sticker_add", ["t-paper", { sticker_id: "t-stk-album", x: 1, y: 1, w: 80, rot: 0 }], bad("sticker"));
    await sameAnswer(co, "calendar_sticker_set", [`${YM}-26`, "u:t-stk-album"], bad("sticker"));
    await sameAnswer(co, "placed_sticker_update", ["t-ps-album", { x: 5 }], NOTFOUND);
    await sameAnswer(co, "placed_sticker_order", ["t-ps-album", "front"], NOTFOUND);
    await sameAnswer(co, "placed_sticker_remove", ["t-ps-album"], NOTFOUND);
    expect(await decoNow(), "아무것도 안 바뀜").toEqual(before);
    // 그 글을 읽는 주인은 붙여요(되는 것도)
    const o = await as("owner");
    await sameAnswer(o, "placed_sticker_add", ["t-paper", { sticker_id: "t-stk-album", x: 1, y: 1, w: 80, rot: 0 }], undefined, NEW_ROW);
    await sameAnswer(o, "calendar_sticker_set", [`${YM}-26`, "u:t-stk-album"], { ok: true, data: { date: `${YM}-26`, sticker: "u:t-stk-album" } });
  },
  "H8-c": async () => deniedAll(CONTROL),
  "I1-stkadd": one("sticker_add"),
  "I1-stkdel": one("sticker_delete"),
  "I1-psadd": one("placed_sticker_add"),
  "I1-psedit": one("placed_sticker_update"),
  "I1-psorder": one("placed_sticker_order"),
  "I1-psdel": one("placed_sticker_remove"),
  "I1-psclear": one("placed_sticker_clear"),
  "I1-lbnew": one("link_banner_create"),
  "I1-lbedit": one("link_banner_update"),
  "I1-lbmove": one("link_banner_move"),
  "I1-lbdel": one("link_banner_delete"),
  "I1-mybanner": one("my_banner_set"),
  "S23-banner": async () => {
    const postFile = (await sql`select id from app.files where state = 'post' and type like 'image/%' limit 1`)[0]!.id as string;
    const banner = (img: unknown) => ({ img, name: "배너", url: "https://friend.example", bc: "#336699" });
    for (const w of ["owner", "co"] as const) {
      const others = await looseFile("u-mem1");
      const video = await looseFile(PERSON_ID[w]!, "video/mp4");
      const b = await as(w);
      await sameAnswer(b, "link_banner_create", [banner({ album_post: "p-일기-all" })], bad("banner"));
      for (const file of [others, postFile, video, "f-lb-lb-1", "f-stk-1", "f-없음"]) {
        await sameAnswer(b, "link_banner_create", [banner({ file })], bad("image"));
        await sameAnswer(b, "link_banner_update", ["lb-3", banner({ file })], bad("image"));
        await sameAnswer(b, "my_banner_set", [{ show: true, img: { file }, size: "wide", name: "", copy: "" }], bad("image"));
      }
      // 다른 배너의 그림을 이 배너에(lb-2 그림을 lb-1에) · 내 배너 그림을 배너에 — 거절
      await sameAnswer(b, "link_banner_update", ["lb-1", banner({ file: "f-lb-lb-2" })], bad("image"));
      await sameAnswer(b, "link_banner_create", [banner({ file: "f-lb-my" })], bad("image"));
    }
    // 되는 쪽: 내가 올린 떠도는 그림 → 꾸밈 그림(공개 통 · 그 배너의 것) · 바꾸면 옛 그림을 지움 · 빼면 그림도
    const o = await as("owner");
    const pic = await looseFile(PERSON_ID.owner!);
    const made = await sameAnswer(o, "link_banner_create", [banner({ file: pic })], undefined, NEW_ROW);
    const id = (made.data as LinkBannerItem).id;
    expect((await sql`select state, link_banner_id from app.files where id = ${pic}`)[0]).toEqual({ state: "decor", link_banner_id: id });
    expect(store.keys("pub").includes(`d/${pic}/orig.png`), "공개 통으로").toBe(true);
    const pic2 = await looseFile(PERSON_ID.owner!);
    expect((await o.call("link_banner_update", id, banner({ file: pic2 }))).body.ok).toBe(true);
    expect(await sql`select 1 from app.files where id = ${pic}`, "옛 그림 줄").toHaveLength(0);
    expect(store.keys("pub").includes(`d/${pic}/orig.png`), "옛 그림 파일").toBe(false);
    expect((await o.call("link_banner_delete", id)).body).toEqual({ ok: true, data: { count: 1 } });
    expect(await sql`select 1 from app.files where id = ${pic2}`, "뺀 배너의 그림").toHaveLength(0);
    // 내 배너: 새 그림을 넣으면 옛 그림(f-lb-my)을 지워요 · 같은 그림을 다시 보내면 그대로
    const mine = await looseFile(PERSON_ID.owner!);
    const set = { show: true, img: { file: mine }, size: "small", name: " 내 홈 ", copy: "가져가기" };
    expect((await o.call("my_banner_set", set)).body).toEqual({ ok: true, data: { ...set, name: "내 홈" } });
    expect((await sql`select state, link_banner_id from app.files where id = ${mine}`)[0]).toEqual({ state: "decor", link_banner_id: "my" });
    expect(await sql`select 1 from app.files where id = 'f-lb-my'`).toHaveLength(0);
    expect((await o.call("my_banner_set", { ...set, show: false })).body.ok).toBe(true);
    expect(await sql`select 1 from app.files where id = ${mine}`, "같은 그림은 남아요").toHaveLength(1);
  },
  "S23-sticker": async () => {
    const postFile = (await sql`select id from app.files where state = 'post' and type like 'image/%' limit 1`)[0]!.id as string;
    for (const w of ["owner", "co"] as const) {
      const others = await looseFile("u-mem1");
      const video = await looseFile(PERSON_ID[w]!, "video/mp4");
      const b = await as(w);
      for (const file of [others, postFile, video, "f-stk-2", "f-lb-lb-1", "f-없음"]) await sameAnswer(b, "sticker_add", ["t-paper", { file }], bad("image"));
      for (const img of [{ album_post: "p-없음" }, { album_post: "p-일기-all" }, "그림", null]) await sameAnswer(b, "sticker_add", ["t-paper", img], bad("image"));
    }
    // 공동 작성자는 주인의 비공개 앨범 글을 못 읽어요 — 거절 · 주인은 돼요
    await sameAnswer(await as("co"), "sticker_add", ["t-paper", { album_post: ALBUM_POST }], bad("image"));
    const o = await as("owner");
    await sameAnswer(o, "sticker_add", ["t-paper", { album_post: ALBUM_POST }], undefined, NEW_ROW);
    // 내가 올린 떠도는 그림 → 꾸밈 그림(공개 통 · 그 스티커의 것)
    const pic = await looseFile(PERSON_ID.owner!);
    const made = await sameAnswer(o, "sticker_add", ["t-paper", { file: pic }], undefined, NEW_ROW);
    const id = (made.data as StickerItem).id;
    expect((await sql`select state, sticker_id from app.files where id = ${pic}`)[0]).toEqual({ state: "decor", sticker_id: id });
    expect(store.keys("pub").includes(`d/${pic}/orig.png`)).toBe(true);
    expect(store.keys("priv").includes(`f/${pic}/orig.png`), "비공개 통의 것은 지움").toBe(false);
    // 빼면 그림 파일도
    expect((await o.call("sticker_delete", id)).body).toEqual({ ok: true, data: { count: 1, placed: 0, desk: 0 } });
    expect(await sql`select 1 from app.files where id = ${pic}`).toHaveLength(0);
    expect(store.keys("pub").includes(`d/${pic}/orig.png`)).toBe(false);
  },
  Z33: async () => {
    await calendarFlag(true);
    // 누구에게나 같은 답(두 문이 같음) — 보관함 · 바탕화면 · 배너창 view
    for (const w of EVERYONE) {
      const b = await as(w);
      for (const t of ["t-paper", "t-spring", "t-night"]) await stickersOf(b, t);
      const view = linksView(await widgetsOf(b, "t-spring"));
      expect(view?.links?.length, `${w} 배너 목록`).toBe(5);
      expect(view?.my_banner?.img, `${w} 내 배너 그림`).toEqual({ file: "f-lb-my" });
    }
    // 테마 복사 → 보관함(새 번호 · 같은 그림)과 붙인 스티커(새 보관함 줄을 가리킴)가 따라가요 · 지우면 같이 사라지고 그림은 남아요
    const o = await as("owner");
    const [s, f] = await both(o, "theme_copy", "t-paper");
    const sid = (s.data as { id: string }).id;
    const fid = (f.data as { id: string }).id;
    const boxOf = async (theme: string) => ((await o.call("sticker_list", theme)).body.data as StickerItem[]);
    const deskOf = async (theme: string) => ((await o.call("placed_sticker_list", theme)).body.data as PlacedStickerItem[]);
    const strip = <T extends { id: string }>(xs: T[]) => xs.map(({ id: _i, ...rest }) => (void _i, rest));
    const [srcBox, newBox] = [await boxOf("t-paper"), await boxOf(sid)];
    expect(strip(newBox)).toEqual(strip(srcBox));
    expect(newBox.some((x) => srcBox.some((y) => y.id === x.id)), "새 번호").toBe(false);
    expect(strip(((await fake("sticker_list", fid)).data as StickerItem[]))).toEqual(strip(srcBox));
    const desk = await deskOf(sid);
    expect(desk.every((p) => newBox.some((x) => x.id === p.sticker_id)), "새 테마의 붙인 스티커는 새 보관함 줄을").toBe(true);
    const plain = (xs: PlacedStickerItem[]) => xs.map(({ id: _i, sticker_id: _s, ...rest }) => (void _i, void _s, rest));
    expect(plain(desk)).toEqual(plain(await deskOf("t-paper")));
    expect(plain(((await fake("placed_sticker_list", fid)).data as PlacedStickerItem[]))).toEqual(plain(desk));
    // 복사한 테마의 스티커를 날짜에 붙인 뒤 테마를 지우면: 날짜 스티커도 떼고 · 그림 파일은 종이가 같이 쓰니 남아요
    const copied = newBox.find((x) => (x.img as { file?: string }).file === "f-stk-1")!;
    await sql`insert into app.calendar_stickers (day, sticker) values (${`${YM}-24`}, ${`u:${copied.id}`})`;
    expect((await o.call("theme_delete", sid)).body.ok).toBe(true);
    expect((await fake("theme_delete", fid)).ok).toBe(true);
    expect(await sql`select 1 from app.placed_stickers where theme_id = ${sid}`, "지운 테마의 붙인 스티커").toHaveLength(0);
    expect(await sql`select 1 from app.stickers where theme_id = ${sid}`, "지운 테마의 보관함").toHaveLength(0);
    expect(await sql`select 1 from app.calendar_stickers where sticker = ${`u:${copied.id}`}`, "지운 테마 스티커를 붙인 날짜").toHaveLength(0);
    expect((await sql`select sticker_id from app.files where id = 'f-stk-1'`)[0], "그림은 남아요").toEqual({ sticker_id: "stk-1" });
    // 보관함에서 빼면: 날짜 스티커 · 그 테마의 바탕화면까지 · 그림 파일은 봄 나들이 보관함(stk-sp-2)이 같이 쓰니 그쪽으로 옮겨 적고 남겨요
    await sql`insert into app.calendar_stickers (day, sticker) values (${DAY}, 'u:stk-1')`;
    mutate((db) => {
      db.calendar_stickers.push({ date: DAY, sticker: "u:stk-1", size: 100, x: 50, y: 50 });
    });
    const m = (await sameAnswer(o, "calendar_month", [YM])).data as { stickers: { sticker: string }[]; mine: StickerItem[] };
    expect(m.stickers.some((x) => x.sticker === "u:stk-1") && m.mine.some((x) => x.id === "stk-1"), "내 스티커가 날짜에 · 그림도 같이").toBe(true);
    await sameAnswer(o, "sticker_delete", ["stk-1"], { ok: true, data: { count: 1, placed: 1, desk: 1 } });
    expect(await sql`select 1 from app.placed_stickers where sticker_id = 'stk-1'`).toHaveLength(0);
    expect(await sql`select 1 from app.calendar_stickers where sticker = 'u:stk-1'`).toHaveLength(0);
    expect((await sql`select sticker_id from app.files where id = 'f-stk-1'`)[0], "같이 쓰는 그림은 남아요").toEqual({ sticker_id: "stk-sp-2" });
    expect(getDb().files.find((x) => x.id === "f-stk-1")?.sticker_id).toBe("stk-sp-2");
    await sameAnswer(o, "sticker_delete", ["stk-1"], NOTFOUND);
    // 마지막으로 쓰던 것을 빼면 그림 파일도 지워요
    await sameAnswer(o, "sticker_delete", ["stk-sp-2"], { ok: true, data: { count: 1, placed: 0, desk: 1 } });
    expect(await sql`select 1 from app.files where id = 'f-stk-1'`).toHaveLength(0);
    expect(getDb().files.some((x) => x.id === "f-stk-1")).toBe(false);
    await stickersOf(o);
    await stickersOf(o, "t-spring");
  },
  Z35: async () => {
    await calendarFlag(true);
    const o = await as("owner");
    // 보관함은 테마마다 — 다른 테마의 보관함 스티커 번호로는 못 붙여요(맡은 공동 작성자도 · 두 문이 같은 답)
    for (const b of [o, await as("co", "only:theme")]) {
      await sameAnswer(b, "placed_sticker_add", ["t-spring", { sticker_id: "stk-1", x: 1, y: 1, w: 80, rot: 0 }], bad("sticker"));
      await sameAnswer(b, "placed_sticker_add", ["t-paper", { sticker_id: "stk-sp-1", x: 1, y: 1, w: 80, rot: 0 }], bad("sticker"));
    }
    await sameAnswer(o, "sticker_list", ["t-night"], { ok: true, data: [] });
    // 캘린더: 봄 나들이 보관함의 스티커를 날짜에 붙이면 종이 테마의 캘린더도 그 그림을 받아요(누구에게나 같은 답 · 못 보는 사람에게는 0)
    await sameAnswer(o, "calendar_sticker_set", [DAY, "u:stk-sp-1"], { ok: true, data: { date: DAY, sticker: "u:stk-sp-1" } });
    for (const w of EVERYONE) {
      const m = (await sameAnswer(await as(w), "calendar_month", [YM])).data as { visible: boolean; mine: StickerItem[] };
      expect(m.mine.map((x) => x.id), w).toEqual(m.visible ? ["stk-sp-1"] : []);
    }
    await calendarFlag(false);
    expect(((await sameAnswer(await as("guest"), "calendar_month", [YM])).data as { mine: StickerItem[] }).mine).toEqual([]);
    // 테마 위젯 사진: 봄 나들이의 테마 위젯에서 바꾸면 다른 테마의 테마 위젯에도 같이(휴지통 것까지) · 새로 만든 테마 위젯도 같은 사진으로 시작
    const own = await as("owner");
    const spring = ((await own.call("list_widgets", "t-spring")).body.data as WidgetsResult).widgets.find((w) => w.kind === "theme");
    if (!spring) throw new Error("봄 나들이에 테마 위젯이 있어야 해요");
    const [b1, b2] = await both(own, "widget_create", "t-night", { kind: "theme" }); // 밤에 하나 더(넣어 둔 채로)
    expect([b1.ok, b2.ok]).toEqual([true, true]);
    const pic = await looseFile(PERSON_ID.owner!);
    const cfg = { tx: {}, pics: { "t-paper": { img: { file: pic }, fit: "cover", zoom: 100, x: 50, y: 50 } } };
    await sameAnswer(own, "widget_cfg", [spring.id, cfg], { ok: true, data: { id: spring.id } });
    const all = (await sql`select id, cfg -> 'pics' as pics from app.widgets where kind = 'theme'`) as unknown as { id: string; pics: unknown }[];
    expect(all.length).toBe(2);
    for (const w of all) expect(w.pics, w.id).toEqual(cfg.pics);
    for (const w of getDb().widgets.filter((x) => x.kind === "theme")) expect((w.cfg as { pics?: unknown }).pics, w.id).toEqual(cfg.pics);
    for (const t of ["t-spring", "t-night"]) {
      const got = await widgetsOf(await as("owner"), t, NEW_ROW);
      for (const w of got.widgets.filter((x) => x.kind === "theme")) expect(w.view?.theme_pics, `${t} ${w.id}`).toEqual(cfg.pics);
    }
    const guest = await widgetsOf(await as("guest"), "t-spring");
    for (const w of guest.widgets.filter((x) => x.kind === "theme")) {
      expect(w.view?.theme_pics, "손님").toEqual(cfg.pics);
      expect(w.cfg.pics, "손님 쪽 안 설정에는 사진 칸이 없어요").toBeUndefined();
    }
    const [n1, n2] = await both(await as("owner"), "widget_create", "t-paper", { kind: "theme" });
    expect((n1.data as { cfg: { pics?: unknown } }).cfg.pics, "새 테마 위젯(서버)").toEqual(cfg.pics);
    expect((n2.data as { cfg: { pics?: unknown } }).cfg.pics, "새 테마 위젯(가짜)").toEqual(cfg.pics);
  },
  Z34: async () => {
    const call = () => myBannerResponse({ db: () => sql, store: () => store, now: new Date() });
    // 처음 모습: 내 배너 그림(f-lb-my — 내 배너의 꾸밈 그림) → 그 그림의 주소로 넘겨 줘요
    const r = await call();
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toMatch(/^https:\/\/store\.test\/[^/]+\/d\/f-lb-my\/orig\.png\?/);
    expect(r.headers.get("cache-control")).toBe(`public, max-age=${MY_BANNER_CACHE.browserSec}, s-maxage=${MY_BANNER_CACHE.cdnSec}`);
    expect(r.headers.get("set-cookie")).toBeNull();
    // CDN이 들고 있는 동안 잠깐 쓰는 주소가 끝나지 않아요
    expect(MY_BANNER_CACHE.cdnSec).toBeLessThan((SIGNED_URL_TTL.viewMinutes - SIGNED_URL_WINDOW.viewMinutes) * 60);
    // 공개 통의 고정 주소가 있으면 그 주소
    store = memoryStore({ publicBase: "https://pub.example" });
    const fixed = await myBannerResponse({ db: () => sql, store: () => store, now: new Date() });
    expect(fixed.headers.get("location")).toBe("https://pub.example/d/f-lb-my/orig.png");
    // 내 배너에 붙은 꾸밈 그림이 아니면 404(다른 배너의 그림 · 스티커 그림 · 글 사진을 내 배너 칸에 억지로 넣어도)
    for (const file of ["f-lb-lb-1", "f-stk-1", (await sql`select id from app.files where state = 'post' limit 1`)[0]!.id as string, "f-없음"]) {
      await sql`update app.home_public set my_banner = jsonb_set(my_banner, '{img}', ${sql.json({ file })})`;
      const x = await call();
      expect(x.status, file).toBe(404);
      expect(x.headers.get("location")).toBeNull();
      expect(x.headers.get("cache-control")).toBe(`public, max-age=${MY_BANNER_CACHE.missSec}, s-maxage=${MY_BANNER_CACHE.missSec}`);
    }
    // 그림이 없으면 404 · 홈이 준비 전이면 404
    await sql`update app.home_public set my_banner = jsonb_set(my_banner, '{img}', 'null'::jsonb)`;
    expect((await call()).status).toBe(404);
    // DB에 못 닿아도 404(까닭 0)
    let logged = 0;
    const broken = await myBannerResponse({ db: () => { throw new Error("down"); }, store: () => store, now: new Date(), log: () => logged++ });
    expect([broken.status, logged, await broken.text()]).toEqual([404, 1, ""]);
  },
};

describe("정답지 — B12 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B12" && !l.via.includes("inner"));
  it("B12에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B12) — 서버 문과 가짜 문이 같은 답", () => {
  it("붙인 스티커: 붙이기(맨 위) · 옮기기 · 크기 · 돌리기 · 뒤집기 · 맨 앞 · 맨 뒤 · 떼기 · 모두 떼기 · 틀린 값", async () => {
    const co = await as("co", "only:theme");
    const [s, f] = await both(co, "placed_sticker_add", "t-paper", { sticker_id: "stk-3", x: 100, y: 120, w: 90, rot: -20, flip: true });
    expect(norm(s, NEW_ROW)).toEqual(norm(f, NEW_ROW));
    expect((s.data as PlacedStickerItem).z).toBe(4);
    const sid = (s.data as PlacedStickerItem).id;
    const fid = (f.data as PlacedStickerItem).id;
    const pair = async (door: string, ...args: unknown[]) => {
      const a = (await co.call(door, sid, ...args)).body;
      const b = await fake(door, fid, ...args);
      expect(norm(a, NEW_ROW), `${door} ${text(args)}`).toEqual(norm(b, NEW_ROW));
      return a;
    };
    await pair("placed_sticker_update", { x: 300, y: 0 });
    await pair("placed_sticker_update", { w: STICKER_PLACE.w.max, rot: STICKER_PLACE.rot.min, flip: false });
    for (const patch of [{}, { x: -1 }, { y: 6001 }, { w: STICKER_PLACE.w.min - 1 }, { rot: 1.5 }, { flip: "yes" }, { z: 3 }, null, [1]]) await pair("placed_sticker_update", patch);
    expect((await pair("placed_sticker_order", "back")).data).toEqual({ id: sid, z: 0 });
    expect(((await pair("placed_sticker_order", "front")).data as { z: number }).z).toBe(4);
    await pair("placed_sticker_order", "middle");
    await widgetsOf(co, "t-paper");
    await sameAnswer(co, "placed_sticker_list", ["t-paper"], undefined, NEW_ROW);
    expect((await pair("placed_sticker_remove")).data).toEqual({ id: sid });
    await pair("placed_sticker_remove");
    for (const input of [{ sticker_id: "stk-없음", x: 1, y: 1, w: 80, rot: 0 }, { sticker_id: "stk-1", x: 1, y: 1, w: 80 }, { sticker_id: "stk-1", x: 1, y: 1, w: 80, rot: 0, z: 9 }, null, "x"])
      await sameAnswer(co, "placed_sticker_add", ["t-paper", input], undefined, NEW_ROW);
    await sameAnswer(co, "placed_sticker_add", ["t-없음", { sticker_id: "stk-1", x: 1, y: 1, w: 80, rot: 0 }], NOTFOUND);
    await sameAnswer(co, "placed_sticker_list", ["t-없음"], NOTFOUND);
    await sameAnswer(co, "placed_sticker_clear", ["t-spring"], { ok: true, data: { count: 2 } });
    await sameAnswer(co, "placed_sticker_list", ["t-spring"], { ok: true, data: [] });
  });

  it("보관함: 넣기(내 스티커 N) · 꽉 차면 막힘 · 날짜에 붙인 내 스티커 · 크기와 자리", async () => {
    const o = await as("owner");
    const pic = await looseFile(PERSON_ID.owner!);
    const made = await sameAnswer(o, "sticker_add", ["t-paper", { file: pic }], undefined, NEW_ROW);
    expect((made.data as StickerItem).name).toBe("내 스티커 5");
    const sid = (made.data as StickerItem).id;
    const fid = ((await fake("sticker_list", "t-paper")).data as StickerItem[]).at(-1)!.id;
    // 보관함은 테마마다 — 봄 나들이에는 안 보이고, 봄 나들이에 넣은 첫 스티커는 "내 스티커 3"(봄 나들이에 둘)
    expect(((await sameAnswer(o, "sticker_list", ["t-spring"])).data as StickerItem[]).some((x) => x.id === sid)).toBe(false);
    await sameAnswer(o, "sticker_list", ["t-없음"], NOTFOUND);
    await sameAnswer(o, "sticker_add", ["t-없음", { file: pic }], NOTFOUND);
    const pic3 = await looseFile(PERSON_ID.owner!);
    expect(((await sameAnswer(o, "sticker_add", ["t-spring", { file: pic3 }], undefined, NEW_ROW)).data as StickerItem).name).toBe("내 스티커 3");
    // 날짜에 내 스티커(두 문은 번호가 달라서 따로 불러 견줘요)
    expect((await o.call("calendar_sticker_set", DAY, `u:${sid}`)).body).toEqual({ ok: true, data: { date: DAY, sticker: `u:${sid}` } });
    expect((await fake("calendar_sticker_set", DAY, `u:${fid}`)).ok).toBe(true);
    const month = ((await o.call("calendar_month", YM)).body.data as { stickers: { date: string; sticker: string }[] }).stickers;
    expect(month.find((x) => x.date === DAY)?.sticker).toBe(`u:${sid}`);
    expect((await o.call("calendar_sticker_look", DAY, { size: 140, x: 20, y: 80 })).body.ok).toBe(true);
    // 꽉 차면 막힘(CAL_LIMITS.stickers)
    const n = Number((await sql`select count(*)::int as n from app.stickers where theme_id = 't-paper'`)[0]!.n);
    for (let i = n; i < CAL_LIMITS.stickers; i++) await sql`insert into app.stickers (id, theme_id, img, name, ord) values (${`t-fill-${i}`}, 't-paper', ${sql.json({ file: "f-stk-1" })}, ${`채움 ${i}`}, ${100 + i})`;
    const pic2 = await looseFile(PERSON_ID.owner!);
    expect((await o.call("sticker_add", "t-paper", { file: pic2 })).body).toEqual({ ok: false, error: "blocked", reason: "stickers_full" });
    // 다른 테마의 보관함은 따로 세요
    expect((await o.call("sticker_add", "t-night", { file: pic2 })).body.ok).toBe(true);
  });

  it("배너: 걸기(맨 아래) · 고치기 · 순서(↑ ↓ · 끝이면 그대로) · 빼기 · 꽉 차면 막힘 · 틀린 값", async () => {
    const co = await as("co", "only:theme");
    const [s, f] = await both(co, "link_banner_create", { img: null, name: "  친구 홈 ", url: "https://friend.example/", bc: "#ABCDEF" });
    expect(norm(s, NEW_ROW)).toEqual(norm(f, NEW_ROW));
    expect((s.data as LinkBannerItem).ord).toBe(6);
    const sid = (s.data as LinkBannerItem).id;
    const fid = (f.data as LinkBannerItem).id;
    const pair = async (door: string, ...args: unknown[]) => {
      const a = (await co.call(door, sid, ...args)).body;
      const b = await fake(door, fid, ...args);
      expect(norm(a, NEW_ROW), `${door} ${text(args)}`).toEqual(norm(b, NEW_ROW));
      return a;
    };
    await pair("link_banner_update", { img: null, name: "새 이름", url: "", bc: "#123456" });
    for (const raw of [{ img: null, name: "x", url: "http://plain.example", bc: "#123456" }, { img: null, name: "x", url: "javascript:alert(1)", bc: "#123456" }, { img: null, name: "x", url: "", bc: "red" }, { img: null, name: "가".repeat(LINK_BANNER_LIMITS.name + 1), url: "", bc: "#123456" }, { name: "x" }, null])
      await pair("link_banner_update", raw);
    await pair("link_banner_move", "up");
    await pair("link_banner_move", "up");
    await pair("link_banner_move", "sideways");
    await sameAnswer(co, "link_banner_move", ["lb-1", "up"], undefined, NEW_ROW);
    await sameAnswer(co, "link_banner_move", ["lb-없음", "up"], NOTFOUND);
    expect(linksView(await widgetsOf(co, "t-spring", NEW_ROW))?.links?.map((b) => b.name)).toContain("새 이름");
    await widgetsOf(await as("guest"), "t-spring", NEW_ROW);
    fakeAs("co"); // 가짜 문의 보는 사람을 공동 작성자로 되돌려요(서버 쪽은 co의 로그인 그대로)
    await pair("link_banner_delete");
    await pair("link_banner_delete");
    // 꽉 차면 막힘
    const n = Number((await sql`select count(*)::int as n from app.link_banners`)[0]!.n);
    for (let i = n; i < LINK_BANNER_LIMITS.banners; i++) await sql`insert into app.link_banners (id, name, ord) values (${`t-lb-${i}`}, ${`채움 ${i}`}, ${100 + i})`;
    expect((await co.call("link_banner_create", { img: null, name: "하나 더", url: "", bc: "#888888" })).body).toEqual({ ok: false, error: "blocked", reason: "banner_full" });
  });

  it("내 배너: 통째로 저장 · 틀린 값은 같은 칸", async () => {
    const o = await as("owner", "all");
    await sameAnswer(o, "my_banner_set", [{ show: false, img: { file: "f-lb-my" }, size: "small", name: " 이름 ", copy: " 복사 " }]);
    for (const raw of [{ show: "yes", img: null, size: "wide", name: "", copy: "" }, { show: true, img: null, size: "huge", name: "", copy: "" }, { show: true, img: { album_post: "p-일기-all" }, size: "wide", name: "", copy: "" }, { show: true, img: null, size: "wide", name: "", copy: "", x: 1 }, null])
      await sameAnswer(o, "my_banner_set", [raw]);
    expect(linksView(await widgetsOf(await as("guest"), "t-spring"))?.my_banner).toEqual({ show: false, img: { file: "f-lb-my" }, size: "small", name: "이름", copy: "복사" });
  });

  it("둘이 동시에 마지막 자리에 붙이기 · 보관함 넣기 · 배너 걸기 — 하나만", async () => {
    const [a, b] = [await as("owner"), await as("co", "only:theme")];
    // 붙인 스티커: 종이 테마를 STICKER_PLACE.max - 1장까지 채움
    const n = Number((await sql`select count(*)::int as n from app.placed_stickers where theme_id = 't-paper'`)[0]!.n);
    for (let i = n; i < STICKER_PLACE.max - 1; i++) await sql`insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, z) values (${`t-ps-fill-${i}`}, 't-paper', 'stk-2', 0, 0, 40, ${10 + i})`;
    const add = { sticker_id: "stk-3", x: 1, y: 1, w: 80, rot: 0 };
    const got = await Promise.all([a.call("placed_sticker_add", "t-paper", add), b.call("placed_sticker_add", "t-paper", add)]);
    expect(got.filter((g) => g.body.ok)).toHaveLength(1);
    expect(got.map((g) => g.body).find((x) => !x.ok)).toEqual({ ok: false, error: "blocked", reason: "placed_full" });
    // 보관함
    const m = Number((await sql`select count(*)::int as n from app.stickers where theme_id = 't-paper'`)[0]!.n);
    for (let i = m; i < CAL_LIMITS.stickers - 1; i++) await sql`insert into app.stickers (id, theme_id, img, name, ord) values (${`t-fill-${i}`}, 't-paper', ${sql.json({ file: "f-stk-1" })}, ${`채움 ${i}`}, ${100 + i})`;
    const [p1, p2] = [await looseFile(PERSON_ID.owner!), await looseFile(PERSON_ID.co!)];
    const two = await Promise.all([a.call("sticker_add", "t-paper", { file: p1 }), b.call("sticker_add", "t-paper", { file: p2 })]);
    expect(two.filter((g) => g.body.ok)).toHaveLength(1);
    expect(Number((await sql`select count(*)::int as n from app.stickers where theme_id = 't-paper'`)[0]!.n)).toBe(CAL_LIMITS.stickers);
    // 배너
    const k = Number((await sql`select count(*)::int as n from app.link_banners`)[0]!.n);
    for (let i = k; i < LINK_BANNER_LIMITS.banners - 1; i++) await sql`insert into app.link_banners (id, name, ord) values (${`t-lb-${i}`}, ${`채움 ${i}`}, ${100 + i})`;
    const ban = { img: null, name: "끝", url: "", bc: "#888888" };
    const three = await Promise.all([a.call("link_banner_create", ban), b.call("link_banner_create", ban)]);
    expect(three.filter((g) => g.body.ok)).toHaveLength(1);
    expect(Number((await sql`select count(*)::int as n from app.link_banners`)[0]!.n)).toBe(LINK_BANNER_LIMITS.banners);
  });
});

describe("예산(24 문서 5-1) — B12의 화면 · 버튼", () => {
  it("봄 나들이 홈 첫 화면(배너창 · 붙인 스티커까지) · 스티커 붙이기 · 옮기기 · 배너 걸기", async () => {
    const m = doorMeter();
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    for (const who of ["guest", "member1"] as const) {
      const b = await as(who);
      metering = m;
      m.reset();
      await b.call("get_viewer");
      await b.call("get_home");
      await b.call("list_themes");
      await b.call("list_boards");
      await b.call("list_widgets", "t-spring");
      await b.call("placed_sticker_list", "t-spring");
      take(`봄 나들이 홈 첫 화면(${who} · 붙인 스티커 포함)`);
      await b.call("list_widgets", "t-spring");
      take(`위젯 목록만(${who} · 배너창 view)`);
      await b.call("sticker_list", "t-spring");
      take(`스티커 보관함(${who})`);
      metering = null;
    }
    const o = await as("owner");
    metering = m;
    m.reset();
    const r = await o.call("placed_sticker_add", "t-spring", { sticker_id: "stk-sp-2", x: 10, y: 10, w: 80, rot: 0 });
    take("스티커 붙이기");
    await o.call("placed_sticker_update", (r.body.data as PlacedStickerItem).id, { x: 40 });
    take("붙인 스티커 옮기기");
    await o.call("link_banner_create", { img: null, name: "예산", url: "", bc: "#888888" });
    take("배너 걸기");
    metering = null;
    console.log(`[예산 B12] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(1)}KB`).join(" / ")}`);
    expect(used[0]![1].dbBytes).toBeLessThan(BUDGET.home.dbBytes);
    expect(used[3]![1].dbBytes).toBeLessThan(BUDGET.home.dbBytes);
    for (const [n, u] of used.slice(6)) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });
});
