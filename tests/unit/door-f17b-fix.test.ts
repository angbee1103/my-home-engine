import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import type { CalendarMonth, Result, WidgetItem } from "@/lib/data/types";
import { holidaysOf } from "@/lib/widgets/holidays";
import { monthPic } from "@/lib/widgets/calendarMath";
import { checkGallery, fixLink, cleanLink, readGallery, MINE_LOOK_0 } from "@/lib/widgets/content";
import { todayKey } from "@/lib/widgets/ddayMath";

/**
 * F17 ② 확인 뒤 고친 것(23-F17b 6장):
 * - 공휴일 표 "(나)" — 음력 공휴일 · 노동절 · 제헌절 · 선거일 · 대체공휴일. 월력요항(2026 · 2027)과 똑같은지.
 * - 날짜 스티커 크기 · 자리(calendar_sticker_look) — 누가 · 범위 · 없는 날 · 스티커를 바꿔도 크기 · 자리는 그대로.
 * - 캘린더 "앨범에서 달마다": 태그가 비면 게시판의 사진 전부 · 예시 "달마다 직접" 사진.
 * - 미니갤러리 골라 넣은 사진의 맞춤 · 배너 주소 다듬기.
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
const YM = todayKey().slice(0, 7);
const month = async (ym = YM): Promise<CalendarMonth> => ok(await door.calendar_month(ym));
const calWidget = async (): Promise<WidgetItem> => ok(await door.list_widgets(THEMES.paper)).widgets.find((w) => w.kind === "calendar")!;
const list = (y: number) => [...holidaysOf(y)].map(([d, n]) => `${d.slice(5)} ${n}`);

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("공휴일 표(나)", () => {
  it("2026 = 월력요항 그대로(노동절 · 제헌절 · 지방선거 · 대체공휴일 넷)", () => {
    expect(list(2026)).toEqual([
      "01-01 신정",
      "02-16 설날 연휴",
      "02-17 설날",
      "02-18 설날 연휴",
      "03-01 삼일절",
      "03-02 대체공휴일",
      "05-01 노동절",
      "05-05 어린이날",
      "05-24 부처님오신날",
      "05-25 대체공휴일",
      "06-03 지방선거일",
      "06-06 현충일",
      "07-17 제헌절",
      "08-15 광복절",
      "08-17 대체공휴일",
      "09-24 추석 연휴",
      "09-25 추석",
      "09-26 추석 연휴",
      "10-03 개천절",
      "10-05 대체공휴일",
      "10-09 한글날",
      "12-25 성탄절",
    ]);
  });
  it("2027 = 월력요항 그대로(대체공휴일 일곱)", () => {
    const subs = list(2027).filter((x) => x.endsWith("대체공휴일")).map((x) => x.slice(0, 5));
    expect(subs).toEqual(["02-09", "05-03", "07-19", "08-16", "10-04", "10-11", "12-27"]);
    expect(list(2027)).toHaveLength(24);
  });
  it("겹치면 이름을 잇고 대체공휴일 하루 · 노동절 · 제헌절은 2026년부터", () => {
    expect(holidaysOf(2025).get("2025-05-05")).toBe("어린이날 · 부처님오신날");
    expect(holidaysOf(2025).get("2025-05-06")).toBe("대체공휴일");
    expect(holidaysOf(2028).get("2028-10-03")).toBe("개천절 · 추석");
    expect(holidaysOf(2028).get("2028-10-05")).toBe("대체공휴일");
    expect(holidaysOf(2025).has("2025-05-01")).toBe(false);
    expect(holidaysOf(2025).has("2025-07-17")).toBe(false);
    // 표에 없는 해: 양력 고정일과 그 대체공휴일만
    expect(holidaysOf(2040).get("2040-12-25")).toBe("성탄절");
    expect([...holidaysOf(2040).values()].some((n) => n.startsWith("설날"))).toBe(false);
  });
  it("2024 · 2029 대체공휴일", () => {
    expect(list(2024).filter((x) => x.endsWith("대체공휴일")).map((x) => x.slice(0, 5))).toEqual(["02-12", "05-06"]);
    expect(list(2029).filter((x) => x.endsWith("대체공휴일")).map((x) => x.slice(0, 5))).toEqual(["05-07", "05-21", "09-24"]);
  });
});

describe("날짜 스티커 크기 · 자리", () => {
  it("주인 · 테마 맡은 공동 작성자만 · 멤버와 손님은 막힘", async () => {
    as("owner");
    const s = (await month()).stickers[0]!;
    expect(s).toMatchObject({ size: expect.any(Number), x: 50, y: 50 });
    expect(ok(await door.calendar_sticker_look(s.date, { size: 180, x: 70, y: 20 }))).toEqual({ date: s.date, size: 180, x: 70, y: 20 });
    expect((await month()).stickers.find((x) => x.date === s.date)).toMatchObject({ size: 180, x: 70, y: 20 });
    for (const who of ["guest", "member1"] as const) {
      as(who);
      const r = await door.calendar_sticker_look(s.date, { size: 100, x: 50, y: 50 });
      expect(r.ok).toBe(false);
    }
  });
  it("범위 밖 · 모르는 칸 · 소수 · 스티커 없는 날은 거절", async () => {
    as("owner");
    const s = (await month()).stickers[0]!;
    for (const bad of [{ size: 20, x: 50, y: 50 }, { size: 400, x: 50, y: 50 }, { size: 100, x: -1, y: 50 }, { size: 100, x: 50, y: 101 }, { size: 100.5, x: 50, y: 50 }, { size: 100, x: 50, y: 50, rot: 3 }, null, "big"]) {
      const r = await door.calendar_sticker_look(s.date, bad);
      expect(r.ok, JSON.stringify(bad)).toBe(false);
    }
    const r = await door.calendar_sticker_look(`${YM}-28`, { size: 100, x: 50, y: 50 });
    expect(r).toMatchObject({ ok: false, error: "notfound" });
  });
  it("같은 날 스티커를 바꿔도 맞춘 크기 · 자리는 그대로 · 새로 붙이면 처음 크기", async () => {
    as("owner");
    const s = (await month()).stickers[0]!;
    ok(await door.calendar_sticker_look(s.date, { size: 220, x: 10, y: 90 }));
    ok(await door.calendar_sticker_set(s.date, "star"));
    expect((await month()).stickers.find((x) => x.date === s.date)).toMatchObject({ sticker: "star", size: 220, x: 10, y: 90 });
    ok(await door.calendar_sticker_set(`${YM}-28`, "spark"));
    expect((await month()).stickers.find((x) => x.date === `${YM}-28`)).toMatchObject({ size: 100, x: 50, y: 50 });
  });
});

describe("캘린더 사진", () => {
  it("앨범에서 달마다: 태그가 비면 게시판의 볼 수 있는 사진 전부 · 손님은 앨범을 못 보면 0", async () => {
    as("member1");
    const w = await calWidget();
    expect(w.view?.cal_photos?.length ?? 0).toBeGreaterThan(0);
    as("guest");
    expect((await calWidget()).view?.cal_photos ?? []).toEqual([]);
  });
  it("달마다 직접 넣기 예시: 이달 · 다음 달 사진(꾸밈 그림)", async () => {
    as("owner");
    const cfg = (await calWidget()).cfg as { months: Record<string, unknown> };
    expect(Object.keys(cfg.months)).toContain(YM);
    const files = getDb().files.filter((f) => f.id.startsWith("f-w-cal-"));
    expect(files.map((f) => f.state)).toEqual(["decor", "decor"]);
  });
  it("달마다 돌려 쓰기는 한 곳에서(위젯 · 설정이 같은 사진)", () => {
    expect(monthPic([], "2026-12")).toBeNull();
    expect(monthPic(["a", "b", "c"], "2026-12")).toBe(monthPic(["a", "b", "c"], "2026-12"));
    expect(monthPic(["a", "b"], "2026-12")).not.toBe(monthPic(["a", "b"], "2027-01"));
  });
});

describe("가짜 자료 모양 21 → 22", () => {
  it("스티커에 처음 크기 · 자리 · 달마다 사진 예시는 비어 있을 때만 · 직접 넣은 달 사진은 그대로", () => {
    const seed = buildSeed();
    const widgets = seed.widgets.map((w) => (w.kind === "calendar" && w.theme_id === THEMES.paper ? { ...w, cfg: {} } : w));
    const old: Record<string, unknown> = {
      ...seed,
      v: 21,
      widgets,
      files: seed.files.filter((f) => !f.id.startsWith("f-w-cal-")),
      calendar_stickers: [{ date: `${YM}-05`, sticker: "ring" }],
    };
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.calendar_stickers).toEqual([{ date: `${YM}-05`, sticker: "ring", size: 100, x: 50, y: 50 }]);
    const cal = d.widgets.find((w) => w.kind === "calendar" && w.theme_id === THEMES.paper)!;
    expect(Object.keys((cal.cfg as { months: object }).months)).toContain(YM);
    expect(d.files.filter((f) => f.id.startsWith("f-w-cal-")).every((f) => f.widget_id === cal.id)).toBe(true);

    _resetAllForTests();
    const mine = { file: "f-w-banner-1" };
    const kept = seed.widgets.map((w) => (w.kind === "calendar" && w.theme_id === THEMES.paper ? { ...w, cfg: { months: { "2026-01": mine } } } : w));
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify({ ...seed, v: 21, widgets: kept, files: seed.files.filter((f) => !f.id.startsWith("f-w-cal-")) }));
    const d2 = getDb();
    const cal2 = d2.widgets.find((w) => w.kind === "calendar" && w.theme_id === THEMES.paper)!;
    expect((cal2.cfg as { months: object }).months).toEqual({ "2026-01": mine });
    expect(d2.files.some((f) => f.id.startsWith("f-w-cal-"))).toBe(false);
  });
});

describe("미니갤러리 골라 넣은 사진 맞춤 · 배너 주소", () => {
  it("맞춤 칸이 없던 옛 설정은 처음 맞춤 · 범위 밖은 거절", () => {
    const old = { src: "mine", board: null, tag: "", ord: "new", num: 12, mine: [{ img: { file: "f-x" }, cap: "" }], cap_mode: "split", cap_icon: "person", tap: "big", tx: {} };
    expect(readGallery(old).mine[0]).toMatchObject(MINE_LOOK_0);
    expect(checkGallery(old)?.mine[0]).toMatchObject(MINE_LOOK_0);
    expect(checkGallery({ ...old, mine: [{ img: { file: "f-x" }, cap: "", fit: "contain", zoom: 150, x: 0, y: 100 }] })?.mine[0]).toMatchObject({ fit: "contain", zoom: 150, x: 0, y: 100 });
    expect(checkGallery({ ...old, mine: [{ img: { file: "f-x" }, cap: "", zoom: 50 }] })).toBeNull();
    expect(checkGallery({ ...old, mine: [{ img: { file: "f-x" }, cap: "", fit: "fill" }] })).toBeNull();
    expect(checkGallery({ ...old, mine: [{ img: { file: "f-x" }, cap: "", rot: 1 }] })).toBeNull();
  });
  it("직접 맞춘 모습이 위젯에 그대로(누구나 · 앨범 통째로는 맞춤 없음)", async () => {
    as("owner");
    const w = ok(await door.list_widgets(THEMES.night)).widgets.find((x) => x.kind === "gallery")!;
    const c = readGallery(w.cfg);
    const next = { ...c, mine: c.mine.map((m, i) => (i === 0 ? { ...m, fit: "contain" as const, zoom: 140, x: 20, y: 80 } : m)) };
    ok(await door.widget_cfg(w.id, next));
    as("guest");
    const g = ok(await door.list_widgets(THEMES.night)).widgets.find((x) => x.kind === "gallery")!;
    expect(g.view?.photos?.[0]?.look).toEqual({ fit: "contain", zoom: 140, x: 20, y: 80 });
  });
  it("주소 다듬기: http → https · 앞이 빠진 주소 · 이 홈 주소는 홈 안 주소로 · 위험한 주소는 그대로 거절", () => {
    const o = "https://home.example";
    expect(fixLink("  http://a.com/x ", o)).toBe("https://a.com/x");
    expect(fixLink("www.example.com/page", o)).toBe("https://www.example.com/page");
    expect(fixLink("https://home.example/b/b-diary?page=2", o)).toBe("/b/b-diary?page=2");
    expect(fixLink("http://home.example/b/b-diary", o)).toBe("/b/b-diary");
    expect(fixLink("/b/b-log", o)).toBe("/b/b-log");
    expect(cleanLink(fixLink("javascript:alert(1)", o))).toBeNull();
    expect(cleanLink(fixLink("data:text/html,hi", o))).toBeNull();
    expect(cleanLink(fixLink("mailto:a@b.c", o))).toBeNull();
    expect(fixLink("", o)).toBe("");
  });
});

it("모양 번호", () => {
  mutate(() => undefined);
  expect(getDb().v).toBe(31);
});
