import { describe, expect, it } from "vitest";
import { MY_BANNER_CACHE, SIGNED_URL_TTL, SIGNED_URL_WINDOW, STICKER_PLACE } from "@/lib/config/limits";
import { MY_BANNER_PATH, myBannerSrc } from "@/lib/data/myBannerSrc";
import { bannerItem, byBannerOrd, byStickerOrd, checkPlacePatch, movedOrder, stickerFilesAfterDelete, stickerName } from "@/lib/data/stickerInput";
import { livePics, sharedThemePics, withPics } from "@/lib/data/themePics";
import { buildSeed } from "@/lib/data/fake/seed";
import { upgradeTo31 } from "@/lib/data/fake/upgrade31";
import type { FakeDb } from "@/lib/data/types";
import { POS_MAX } from "@/lib/data/widgetInput";
import { bannerCode } from "@/lib/widgets/f18bCfg";

/**
 * 스티커 · 배너창의 같이 쓰는 검사(B12 — 가짜 문과 서버 문이 같은 함수) · 내 배너 코드의 그림 주소.
 * 두 문이 같은 답인지는 tests/db/stickers.test.ts가 봐요.
 */
describe("붙인 스티커의 값(checkPlacePatch)", () => {
  it("보낸 칸만 · 범위 안 · 정수만 · 모르는 칸 거절", () => {
    expect(checkPlacePatch({ x: 0, y: POS_MAX, w: STICKER_PLACE.w.min, rot: STICKER_PLACE.rot.max, flip: true })).toEqual({ x: 0, y: POS_MAX, w: STICKER_PLACE.w.min, rot: STICKER_PLACE.rot.max, flip: true });
    expect(checkPlacePatch({})).toEqual({});
    for (const bad of [{ x: -1 }, { y: POS_MAX + 1 }, { w: STICKER_PLACE.w.max + 1 }, { rot: STICKER_PLACE.rot.min - 1 }, { x: 1.5 }, { flip: 1 }, { z: 1 }, null, [1], "x"]) expect(checkPlacePatch(bad), JSON.stringify(bad)).toBeNull();
  });
  it("붙이기는 자리 · 크기 · 돌린 각이 꼭 있어야 해요", () => {
    expect(checkPlacePatch({ x: 1, y: 1, w: 80 }, ["x", "y", "w", "rot"])).toBeNull();
    expect(checkPlacePatch({ x: 1, y: 1, w: 80, rot: 0 }, ["x", "y", "w", "rot"])).toEqual({ x: 1, y: 1, w: 80, rot: 0 });
  });
  it("새 스티커 이름은 보관함의 수 + 1", () => {
    expect(stickerName(0)).toBe("내 스티커 1");
    expect(stickerName(4)).toBe("내 스티커 5");
  });
});

describe("배너 목록", () => {
  it("차례 = 차례 번호 → 번호 · 한 줄에는 만든 때가 없어요", () => {
    const rows = [
      { id: "b", img: null, name: "둘", url: "", bc: "#000000", ord: 1, created_at: "x" },
      { id: "a", img: null, name: "하나", url: "", bc: "#000000", ord: 1, created_at: "x" },
      { id: "c", img: null, name: "셋", url: "", bc: "#000000", ord: 0, created_at: "x" },
    ];
    expect([...rows].sort(byBannerOrd).map(bannerItem)).toEqual([
      { id: "c", img: null, name: "셋", url: "", bc: "#000000", ord: 0 },
      { id: "a", img: null, name: "하나", url: "", bc: "#000000", ord: 1 },
      { id: "b", img: null, name: "둘", url: "", bc: "#000000", ord: 1 },
    ]);
  });
  it("한 칸 위 · 아래 · 끝이면 그대로(null) · 없는 번호도 null", () => {
    expect(movedOrder(["a", "b", "c"], "b", "up")).toEqual(["b", "a", "c"]);
    expect(movedOrder(["a", "b", "c"], "b", "down")).toEqual(["a", "c", "b"]);
    expect(movedOrder(["a", "b", "c"], "a", "up")).toBeNull();
    expect(movedOrder(["a", "b", "c"], "c", "down")).toBeNull();
    expect(movedOrder(["a"], "z", "up")).toBeNull();
  });
});

describe("내 배너 코드의 그림 주소(D10-B12)", () => {
  it("가짜 자료에서는 화면이 받은 주소 그대로 · 그림이 없으면 null(글자 링크)", () => {
    expect(myBannerSrc("https://home.example", "blob:x")).toBe("blob:x");
    expect(myBannerSrc("https://home.example", null)).toBeNull();
    expect(bannerCode("https://home.example/", myBannerSrc("https://home.example", null), "wide", "홈")).toBe('<a href="https://home.example/" target="_blank" rel="noopener">홈</a>');
    expect(MY_BANNER_PATH).toBe("/api/my-banner");
  });
  it("CDN이 들고 있는 시간은 잠깐 쓰는 주소의 가장 짧은 남은 수명보다 짧아요", () => {
    expect(MY_BANNER_CACHE.cdnSec).toBeLessThan((SIGNED_URL_TTL.viewMinutes - SIGNED_URL_WINDOW.viewMinutes) * 60);
    expect(MY_BANNER_CACHE.browserSec).toBeLessThanOrEqual(MY_BANNER_CACHE.cdnSec);
  });
});

