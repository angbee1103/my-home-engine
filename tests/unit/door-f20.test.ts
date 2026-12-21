import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import { HOME_EN_MAX, HOME_INTRO_MAX, SFX_FILE, WALL_PHOTOS_MAX } from "@/lib/config/limits";
import type { FileRow, Result } from "@/lib/data/types";
import { sfxInfo, sfxMimeOf } from "@/lib/media/sniff";
import { appLetter, homeEnOk, readHomeLook } from "@/lib/shell/homeLook";
import { pickToThemeFont, themeFontPick } from "@/lib/media/fonts";

/**
 * F20 ① — 제어판 › 홈 · 테마(시안 12-1 · D4 3-1 · D3 8-3).
 * 누가 무엇을:
 * - 홈 정보(이름 · 영어 표기 · 소개 · 로고 · 탭 아이콘 · 홈 화면 아이콘)는 손님도 읽어요(홈 공개 설정). 고치기 = 주인 · "홈 정보"를 맡은 공동 작성자(home.info).
 * - 테마의 색 · 글꼴 · 내 음원 · 바탕 사진도 손님이 읽어요. 고치기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(theme.manage).
 * - 그림 · 글꼴 · 소리 파일은 **직접 올린 내 파일만** → 꾸밈 파일(공개 통). 앨범 글 · 남의 파일 · 다른 종류 파일은 거절.
 */

type Who = "guest" | keyof typeof PEOPLE;
const ALL: Who[] = ["guest", "pending", "world", "member1", "co", "owner"];
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
function tempFile(id: string, owner: string, type = "image/png", name = `${id}.png`, state: FileRow["state"] = "temp"): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state, post_id: null, draft_id: null, type, bytes: 100, w: 10, h: 10, name, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}
const fileState = (id: string) => getDb().files.find((f) => f.id === id)?.state;
const P = THEMES.paper;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("홈 정보 읽기(get_home)", () => {
  it("모든 역할이 로고 · 탭 아이콘 · 홈 화면 아이콘 모양을 받아요(옛 자료엔 처음 값)", async () => {
    for (const who of ALL) {
      as(who);
      const h = ok(await door.get_home());
      expect(h.logo).toEqual({ mode: "text", img: null });
      expect(h.tab_icon).toEqual({ mode: "logo", img: null });
      expect(h.app_icon.mode).toBe("letter");
      expect(h.app_name.length).toBeGreaterThan(0);
    }
  });
  it("모르는 모양 · 이상한 그림 값은 너그럽게 처음 값으로", () => {
    const l = readHomeLook({ name: "봄날", tab_icon: { mode: "own", img: { file: "f-1" } }, logo: { mode: "gif", img: { album_post: "p" } }, app_icon: { mode: "x" } } as never);
    expect(l.logo).toEqual({ mode: "text", img: null });
    expect(l.app_icon.mode).toBe("letter");
    expect(l.tab_icon).toEqual({ mode: "own", img: { file: "f-1" } });
    expect(appLetter("", "봄날")).toBe("봄");
    expect(appLetter("날", "봄날")).toBe("날");
    expect(appLetter(" ", " ")).toBe("홈");
  });
});

