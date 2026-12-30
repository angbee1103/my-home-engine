import { describe, expect, it } from "vitest";
import { say } from "@/features/world/set/fields";
import { CURSOR_0, SCREEN_FX_0 } from "@/lib/effects/config";
import { restsAt } from "@/lib/shell/cursorRest";
import { AL_0, alSetOf, checkAlSet, kindsOf } from "@/lib/world/alarms";
import { CUR_0, PALETTE_COLORS, SKIN_0, backdropOf, colorsOf, contrast, designDefault, designVars, outerDesign, readDesign, toneOf } from "@/lib/world/design";
import { checkField } from "@/lib/world/input";
import { WORLD_PALETTES, W_NOTIFY } from "@/lib/world/keys";

/** 플레이 화면의 배경 · 효과 · 다크 컬러칩 · 알림 기본값(W9-① · D11-W9-1) */
const d = (o: Record<string, unknown>) => readDesign({ ...designDefault(), ...o });

describe("배경 칸 읽기", () => {
  it("모르는 값 · 범위 밖은 처음 값 · 맞는 값은 그대로", () => {
    for (const x of [null, {}, { bg: "a.png", bgDim: 90, bgTr: -1, fx: "snow", dark: { pal: "없는 색" } }, { bg: { file: "../x" }, bgDim: 1.5, bgTr: "3", fx: { p: "없음" }, dark: [] }]) expect(readDesign(x), JSON.stringify(x)).toMatchObject(SKIN_0);
    const fx = { ...SCREEN_FX_0, p: "petal", layer: "front" };
    expect(d({ bg: { file: "f-1", x: 1 }, bgDim: 0, bgTr: 40, fx, dark: { pal: "wine", cust: null, y: 2 } })).toMatchObject({ bg: { file: "f-1" }, bgDim: 0, bgTr: 40, fx, dark: { pal: "wine", cust: null } });
    // 입자도 필터도 없으면 비운 것
    expect(d({ fx: { ...SCREEN_FX_0, p: "none", f: "none", amt: 9 } }).fx).toBeNull();
  });
  it("배경 그림의 자리 — PC와 폰 따로 · 손대지 않은 쪽은 안 적고 · 틀린 값은 범위 안으로", () => {
    const at = (o: object) => ({ zoom: 100, x: 50, y: 50, ...o });
    expect(d({ bg: { file: "f-1", pc: at({ x: 0 }), mob: at({}), etc: 1 } }).bg).toEqual({ file: "f-1", pc: at({ x: 0 }) });
    expect(d({ bg: { file: "f-1", pc: "url(x)", mob: at({ y: 100, zoom: 150 }) } }).bg).toEqual({ file: "f-1", mob: at({ y: 100, zoom: 150 }) });
    expect(d({ bg: { file: "f-1", pc: { zoom: 1, x: -5, y: 999 } } }).bg!.pc).toEqual({ zoom: 100, x: 0, y: 100 });
    expect(checkField("bg", { file: "f-1", mob: at({ x: 10 }) })).toEqual({ value: { file: "f-1", mob: at({ x: 10 }) } });
    expect([checkField("bg", null), checkField("bg", "f-1"), checkField("bg", { file: "a b" })]).toEqual([{ value: null }, null, null]);
  });
  it("장소의 그림이 먼저 · 없으면 세계의 그림", () => {
    expect([backdropOf(d({ bg: { file: "w" } }), { file: "p" }), backdropOf(d({ bg: { file: "w" } })), backdropOf(d({}))]).toEqual([{ file: "p" }, { file: "w" }, null]);
  });
  it("칸 투명도: 0이면 변수가 없고(칸은 그대로 불투명) · 올리면 칸 색이 그만큼 비쳐요", () => {
    expect(designVars(d({}))["--w-pn"]).toBeUndefined();
    expect(designVars(d({ pal: "wine", bgTr: 40 }))["--w-pn"]).toBe("color-mix(in srgb, #271d21 60%, transparent)");
  });
});

