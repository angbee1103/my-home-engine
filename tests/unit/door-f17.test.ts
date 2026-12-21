import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, CANARY, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import type { FileRow, Result, WidgetItem } from "@/lib/data/types";
import { checkBanner, checkDday, checkGallery, cleanLink, readBanner, readDday, readGallery } from "@/lib/widgets/content";
import { countDday, dayNum } from "@/lib/widgets/ddayMath";

/**
 * F17 ① — 슬라이드 배너 · 미니갤러리 · D-day의 안 · 디데이 · 손님에게 디데이 보이기.
 * 누가 무엇을(D3 6장 · D4 5-5 · X1-07 · X1-15 · D8 15장 ②):
 * - 위젯 안에 보일 것(view)은 보는 사람마다 — 못 읽는 앨범 사진은 번호째 빠짐 · 디데이는 멤버부터(스위치를 켜면 누구나).
 * - 위젯 안 설정 · 디데이 · 스위치를 바꾸는 사람 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자.
 * - 그림 붙이기: 내 임시 그림 · 위젯 그림 · 내가 읽을 수 있는 앨범 글만.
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
const N = THEMES.night;
const widgetsOf = async (theme: string) => ok(await door.list_widgets(theme)).widgets;
const byKind = (ws: WidgetItem[], kind: string) => ws.find((w) => w.kind === kind);

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

function tempFile(id: string, owner: string): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type: "image/png", bytes: 100, w: 10, h: 10, name: `${id}.png`, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}

const BANNER = (img: Record<string, string>, extra: Record<string, unknown> = {}) => ({ slides: [{ img, cap: "글", link: "", fit: "cover", zoom: 100, x: 50, y: 50, ...extra }], auto: 5, trans: "slide" });

describe("배너 — 보는 사람마다 읽을 수 있는 사진만 (X1-07 · D3 5-5)", () => {
  it("손님 · 승인 대기 · 세계 전용: 직접 올린 사진 둘만 · 앨범 글 번호가 안 감", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      const b = byKind(await widgetsOf(P), "banner")!;
      expect(b.view?.slides?.length).toBe(2);
      expect(b.cfg.slides).toBeUndefined();
      const text = JSON.stringify(b);
      expect(text).not.toContain("p-album-extra-1");
      expect(text).not.toContain("p-사진-private");
    }
  });
  it("멤버 2: 앨범 사진까지 셋 · 남의 비공개 사진은 번호째 빠짐 / 멤버 1(쓴 사람) · 주인: 넷", async () => {
    as("member2");
    let b = byKind(await widgetsOf(P), "banner")!;
    expect(b.view?.slides?.length).toBe(3);
    expect(JSON.stringify(b)).not.toContain("p-사진-private");
    as("member1");
    b = byKind(await widgetsOf(P), "banner")!;
    expect(b.view?.slides?.length).toBe(4);
    as("owner");
    b = byKind(await widgetsOf(P), "banner")!;
    expect(b.view?.slides?.length).toBe(4);
    expect(readBanner(b.cfg).slides.length).toBe(4);
  });
  it("위젯에 올린 배너 사진(꾸밈 그림)은 누구나 받고, D-day 사진은 디데이를 볼 수 있는 사람만", async () => {
    as("guest");
    expect((await door.file_url({ file: "f-w-banner-1" })).ok).toBe(true);
    expect(await door.file_url({ file: "f-w-dday-1" })).toEqual({ ok: false, error: "notfound" });
    as("member2");
    expect((await door.file_url({ file: "f-w-dday-1" })).ok).toBe(true);
    mutate((d) => void (d.home_public.guest_dday = true));
    as("guest");
    expect((await door.file_url({ file: "f-w-dday-1" })).ok).toBe(true);
  });
});

describe("미니갤러리 — 골라 넣기 / 앨범 게시판 통째로", () => {
  it("골라 넣기: 직접 올린 사진은 누구나 · 처음 모습 셋", async () => {
    as("guest");
    const g = byKind(await widgetsOf(N), "gallery")!;
    expect(g.view?.photos?.map((p) => p.cap)).toEqual(["밤 하늘", "가로등", "골목 끝"]);
    expect(g.cfg.mine).toBeDefined(); // 직접 올린 사진의 글은 공개 칸(앨범 글을 가리키는 칸만 빠짐)
  });
  it("앨범 통째로: 앨범 게시판을 못 보는 손님은 빈 모습 · 멤버는 읽을 수 있는 사진만 · 태그 · 장수 · 순서", async () => {
    as("owner");
    const g = byKind(await widgetsOf(N), "gallery")!;
    ok(await door.widget_cfg(g.id, { ...readGallery(g.cfg), src: "album", board: "b-album", num: 6, ord: "new", tag: "" }));
    as("guest");
    expect(byKind(await widgetsOf(N), "gallery")!.view?.photos).toEqual([]);
    as("member2");
    const photos = byKind(await widgetsOf(N), "gallery")!.view!.photos!;
    expect(photos.length).toBe(6);
    expect(JSON.stringify(photos)).not.toContain("p-사진-private");
    expect(JSON.stringify(photos)).not.toContain(CANARY + "9"); // 표식 낱말이 든 숨긴 글은 없음
    // 태그로 거르기
    as("owner");
    ok(await door.widget_cfg(g.id, { ...readGallery(g.cfg), src: "album", board: "b-album", num: 12, ord: "old", tag: "풍경" }));
    as("member2");
    const tagged = byKind(await widgetsOf(N), "gallery")!.view!.photos!;
    const d = getDb();
    expect(tagged.length).toBeGreaterThan(0);
    for (const p of tagged) expect(d.posts.find((x) => x.id === p.post?.id)?.tags).toContain("풍경");
    // 손님에게는 게시판 · 태그(가리키는 칸)가 안 가요
    as("guest");
    const gg = byKind(await widgetsOf(N), "gallery")!;
    expect(gg.cfg.board).toBeUndefined();
    expect(gg.cfg.tag).toBeUndefined();
  });
  it("못 보는 앨범 게시판 · 앨범 아닌 게시판은 고를 수 없어요", async () => {
    as("owner");
    const g = byKind(await widgetsOf(N), "gallery")!;
    expect(await door.widget_cfg(g.id, { ...readGallery(g.cfg), board: "b-diary" })).toMatchObject({ ok: false, error: "invalid", fields: ["board"] });
    expect(await door.widget_cfg(g.id, { ...readGallery(g.cfg), board: "b-없음" })).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("D-day — 손님 스위치 · 디데이 문", () => {
  it("스위치가 꺼져 있으면 손님에게 위젯도 디데이도 없음 · 켜면 넷 다 · 멤버는 늘", async () => {
    as("guest");
    expect(byKind(await widgetsOf(P), "dday")).toBeUndefined();
    expect(JSON.stringify(await widgetsOf(P))).not.toContain(CANARY);
    as("member2");
    expect(byKind(await widgetsOf(P), "dday")!.view!.ddays!.length).toBe(4);
    as("owner");
    ok(await door.guest_show_set({ dday: true }));
    as("guest");
    const dd = byKind(await widgetsOf(P), "dday")!;
    expect(dd.view!.ddays!.map((x) => x.id)).toEqual(["d-1", "d-2", "d-3", "d-4"]);
    expect(dd.cfg.show).toBeUndefined();
    expect(dd.cfg.photo).toBeUndefined();
  });
  it("손님에게 보이기 스위치는 주인 · 테마 맡은 공동 작성자만", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect(await door.guest_show_set({ dday: true })).toEqual({ ok: false, error: "forbidden" });
    }
    as("co");
    ok(await door.guest_show_set({ dday: true }));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect(await door.guest_show_set({ dday: false })).toEqual({ ok: false, error: "forbidden" });
    as("owner");
    expect(await door.guest_show_set({ dday: "yes" })).toMatchObject({ ok: false, error: "invalid" });
    expect(ok(await door.guest_show_set({ dday: false })).guest_dday).toBe(false);
  });
  it("디데이 만들기 · 고치기 · 지우기 — 주인 쪽만 · 값 검사 · 위젯 차례에 더하고 지우면 빠짐", async () => {
    as("member1");
    expect(await door.dday_create({ name: "x" })).toEqual({ ok: false, error: "forbidden" });
    as("owner");
    const P4 = byKind(await widgetsOf(P), "dday")!;
    ok(await door.widget_cfg(P4.id, { ...readDday(P4.cfg), show: ["d-2", "d-1"] }));
    const made = ok(await door.dday_create(undefined, P4.id));
    expect(made.name).toBe("새 디데이");
    expect(readDday(getDb().widgets.find((w) => w.id === P4.id)!.cfg).show).toEqual(["d-2", "d-1", made.id]);
    expect(await door.dday_update(made.id, { since: "2026-02-30" })).toMatchObject({ ok: false, fields: ["since"] });
    expect(await door.dday_update(made.id, { name: "   " })).toMatchObject({ ok: false, fields: ["name"] });
    expect(await door.dday_update(made.id, { line: "가".repeat(WIDGET_CFG_LIMITS.ddayLine + 1) })).toMatchObject({ ok: false, fields: ["line"] });
    expect(ok(await door.dday_update(made.id, { name: " 첫 공연 ", since: "2026-05-05" }))).toMatchObject({ name: "첫 공연", since: "2026-05-05" });
    as("member2");
    expect(await door.dday_update(made.id, { name: "가로채기" })).toEqual({ ok: false, error: "forbidden" });
    expect(await door.dday_delete(made.id)).toEqual({ ok: false, error: "forbidden" });
    as("owner");
    ok(await door.dday_delete(made.id));
    expect(getDb().ddays.some((d) => d.id === made.id)).toBe(false);
    expect(readDday(getDb().widgets.find((w) => w.id === P4.id)!.cfg).show).toEqual(["d-2", "d-1"]);
  });
  it("디데이는 끝(ddays)까지만", async () => {
    as("owner");
    mutate((d) => {
      while (d.ddays.length < WIDGET_CFG_LIMITS.ddays) d.ddays.push({ id: `d-x${d.ddays.length}`, name: "x", since: "2026-01-01", line: "", ord: d.ddays.length + 1 });
    });
    expect(await door.dday_create({ name: "하나 더" })).toMatchObject({ ok: false, error: "blocked", reason: "dday_full" });
  });
});

describe("위젯 안 설정 저장(widget_cfg) — 누가 · 무엇을", () => {
  it("주인 · 테마 맡은 공동 작성자만 · 맡기기를 끄면 막힘", async () => {
    as("owner");
    const b = byKind(await widgetsOf(P), "banner")!;
    const cfg = readBanner(b.cfg);
    for (const who of ["guest", "pending", "world", "member1", "member2"] as const) {
      as(who);
      expect(await door.widget_cfg(b.id, cfg)).toEqual({ ok: false, error: "forbidden" });
    }
    as("co");
    ok(await door.widget_cfg(b.id, cfg));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect(await door.widget_cfg(b.id, cfg)).toEqual({ ok: false, error: "forbidden" });
  });
  it("모르는 칸 · 주소로 스크립트 끼워 넣기 · 너무 많은 사진 · 범위 밖 숫자는 통째로 거절", async () => {
    as("owner");
    const b = byKind(await widgetsOf(P), "banner")!;
    const f = { file: "f-w-banner-1" };
    expect(await door.widget_cfg(b.id, { ...BANNER(f), extra: 1 })).toMatchObject({ ok: false, fields: ["cfg"] });
    expect(await door.widget_cfg(b.id, BANNER(f, { link: "javascript:alert(1)" }))).toMatchObject({ ok: false, fields: ["cfg"] });
    expect(await door.widget_cfg(b.id, BANNER(f, { link: "http://plain.example" }))).toMatchObject({ ok: false, fields: ["cfg"] });
    expect(await door.widget_cfg(b.id, BANNER(f, { zoom: 999 }))).toMatchObject({ ok: false, fields: ["cfg"] });
    expect(await door.widget_cfg(b.id, BANNER(f, { fit: "url(x)" }))).toMatchObject({ ok: false, fields: ["cfg"] });
    const many = { ...BANNER(f), slides: Array.from({ length: WIDGET_CFG_LIMITS.slides + 1 }, () => BANNER(f).slides[0]) };
    expect(await door.widget_cfg(b.id, many)).toMatchObject({ ok: false, fields: ["cfg"] });
    // https · 홈 안의 주소는 됨
    ok(await door.widget_cfg(b.id, BANNER(f, { link: "https://example.com/a" })));
    ok(await door.widget_cfg(b.id, BANNER(f, { link: "/b/b-diary" })));
  });
  it("그림 붙이기: 내 임시 그림은 위젯 그림으로 · 남의 임시 그림 · 글 사진 · 게시판 꾸밈 · 못 읽는 앨범 글은 거절", async () => {
    tempFile("f-t-owner", PEOPLE.owner);
    tempFile("f-t-member", PEOPLE.member1);
    as("owner");
    const b = byKind(await widgetsOf(P), "banner")!;
    ok(await door.widget_cfg(b.id, BANNER({ file: "f-t-owner" })));
    const f = getDb().files.find((x) => x.id === "f-t-owner")!;
    expect(f.state).toBe("decor");
    expect(f.widget_id).toBe(b.id);
    expect(await door.widget_cfg(b.id, BANNER({ file: "f-t-member" }))).toMatchObject({ ok: false, fields: ["image"] });
    const postPhoto = getDb().files.find((x) => x.state === "post")!;
    expect(await door.widget_cfg(b.id, BANNER({ file: postPhoto.id }))).toMatchObject({ ok: false, fields: ["image"] });
    expect(await door.widget_cfg(b.id, BANNER({ file: "f-decor-1" }))).toMatchObject({ ok: false, fields: ["image"] });
    // 디데이 사진(비공개 통)을 배너(공개 통)로 끌어오기 거절
    expect(await door.widget_cfg(b.id, BANNER({ file: "f-w-dday-1" }))).toMatchObject({ ok: false, fields: ["image"] });
    // 공동 작성자는 멤버 1의 비공개 앨범 글을 못 읽어요
    as("co");
    expect(await door.widget_cfg(b.id, BANNER({ album_post: "p-사진-private" }))).toMatchObject({ ok: false, fields: ["image"] });
    ok(await door.widget_cfg(b.id, BANNER({ album_post: "p-album-extra-1" })));
  });
  it("D-day 사진은 디데이 사진(비공개 통)으로 붙어요", async () => {
    tempFile("f-t-dd", PEOPLE.owner);
    as("owner");
    const dd = byKind(await widgetsOf(P), "dday")!;
    const cfg = readDday(dd.cfg);
    ok(await door.widget_cfg(dd.id, { ...cfg, photo: { ...cfg.photo, "d-3": { on: true, img: { file: "f-t-dd" }, fit: "cover", zoom: 120, x: 50, y: 50, rule: false } } }));
    expect(getDb().files.find((x) => x.id === "f-t-dd")).toMatchObject({ state: "dday", widget_id: dd.id });
    as("guest");
    expect(await door.file_url({ file: "f-t-dd" })).toEqual({ ok: false, error: "notfound" });
    // 배너 그림(꾸밈)을 디데이 사진 칸에 끼우면 거절
    as("owner");
    expect(await door.widget_cfg(dd.id, { ...cfg, photo: { "d-1": { on: true, img: { file: "f-w-banner-1" }, fit: "cover", zoom: 100, x: 50, y: 50, rule: true } } })).toMatchObject({ ok: false, fields: ["image"] });
  });
  it("복제한 위젯은 원래 위젯의 그림을 그대로 써요", async () => {
    as("owner");
    const b = byKind(await widgetsOf(P), "banner")!;
    const copy = ok(await door.widget_copy(b.id, N));
    ok(await door.widget_cfg(copy.id, readBanner(copy.cfg)));
  });
});

describe("내용 읽기 · 검사(lib/widgets/content)", () => {
  it("읽기는 너그럽게 · 검사는 엄하게", () => {
    expect(readBanner({ slides: [{ img: { file: "a" }, zoom: 9999, fit: "x" }, { nope: 1 }], auto: 7 })).toEqual({ slides: [{ img: { file: "a" }, cap: "", link: "", fit: "cover", zoom: 300, x: 50, y: 50 }], auto: 5, trans: "slide" });
    expect(checkBanner({ slides: [], auto: 7, trans: "slide" })).toBeNull();
    expect(readGallery({ src: "x", num: 99, tx: { cap1: "가", evil: "x" } })).toMatchObject({ src: "album", num: 12, tx: { cap1: "가" } });
    expect(checkGallery({ ...readGallery({}), tx: { evil: "x" } })).toBeNull();
    expect(checkGallery({ ...readGallery({}), tag: "두 낱말" })).toBeNull();
    expect(checkGallery({ ...readGallery({}), tag: "#풍경" })?.tag).toBe("풍경");
    expect(readDday({ show: ["a", "a", 3], from1: false })).toMatchObject({ show: ["a"], from1: false });
    expect(checkDday({ ...readDday({}), show: ["a", "a"] })).toBeNull();
    expect(cleanLink("javascript:alert(1)")).toBeNull();
    expect(cleanLink("//evil.example")).toBeNull();
    expect(cleanLink("/b/b-diary")).toBe("/b/b-diary");
    expect(cleanLink("")).toBe("");
  });
  it("글 칸의 조종 글자 · 방향 바꾸는 글자는 빈칸으로 · 앞뒤 빈칸은 쓰는 동안 그대로", () => {
    const c = checkBanner({ slides: [{ img: { file: "a" }, cap: "가‮나 ", link: "", fit: "cover", zoom: 100, x: 50, y: 50 }], auto: 0, trans: "fade" });
    expect(c?.slides[0]?.cap).toBe("가 나 ");
  });
});

describe("D-day 셈(lib/widgets/ddayMath)", () => {
  it("1일부터 · 0일부터 · 아직 오지 않은 날 · 다음 기념일", () => {
    expect(countDday("2026-01-01", { from1: true, ann: "both" }, "2026-01-01")).toMatchObject({ future: false, num: 1, next: { name: "100일", left: 99 } });
    expect(countDday("2026-01-01", { from1: false, ann: "both" }, "2026-01-01")).toMatchObject({ num: 0 });
    expect(countDday("2027-01-01", { from1: true, ann: "both" }, "2026-12-05")).toMatchObject({ future: true, num: 27, next: null });
    // 주년만: 2025-03-01 시작 · 2026-12-05 → 2주년(2027-03-01)
    expect(countDday("2025-03-01", { from1: true, ann: "year" }, "2026-12-05").next?.name).toBe("2주년");
    // 100일마다
    expect(countDday("2026-01-01", { from1: true, ann: "hund" }, "2026-04-15").next).toEqual({ name: "200일", left: 95 });
    expect(countDday("2026-02-30", { from1: true, ann: "both" }, "2026-12-05").ok).toBe(false);
    expect(dayNum("2024-02-29")).not.toBeNull();
    expect(dayNum("2025-02-29")).toBeNull();
  });
});

describe("가짜 자료 모양 19 → 20", () => {
  it("처음 모습의 위젯에 예시 내용 · 디데이 셋 · 위젯 사진을 더하고, 직접 고친 위젯은 그대로", () => {
    const seed = buildSeed();
    const old = {
      ...seed,
      v: 19,
      ddays: seed.ddays.filter((d) => d.id === "d-1"),
      files: seed.files.filter((f) => !f.widget_id),
      widgets: seed.widgets.map((w) => (w.kind === "banner" && w.theme_id === P ? { ...w, cfg: { slides: [], auto: 3, trans: "fade" } } : { ...w, cfg: {} })),
    };
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.ddays.map((x) => x.id)).toEqual(["d-1", "d-2", "d-3", "d-4"]);
    const banner = d.widgets.find((w) => w.kind === "banner" && w.theme_id === P)!;
    expect(banner.cfg).toEqual({ slides: [], auto: 3, trans: "fade" }); // 고친 것은 그대로
    expect(d.files.some((f) => f.id === "f-w-banner-1")).toBe(false); // 안 쓰는 예시 사진은 안 더함
    expect(d.files.some((f) => f.id === "f-w-gallery-1")).toBe(true);
    expect(d.files.some((f) => f.id === "f-w-dday-1")).toBe(true);
  });
});