describe("홈 정보 고치기(home_update)", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 못 고쳐요", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect(await door.home_update({ name: "x" })).toMatchObject({ ok: false, error: "forbidden" });
    }
    as("co");
    ok(await door.home_update({ intro: "함께 쓰는 곳" }));
    mutate((d) => void (d.home_private.delegates.info = false));
    expect(await door.home_update({ intro: "다시" })).toMatchObject({ ok: false, error: "forbidden" });
  });
  it("이름 · 영어 표기(대문자로) · 소개 · 앱 이름 · 모션 끄기 — 보낸 칸만 바뀌어요", async () => {
    as("owner");
    const before = ok(await door.get_home());
    const h = ok(await door.home_update({ name: " 새 홈 ", name_en: "new home 2", intro: "한 줄 소개", app_name: "새홈", motion_off: true }));
    expect(h).toMatchObject({ name: "새 홈", name_en: "NEW HOME 2", intro: "한 줄 소개", app_name: "새홈", motion_off: true });
    expect(h.logo).toEqual(before.logo);
    as("guest");
    expect(ok(await door.get_home()).name_en).toBe("NEW HOME 2");
  });
  it("잘못된 값은 칸 이름을 알려 주고 아무것도 안 바꿔요", async () => {
    as("owner");
    const before = ok(await door.get_home());
    expect(homeEnOk("한글")).toBe(false);
    expect(await door.home_update({ name: "  " })).toMatchObject({ ok: false, fields: ["name"] });
    expect(await door.home_update({ name_en: "한글" })).toMatchObject({ ok: false, fields: ["name_en"] });
    expect(await door.home_update({ name_en: "A".repeat(HOME_EN_MAX + 1) })).toMatchObject({ ok: false, fields: ["name_en"] });
    expect(await door.home_update({ intro: "가".repeat(HOME_INTRO_MAX + 1) })).toMatchObject({ ok: false, fields: ["intro"] });
    expect(await door.home_update({ motion_off: "yes" as never })).toMatchObject({ ok: false, fields: ["motion_off"] });
    expect(await door.home_update({ logo: { mode: "gif" as never, img: null } })).toMatchObject({ ok: false, fields: ["logo"] });
    expect(await door.home_update({ name: "바뀜", app_icon: { mode: "own", img: { album_post: "p-1" } as never } })).toMatchObject({ ok: false, fields: ["app_icon"] });
    expect(ok(await door.get_home())).toEqual(before);
  });
  it("로고 · 탭 아이콘 · 앱 아이콘 그림: 내가 올린 그림 → 꾸밈 그림 · 남의 그림 · 그림이 아닌 파일 · 이미 글에 붙은 그림은 거절", async () => {
    as("owner");
    tempFile("f-logo", PEOPLE.owner);
    tempFile("f-other", PEOPLE.member1);
    tempFile("f-font", PEOPLE.owner, "font/woff2", "a.woff2");
    tempFile("f-posted", PEOPLE.owner, "image/png", "p.png", "post");
    const h = ok(await door.home_update({ logo: { mode: "image", img: { file: "f-logo" } }, tab_icon: { mode: "own", img: { file: "f-logo" } } }));
    expect(h.logo).toEqual({ mode: "image", img: { file: "f-logo" } });
    expect(fileState("f-logo")).toBe("decor");
    expect((await door.home_update({ app_icon: { mode: "own", img: { file: "f-other" } } })).ok).toBe(false);
    expect((await door.home_update({ app_icon: { mode: "own", img: { file: "f-font" } } })).ok).toBe(false);
    expect((await door.home_update({ app_icon: { mode: "own", img: { file: "f-posted" } } })).ok).toBe(false);
    // 이미 쓰던 그림은 다시 보내도 돼요(저장 줄이 홈 정보를 통째로 보내요)
    ok(await door.home_update({ logo: { mode: "image", img: { file: "f-logo" } } }));
    as("guest");
    expect(ok(await door.get_home()).logo.img).toEqual({ file: "f-logo" });
  });
});

describe("테마 고치기(theme_update) — 색 · 글꼴 · 내 음원 · 바탕 사진", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버는 거절 · 맡기기를 끈 공동 작성자도 거절", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect(await door.theme_update(P, { colors: { ac: "#000000" } })).toMatchObject({ ok: false, error: "forbidden" });
    }
    as("co");
    ok(await door.theme_update(P, { colors: { ac: "#123456" } }));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect(await door.theme_update(P, { colors: { ac: "#000000" } })).toMatchObject({ ok: false, error: "forbidden" });
  });
  it("색: 색 코드 여섯 자리만(소문자로) · 모르는 칸 · CSS 끼워 넣기 거절", async () => {
    as("owner");
    const t = ok(await door.theme_update(P, { colors: { bg: "#AABBCC", ac: "#112233" } }));
    expect(t.colors.bg).toBe("#aabbcc");
    expect(t.colors.ac).toBe("#112233");
    for (const bad of [{ bg: "red" }, { bg: "#abc" }, { bg: "#aabbcc;}" }, { zz: "#aabbcc" }, null]) {
      expect(await door.theme_update(P, { colors: bad as never })).toMatchObject({ ok: false, fields: ["colors"] });
    }
  });
  it("글꼴: 기본 넷 · 구글 폰트(이름 검사) · 내가 올린 글꼴 파일(→ 꾸밈) · 그 밖은 거절", async () => {
    as("owner");
    ok(await door.theme_update(P, { font: { body: "dot" } }));
    const g = ok(await door.theme_update(P, { font: { title: { google: "  Gowun   Dodum " } } }));
    expect(g.font.title).toEqual({ google: "Gowun Dodum" });
    expect(await door.theme_update(P, { font: { title: { google: "a'; }" } } })).toMatchObject({ ok: false, fields: ["font.title"] });
    expect(await door.theme_update(P, { font: { body: "comic" as never } })).toMatchObject({ ok: false, fields: ["font.body"] });
    expect(await door.theme_update(P, { font: { other: "sans" } as never })).toMatchObject({ ok: false, fields: ["font"] });
    tempFile("f-ttf", PEOPLE.owner, "font/ttf", "내 글꼴.ttf");
    tempFile("f-png", PEOPLE.owner);
    const f = ok(await door.theme_update(P, { font: { body: { file: "f-ttf", name: "내 글꼴<b>.ttf" } } }));
    expect(f.font.body).toEqual({ file: "f-ttf", name: "내 글꼴 b" });
    expect(fileState("f-ttf")).toBe("decor");
    expect((await door.theme_update(P, { font: { title: { file: "f-png" } } })).ok).toBe(false);
    // 화면 글꼴 고르기 값 ↔ 테마 글꼴
    expect(pickToThemeFont(themeFontPick({ google: "Jua" })!)).toEqual({ google: "Jua" });
  });
  it("내 음원: mp3 · ogg인 내 파일만 · \"내 음원\" 소리는 파일이 있어야 · 빼면 \"없음\"으로", async () => {
    as("owner");
    expect(await door.theme_update(P, { sfx: "custom" })).toMatchObject({ ok: false, fields: ["sfx"] });
    tempFile("f-mp3", PEOPLE.owner, "audio/mpeg", "딸깍.mp3");
    tempFile("f-mp3-other", PEOPLE.member1, "audio/mpeg", "x.mp3");
    tempFile("f-img", PEOPLE.owner);
    expect((await door.theme_update(P, { sfx_file: { file: "f-img" } })).ok).toBe(false);
    expect((await door.theme_update(P, { sfx_file: { file: "f-mp3-other" } })).ok).toBe(false);
    const t = ok(await door.theme_update(P, { sfx_file: { file: "f-mp3" }, sfx: "custom" }));
    expect(t.sfx).toBe("custom");
    expect(t.sfx_file).toEqual({ file: "f-mp3" });
    expect(fileState("f-mp3")).toBe("decor");
    as("guest");
    expect(ok(await door.list_themes()).themes.find((x) => x.id === P)!.sfx_file).toEqual({ file: "f-mp3" });
    as("owner");
    const off = ok(await door.theme_update(P, { sfx_file: null }));
    expect(off.sfx_file).toBeNull();
    expect(off.sfx).toBe("none");
  });
  it(`바탕 사진: 내가 올린 그림만 · ${WALL_PHOTOS_MAX}장까지 · 같은 그림 두 번 · 앨범 글은 거절 · 순서대로 저장`, async () => {
    as("owner");
    for (let i = 0; i < WALL_PHOTOS_MAX + 1; i++) tempFile(`f-w${i}`, PEOPLE.owner);
    const t = ok(await door.theme_update(P, { wall: "photo", wall_photos: [{ file: "f-w1" }, { file: "f-w0" }] }));
    expect(t.wall.kind).toBe("photo");
    expect(t.wall.photos).toEqual([{ file: "f-w1" }, { file: "f-w0" }]);
    expect(fileState("f-w0")).toBe("decor");
    const many = Array.from({ length: WALL_PHOTOS_MAX + 1 }, (_, i) => ({ file: `f-w${i}` }));
    expect(await door.theme_update(P, { wall_photos: many })).toMatchObject({ ok: false, fields: ["wall_photos"] });
    expect(await door.theme_update(P, { wall_photos: [{ file: "f-w1" }, { file: "f-w1" }] })).toMatchObject({ ok: false, fields: ["wall_photos"] });
    expect(await door.theme_update(P, { wall_photos: [{ album_post: "p-1" }] as never })).toMatchObject({ ok: false, fields: ["wall_photos"] });
    expect(ok(await door.theme_update(P, { wall_photos: [] })).wall.photos).toEqual([]);
  });
});

