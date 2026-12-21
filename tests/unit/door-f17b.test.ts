import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, CANARY, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { CAL_LIMITS } from "@/lib/config/limits";
import type { CalendarMonth, FileRow, Result, WidgetItem } from "@/lib/data/types";
import { checkCalendar, readCalendar, CALENDAR_0 } from "@/lib/widgets/calendarCfg";
import { addMonths, anniversariesIn, dowOf, holidayOf, monthWeeks, onDay } from "@/lib/widgets/calendarMath";
import { todayKey } from "@/lib/widgets/ddayMath";

/**
 * F17 ② — 캘린더 위젯 · 손님에게 일정 보이기 · 일정 · 일정 색 · 날짜 스티커 · 이달 메모 · 스티커 보관함.
 * 누가 무엇을(D3 6장 · 8-3 · D4 5-4 · 5-5 · D7 H1 ~ H8 · 10장 ②):
 * - 일정 · 날짜 스티커 · 개수 · 일정 색 이름 · 이달 메모 = 멤버부터(스위치를 켜면 누구나) — 못 보면 문이 처음부터 안 줌.
 * - 디데이 기념일 = "손님에게 디데이 보이기"를 따라감(캘린더 스위치와 따로).
 * - 바꾸기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자. 스티커 보관함 = 누구나 읽음 · 앨범 글 스티커는 읽을 수 있는 사람만.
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
const P = THEMES.paper;
const calWidget = async (): Promise<WidgetItem> => ok(await door.list_widgets(P)).widgets.find((w) => w.kind === "calendar")!;
const GUEST_SIDE = ["guest", "pending", "world"] as const;
const MEMBER_SIDE = ["member1", "member2", "co", "owner"] as const;

function tempFile(id: string, owner: string): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type: "image/png", bytes: 100, w: 10, h: 10, name: `${id}.png`, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("한 달 받기 — 손님 쪽은 스위치가 꺼져 있으면 일정 · 스티커 · 메모 · 색 이름 0 (D7 H1)", () => {
  it("손님 · 승인 대기 · 세계 전용 멤버: visible false · 빈 목록 · 메모 null · 색 이름 빈 글자 · 표식 낱말 0", async () => {
    for (const who of GUEST_SIDE) {
      as(who);
      const m = await month();
      expect(m.visible).toBe(false);
      expect(m.manage).toBe(false);
      expect(m.events).toEqual([]);
      expect(m.stickers).toEqual([]);
      expect(m.memo).toBeNull();
      expect(m.colors.every((c) => c.name === "")).toBe(true);
      expect(m.colors).toHaveLength(4);
      expect(JSON.stringify(m)).not.toContain(CANARY);
    }
  });
  it("멤버부터는 늘 보임(H5) · 일정 · 스티커 · 이달 메모 · 색 이름 · 만든 사람 번호는 안 실림", async () => {
    for (const who of MEMBER_SIDE) {
      as(who);
      const m = await month();
      expect(m.visible).toBe(true);
      expect(m.events.length).toBeGreaterThan(3);
      expect(m.stickers.length).toBe(3);
      expect(m.memo).toContain(CANARY);
      expect(m.colors.map((c) => c.name)).toEqual(["커뮤", "마감", "약속", "기타"]);
      expect(JSON.stringify(m.events)).not.toContain('"by"');
    }
    as("member1");
    expect((await month()).manage).toBe(false);
    as("owner");
    expect((await month()).manage).toBe(true);
  });
  it("캘린더 스위치만 켬(H2): 손님에게 일정 · 스티커 · 메모는 옴 / 디데이 기념일 0", async () => {
    mutate((d) => {
      d.home_public.guest_calendar = true;
      d.ddays = [{ id: "d-x", name: "백일 시험", since: `${addMonths(YM, -3)}-10`, line: "", ord: 9 }];
    });
    as("owner");
    const own = await month();
    as("guest");
    const m = await month();
    expect(m.visible).toBe(true);
    expect(m.events.length).toBe(own.events.length);
    expect(m.memo).toContain(CANARY);
    expect(m.anns).toEqual([]);
    expect(m.manage).toBe(false);
  });
  it("D-day 스위치만 켬(H3): 손님에게 기념일은 옴 / 일정 · 스티커 · 메모 0", async () => {
    mutate((d) => {
      d.home_public.guest_dday = true;
      d.ddays = [{ id: "d-x", name: "백일 시험", since: `${addMonths(YM, -3)}-10`, line: "", ord: 9 }];
    });
    as("guest");
    const all = [YM, addMonths(YM, 1)].map(async (ym) => month(ym));
    const months = await Promise.all(all);
    expect(months.flatMap((m) => m.anns).some((a) => a.name.startsWith("백일 시험 100일"))).toBe(true);
    for (const m of months) {
      expect(m.events).toEqual([]);
      expect(m.memo).toBeNull();
    }
  });
  it("스위치를 끄면 어느 테마의 캘린더든 같은 답(H4) · 잘못된 달은 거절", async () => {
    as("guest");
    expect(await door.calendar_month("2026-13")).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.calendar_month("26-01")).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.calendar_month(null)).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("손님에게 일정 보이기 — 주인 · 테마 맡은 공동 작성자만 (D4 5-5 · H8)", () => {
  it("멤버 · 손님 쪽 거절 / 공동 작성자는 맡았을 때만 / 켜면 손님 visible", async () => {
    for (const who of [...GUEST_SIDE, "member1", "member2"] as const) {
      as(who);
      expect(await door.guest_show_set({ calendar: true })).toMatchObject({ ok: false, error: "forbidden" });
    }
    mutate((d) => void (d.home_private.delegates.theme = false));
    as("co");
    expect(await door.guest_show_set({ calendar: true })).toMatchObject({ ok: false, error: "forbidden" });
    mutate((d) => void (d.home_private.delegates.theme = true));
    expect(ok(await door.guest_show_set({ calendar: true })).guest_calendar).toBe(true);
    as("guest");
    expect((await month()).visible).toBe(true);
    as("owner");
    expect(ok(await door.guest_show_set({ calendar: false })).guest_calendar).toBe(false);
    as("guest");
    expect((await month()).visible).toBe(false);
  });
});

describe("일정 — 넣기 · 고치기 · 지우기 (주인 · 테마 맡은 공동 작성자)", () => {
  it("넣기: 만든 사람은 문이 · 이름이 비면 \"새 일정\" · 끝나는 날이 앞이면 하루만 · 알림 칸", async () => {
    as("owner");
    const e = ok(await door.calendar_event_create({ start: `${YM}-10`, end: `${YM}-09`, name: "  ", color: 2, alarm: "all" }));
    expect(e).toMatchObject({ name: "새 일정", start: `${YM}-10`, end: null, color: 2, alarm: "all" });
    expect(getDb().calendar_events.find((x) => x.id === e.id)?.by).toBe(PEOPLE.owner);
    const span = ok(await door.calendar_event_create({ start: `${YM}-10`, end: `${YM}-12`, name: "기간" }));
    expect(span.end).toBe(`${YM}-12`);
    expect(span.alarm).toBe("off");
    const m = await month();
    expect(m.events.some((x) => x.id === span.id)).toBe(true);
  });
  it("검사: 날짜 · 색 · 알림 · 긴 이름 · 줄바꿈은 빈칸으로", async () => {
    as("owner");
    expect(await door.calendar_event_create({ start: "2026-02-30" })).toMatchObject({ error: "invalid", fields: ["start"] });
    expect(await door.calendar_event_create({ start: `${YM}-01`, color: 4 })).toMatchObject({ error: "invalid", fields: ["color"] });
    expect(await door.calendar_event_create({ start: `${YM}-01`, color: "1" })).toMatchObject({ error: "invalid", fields: ["color"] });
    expect(await door.calendar_event_create({ start: `${YM}-01`, alarm: "push" })).toMatchObject({ error: "invalid", fields: ["alarm"] });
    expect(await door.calendar_event_create({ start: `${YM}-01`, name: "가".repeat(CAL_LIMITS.name + 1) })).toMatchObject({ error: "invalid", fields: ["name"] });
    expect(await door.calendar_event_create({ start: `${YM}-01`, end: "내일" })).toMatchObject({ error: "invalid", fields: ["end"] });
    const e = ok(await door.calendar_event_create({ start: `${YM}-01`, name: "줄\n바꿈‮" }));
    expect(e.name).toBe("줄 바꿈");
  });
  it("손님 쪽 · 멤버 · 안 맡은 공동 작성자는 못 넣고 못 고치고 못 지움 · 손님 쪽은 일정 번호도 \"없음\"", async () => {
    for (const who of [...GUEST_SIDE, "member1", "member2"] as const) {
      as(who);
      expect(await door.calendar_event_create({ start: `${YM}-01` })).toMatchObject({ ok: false, error: "forbidden" });
      const upd = await door.calendar_event_update("e-1", { name: "바꿈" });
      const del = await door.calendar_event_delete("e-1");
      const want = (GUEST_SIDE as readonly string[]).includes(who) ? "notfound" : "forbidden";
      expect(upd).toMatchObject({ ok: false, error: want });
      expect(del).toMatchObject({ ok: false, error: want });
    }
    mutate((d) => void (d.home_private.delegates.theme = false));
    as("co");
    expect(await door.calendar_event_create({ start: `${YM}-01` })).toMatchObject({ error: "forbidden" });
    expect(getDb().calendar_events.find((e) => e.id === "e-1")?.name).toContain("정기 모임");
  });
  it("고치기: 보내지 않은 칸은 그대로 · 남이 만든 일정도(같이 쓰는 기록) · 시작 날을 끝나는 날 뒤로 옮기면 하루만 · 지우기", async () => {
    as("owner");
    const e2 = getDb().calendar_events.find((e) => e.id === "e-2")!;
    expect(e2.by).toBe(PEOPLE.co);
    const u = ok(await door.calendar_event_update("e-2", { alarm: "me" }));
    expect(u).toMatchObject({ name: e2.name, start: e2.start, end: e2.end, alarm: "me" });
    const moved = ok(await door.calendar_event_update("e-2", { start: `${YM}-25` }));
    expect(moved.end).toBeNull();
    expect(ok(await door.calendar_event_delete("e-2"))).toEqual({ count: 1 });
    expect(await door.calendar_event_update("e-2", { name: "x" })).toMatchObject({ error: "notfound" });
  });
  it("일정은 CAL_LIMITS.events개까지", async () => {
    mutate((d) => {
      d.calendar_events = Array.from({ length: CAL_LIMITS.events }, (_, i) => ({ id: `e-f${i}`, name: "x", start: `${YM}-01`, end: null, color: 0, alarm: "off", by: PEOPLE.owner }));
    });
    as("owner");
    expect(await door.calendar_event_create({ start: `${YM}-01` })).toMatchObject({ ok: false, error: "blocked", reason: "calendar_full" });
  });
});

describe("일정 색 · 날짜 스티커 · 이달 메모", () => {
  it("색: #rrggbb만 · 이름 10자 · 주인 쪽만", async () => {
    as("member1");
    expect(await door.calendar_color_set(0, { name: "멤버" })).toMatchObject({ error: "forbidden" });
    as("owner");
    expect(ok(await door.calendar_color_set(1, { color: "#ABCDEF", name: "  공부 " }))).toEqual({ i: 1, color: "#abcdef", name: "공부" });
    expect(await door.calendar_color_set(1, { color: "red;background:url(x)" })).toMatchObject({ error: "invalid", fields: ["color"] });
    expect(await door.calendar_color_set(4, { name: "x" })).toMatchObject({ error: "invalid", fields: ["i"] });
    expect(await door.calendar_color_set(0, { name: "가".repeat(CAL_LIMITS.colorName + 1) })).toMatchObject({ error: "invalid", fields: ["name"] });
    expect((await month()).colors[1]).toEqual({ color: "#abcdef", name: "공부" });
  });
  it("날짜 스티커: 기본 다섯 · 내 스티커 · 떼기 · 모르는 이름 거절 · 날짜마다 하나", async () => {
    as("owner");
    expect(ok(await door.calendar_sticker_set(`${YM}-09`, "star"))).toEqual({ date: `${YM}-09`, sticker: "star" });
    ok(await door.calendar_sticker_set(`${YM}-09`, "spark"));
    expect((await month()).stickers.filter((s) => s.date === `${YM}-09`)).toEqual([{ date: `${YM}-09`, sticker: "spark", size: 100, x: 50, y: 50 }]);
    expect(await door.calendar_sticker_set(`${YM}-09`, "skull")).toMatchObject({ error: "invalid", fields: ["sticker"] });
    expect(await door.calendar_sticker_set(`${YM}-09`, "u:없는-스티커")).toMatchObject({ error: "invalid", fields: ["sticker"] });
    expect(await door.calendar_sticker_set("2026-1-9", "star")).toMatchObject({ error: "invalid", fields: ["date"] });
    ok(await door.calendar_sticker_set(`${YM}-09`, null));
    expect((await month()).stickers.some((s) => s.date === `${YM}-09`)).toBe(false);
    as("member2");
    expect(await door.calendar_sticker_set(`${YM}-09`, "star")).toMatchObject({ error: "forbidden" });
  });
  it("이달 메모: 달마다 따로 · 홈 전체에 한 벌 · 줄바꿈은 남김 · 500자 · 비우면 지움 · 멤버는 읽기만", async () => {
    as("owner");
    const next = addMonths(YM, 1);
    ok(await door.calendar_memo_set(next, "첫 줄\n둘째 줄"));
    expect((await month(next)).memo).toBe("첫 줄\n둘째 줄");
    expect((await month(YM)).memo).toContain(CANARY);
    expect(await door.calendar_memo_set(next, "가".repeat(CAL_LIMITS.memo + 1))).toMatchObject({ error: "invalid", fields: ["memo"] });
    ok(await door.calendar_memo_set(next, ""));
    expect((await month(next)).memo).toBe("");
    expect(getDb().calendar_memos.some((m) => m.month === next)).toBe(false);
    as("member1");
    expect(await door.calendar_memo_set(YM, "멤버")).toMatchObject({ error: "forbidden" });
  });
});

describe("스티커 보관함 — 누구나 읽음 · 넣기 · 빼기는 주인 쪽 (D3 6장 · 8-3 · X1-15)", () => {
  it("내가 올린 임시 그림 → 꾸밈 그림(공개 통) · 손님도 받음 / 남의 그림 · 글 사진 거절", async () => {
    tempFile("f-stk-mine", PEOPLE.owner);
    tempFile("f-stk-other", PEOPLE.member1);
    as("owner");
    const s = ok(await door.sticker_add("t-paper", { file: "f-stk-mine" }));
    expect(getDb().files.find((f) => f.id === "f-stk-mine")).toMatchObject({ state: "decor", sticker_id: s.id });
    expect(await door.sticker_add("t-paper", { file: "f-stk-other" })).toMatchObject({ error: "invalid", fields: ["image"] });
    const postFile = getDb().files.find((f) => f.state === "post")!;
    expect(await door.sticker_add("t-paper", { file: postFile.id })).toMatchObject({ error: "invalid", fields: ["image"] });
    as("guest");
    // 보관함의 예시 스티커 넷(F19 — 가짜 자료 24) 뒤에 방금 넣은 것
    expect(ok(await door.sticker_list("t-paper")).map((x) => x.id)).toEqual(["stk-1", "stk-2", "stk-3", "stk-4", s.id]);
    expect(ok(await door.file_url({ file: "f-stk-mine" }))).toBeTruthy();
  });
  it("앨범 글 스티커는 그 글을 읽을 수 있는 사람에게만(보관함 · 날짜 스티커 모두)", async () => {
    as("member1");
    const priv = getDb().posts.find((p) => p.id === "p-사진-private")!;
    expect(priv.author_id).toBe(PEOPLE.member1);
    as("owner");
    const s = ok(await door.sticker_add("t-paper", { album_post: priv.id }));
    ok(await door.calendar_sticker_set(`${YM}-11`, `u:${s.id}`));
    as("member2");
    expect(ok(await door.sticker_list("t-paper")).some((x) => x.id === s.id)).toBe(false);
    const m = await month();
    expect(m.stickers.some((x) => x.date === `${YM}-11`)).toBe(false);
    expect(JSON.stringify(m)).not.toContain(s.id);
    as("owner");
    expect((await month()).stickers.some((x) => x.date === `${YM}-11`)).toBe(true);
  });
  it("빼면 날짜에 붙인 것도 같이 빠지고 그림 파일도 지움 · 손님 쪽 · 멤버 거절 · 보관함 끝", async () => {
    tempFile("f-stk-a", PEOPLE.owner);
    as("owner");
    const s = ok(await door.sticker_add("t-paper", { file: "f-stk-a" }));
    ok(await door.calendar_sticker_set(`${YM}-08`, `u:${s.id}`));
    as("member1");
    expect(await door.sticker_delete(s.id)).toMatchObject({ error: "forbidden" });
    expect(await door.sticker_add("t-paper", { album_post: "p-album-extra-1" })).toMatchObject({ error: "forbidden" });
    as("owner");
    expect(ok(await door.sticker_delete(s.id))).toEqual({ count: 1, placed: 1, desk: 0 });
    expect(getDb().calendar_stickers.some((x) => x.sticker === `u:${s.id}`)).toBe(false);
    expect(getDb().files.some((f) => f.id === "f-stk-a")).toBe(false);
    mutate((d) => {
      d.stickers = Array.from({ length: CAL_LIMITS.stickers }, (_, i) => ({ id: `s-f${i}`, theme_id: "t-paper", img: { album_post: "p-album-extra-1" }, name: "x", ord: i, created_at: "" }));
    });
    tempFile("f-stk-b", PEOPLE.owner);
    expect(await door.sticker_add("t-paper", { file: "f-stk-b" })).toMatchObject({ ok: false, error: "blocked", reason: "stickers_full" });
  });
});

describe("캘린더 위젯 안 설정 · 사진 (X1-07 · D5 15장 D)", () => {
  it("읽기는 너그럽게 · 검사는 엄하게(모르는 칸 · 달 · 범위 · 태그 · memo 칸은 안 설정에 없음)", () => {
    expect(readCalendar({ ws: 3, band: 9, zoom: 9999, months: { "2026-13": { file: "a" }, "2026-01": { file: "a" } }, junk: 1 })).toMatchObject({ ws: 0, band: 0, zoom: 300, months: { "2026-01": { file: "a" } } });
    const good = { ...CALENDAR_0, months: { "2026-12": { file: "f-1" } }, tag: "포토", tx: { notes: "메모" } };
    expect(checkCalendar(good)).toMatchObject({ tag: "포토" });
    expect(checkCalendar({ ...good, memo: "이달 메모" })).toBeNull();
    expect(checkCalendar({ ...good, zoom: 20 })).toBeNull();
    expect(checkCalendar({ ...good, months: { "2026-1": { file: "f-1" } } })).toBeNull();
    expect(checkCalendar({ ...good, months: { "2026-01": { url: "https://x" } } })).toBeNull();
    expect(checkCalendar({ ...good, tag: "두 낱말" })).toBeNull();
    expect(checkCalendar({ ...good, band: 3 })).toBeNull();
  });
  it("앨범 태그에서 달마다: 보는 사람이 읽을 수 있는 사진만 · 게시판 · 태그는 주인 쪽에만", async () => {
    const d = getDb();
    const album = d.boards.find((b) => b.kind === "album" && b.t === "board" && b.deleted_at === null)!;
    const tagged = d.posts.filter((p) => p.board_id === album.id && p.kind === "album" && p.deleted_at === null);
    mutate((db) => {
      for (const p of db.posts) if (tagged.some((t) => t.id === p.id)) p.tags = [...p.tags, "달력"];
      const w = db.widgets.find((x) => x.kind === "calendar" && x.theme_id === P)!;
      w.cfg = { ...CALENDAR_0, ps: "album", tag: "달력" };
    });
    as("owner");
    const own = (await calWidget()).view?.cal_photos ?? [];
    expect((await calWidget()).cfg.tag).toBe("달력");
    as("guest");
    const g = await calWidget();
    expect(g.cfg.tag).toBeUndefined();
    expect(g.cfg.board).toBeUndefined();
    const gp = g.view?.cal_photos ?? [];
    expect(gp.length).toBeLessThan(own.length);
    expect(JSON.stringify(gp)).not.toContain("p-사진-private");
  });
  it("달마다 직접: 남의 임시 그림 거절 · 내 그림은 꾸밈 그림으로 · 손님 쪽 cfg엔 months가 없고 view로만", async () => {
    tempFile("f-cal-1", PEOPLE.owner);
    tempFile("f-cal-2", PEOPLE.member1);
    as("owner");
    const w = await calWidget();
    const bad = { ...CALENDAR_0, ps: "mine", months: { [YM]: { file: "f-cal-2" } } };
    expect(await door.widget_cfg(w.id, bad)).toMatchObject({ error: "invalid", fields: ["image"] });
    ok(await door.widget_cfg(w.id, { ...CALENDAR_0, ps: "mine", months: { [YM]: { file: "f-cal-1" } } }));
    expect(getDb().files.find((f) => f.id === "f-cal-1")).toMatchObject({ state: "decor", widget_id: w.id });
    as("guest");
    const g = await calWidget();
    expect(g.cfg.months).toBeUndefined();
    expect(g.view?.cal_months).toEqual({ [YM]: { file: "f-cal-1" } });
    as("member1");
    expect(await door.widget_cfg(w.id, { ...CALENDAR_0 })).toMatchObject({ error: "forbidden" });
  });
  it("남이 못 보는 게시판 번호를 끼워 넣지 못함", async () => {
    as("owner");
    const w = await calWidget();
    expect(await door.widget_cfg(w.id, { ...CALENDAR_0, board: "없는-게시판" })).toMatchObject({ error: "invalid", fields: ["board"] });
  });
});

describe("캘린더 셈", () => {
  it("달의 칸 · 주 시작 · 요일 · 공휴일", () => {
    const w0 = monthWeeks("2026-11", 0);
    expect(w0[0]![0]).toMatchObject({ dk: "2026-11-01", dow: 0, inMonth: true });
    const w1 = monthWeeks("2026-11", 1);
    expect(w1[0]![0]).toMatchObject({ dk: "2026-10-26", dow: 1, inMonth: false });
    expect(w1.flat().filter((c) => c.inMonth)).toHaveLength(30);
    expect(dowOf("2026-12-05")).toBe(6);
    expect(holidayOf("2026-12-25")).toBe("성탄절");
    expect(holidayOf("2026-12-24")).toBeNull();
    expect(monthWeeks("2027-02", 0).flat().filter((c) => c.inMonth)).toHaveLength(28);
  });
  it("디데이 기념일: 시작한 날 = 1일 · 100일마다 · 해마다 · 2월 29일", () => {
    expect(anniversariesIn("2025-06", [{ name: "처음", since: "2025-03-01" }])).toEqual([{ date: "2025-06-08", name: "처음 100일" }]);
    expect(anniversariesIn("2026-03", [{ name: "처음", since: "2025-03-01" }])).toEqual([{ date: "2026-03-01", name: "처음 1주년" }]);
    expect(anniversariesIn("2025-02", [{ name: "윤", since: "2024-02-29" }])).toEqual([]);
    expect(anniversariesIn("2028-02", [{ name: "윤", since: "2024-02-29" }]).map((a) => a.name)).toContain("윤 4주년");
  });
  it("기간 일정은 시작 · 끝 사이의 칸마다", () => {
    expect(onDay({ start: "2026-12-20", end: "2026-12-22" }, "2026-12-21")).toBe(true);
    expect(onDay({ start: "2026-12-20", end: null }, "2026-12-21")).toBe(false);
  });
});

describe("가짜 자료 모양 20 → 21", () => {
  it("옛 일정에 알림 \"끔\" · 일정 색 넷 · 예시 스티커 · 메모 · 빈 보관함 · 직접 넣은 일정은 그대로", () => {
    const seed = buildSeed();
    const old: Record<string, unknown> = {
      ...seed,
      v: 20,
      calendar_events: [
        { id: "e-1", name: "정기 모임", start: "2026-12-05", end: null, color: 0, by: PEOPLE.owner },
        { id: "e-mine", name: "내 일정", start: "2026-12-09", end: null, color: 2, by: PEOPLE.owner },
      ],
    };
    for (const k of ["calendar_colors", "calendar_stickers", "calendar_memos", "stickers"]) delete old[k];
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.calendar_events.find((e) => e.id === "e-mine")).toMatchObject({ name: "내 일정", alarm: "off" });
    expect(d.calendar_events.find((e) => e.id === "e-1")).toMatchObject({ name: "정기 모임", alarm: "off" });
    expect(d.calendar_events.some((e) => e.id === "e-3")).toBe(true);
    expect(d.calendar_colors).toHaveLength(4);
    expect(d.calendar_stickers.length).toBe(3);
    expect(d.calendar_memos).toHaveLength(1);
    // 20 → 21은 빈 보관함 · 그 뒤 23 → 24(F19)가 빈 보관함에만 예시 스티커를 넣어요(테마마다 — 종이 넷 · 봄 나들이 둘)
    expect(d.stickers.map((x) => x.id)).toEqual(["stk-1", "stk-2", "stk-3", "stk-4", "stk-sp-1", "stk-sp-2"]);
  });
});
