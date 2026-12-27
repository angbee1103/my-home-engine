import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { FX_ENGINE } from "@/lib/config/limits";
import type { FileRow, Result } from "@/lib/data/types";
import { checkCursorPatch, checkScreenFxPatch, CURSOR_0, mineHotOf, readCursor, readScreenFx, SCREEN_FX_0 } from "@/lib/effects/config";
import { CursorEngine } from "@/lib/effects/cursorEngine";
import { particleCount, ScreenEngine } from "@/lib/effects/screenEngine";
import { cursorSvg, mixHex } from "@/lib/effects/shapes";
import { resolvePostFx } from "@/components/effects/ThemeEffects";
import { cursorBox, cursorLook } from "@/components/effects/CursorFx";
import { CUSTOM_FX_0 } from "@/lib/fx";

/**
 * F19 ② — 커서 이펙트 · 화면 효과(시안 8-23 ~ 8-26 · D4 3-12 · 5-7 · D5 5-3).
 * 누가 무엇을:
 * - 테마의 화면 효과 · 커서는 홈을 보는 누구나 읽어요(테마에 숨길 것을 두지 않아요).
 * - 고치기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(theme.manage) — 손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 거절.
 * - 그림 칸(내 그림 입자 · 진짜 눈 · 커서 내 그림)은 직접 올린 내 그림만 → 꾸밈 그림(공개 통). 앨범 글 · 남의 그림 거절.
 *   진짜 눈(ovl)만 영상(mp4 · webm)도 받아요.
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
function tempFile(id: string, owner: string, type = "image/png", name = `${id}.png`): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 100, w: 10, h: 10, name, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}
const P = THEMES.paper;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("설정 모양(D5 5-3 · 시안 8-23 · 8-25의 cfg)", () => {
  it("화면 효과 읽기는 너그럽게 — 옛 { p, f } · 시안의 \"off\" · 모르는 값 · 범위 밖 · 색 코드가 아닌 색은 처음 값", () => {
    expect(readScreenFx({ p: "snowdot", f: "noise" })).toEqual({ ...SCREEN_FX_0, p: "snowdot", f: "noise" });
    expect(readScreenFx({ p: "off" }).p).toBe("none");
    expect(readScreenFx(null)).toEqual(SCREEN_FX_0);
    const r = readScreenFx({ p: "laser", amt: 99, size: -3, c1: "red;} body{display:none", dir: "sideways", mine: { album_post: "p-1" }, ovl: { file: "f-ok" } });
    expect(r.p).toBe("none");
    expect(r.amt).toBe(10);
    expect(r.size).toBe(4);
    expect(r.c1).toBe(SCREEN_FX_0.c1);
    expect(r.dir).toBe("down");
    expect(r.mine).toBeNull();
    expect(r.ovl).toEqual({ file: "f-ok" });
  });
  it("화면 효과 검사는 엄하게 — 모르는 칸 · 범위 밖 · 소수 · CSS 끼워 넣기 색 · 앨범 글 그림 거절", () => {
    expect(checkScreenFxPatch({ p: "heart", f: "track", tb_n: 6, tb_c: "#AABBCC" }).ok).toBe(true);
    expect(checkScreenFxPatch({ extra: 1 })).toEqual({ ok: false, field: "extra" });
    expect(checkScreenFxPatch({ amt: 11 })).toEqual({ ok: false, field: "amt" });
    expect(checkScreenFxPatch({ speed: 2.5 })).toEqual({ ok: false, field: "speed" });
    expect(checkScreenFxPatch({ c1: "url(x)" })).toEqual({ ok: false, field: "c1" });
    expect(checkScreenFxPatch({ mine: { album_post: "p" } })).toEqual({ ok: false, field: "mine" });
    expect(checkScreenFxPatch({ crt_len: 41 })).toEqual({ ok: false, field: "crt_len" });
    expect(checkScreenFxPatch({ v: 2 })).toEqual({ ok: false, field: "v" });
    expect(checkScreenFxPatch(null).ok).toBe(false);
  });
  it("커서 읽기 · 검사 — 세 때(평소 · 버튼 위 · 누를 때)는 셋 다 있어야 · 모양 이름 · 범위", () => {
    expect(readCursor({ shape_on: true, sh: { n: "ring", h: "zzz" } })).toMatchObject({ shape_on: true, sh: { n: "ring", h: "hand", p: "tak" } });
    expect(readCursor(undefined)).toEqual(CURSOR_0);
    expect(checkCursorPatch({ sh: { n: "ring", h: "ring", p: "ring" }, csz: 80, life: 3 }).ok).toBe(true);
    expect(checkCursorPatch({ sh: { n: "ring" } })).toEqual({ ok: false, field: "sh" });
    expect(checkCursorPatch({ sh: { n: "ring", h: "ring", p: "ring", x: "ring" } })).toEqual({ ok: false, field: "sh" });
    expect(checkCursorPatch({ csz: 81 })).toEqual({ ok: false, field: "csz" });
    expect(checkCursorPatch({ scope: "board" })).toEqual({ ok: false, field: "scope" });
    expect(checkCursorPatch({ mine: { n: { album_post: "p" }, h: null, p: null } })).toEqual({ ok: false, field: "mine" });
  });
  it("내 그림의 누르는 점(mine_hot — B10 뒤 커서 고침): 없으면 왼쪽 위 · 읽기는 0 ~ 1로 맞춤 · 검사는 엄하게", () => {
    expect(readCursor(undefined).mine_hot).toBeUndefined();
    expect(mineHotOf(CURSOR_0, "n")).toEqual([0, 0]);
    expect(readCursor({ mine_hot: { n: [0.5, 1], h: [2, -1], p: "x" } }).mine_hot).toEqual({ n: [0.5, 1], h: [1, 0], p: [0, 0] });
    expect(readCursor({ mine_hot: { n: [0.12345, 0.5] } }).mine_hot?.n).toEqual([0.123, 0.5]);
    expect(checkCursorPatch({ mine_hot: { n: [0, 0], h: [0.5, 0.5], p: [1, 0.25] } }).ok).toBe(true);
    expect(checkCursorPatch({ mine_hot: { n: [0, 0], h: [0.5, 0.5] } })).toEqual({ ok: false, field: "mine_hot" });
    expect(checkCursorPatch({ mine_hot: { n: [0, 1.5], h: [0, 0], p: [0, 0] } })).toEqual({ ok: false, field: "mine_hot" });
    expect(checkCursorPatch({ mine_hot: { n: [0.12345, 0], h: [0, 0], p: [0, 0] } })).toEqual({ ok: false, field: "mine_hot" });
    expect(checkCursorPatch({ mine_hot: { n: [0, 0, 0], h: [0, 0], p: [0, 0] } })).toEqual({ ok: false, field: "mine_hot" });
    expect(checkCursorPatch({ mine_hot: { n: ["0", 0], h: [0, 0], p: [0, 0] } })).toEqual({ ok: false, field: "mine_hot" });
  });
  it("내 그림 커서는 원래 비율 그대로(긴 변 = 커서 크기) · 누르는 점은 설정에서", () => {
    const c = { ...CURSOR_0, shape_on: true, sh: { n: "mine", h: "hand", p: "tak" } as const, mine_hot: { n: [0.25, 1] as [number, number], h: [0, 0] as [number, number], p: [0, 0] as [number, number] } };
    const col = { ac: "#c4553f", tx: "#111111", sf: "#ffffff", bg: "#eeeeee" };
    const look = cursorLook(c, col, "n", { url: "https://x/a.png", w: 40, h: 20 });
    expect(look).toMatchObject({ hot: [0.25, 1], ar: 2 });
    expect(cursorBox(32, look.ar)).toEqual([32, 16]);
    expect(cursorBox(32, 0.5)).toEqual([16, 32]);
    // 그림을 아직 못 받았으면 기본 화살표(그 화살표의 누르는 점)
    expect(cursorLook(c, col, "n", null).ar).toBe(1);
  });
  it("커서 SVG에는 색 코드만 들어가요(다른 글자가 끼면 처음 색)", () => {
    const s = cursorSvg("tak", { ac: '"/><script>', tx: "#111111", sf: "#ffffff" });
    expect(s).not.toContain("<script>");
    expect(s).toContain("#c4553f");
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });
});

describe("누가 읽고 누가 고치나", () => {
  it("테마의 화면 효과 · 커서는 손님도 받아요(처음 모습의 예시)", async () => {
    for (const who of ["guest", "pending", "world", "member1", "co", "owner"] as const) {
      as(who);
      const list = ok(await door.list_themes());
      const night = list.themes.find((t) => t.id === THEMES.night)!;
      expect(readScreenFx(night.fx).p).toBe("snowreal");
      expect(readCursor(night.cursor).scope).toBe("all");
    }
  });
  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 못 고쳐요", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect(await door.theme_update(P, { fx: { p: "heart" } })).toMatchObject({ ok: false, error: "forbidden" });
      expect(await door.theme_update(P, { cursor: { trail_on: false } })).toMatchObject({ ok: false, error: "forbidden" });
    }
    as("co");
    ok(await door.theme_update(P, { fx: { p: "petal" } }));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect(await door.theme_update(P, { fx: { p: "heart" } })).toMatchObject({ ok: false, error: "forbidden" });
  });
  it("보낸 칸만 바뀌고 나머지는 그대로 · 잘못된 칸은 이름을 알려 줘요", async () => {
    as("owner");
    const before = readScreenFx(getDb().themes.find((t) => t.id === P)!.fx);
    const t = ok(await door.theme_update(P, { fx: { p: "rain", ripple: false } }));
    expect(t.fx).toEqual({ ...before, p: "rain", ripple: false });
    expect(await door.theme_update(P, { fx: { amt: 0 } })).toMatchObject({ ok: false, fields: ["fx.amt"] });
    const c = ok(await door.theme_update(P, { cursor: { scope: "all", ck: "heart" } }));
    expect(c.cursor).toMatchObject({ scope: "all", ck: "heart", shape_on: true });
    expect(await door.theme_update(P, { cursor: { tr: "laser" } as never })).toMatchObject({ ok: false, fields: ["cursor.tr"] });
  });
  it("그림 칸: 내가 올린 그림 → 꾸밈 그림 · 남의 그림 · 앨범 글 거절 · 영상은 진짜 눈에만", async () => {
    as("owner");
    tempFile("f-fx-mine", PEOPLE.owner);
    tempFile("f-fx-other", PEOPLE.member1);
    tempFile("f-fx-vid", PEOPLE.owner, "video/mp4", "IMG_0012");
    tempFile("f-cur-vid", PEOPLE.owner, "video/webm", "c.webm");
    ok(await door.theme_update(P, { fx: { p: "mine", mine: { file: "f-fx-mine" } } }));
    expect(getDb().files.find((f) => f.id === "f-fx-mine")?.state).toBe("decor");
    // 이미 이 테마가 쓰는 그림은 다시 보내도 돼요(커서 칸에 같은 그림)
    ok(await door.theme_update(P, { cursor: { mine: { n: { file: "f-fx-mine" }, h: null, p: null }, sh: { n: "mine", h: "hand", p: "tak" } } }));
    const hot = ok(await door.theme_update(P, { cursor: { mine_hot: { n: [0.5, 0], h: [0, 0], p: [1, 1] } } }));
    expect(readCursor(hot.cursor).mine_hot).toEqual({ n: [0.5, 0], h: [0, 0], p: [1, 1] });
    expect((await door.theme_update(P, { fx: { mine: { file: "f-fx-other" } } })).ok).toBe(false);
    expect(getDb().files.find((f) => f.id === "f-fx-other")?.state).toBe("temp");
    expect((await door.theme_update(P, { cursor: { tr_mine: { file: "f-cur-vid" } } })).ok).toBe(false);
    ok(await door.theme_update(P, { fx: { p: "overlay", ovl: { file: "f-fx-vid" } } }));
    expect(getDb().files.find((f) => f.id === "f-fx-vid")?.state).toBe("decor");
    const album = getDb().posts.find((p) => p.kind === "album" && p.vis === "all")!;
    expect((await door.theme_update(P, { fx: { mine: { album_post: album.id } as never } })).ok).toBe(false);
    // 꾸밈 그림이 되면 손님도 주소를 받아요(테마는 누구나 봐서)
    as("guest");
    const pic = ok(await door.file_url({ file: "f-fx-mine" }));
    expect(pic.video).toBeUndefined();
    // 영상인지는 형식으로 알려 줘요 — 이름에 .mp4가 없어도(폰에서 고른 영상 · 2026-12-28)
    expect(ok(await door.file_url({ file: "f-fx-vid" })).video).toBe(true);
  });
});

describe("글마다의 화면 효과를 테마에 맞춰 풀기(lib/fx.ts { mode, p, f, amt, speed, col, c1, c2 })", () => {
  it("테마 따라가기 = 테마 그대로 · 끄기 = 없음 · 직접 고르기 = 입자 · 필터 · 양 · 속도 · 색은 글의 것, 나머지는 테마 것", () => {
    const theme = { ...SCREEN_FX_0, p: "snowdot" as const, amt: 8, speed: 9, size: 20, sway: 2, layer: "front" as const, col: "grad" as const, c1: "#111111", c2: "#222222" };
    expect(resolvePostFx({ mode: "theme" }, theme)).toBe(theme);
    expect(resolvePostFx(undefined, theme)).toBe(theme);
    expect(resolvePostFx({ mode: "off" }, theme)).toBeNull();
    // 글에 양 · 색을 안 적은 옛 자료 → 직접 고르기의 처음 값(테마 것이 아니라)
    expect(resolvePostFx({ mode: "custom", p: "petal", f: "scan" }, theme)).toEqual({
      ...theme,
      p: "petal",
      f: "scan",
      amt: CUSTOM_FX_0.amt,
      speed: CUSTOM_FX_0.speed,
      col: CUSTOM_FX_0.col,
      c1: CUSTOM_FX_0.c1,
      c2: CUSTOM_FX_0.c2,
    });
    const r = resolvePostFx({ mode: "custom", p: "heart", f: "none", amt: 2, speed: 7, col: "grad", c1: "#ff0000", c2: "#0000ff" }, theme);
    expect(r).toMatchObject({ p: "heart", amt: 2, speed: 7, col: "grad", c1: "#ff0000", c2: "#0000ff" });
    // 크기 · 흔들림 · 위젯 앞뒤는 테마 것
    expect(r).toMatchObject({ size: 20, sway: 2, layer: "front" });
    expect(resolvePostFx({ mode: "theme" }, null)).toBeNull();
  });
});

describe("그리는 쪽(입자 수 · 움직임 — Canvas 없이)", () => {
  it("입자 수: 양 · 넓이에 따라 · 폰은 절반 · 끝값", () => {
    const a = particleCount("snowdot", 5, 900, 700, false);
    expect(a).toBe(40);
    expect(particleCount("snowdot", 5, 900, 700, true)).toBe(20);
    expect(particleCount("snowreal", 10, 4000, 3000, false)).toBe(FX_ENGINE.maxParticles);
    expect(particleCount("meteor", 1, 100, 100, false)).toBe(3);
  });
  it("깊이 있는 눈: 어느 방향이든 오래 두어도 화면에 계속 있어요 · 위로면 위로 가요(2026-12-28)", () => {
    for (const dir of ["down", "up", "wl", "wr"] as const) {
      let seed = 7;
      const e = new ScreenEngine(() => ((seed = (seed * 16807) % 2147483647) / 2147483647));
      const c = { ...SCREEN_FX_0, p: "snowreal" as const, dir, speed: 6 };
      const ps = () => (e as unknown as { ps: { y: number; vy: number }[] }).ps;
      for (let i = 0; i < 6000; i++) e.frame(null, c, "#c4553f", 900, 700, false);
      expect(ps().filter((p) => p.y > 0 && p.y < 700).length / e.count, dir).toBeGreaterThan(0.6);
      expect(ps().every((p) => (dir === "up" ? p.vy < 0 : p.vy > 0)), dir).toBe(true);
    }
  });
  it("입자 없음 · 진짜 눈(겹) · 폰에서 끔이면 입자를 안 만들어요 · 비켜 가기", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const e = new ScreenEngine(rand);
    e.frame(null, { ...SCREEN_FX_0, p: "none" }, "#c4553f", 900, 700, false);
    expect(e.count).toBe(0);
    e.frame(null, { ...SCREEN_FX_0, p: "overlay" }, "#c4553f", 900, 700, false);
    expect(e.count).toBe(0);
    e.frame(null, { ...SCREEN_FX_0, p: "heart", mob: false }, "#c4553f", 900, 700, true);
    expect(e.count).toBe(0);
    e.frame(null, { ...SCREEN_FX_0, p: "heart" }, "#c4553f", 900, 700, false);
    expect(e.count).toBe(40);
    for (let i = 0; i < 200; i++) e.frame(null, { ...SCREEN_FX_0, p: "rain", ripple: true, mouse: "avoid" }, "#c4553f", 900, 700, false);
    expect(e.count).toBe(particleCount("rain", 5, 900, 700, false));
  });
  it("커서: 일정 거리마다 자국 · 별 팡 아홉 · 물결 두 겹 · 시간이 지나면 사라짐", () => {
    const e = new CursorEngine(() => 0.5);
    const c = { ...CURSOR_0, trail_on: true, tr: "star4" as const, amt: 6, life: 10 };
    expect(e.move(c, "#c4553f", 0, 0, 0)).toBe(true);
    expect(e.move(c, "#c4553f", 5, 0, 10)).toBe(false);
    expect(e.move(c, "#c4553f", 30, 0, 20)).toBe(true);
    expect(e.count).toBe(2);
    e.press({ ...c, ck: "star" }, "#c4553f", 10, 10, 30);
    expect(e.count).toBe(11);
    e.press({ ...c, ck: "ripple" }, "#c4553f", 10, 10, 30);
    expect(e.count).toBe(13);
    e.frame(null, 5000, 100, 100);
    expect(e.busy).toBe(false);
  });
});

describe("가짜 자료 모양 24 → 25(직접 고른 효과 그대로)", () => {
  it("처음 모습의 테마 중 효과가 처음 그대로인 것 · 커서 칸이 없는 것에만 예시 · 고른 입자 · 필터는 그대로", () => {
    const seed = buildSeed();
    const themes = seed.themes.map((t) => {
      const { cursor: _c, ...rest } = t;
      void _c;
      return { ...rest, fx: t.id === THEMES.spring ? { p: "petal", f: "scan" } : { p: "none", f: "none" } };
    });
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify({ ...seed, v: 24, themes }));
    const d = getDb();
    expect(d.v).toBe(31);
    const spring = d.themes.find((t) => t.id === THEMES.spring)!;
    expect(spring.fx).toEqual({ ...SCREEN_FX_0, p: "petal", f: "scan" });
    expect(d.themes.find((t) => t.id === THEMES.night)!.fx.p).toBe("snowreal");
    expect(readCursor(d.themes.find((t) => t.id === P)!.cursor).shape_on).toBe(true);
    // 다른 자료는 그대로
    expect(d.posts.length).toBe(seed.posts.length);
  });
});
