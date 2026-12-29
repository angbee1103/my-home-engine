import { describe, expect, it } from "vitest";
import { say } from "@/features/world/set/fields";
import { SCREEN_FX_0 } from "@/lib/effects/config";
import { AL_0, alSetOf, checkAlSet, kindsOf } from "@/lib/world/alarms";
import { PALETTE_COLORS, SKIN_0, backdropOf, colorsOf, contrast, designDefault, designVars, outerDesign, readDesign, toneOf } from "@/lib/world/design";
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