describe("라이트 / 다크", () => {
  const two = d({ pal: "rose", bg: { file: "w" }, bgTr: 10, dark: { pal: "teal", cust: { bg: "#000000", sf: "#111111", tx: "#eeeeee", ac: "#ff00ff" } } });
  it("바뀌는 것은 색뿐 · 다크를 비운 세계는 늘 라이트", () => {
    expect(toneOf(two, false)).toBe(two);
    expect({ ...toneOf(two, true), pal: two.pal, cust: two.cust }).toEqual(two);
    expect(colorsOf(toneOf(two, true))).toEqual({ bg: "#000000", sf: "#111111", tx: "#eeeeee", ac: "#ff00ff", wn: PALETTE_COLORS.teal.wn });
    expect([designVars(toneOf(two, false))["--w-scheme"], designVars(toneOf(two, true))["--w-scheme"]]).toEqual(["light", "dark"]);
    expect(toneOf(d({}), true)).toEqual(d({}));
  });
  it("플레이 화면 밖에는 배경 · 효과 · 다크가 안 가요", () => {
    expect(outerDesign(two)).toMatchObject({ pal: "rose", ...SKIN_0 });
  });
  it("샘플 일곱은 어느 쪽에 골라도 글자 4.5 · 강조와 경고 3 이상(칸 색 위에서 · D1 CONTRAST)", () => {
    for (const p of WORLD_PALETTES) {
      const c = PALETTE_COLORS[p];
      expect(contrast(c.tx, c.sf), `${p} 글자`).toBeGreaterThanOrEqual(4.5);
      for (const k of ["ac", "wn"] as const) expect(contrast(c[k], c.sf), `${p} ${k}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("알림 기본값", () => {
  it("없는 칸은 켬 · 여덟 칸이 모두 켬 / 끔이어야 저장돼요", () => {
    expect(alSetOf({ al: { msg: false, call: "x" } })).toEqual({ ...AL_0, msg: false });
    expect([checkAlSet({ ...AL_0, vote: false }), checkAlSet({}), checkAlSet({ ...AL_0, extra: true }), checkAlSet(null)]).toEqual([{ ...AL_0, vote: false }, null, null, null]);
  });
  it("그 사람이 정한 것 → GM의 기본값 → 켬 · 승인 부탁은 GM 기본값이 없어요", () => {
    const got = kindsOf({ msg: false, done: false, ask: false }, { w_done: true, w_vote: false });
    expect(got).toEqual({ ...Object.fromEntries(W_NOTIFY.map((k) => [k, true])), w_msg: false, w_vote: false });
    expect(kindsOf(undefined, undefined)).toEqual(Object.fromEntries(W_NOTIFY.map((k) => [k, true])));
  });
});

it("바뀐 것 줄의 글", () => {
  expect([say("bg", null), say("bg", { file: "x" }), say("bgDim", 35), say("bgTr", 0)]).toEqual(["없음", "그림", "35%", "0%"]);
  expect([say("fx", null), say("fx", { ...SCREEN_FX_0, p: "petal", f: "scan" }), say("dark", null), say("dark", { pal: "wine", cust: null })]).toEqual(["없음", expect.stringContaining(" · "), "없음", expect.any(String)]);
  expect([say("al", AL_0), say("al", { ...AL_0, call: false })]).toEqual(["모두 켬", "끔: 내 캐릭터 불림 (@이름)"]);
});

describe("마우스 커서(28 문서 8-11 · 2026-12-30)", () => {
  const own = { at: "own", cfg: { ...CURSOR_0, shape_on: true, scope: "all", mine: { n: { file: "c-1" }, h: null, p: null } } };
  it("칸이 없는 세계 · 모르는 값 = 기본 커서 · 이 세계 커서가 아니면 칸과 그림을 안 들고 있어요 · 나오는 곳은 늘 all", () => {
    for (const x of [undefined, null, "own", { at: "어디나" }, { at: "sys", cfg: own.cfg }]) expect(d({ cur: x }).cur, JSON.stringify(x)).toEqual(CUR_0);
    expect(d({ cur: { at: "home", cfg: own.cfg } }).cur).toEqual({ at: "home", cfg: null });
    expect(d({ cur: { at: "own", cfg: { ...own.cfg, scope: "home" } } }).cur).toEqual(own);
  });
  it("저장 검사 — 모자란 칸 · 모르는 칸 · 범위 밖 · 기본 커서에 딸려 온 칸 = 거절", () => {
    expect([checkField("cur", { at: "sys", cfg: null }), checkField("cur", { at: "home", cfg: null }), checkField("cur", own)]).toEqual([{ value: CUR_0 }, { value: { at: "home", cfg: null } }, { value: own }]);
    const bad = [null, "own", { at: "own" }, { at: "own", cfg: null }, { at: "own", cfg: { shape_on: true } }, { at: "own", cfg: { ...own.cfg, csz: 9999 } }, { at: "own", cfg: { ...own.cfg, url: "x" } }, { at: "sys", cfg: own.cfg }, { ...own, etc: 1 }, { at: "own", cfg: { ...own.cfg, mine: { n: "a.png", h: null, p: null } } }];
    for (const x of bad) expect(checkField("cur", x), JSON.stringify(x)).toBeNull();
  });
  it("플레이 화면 밖에는 그림이 안 가고 \"홈 커서 그대로\"인지만 가요", () => {
    expect([outerDesign(d({ cur: own })).cur, outerDesign(d({ cur: { at: "home", cfg: null } })).cur]).toEqual([CUR_0, { at: "home", cfg: null }]);
    expect([say("cur", CUR_0), say("cur", own)]).toEqual(["기본 커서", "이 세계 커서"]);
  });
  it("홈 커서가 쉬는 곳 — 세계의 안 주소는 처음부터 쉬고 · 화면이 \"홈 커서 그대로\"라고 하면 나와요 · 게시판 주소는 화면이 알릴 때만", () => {
    const at = (p: string, home = 0, rest = 0) => restsAt(p, { home, rest });
    expect(["/b/b1/w1/play", "/b/b1/w1/char", "/b/b1/w1/lists", "/b/b1/w1/places"].map((p) => [at(p), at(p, 1)])).toEqual(Array(4).fill([true, false]));
    expect([at("/"), at("/b/b1"), at("/b/b1/p1"), at("/b/b1/p1/log"), at("/b/b1", 0, 1)]).toEqual([false, false, false, false, true]);
  });
});
