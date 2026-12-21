import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { publicCfg } from "@/lib/data/fake/widgets";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { DECO_RANGE, POPUP_TX_MAX, QUOTE_LIMITS, STICKER_PLACE } from "@/lib/config/limits";
import type { Result, WidgetItem } from "@/lib/data/types";
import { checkCfg } from "@/lib/widgets/content";
import { ownChrome, widthRange } from "@/lib/widgets/kinds";
import {
  autoCount,
  cascadeNext,
  checkPopup,
  checkQuote,
  checkStickers,
  nextLine,
  nextMotion,
  POPUP_0,
  popupType,
  QUOTE_0,
  readPopup,
  readQuote,
} from "@/lib/widgets/f19Cfg";

/**
 * F19 ① — 대사 이미지 · 스티커 보관함 · 꾸밈 창.
 * 누가 무엇을(D3 6장 · D4 5-4 · D7 G6):
 * - 붙인 스티커(테마마다)는 홈을 보는 **누구나** 읽어요 — 단 앨범 글 스티커는 그 글을 읽을 수 있는 사람에게만(번호도 안 감).
 * - 붙이기 · 옮기기 · 돌리기 · 맨 앞/뒤 · 떼기 · 모두 떼기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(sticker.manage).
 * - 대사 이미지의 그림이 앨범 글 사진이면 cfg에서 빼고(X1-07) · 읽을 수 있는 사람에게만 quote_img로 줘요.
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
const P = THEMES.paper;
const S = THEMES.spring;
const widgetsOf = async (theme: string) => ok(await door.list_widgets(theme)).widgets;
const kindOf = async (theme: string, kind: string) => (await widgetsOf(theme)).find((w) => w.kind === kind) as WidgetItem;
const place = { x: 100, y: 120, w: 90, rot: 0 };

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("cfg 검사 — 대사 이미지 · 스티커 보관함 · 꾸밈 창(D5 6장 · 15장 D)", () => {
  it("대사: 처음 값 · 한 줄 글로만 · 대사 수 · 글자 수 · 색은 #rrggbb만 · 모르는 칸 거절", () => {
    expect(checkQuote(QUOTE_0)).toEqual(QUOTE_0);
    expect(checkQuote({ ...QUOTE_0, extra: 1 })).toBeNull();
    expect(checkQuote({ ...QUOTE_0, mo: "explode" })).toBeNull();
    expect(checkQuote({ ...QUOTE_0, lines: Array.from({ length: QUOTE_LIMITS.lines + 1 }, () => "a") })).toBeNull();
    expect(checkQuote({ ...QUOTE_0, lines: ["a".repeat(QUOTE_LIMITS.line + 1)] })).toBeNull();
    expect(checkQuote({ ...QUOTE_0, cols: { ...QUOTE_0.cols, bb: "red;background:url(x)" } })).toBeNull();
    expect(checkQuote({ ...QUOTE_0, dur: 4 })).toBeNull();
    // 읽기는 너그럽게 — 이상한 값은 처음 값으로
    expect(readQuote({ mo: "nope", lines: ["안녕", 3], cols: { bb: "#ABCDEF" } })).toMatchObject({ mo: QUOTE_0.mo, lines: ["안녕"], cols: { bb: "#abcdef" } });
    // 줄바꿈 · 조종 글자는 빈칸으로(한 줄 글로만)
    expect(checkCfg("quote", { ...QUOTE_0, lines: ["줄\n바꿈"] })).toMatchObject({ lines: ["줄 바꿈"] });
  });

  it("대사 고르기 · 무작위 모션은 같은 것을 두 번 잇달아 안 골라요", () => {
    expect(nextLine({ lines: [], ord: "rand" }, null)).toBeNull();
    expect(nextLine({ lines: ["a", "b", "c"], ord: "seq" }, 2)).toBe(0);
    expect(nextLine({ lines: ["a", "b"], ord: "rand" }, 0, () => 0)).toBe(1);
    expect(nextMotion("random", "bounce", () => 0)).not.toBe("bounce");
    expect(nextMotion("jelly", "jelly")).toBe("jelly");
  });

  it("스티커 보관함 cfg는 빈 것만 · 꾸밈 창: 효과 · 모양 · 최대 개수 범위 · 아는 글자 칸만 · 글자 수", () => {
    expect(checkStickers({})).toEqual({});
    expect(checkStickers({ stickers: ["x"] })).toBeNull();
    expect(checkPopup(POPUP_0)).toEqual(POPUP_0);
    expect(checkPopup({ ...POPUP_0, max: DECO_RANGE.popup.cascadeMax.max + 1 })).toBeNull();
    expect(checkPopup({ ...POPUP_0, fx: "explode" })).toBeNull();
    expect(checkPopup({ ...POPUP_0, tx: { css: "x" } })).toBeNull();
    expect(checkPopup({ ...POPUP_0, tx: { title: "a".repeat(POPUP_TX_MAX + 1) } })).toBeNull();
    expect(checkPopup({ ...POPUP_0, tx: { title: "제목", msg: "   " } })).toEqual({ ...POPUP_0, tx: { title: "제목" } });
    expect(readPopup({ chrome: "glass", max: 999, fx: 3 })).toMatchObject({ chrome: POPUP_0.chrome, fx: POPUP_0.fx, max: DECO_RANGE.popup.cascadeMax.max });
    expect(popupType("nope")).toBe("error");
  });

  it("연달아 뜨기: 최대 개수는 원래 창까지 센 수 · 넘으면 다 닫혀요", () => {
    expect(cascadeNext(0, 4)).toEqual({ copies: 1, reset: false });
    expect(cascadeNext(2, 4)).toEqual({ copies: 3, reset: false });
    expect(cascadeNext(3, 4)).toEqual({ copies: 0, reset: true });
    const seen = Array.from({ length: 14 }, (_, i) => autoCount(i, 4));
    expect(Math.max(...seen)).toBe(3);
    expect(seen.slice(0, 7)).toEqual([0, 1, 2, 3, 3, 3, 3]);
    expect(seen[7]).toBe(0);
  });

  it("폭 범위 · 꾸밈 창은 제 윗줄을 그려요", () => {
    expect(widthRange("quote")).toEqual({ min: DECO_RANGE.quote.size.min, max: DECO_RANGE.quote.size.max });
    expect(widthRange("popup")).toEqual({ min: DECO_RANGE.popup.width.min, max: DECO_RANGE.popup.width.max });
    expect(ownChrome("popup")).toBe(true);
    expect(ownChrome("quote")).toBe(false);
  });
});

describe("붙인 스티커 — 누구나 읽음 · 바꾸기는 주인 쪽(sticker.manage)", () => {
  it("예시: 종이 테마에 셋 · 봄 나들이에 둘 · 손님도 읽어요 · 테마마다 따로", async () => {
    expect(ok(await door.placed_sticker_list(P)).map((x) => x.id)).toEqual(["ps-paper-1", "ps-paper-2", "ps-paper-3"]);
    expect(ok(await door.placed_sticker_list(S)).map((x) => x.id)).toEqual(["ps-spring-1", "ps-spring-2"]);
    expect(await door.placed_sticker_list("t-none")).toMatchObject({ ok: false, error: "notfound" });
  });

  it("주인 · 맡은 공동 작성자: 붙이기 · 옮기기 · 돌리기 · 뒤집기 · 맨 앞/뒤 · 떼기 · 모두 떼기", async () => {
    for (const who of ["owner", "co"] as const) {
      _resetAllForTests();
      as(who);
      const a = ok(await door.placed_sticker_add(P, { sticker_id: "stk-2", ...place }));
      expect(a).toMatchObject({ sticker_id: "stk-2", x: 100, y: 120, w: 90, rot: 0, flip: false });
      expect(a.z).toBeGreaterThan(3);
      expect(ok(await door.placed_sticker_update(a.id, { x: 300, rot: -45, flip: true }))).toMatchObject({ x: 300, y: 120, rot: -45, flip: true });
      const back = ok(await door.placed_sticker_order(a.id, "back"));
      expect(back.z).toBeLessThan(1);
      expect(ok(await door.placed_sticker_list(P))[0]!.id).toBe(a.id);
      ok(await door.placed_sticker_remove(a.id));
      expect(ok(await door.placed_sticker_list(P)).some((x) => x.id === a.id)).toBe(false);
      // 떼어도 보관함에는 그대로
      expect(ok(await door.sticker_list(P)).some((x) => x.id === "stk-2")).toBe(true);
      expect(ok(await door.placed_sticker_clear(P))).toEqual({ count: 3 });
      expect(ok(await door.placed_sticker_list(P))).toEqual([]);
      expect(ok(await door.placed_sticker_list(S))).toHaveLength(2);
    }
  });

  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 모든 바꾸기 문이 막혀요", async () => {
    const tryAll = async () => [
      await door.placed_sticker_add(P, { sticker_id: "stk-1", ...place }),
      await door.placed_sticker_update("ps-paper-1", { x: 1 }),
      await door.placed_sticker_order("ps-paper-1", "front"),
      await door.placed_sticker_remove("ps-paper-1"),
      await door.placed_sticker_clear(P),
    ];
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      for (const r of await tryAll()) expect(r).toMatchObject({ ok: false, error: "forbidden" });
    }
    mutate((d) => void (d.home_private.delegates.theme = false));
    as("co");
    for (const r of await tryAll()) expect(r).toMatchObject({ ok: false, error: "forbidden" });
    expect(getDb().placed_stickers.filter((r) => r.theme_id === P)).toHaveLength(3);
  });

  it("값은 문이 다시 봐요: 정수 · 범위 · 모르는 칸 · 없는 스티커 · 한 테마 최대 장수", async () => {
    as("owner");
    const bad = [
      { sticker_id: "stk-x", ...place },
      { sticker_id: "stk-1", ...place, w: STICKER_PLACE.w.max + 1 },
      { sticker_id: "stk-1", ...place, rot: STICKER_PLACE.rot.max + 1 },
      { sticker_id: "stk-1", ...place, x: 1.5 },
      { sticker_id: "stk-1", ...place, x: -1 },
      { sticker_id: "stk-1", ...place, style: "x" },
      { sticker_id: "stk-1", x: 1, y: 1 },
    ];
    for (const b of bad) expect(await door.placed_sticker_add(P, b)).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.placed_sticker_update("ps-paper-1", {})).toMatchObject({ error: "invalid" });
    expect(await door.placed_sticker_update("ps-paper-1", { z: 99 })).toMatchObject({ error: "invalid" });
    expect(await door.placed_sticker_order("ps-paper-1", "middle")).toMatchObject({ error: "invalid" });
    expect(await door.placed_sticker_update("ps-nope", { x: 1 })).toMatchObject({ error: "notfound" });
    mutate((d) => {
      const now = new Date().toISOString();
      for (let i = d.placed_stickers.filter((r) => r.theme_id === P).length; i < STICKER_PLACE.max; i++) {
        d.placed_stickers.push({ id: `ps-fill-${i}`, theme_id: P, sticker_id: "stk-1", x: 0, y: 0, w: 50, rot: 0, flip: false, z: i + 10, created_at: now });
      }
    });
    expect(await door.placed_sticker_add(P, { sticker_id: "stk-1", ...place })).toMatchObject({ ok: false, error: "blocked", reason: "placed_full" });
  });

  it("앨범 글 스티커는 그 글을 읽을 수 있는 사람에게만 — 못 읽으면 통째로 빠지고 번호도 안 가요", async () => {
    as("owner");
    const s = ok(await door.sticker_add(P, { album_post: "p-사진-private" }));
    const a = ok(await door.placed_sticker_add(P, { sticker_id: s.id, ...place }));
    as("member2");
    const seen = ok(await door.placed_sticker_list(P));
    expect(seen.some((x) => x.id === a.id)).toBe(false);
    expect(JSON.stringify(seen)).not.toContain(s.id);
    as("guest");
    expect(JSON.stringify(ok(await door.placed_sticker_list(P)))).not.toContain("p-사진-private");
    // 못 읽는 공동 작성자는 그 장을 못 건드리고 · 못 붙여요(번호를 끼워 넣지 못하게)
    as("co");
    expect(await door.placed_sticker_update(a.id, { x: 1 })).toMatchObject({ error: "notfound" });
    expect(await door.placed_sticker_add(P, { sticker_id: s.id, ...place })).toMatchObject({ error: "invalid" });
    // 모두 떼기는 못 읽는 장까지 떼요(안 보이던 것이 남지 않게)
    expect(ok(await door.placed_sticker_clear(P)).count).toBe(4);
    expect(getDb().placed_stickers.some((r) => r.id === a.id)).toBe(false);
  });

  it("보관함에서 스티커를 지우면 바탕화면에 붙인 것도 같이 빠져요 · 같은 그림을 다른 테마 보관함이 쓰면 그림은 남아요", async () => {
    as("owner");
    const r = ok(await door.sticker_delete("stk-1"));
    expect(r).toMatchObject({ desk: 1 });
    expect(getDb().placed_stickers.some((x) => x.sticker_id === "stk-1")).toBe(false);
    // 봄 나들이의 stk-sp-2가 같은 그림(f-stk-1)이라 그쪽으로 옮겨 적고 남겨요 · 그것도 빼면 지워요
    expect(getDb().files.find((f) => f.id === "f-stk-1")?.sticker_id).toBe("stk-sp-2");
    expect(ok(await door.placed_sticker_list(S)).some((x) => x.sticker_id === "stk-sp-2")).toBe(true);
    ok(await door.sticker_delete("stk-sp-2"));
    expect(getDb().files.some((f) => f.id === "f-stk-1")).toBe(false);
  });

  it("보관함은 테마마다 — 다른 테마의 보관함 스티커는 못 붙이고 · 한도도 테마마다", async () => {
    as("owner");
    expect(ok(await door.sticker_list(S)).map((x) => x.id)).toEqual(["stk-sp-1", "stk-sp-2"]);
    expect(ok(await door.sticker_list(THEMES.night))).toEqual([]);
    expect(await door.sticker_list("t-없음")).toMatchObject({ error: "notfound" });
    expect(await door.placed_sticker_add(S, { sticker_id: "stk-1", ...place })).toMatchObject({ error: "invalid", fields: ["sticker"] });
    expect(await door.placed_sticker_add(P, { sticker_id: "stk-sp-1", ...place })).toMatchObject({ error: "invalid", fields: ["sticker"] });
    ok(await door.placed_sticker_add(S, { sticker_id: "stk-sp-1", ...place }));
  });

  it("테마 복사 → 보관함(새 번호 · 같은 그림)과 붙인 스티커도 따라가요 · 테마 지우기 → 그 테마의 보관함 · 붙인 스티커 · 날짜 스티커도 지워요(그림은 남음)", async () => {
    as("owner");
    const t = ok(await door.theme_copy(P));
    const box = ok(await door.sticker_list(t.id));
    const src = ok(await door.sticker_list(P));
    expect(box.map((x) => [x.name, x.img])).toEqual(src.map((x) => [x.name, x.img]));
    expect(box.some((x) => src.some((y) => y.id === x.id))).toBe(false);
    const copied = ok(await door.placed_sticker_list(t.id));
    const nameOf = (id: string) => [...box, ...src].find((x) => x.id === id)?.name;
    expect(copied.map((x) => nameOf(x.sticker_id))).toEqual(ok(await door.placed_sticker_list(P)).map((x) => nameOf(x.sticker_id)));
    expect(copied.every((x) => box.some((b) => b.id === x.sticker_id))).toBe(true);
    expect(copied.every((x) => !x.id.startsWith("ps-paper"))).toBe(true);
    ok(await door.calendar_sticker_set("2026-01-09", `u:${box[0]!.id}`));
    ok(await door.theme_delete(t.id));
    expect(getDb().placed_stickers.some((x) => x.theme_id === t.id)).toBe(false);
    expect(getDb().stickers.some((x) => x.theme_id === t.id)).toBe(false);
    expect(getDb().calendar_stickers.some((x) => x.sticker === `u:${box[0]!.id}`)).toBe(false);
    expect(getDb().placed_stickers.filter((x) => x.theme_id === P)).toHaveLength(3);
    expect(getDb().files.find((f) => f.id === "f-stk-1")?.sticker_id).toBe("stk-1");
  });
});

describe("대사 이미지 그림 — 앨범 글 사진은 읽을 수 있는 사람에게만(X1-07)", () => {
  it("cfg의 앨범 그림 가리키기는 빼고 · 읽을 수 있으면 quote_img로 줘요", async () => {
    as("owner");
    const q = await kindOf(P, "quote");
    ok(await door.widget_cfg(q.id, { ...readQuote(q.cfg), img: { album_post: "p-사진-private" } }));
    const mine = await kindOf(P, "quote");
    expect(JSON.stringify(publicCfg("quote", getDb().widgets.find((w) => w.id === mine.id)!.cfg))).not.toContain("p-사진-private");
    expect(mine.view).toMatchObject({ quote_img: { album_post: "p-사진-private" } });
    as("member2");
    const w2 = await kindOf(P, "quote");
    expect(JSON.stringify(w2.cfg)).not.toContain("p-사진-private");
    expect(w2.view).toMatchObject({ quote_img: null });
    as("guest");
    expect((await kindOf(P, "quote")).view).toMatchObject({ quote_img: null });
  });

  it("예시: 종이 테마의 대사 이미지 · 꾸밈 창 · 봄 나들이의 스티커 보관함", async () => {
    const q = await kindOf(P, "quote");
    expect(readQuote(q.cfg).lines.length).toBeGreaterThan(0);
    expect(q.view).toMatchObject({ quote_img: { file: expect.any(String) } });
    expect(readPopup((await kindOf(P, "popup")).cfg)).toMatchObject({ chrome: "retro", fx: "cascade", max: 7 });
    expect(await kindOf(S, "stickers")).toBeTruthy();
  });
});

describe("가짜 자료 모양 23 → 24(직접 꾸민 것 그대로)", () => {
  it("봄 나들이에 스티커 보관함 · 빈 보관함에만 예시 스티커 · 비어 있는 cfg에만 예시 · 붙인 스티커 표", () => {
    const seed = buildSeed();
    const { placed_stickers: _p, ...rest } = seed;
    void _p;
    const widgets = seed.widgets.filter((w) => !(w.kind === "stickers" && w.theme_id === S)).map((w) => (w.kind === "quote" || w.kind === "popup" ? { ...w, cfg: {} } : w));
    const old = { ...rest, v: 23, widgets, stickers: [], files: seed.files.filter((f) => !f.sticker_id && !(f.widget_id && seed.widgets.some((w) => w.id === f.widget_id && w.kind === "quote"))) };
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.widgets.some((w) => w.kind === "stickers" && w.theme_id === S)).toBe(true);
    expect(d.stickers.map((s) => `${s.theme_id}:${s.id}`)).toEqual(["t-paper:stk-1", "t-paper:stk-2", "t-paper:stk-3", "t-paper:stk-4", "t-spring:stk-sp-1", "t-spring:stk-sp-2"]);
    expect(d.placed_stickers).toHaveLength(5);
    expect(readQuote(d.widgets.find((w) => w.kind === "quote" && w.theme_id === P)!.cfg).lines.length).toBe(4);
    expect(new Set(d.files.map((f) => f.id)).size).toBe(d.files.length);

    // 직접 넣은 스티커 · 꾸민 cfg는 그대로(예시를 덮지 않아요)
    _resetAllForTests();
    const now = new Date().toISOString();
    const mineCfg = { ...QUOTE_0, lines: ["내 대사"] };
    const kept = seed.widgets.map((w) => (w.kind === "quote" ? { ...w, cfg: mineCfg } : w));
    const mineStk = [{ id: "s-mine", img: { file: "f-mine" }, name: "내 것", ord: 1, created_at: now }];
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify({ ...rest, v: 23, widgets: kept, stickers: mineStk, files: seed.files.filter((f) => !f.sticker_id) }));
    const d2 = getDb();
    expect(d2.v).toBe(31);
    // 직접 넣은 옛 보관함(테마 칸 없음)은 30 → 31이 모든 테마에 한 벌씩(대표 테마 = 원래 번호)
    expect(d2.stickers.filter((s) => s.theme_id === P).map((s) => s.id)).toEqual(["s-mine"]);
    expect(d2.stickers.map((s) => s.img)).toEqual(d2.stickers.map(() => ({ file: "f-mine" })));
    expect(new Set(d2.stickers.map((s) => s.theme_id))).toEqual(new Set(d2.themes.map((t) => t.id)));
    expect(d2.placed_stickers).toEqual([]);
    expect(readQuote(d2.widgets.find((w) => w.kind === "quote" && w.theme_id === P)!.cfg).lines).toEqual(["내 대사"]);
    expect(d2.files.some((f) => f.sticker_id)).toBe(false);
  });
});
