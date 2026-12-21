import { describe, expect, it } from "vitest";
import { WIDGET_KINDS } from "@/lib/config/keys";
import { GUEST_CFG, guestCfg } from "@/lib/widgets/guestCfg";
import { BANNER_0, DDAY_0, GALLERY_0 } from "@/lib/widgets/content";
import { CALENDAR_0 } from "@/lib/widgets/calendarCfg";
import { BGM_0, TODO_W_0 } from "@/lib/widgets/f18Cfg";
import { LINKS_0, NOTICE_0 } from "@/lib/widgets/f18bCfg";
import { POPUP_0, QUOTE_0 } from "@/lib/widgets/f19Cfg";

/**
 * F23 가-06 — 손님 쪽에 주는 위젯 설정은 "보낼 칸 목록"으로만.
 * 위젯 12종의 처음 값(X_0)에 있는 칸은 모두 보낼 · 걸러 보낼 · 안 보낼 가운데 하나로 적혀 있어야 해요.
 * 설정에 칸을 새로 더하고 표에 안 적으면 이 시험이 떨어져요(그리고 그 칸은 손님에게 가지 않아요).
 */

const ZERO: Record<(typeof WIDGET_KINDS)[number], Record<string, unknown>> = {
  banner: BANNER_0,
  gallery: GALLERY_0,
  dday: DDAY_0,
  calendar: CALENDAR_0,
  bgm: BGM_0,
  todo: TODO_W_0,
  theme: { tx: {}, pics: {} },
  notice: NOTICE_0,
  links: LINKS_0,
  quote: QUOTE_0,
  stickers: {},
  popup: POPUP_0,
};

describe("손님 쪽 위젯 설정 = 보낼 칸 목록(F23 가-06)", () => {
  for (const kind of WIDGET_KINDS) {
    it(`${kind}: 처음 값의 모든 칸이 표에 있고 · 겹치지 않아요`, () => {
      const r = GUEST_CFG[kind];
      const all = [...r.keep, ...r.clean, ...r.drop];
      expect(new Set(all).size).toBe(all.length);
      for (const k of Object.keys(ZERO[kind])) expect(all, `${kind}.${k}`).toContain(k);
    });
  }

  it("표에 없는 칸 · 모르는 종류는 주지 않아요", () => {
    expect(guestCfg("links", { target: "new", speed: 40, secret_ref: "p-1" })).toEqual({ target: "new", speed: 40 });
    expect(guestCfg("없는 종류", { a: 1 })).toEqual({});
  });

  it("가리키는 칸은 빼고 · 앨범 글을 가리키는 그림은 그것만 빼요", () => {
    expect(guestCfg("calendar", { ...CALENDAR_0, board: "b-1", tag: "봄", months: { "2026-01": { album_post: "p-1" } } })).not.toHaveProperty("months");
    expect(guestCfg("bgm", { ...BGM_0, disc_img: { album_post: "p-1" } })).not.toHaveProperty("disc_img");
    const mine = guestCfg("gallery", { ...GALLERY_0, mine: [{ img: { album_post: "p-1" }, cap: "a" }] }).mine as Record<string, unknown>[];
    expect(mine[0]).toEqual({ cap: "a" });
  });
});
