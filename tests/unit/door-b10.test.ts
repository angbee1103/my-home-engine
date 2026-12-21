import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { list_themes } from "@/lib/data/server/themes";
import { checkPlaces, colorSetName, copiedName } from "@/lib/data/widgetInput";
import { copyName } from "@/lib/data/themeInput";
import type { WidgetRow } from "@/lib/data/types";

/**
 * B10 — 브라우저 쪽 테마 목록 문(24 문서 R10 "바뀌지 않으면 다시 안 받기")과 두 문이 같이 쓰는 계산(lib/data/widgetInput.ts · themeInput.ts).
 * 서버 문 자체는 tests/db/themes.test.ts가 진짜 길로 봐요.
 */

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const THEMES = { main: "t-1", themes: [{ id: "t-1", name: "기본" }] };
let calls: unknown[][] = [];
let answers: unknown[] = [];

beforeEach(() => {
  calls = [];
  answers = [];
  vi.stubGlobal("window", { localStorage: new MemStorage() });
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    calls.push((JSON.parse(init.body) as { args: unknown[] }).args);
    const body = answers.shift();
    return { status: 200, json: async () => body };
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("테마 목록 — 받아 둔 판이 같으면 줄을 다시 안 받아요(R10)", () => {
  it("처음: 판 없이 묻고 · 받은 목록과 판을 이 기기에 둬요(판 · same은 화면으로 안 가요)", async () => {
    answers.push({ ok: true, data: { ...THEMES, stamp: "3:t-1" } });
    const r = await list_themes();
    expect(r).toEqual({ ok: true, data: THEMES });
    expect(calls).toEqual([[null]]);
    expect(JSON.parse((window as unknown as { localStorage: MemStorage }).localStorage.getItem(LOCAL_KEYS.themeCache.name)!)).toEqual({ stamp: "3:t-1", data: THEMES });
  });

  it("다음: 판을 보내고 · 같다는 답이면 받아 둔 목록을 그대로(호출 1번)", async () => {
    answers.push({ ok: true, data: { ...THEMES, stamp: "3:t-1" } }, { ok: true, data: { same: true, stamp: "3:t-1" } });
    await list_themes();
    const r = await list_themes();
    expect(r).toEqual({ ok: true, data: THEMES });
    expect(calls).toEqual([[null], ["3:t-1"]]);
  });

  it("판이 바뀌었으면 새 목록을 받아 다시 둬요 · 받아 둔 것이 깨졌으면 처음부터", async () => {
    const ls = (window as unknown as { localStorage: MemStorage }).localStorage;
    ls.setItem(LOCAL_KEYS.themeCache.name, "{깨진 글");
    const next = { main: "t-2", themes: [{ id: "t-2", name: "밤" }] };
    answers.push({ ok: true, data: { ...next, stamp: "4:t-2" } });
    expect(await list_themes()).toEqual({ ok: true, data: next });
    expect(calls).toEqual([[null]]);
    // 같다는 답인데 판이 다르면(다른 탭이 바꿈) 판 없이 한 번 더
    ls.setItem(LOCAL_KEYS.themeCache.name, JSON.stringify({ stamp: "1:t-1", data: THEMES }));
    answers.push({ ok: true, data: { same: true, stamp: "4:t-2" } }, { ok: true, data: { ...next, stamp: "4:t-2" } });
    expect(await list_themes()).toEqual({ ok: true, data: next });
    expect(calls.slice(1)).toEqual([["1:t-1"], [null]]);
  });

  it("거절 · 없음은 그대로 화면에(받아 둔 것을 안 바꿔요)", async () => {
    answers.push({ ok: false, error: "notfound" });
    expect(await list_themes()).toEqual({ ok: false, error: "notfound" });
    expect((window as unknown as { localStorage: MemStorage }).localStorage.getItem(LOCAL_KEYS.themeCache.name)).toBeNull();
  });
});

describe("두 문이 같이 쓰는 계산", () => {
  const w = (id: string, kind: WidgetRow["kind"] = "notice"): WidgetRow => ({ id, theme_id: "t", kind, layout: "text", name: id, out: true, x: 0, y: 0, w: 280, z: 1, color_mode: "follow", colors: null, on_mobile: true, mobile_ord: 1, cfg: {}, cfg_v: 1, created_at: "", deleted_at: null, deleted_by: null });
  const p = (id: string, x: number) => ({ id, out: true, x, y: 0, w: 280, z: 1, on_mobile: true, mobile_ord: 1 });

  it("배치 저장: 모르는 번호 · 같은 번호 두 번 · 모양이 틀린 칸이면 통째로 거절 · 바뀐 것이 없으면 changed false", () => {
    const mine = [w("a"), w("b")];
    expect(checkPlaces(mine, [p("a", 0)])!.changed).toBe(false);
    expect(checkPlaces(mine, [p("a", 10)])!.changed).toBe(true);
    expect(checkPlaces(mine, [p("zz", 10)])).toBeNull();
    expect(checkPlaces(mine, [p("a", 10), p("a", 20)])).toBeNull();
    expect(checkPlaces(mine, [{ ...p("a", 10), out: "yes" }])).toBeNull();
    expect(checkPlaces(mine, "글자")).toBeNull();
    expect(checkPlaces(mine, [p("a", 999999)])!.clean[0]!.x).toBe(6000);
  });

  it("이름: 컬러 세트 '내 세트 N' · 위젯 복제 · 테마 복사", () => {
    expect(colorSetName(undefined, ["내 세트 1"])).toBe("내 세트 2");
    expect(colorSetName("", ["내 세트 2", "x"])).toBe("내 세트 3");
    expect(colorSetName("  ", [])).toBeNull();
    expect(copiedName("배너", true)).toBe("배너 복사");
    expect(copiedName("배너", false)).toBe("배너");
    expect(copyName("기본", ["기본 복사"])).toBe("기본 복사 2");
  });
});
