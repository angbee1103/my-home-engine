import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import { ICON_SIZE, WALL_ADJ } from "@/lib/config/limits";
import type { Result } from "@/lib/data/types";
import { exportPack, readPackData } from "@/lib/pack/themePack";
import { iconSizeOk, phoneIconScale, readIconSize } from "@/lib/shell/iconSize";
import { adjOf, checkWallAdj, checkWallLook, pruneWallLook, readWallLook, setAdj, WALL_ADJ_0, type WallLookItem } from "@/lib/shell/wallLook";

/**
 * F20 ② 고침(2026-12-07) — 바탕 사진 맞추기 · 아이콘 크기 · 제어판의 홈 브금.
 * 누가: 셋 다 테마 칸이라 theme.manage(주인 · "테마 · 꾸미기"를 맡은 공동 작성자)만 고쳐요. 테마는 누구나 읽어요(숨길 것 없음).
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
const P1 = { file: "f-decor-1" };
const P2 = { file: "f-decor-2" };
const A = (fit: "cover" | "contain", zoom: number, x: number, y: number) => ({ fit, zoom, x, y });
const spring = () => getDb().themes.find((t) => t.id === THEMES.spring)!;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("맞춤 값(lib/shell/wallLook)", () => {
  it("엄한 검사 — 칸 넷 그대로 · 범위 · 소수 한 자리", () => {
    expect(checkWallAdj(A("cover", 150, 20, 80))).toEqual(A("cover", 150, 20, 80));
    expect(checkWallAdj(A("cover", 99, 20, 80))).toBeNull();
    expect(checkWallAdj(A("cover", WALL_ADJ.zoom.max + 1, 20, 80))).toBeNull();
    expect(checkWallAdj(A("cover", 100, -1, 80))).toBeNull();
    expect(checkWallAdj(A("cover", 100, 12.34, 80))).toBeNull();
    expect(checkWallAdj(A("cover", 100, 12.3 - 5, 80))).toEqual(A("cover", 100, 7.3, 80)); // 셈 끝수는 봐 줌
    expect(checkWallAdj({ ...A("cover", 100, 1, 1), extra: 1 })).toBeNull();
    expect(checkWallAdj({ fit: "stretch", zoom: 100, x: 1, y: 1 })).toBeNull();
  });
  it("목록 검사 — 바탕 사진에 있는 것만 · 두 번 안 됨 · 모양 그대로", () => {
    const it1 = { img: P1, pc: A("cover", 120, 10, 10), mob: A("contain", 100, 50, 50) };
    expect(checkWallLook([it1], [P1, P2])).toEqual([it1]);
    expect(checkWallLook([it1, it1], [P1, P2])).toBeNull();
    expect(checkWallLook([{ ...it1, img: { file: "남의-파일" } }], [P1, P2])).toBeNull();
    expect(checkWallLook([{ ...it1, img: { album_post: "p-1" } }], [P1, P2])).toBeNull();
    expect(checkWallLook([{ img: P1, pc: it1.pc }], [P1, P2])).toBeNull();
    expect(checkWallLook("x", [P1])).toBeNull();
  });
  it("너그러운 읽기 · 고르기 · 빼기", () => {
    expect(readWallLook([{ img: P1, pc: { fit: "?", zoom: 999 }, mob: null }, { img: { file: "없음" }, pc: {}, mob: {} }], [P1])).toEqual([{ img: P1, pc: { ...WALL_ADJ_0, zoom: WALL_ADJ.zoom.max }, mob: WALL_ADJ_0 }]);
    let look: WallLookItem[] = setAdj([], P1, "pc", A("cover", 140, 30, 70));
    expect(adjOf(look, P1, "pc")).toEqual(A("cover", 140, 30, 70));
    expect(adjOf(look, P1, "mob")).toEqual(WALL_ADJ_0);
    expect(adjOf(look, P2, "pc")).toEqual(WALL_ADJ_0);
    look = setAdj(look, P1, "pc", WALL_ADJ_0);
    expect(look).toEqual([]); // 처음 값으로 돌리면 줄이 사라져요
    expect(pruneWallLook([{ img: P1, pc: WALL_ADJ_0, mob: WALL_ADJ_0 }], [P2])).toEqual([]);
  });
  it("아이콘 크기", () => {
    expect(readIconSize(undefined)).toBe(100);
    expect(readIconSize(999)).toBe(ICON_SIZE.max);
    expect(iconSizeOk(120)).toBe(true);
    expect(iconSizeOk(125)).toBe(false); // 칸(step)에 안 맞음
    expect(iconSizeOk(ICON_SIZE.max + ICON_SIZE.step)).toBe(false);
    expect(iconSizeOk("120")).toBe(false);
    expect(phoneIconScale(160)).toBe(ICON_SIZE.phone.max / 100);
    expect(phoneIconScale(70)).toBe(ICON_SIZE.phone.min / 100);
  });
});

describe("theme_update — 맞춤 · 아이콘 크기 · 브금", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 못 고쳐요", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as Who[]) {
      as(who);
      expect((await door.theme_update(THEMES.spring, { icon_size: 120 })).ok).toBe(false);
      expect((await door.theme_update(THEMES.spring, { wall_look: [] })).ok).toBe(false);
      expect((await door.theme_update(THEMES.spring, { bgm_url: "https://www.youtube.com/playlist?list=PLabcdefghijk" })).ok).toBe(false);
    }
    as("co");
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect((await door.theme_update(THEMES.spring, { icon_size: 120 })).ok).toBe(false);
    expect(spring().icon_size).toBeUndefined();
  });
  it("주인: 맞춤 저장 · 틀린 값이면 아무것도 안 바뀜 · 사진을 빼면 그 사진 맞춤도 빠짐", async () => {
    as("owner");
    const look = [{ img: P1, pc: A("cover", 150, 20, 80), mob: A("contain", 100, 50, 50) }];
    ok(await door.theme_update(THEMES.spring, { wall_look: look, icon_size: 130 }));
    expect(spring().wall.look).toEqual(look);
    expect(spring().icon_size).toBe(130);
    expect(await door.theme_update(THEMES.spring, { wall_look: [{ ...look[0]!, img: { file: "남의-파일" } }], icon_size: 90 })).toMatchObject({ ok: false, fields: ["wall_look"] });
    expect(spring().icon_size).toBe(130);
    expect((await door.theme_update(THEMES.spring, { icon_size: 135 })).ok).toBe(false);
    // 사진을 같이 보내면 그 사진들로 봐요
    ok(await door.theme_update(THEMES.spring, { wall_photos: [P2] }));
    expect(spring().wall.look).toEqual([]);
    expect((await door.theme_update(THEMES.spring, { wall_photos: [P2], wall_look: look })).ok).toBe(false);
    // 손님도 읽어요(테마 = 누구나)
    as("guest");
    const themes = ok(await door.list_themes());
    expect(themes.themes.find((t) => t.id === THEMES.spring)!.icon_size).toBe(130);
  });
  it("공동 작성자(테마 맡음)도 같은 칸을 고쳐요 · 브금 주소는 유튜브만", async () => {
    as("co");
    ok(await door.theme_update(THEMES.paper, { bgm_url: "https://www.youtube.com/playlist?list=PLabcdefghijk", bgm_rep: "one", bgm_start: "rand", bgm_vol: 35 }));
    const p = getDb().themes.find((t) => t.id === THEMES.paper)!;
    expect(p.bgm).toMatchObject({ url: "https://www.youtube.com/playlist?list=PLabcdefghijk", rep: "one", start: "rand", vol: 35 });
    expect((await door.theme_update(THEMES.paper, { bgm_url: "https://evil.example/list" })).ok).toBe(false);
    expect((await door.theme_update(THEMES.paper, { bgm_url: "javascript:alert(1)" })).ok).toBe(false);
  });
});

describe("테마 팩 — 맞춤 · 아이콘 크기도 같이", () => {
  it("내보내면 맞춤의 사진 번호가 팩 번호로 · 가져오면 다시 이 홈 번호로", () => {
    const t = { ...structuredClone(spring()), icon_size: 120, wall: { kind: "photo" as const, photos: [P1, P2], look: [{ img: P1, pc: A("cover", 150, 20, 80), mob: WALL_ADJ_0 }] } };
    const out = exportPack({ theme: t, widgets: [], placed: [], stickers: [], fileOk: (id) => (id.startsWith("f-decor") ? "image" : null) });
    const text = JSON.stringify(out.data);
    expect(text).not.toContain("f-decor");
    expect(out.data.theme.wall.look).toEqual([{ img: { file: "f1" }, pc: A("cover", 150, 20, 80), mob: WALL_ADJ_0 }]);
    const back = readPackData(out.data, (id) => (id === "f1" ? { id: "new-1", kind: "image" } : id === "f2" ? { id: "new-2", kind: "image" } : null), "x")!;
    expect(back.theme.wall.look).toEqual([{ img: { file: "new-1" }, pc: A("cover", 150, 20, 80), mob: WALL_ADJ_0 }]);
    expect(back.theme.icon_size).toBe(120);
    // 이상한 값은 처음 값으로
    const raw = structuredClone(out.data) as unknown as { theme: Record<string, unknown> };
    raw.theme.icon_size = "huge";
    (raw.theme.wall as { look: unknown }).look = [{ img: { file: "f9" }, pc: {}, mob: {} }];
    const r2 = readPackData(raw, (id) => (id === "f1" ? { id: "n1", kind: "image" } : null), "x")!;
    expect(r2.theme.icon_size).toBe(100);
    expect(r2.theme.wall.look).toEqual([]);
  });
});