describe("내 음원 올리기(upload_begin kind: sfx · upload_finish가 진짜 내용을 봐요)", () => {
  it("형식 · 크기를 먼저 보고, 다 올린 뒤 소리 머리를 한 번 더 봐요", async () => {
    as("owner");
    expect(sfxMimeOf("", "딸깍.MP3")).toBe("audio/mpeg");
    expect(sfxMimeOf("", "a.wav")).toBeNull();
    expect(sfxInfo(new Uint8Array([0x49, 0x44, 0x33, 4]))).toBe("audio/mpeg");
    expect(sfxInfo(new Uint8Array([0x4f, 0x67, 0x67, 0x53]))).toBe("audio/ogg");
    expect(sfxInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect((await door.upload_begin({ name: "a.wav", type: "audio/wav", bytes: 100, kind: "sfx" })).ok).toBe(false);
    expect((await door.upload_begin({ name: "a.mp3", type: "audio/mpeg", bytes: SFX_FILE.maxBytes + 1, kind: "sfx" })).ok).toBe(false);
    const good = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0]);
    const t = ok(await door.upload_begin({ name: "딸깍.mp3", type: "audio/mpeg", bytes: good.length, kind: "sfx" }));
    ok(await door.put_file(t.put_url, new Blob([good as BlobPart], { type: "audio/mpeg" })));
    const r = ok(await door.upload_finish(t.upload_id));
    const fid = (r.ref as { file: string }).file;
    expect(fileState(fid)).toBe("temp");
    ok(await door.theme_update(P, { sfx_file: { file: fid }, sfx: "custom" }));
    expect(fileState(fid)).toBe("decor");
    // 이름만 mp3인 그림 파일은 다 올린 뒤에 막혀요
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    const t2 = ok(await door.upload_begin({ name: "가짜.mp3", type: "audio/mpeg", bytes: png.length, kind: "sfx" }));
    ok(await door.put_file(t2.put_url, new Blob([png as BlobPart], { type: "audio/mpeg" })));
    expect((await door.upload_finish(t2.upload_id)).ok).toBe(false);
  });
  it("승인 대기 · 손님은 올리기부터 막혀요", async () => {
    for (const who of ["guest", "pending"] as const) {
      as(who);
      expect((await door.upload_begin({ name: "a.mp3", type: "audio/mpeg", bytes: 10, kind: "sfx" })).ok).toBe(false);
    }
  });
});