describe("보관함은 테마마다 · 테마 위젯 사진은 같이(D10-B12 190 ~ 194)", () => {
  it("뺀 스티커의 그림: 남은 스티커가 쓰면 그쪽으로 옮겨 적고 · 아무도 안 쓰면 지워요", () => {
    const left = [
      { id: "b", img: { file: "f1" } },
      { id: "c", img: { album_post: "p1" } },
    ];
    const r = stickerFilesAfterDelete(["f1", "f2"], left);
    expect([...r.keep]).toEqual([["f1", "b"]]);
    expect(r.drop).toEqual(["f2"]);
    expect(stickerFilesAfterDelete([], left)).toEqual({ keep: new Map(), drop: [] });
  });
  it("보관함 차례: ord → 번호(글자 단위)", () => {
    const xs = [
      { id: "b", ord: 2 },
      { id: "a-2", ord: 1 },
      { id: "a-10", ord: 1 },
    ];
    expect([...xs].sort(byStickerOrd).map((x) => x.id)).toEqual(["a-10", "a-2", "b"]);
  });
  it("같이 쓰는 테마 사진: 사진 칸이 있는 테마 위젯 하나의 것 · 없으면 빈 묶음 · 지운 테마 칸은 버림", () => {
    const pic = { img: { file: "f" }, fit: "cover" as const, zoom: 100, x: 50, y: 50 };
    expect(sharedThemePics([{ id: "w1", kind: "notice", cfg: { pics: { t: pic } } }])).toEqual({});
    expect(sharedThemePics([{ id: "w2", kind: "theme", cfg: { pics: { t: pic } } }, { id: "w3", kind: "theme", cfg: {} }])).toEqual({ t: pic });
    expect(withPics({ tx: { a: "1" } }, { t: pic })).toEqual({ tx: { a: "1" }, pics: { t: pic } });
    expect(livePics({ t: pic, gone: pic }, new Set(["t"]))).toEqual({ t: pic });
  });
  it("가짜 자료 30 → 31: 옛 보관함을 모든 테마에 한 벌씩 · 다른 테마의 붙인 스티커는 그 테마의 줄로 · 테마 사진은 하나로", () => {
    const seed = buildSeed();
    const pic = (file: string) => ({ img: { file }, fit: "cover", zoom: 100, x: 50, y: 50 });
    const themeWs = seed.widgets.filter((w) => w.kind === "theme");
    const extra = { ...themeWs[0]!, id: "w-extra-theme", theme_id: "t-night", cfg: { tx: {}, pics: { "t-night": pic("f-b"), "t-gone": pic("f-x") } } };
    const old = {
      ...seed,
      v: 30,
      stickers: [{ id: "s-old", img: { file: "f-old" }, name: "옛것", ord: 1, created_at: "" }],
      placed_stickers: [
        { id: "p1", theme_id: "t-paper", sticker_id: "s-old", x: 0, y: 0, w: 50, rot: 0, flip: false, z: 1, created_at: "" },
        { id: "p2", theme_id: "t-spring", sticker_id: "s-old", x: 0, y: 0, w: 50, rot: 0, flip: false, z: 1, created_at: "" },
      ],
      widgets: [...seed.widgets.map((w) => (w.kind === "theme" ? { ...w, cfg: { tx: {}, pics: { "t-paper": pic("f-a") } } } : w)), extra],
    } as unknown as FakeDb;
    const up = upgradeTo31(old);
    expect(up.v).toBe(31);
    expect(up.stickers.map((s) => `${s.theme_id}:${s.id}`).sort()).toEqual(["t-night:s-old-t-night", "t-paper:s-old", "t-spring:s-old-t-spring"]);
    expect(up.stickers.every((s) => (s.img as { file: string }).file === "f-old")).toBe(true);
    expect(up.placed_stickers.map((p) => p.sticker_id)).toEqual(["s-old", "s-old-t-spring"]);
    for (const w of up.widgets.filter((x) => x.kind === "theme")) expect((w.cfg as { pics: unknown }).pics).toEqual({ "t-paper": pic("f-a"), "t-night": pic("f-b") });
    // 다시 돌려도 같은 결과(두 번 만들지 않음)
    expect(upgradeTo31({ ...up, v: 30 }).stickers).toHaveLength(3);
  });
});
