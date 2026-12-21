import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { publicCfg } from "@/lib/data/fake/widgets";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { DECO_RANGE, LINK_BANNER_LIMITS, NOTICE_LIMITS } from "@/lib/config/limits";
import type { FileRow, Result, WidgetItem } from "@/lib/data/types";
import { checkCfg } from "@/lib/widgets/content";
import { isBand, isFrameless, widthRange } from "@/lib/widgets/kinds";
import {
  attrText,
  bannerCode,
  checkBannerInput,
  checkLinks,
  checkMyBanner,
  checkNotice,
  cleanBannerUrl,
  flowSeconds,
  NOTICE_0,
  noticeLook,
  noticeSeconds,
  readLinks,
  readMyBanner,
  readNotice,
} from "@/lib/widgets/f18bCfg";

/**
 * F18 ② — 흐르는 공지 · 배너창.
 * 누가 무엇을(D3 4장 · 6장 · 8-3 · D4 5-4 · D7 G6):
 * - 공지 · 배너 목록 · 내 배너는 홈을 보는 **누구나** 읽어요(가리키는 번호가 없어서 X1-07로 뺄 것이 없음).
 * - 배너를 걸고 고치고 빼기 · 내 배너 고치기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(banner.manage). 맡기기를 끄면 막혀요.
 * - 배너 그림은 직접 올린 그림만(손님도 읽는 곳이라 앨범 글 사진 · 남의 그림은 거절).
 * - 배너 주소는 https만 · 공지 링크는 https 또는 홈 안 주소만(javascript: · data: 거절).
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
const S = THEMES.spring;
const widgetsOf = async (theme: string) => ok(await door.list_widgets(theme)).widgets;
const linksOf = async () => (await widgetsOf(S)).find((w) => w.kind === "links") as WidgetItem;

function tempFile(id: string, owner: string): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type: "image/png", bytes: 100, w: 200, h: 40, name: `${id}.png`, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}
const B = (over: Record<string, unknown> = {}) => ({ img: null, name: "친구 홈", url: "https://friend.example/", bc: "#3d5a99", ...over });

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("위젯 안 설정 모양(D5 15장 D) — 읽기는 너그럽게 · 검사는 엄하게", () => {
  it("흐르는 공지: 모르는 칸 · 범위 밖 · 위험한 링크 · 너무 많은 공지는 통째로 거절", () => {
    const good = { ...NOTICE_0, msgs: [{ t: "안녕", link: "/b/b-diary" }, { t: "밖", link: "https://a.example/" }] };
    expect(checkNotice(good)).toEqual(good);
    expect(checkCfg("notice", good)).toEqual(good);
    expect(checkNotice({ ...good, css: "x" })).toBeNull();
    expect(checkNotice({ ...good, msgs: [{ t: "x", link: "javascript:alert(1)" }] })).toBeNull();
    expect(checkNotice({ ...good, msgs: [{ t: "x", link: "data:text/html,1" }] })).toBeNull();
    expect(checkNotice({ ...good, msgs: [{ t: "x", link: "", html: "<b>" }] })).toBeNull();
    expect(checkNotice({ ...good, msgs: [{ t: "가".repeat(NOTICE_LIMITS.text + 1), link: "" }] })).toBeNull();
    expect(checkNotice({ ...good, msgs: Array.from({ length: NOTICE_LIMITS.msgs + 1 }, () => ({ t: "a", link: "" })) })).toBeNull();
    expect(checkNotice({ ...good, rot: DECO_RANGE.notice.rotateDeg.max + 1 })).toBeNull();
    expect(checkNotice({ ...good, fs: 9 })).toBeNull();
    expect(checkNotice({ ...good, speed: 0 })).toBeNull();
    expect(checkNotice({ ...good, color_v: "red" })).toBeNull();
    expect(checkNotice({ ...good, font: "comic" })).toBeNull();
    // 읽을 때는 버리고 맞춰요
    const r = readNotice({ msgs: [{ t: "a", link: "javascript:1" }, 5, { t: "b" }], speed: 999, rot: 99, sep: "?", dir: "up" });
    expect(r.msgs).toEqual([{ t: "a", link: "" }, { t: "b", link: "" }]);
    expect(r.speed).toBe(DECO_RANGE.notice.speed.max);
    expect(r.rot).toBe(DECO_RANGE.notice.rotateDeg.max);
    expect(r.sep).toBe("✦");
    expect(r.dir).toBe("left");
  });
  it("모양마다 처음 글자 크기 · 글꼴 · 기울기(시안 ly2) · 고치면 고친 값 · 한 바퀴 시간은 4초보다 짧지 않음", () => {
    expect(noticeLook(NOTICE_0, "text")).toEqual({ fs: 34, font: "serif", rot: 0 });
    expect(noticeLook(NOTICE_0, "tape")).toEqual({ fs: 15, font: "hand", rot: 0 });
    expect(noticeLook({ ...NOTICE_0, fs: 20, font: "dot", rot: 0 }, "text")).toEqual({ fs: 20, font: "dot", rot: 0 });
    expect(noticeSeconds({ ...NOTICE_0, msgs: [] }, 15)).toBe(4);
    const long = { ...NOTICE_0, msgs: [{ t: "가".repeat(40), link: "" }] };
    expect(noticeSeconds(long, 30)).toBeGreaterThan(noticeSeconds(long, 15));
    expect(noticeSeconds({ ...long, speed: 120 }, 15)).toBeLessThan(noticeSeconds(long, 15));
  });
  it("배너창: 누르면 새 창 / 이 창 · 흐르는 속도 범위 · 한 바퀴는 8초보다 짧지 않음", () => {
    expect(checkLinks({ target: "same", speed: 40 })).toEqual({ target: "same", speed: 40 });
    expect(checkCfg("links", { target: "new", speed: 10 })).toEqual({ target: "new", speed: 10 });
    expect(checkLinks({ target: "popup", speed: 40 })).toBeNull();
    expect(checkLinks({ target: "new", speed: 999 })).toBeNull();
    expect(checkLinks({ target: "new", speed: 40, banners: [] })).toBeNull();
    expect(readLinks({ target: "x", speed: -1 })).toEqual({ target: "new", speed: DECO_RANGE.links.speed.min });
    expect(flowSeconds(0, 40)).toBe(8);
    expect(flowSeconds(6, 40)).toBe(Math.round((6 * 190) / 40));
  });
  it("배너 한 줄: 주소는 https만 · 그림은 { file }만 · 이름 길이", () => {
    expect(cleanBannerUrl("")).toBe("");
    expect(cleanBannerUrl("https://a.example/x")).toBe("https://a.example/x");
    expect(cleanBannerUrl("http://a.example")).toBeNull();
    expect(cleanBannerUrl("/b/b-diary")).toBeNull();
    expect(cleanBannerUrl("javascript:alert(1)")).toBeNull();
    expect(cleanBannerUrl("https://" + "a".repeat(LINK_BANNER_LIMITS.url))).toBeNull();
    expect(checkBannerInput(B())).toEqual(B());
    expect(checkBannerInput(B({ img: { file: "f-1" } }))?.img).toEqual({ file: "f-1" });
    expect(checkBannerInput(B({ img: { album_post: "p-1", file: "f-1" } }))).toBeNull();
    expect(checkBannerInput(B({ img: "https://evil.example/a.png" }))).toBeNull();
    expect(checkBannerInput(B({ name: "a".repeat(LINK_BANNER_LIMITS.name + 1) }))).toBeNull();
    expect(checkBannerInput(B({ bc: "blue" }))).toBeNull();
    expect(checkBannerInput(B({ ord: 1 }))).toBeNull();
  });
  it("내 배너: 크기 둘 · 그림은 { file }만 · 복사되는 코드는 이름 · 주소를 글자로만(남의 홈에서 실행되지 않게)", () => {
    const m = { show: true, img: null, size: "small", name: "우리 홈", copy: "복사" };
    expect(checkMyBanner(m)).toEqual(m);
    expect(checkMyBanner({ ...m, size: "huge" })).toBeNull();
    expect(checkMyBanner({ ...m, img: { album_post: "p-1", file: "f-1" } })).toBeNull();
    expect(checkMyBanner({ ...m, onclick: "x" })).toBeNull();
    expect(checkMyBanner({ ...m, copy: "a".repeat(LINK_BANNER_LIMITS.copy + 1) })).toBeNull();
    expect(readMyBanner(undefined)).toEqual({ show: true, img: null, size: "wide", name: "", copy: "" });
    expect(attrText(`"><script>`)).toBe("&quot;&gt;&lt;script&gt;");
    const code = bannerCode("https://home.example/", "https://cdn.example/b.png", "wide", `우리"홈<img onerror=1>`);
    expect(code).toBe(`<a href="https://home.example/" target="_blank" rel="noopener"><img src="https://cdn.example/b.png" width="200" height="40" alt="우리&quot;홈&lt;img onerror=1&gt;"></a>`);
    expect(bannerCode("https://home.example/", null, "small", "<b>홈</b>")).toBe(`<a href="https://home.example/" target="_blank" rel="noopener">&lt;b&gt;홈&lt;/b&gt;</a>`);
  });
  it("창 없는 모양 · 띠 · 폭 범위(160 ~ 900)", () => {
    for (const l of ["text", "tick", "tape", "bar"]) expect(isFrameless("notice", l)).toBe(true);
    expect(isFrameless("notice", "win")).toBe(false);
    expect(isFrameless("links", "list")).toBe(false);
    expect(isBand("notice", "bar")).toBe(true);
    expect(isBand("notice", "tape")).toBe(false);
    expect(widthRange("notice")).toEqual({ min: DECO_RANGE.notice.width.min, max: DECO_RANGE.notice.width.max });
  });
});

describe("누구나 읽어요 — 공지 · 배너 목록 · 내 배너(D3 8-3)", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 주인이 같은 공지 · 같은 배너를 받아요", async () => {
    as("owner");
    const base = await widgetsOf(S);
    const nBase = base.find((w) => w.kind === "notice" && w.layout === "bar")!;
    const lBase = base.find((w) => w.kind === "links")!;
    expect(readNotice(nBase.cfg).msgs.length).toBeGreaterThan(0);
    expect(lBase.view?.links?.length).toBeGreaterThan(0);
    for (const who of ["guest", "pending", "world", "member1", "co"] as const) {
      as(who);
      const ws = await widgetsOf(S);
      const n = ws.find((w) => w.id === nBase.id)!;
      const l = ws.find((w) => w.id === lBase.id)!;
      expect(readNotice(n.cfg)).toEqual(readNotice(nBase.cfg));
      expect(l.view?.links).toEqual(lBase.view?.links);
      expect(l.view?.my_banner).toEqual(lBase.view?.my_banner);
    }
  });
  it("배너 · 내 배너 그림은 꾸밈 그림이라 손님도 주소를 받아요", async () => {
    const l = await linksOf();
    const pic = l.view!.links!.find((b) => b.img)!;
    expect(ok(await door.file_url(pic.img)).url).toBeTruthy();
    const my = readMyBanner(l.view!.my_banner);
    expect(my.img).not.toBeNull();
    expect(ok(await door.file_url(my.img)).url).toBeTruthy();
  });
  it("공지 · 배너창 설정에는 가리키는 번호가 없어 손님 쪽에서도 그대로(publicCfg)", () => {
    const c = { ...NOTICE_0, msgs: [{ t: "a", link: "/b/b-diary" }] };
    expect(publicCfg("notice", c)).toEqual(c);
    expect(publicCfg("links", { target: "same", speed: 40 })).toEqual({ target: "same", speed: 40 });
  });
});

describe("배너 걸기 · 고치기 · 빼기 — 주인 · 맡은 공동 작성자만", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버는 모든 문이 막혀요 · 맡기기를 끈 공동 작성자도", async () => {
    as("owner");
    const id = (await linksOf()).view!.links![0]!.id;
    const tries = [
      () => door.link_banner_create(B()),
      () => door.link_banner_update(id, B()),
      () => door.link_banner_move(id, "down"),
      () => door.link_banner_delete(id),
      () => door.my_banner_set({ show: false, img: null, size: "wide", name: "", copy: "" }),
    ];
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      for (const t of tries) expect((await t()).ok).toBe(false);
    }
    as("co");
    ok(await door.link_banner_create(B()));
    mutate((d) => void (d.home_private.delegates.theme = false));
    for (const t of tries) expect((await t()).ok).toBe(false);
  });
  it("걸기 → 맨 뒤 · ↑ ↓ 순서 · 고치기 · 빼기", async () => {
    as("owner");
    const before = (await linksOf()).view!.links!;
    const made = ok(await door.link_banner_create(B({ name: "새 친구" })));
    let list = (await linksOf()).view!.links!;
    expect(list.map((b) => b.id)).toEqual([...before.map((b) => b.id), made.id]);
    ok(await door.link_banner_move(made.id, "up"));
    list = (await linksOf()).view!.links!;
    expect(list[list.length - 2]!.id).toBe(made.id);
    ok(await door.link_banner_move(list[0]!.id, "up")); // 맨 위에서 위로는 그대로
    expect((await linksOf()).view!.links!.map((b) => b.id)).toEqual(list.map((b) => b.id));
    expect((await door.link_banner_move(made.id, "left")).ok).toBe(false);
    ok(await door.link_banner_update(made.id, B({ name: "고친 이름", url: "https://new.example/" })));
    expect((await linksOf()).view!.links!.find((b) => b.id === made.id)).toMatchObject({ name: "고친 이름", url: "https://new.example/" });
    expect((await door.link_banner_update(made.id, B({ url: "javascript:alert(1)" }))).ok).toBe(false);
    expect((await door.link_banner_update("없는-배너", B())).ok).toBe(false);
    ok(await door.link_banner_delete(made.id));
    expect((await linksOf()).view!.links!.some((b) => b.id === made.id)).toBe(false);
  });
  it(`배너는 ${LINK_BANNER_LIMITS.banners}개까지 — 꽉 차면 "보이되 막힘"`, async () => {
    as("owner");
    mutate((d) => {
      const now = new Date().toISOString();
      d.link_banners = Array.from({ length: LINK_BANNER_LIMITS.banners }, (_, i) => ({ id: `lb-x${i}`, img: null, name: `b${i}`, url: "", bc: "#888888", ord: i + 1, created_at: now }));
    });
    const r = await door.link_banner_create(B());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r).toMatchObject({ error: "blocked", reason: "banner_full" });
  });
  it("그림: 내가 올린 임시 그림만 붙어 꾸밈 그림이 되고 · 바꾸거나 빼면 옛 그림 파일은 지워요 · 남의 그림 · 글 사진은 거절", async () => {
    as("owner");
    tempFile("f-up-1", PEOPLE.owner);
    const made = ok(await door.link_banner_create(B({ img: { file: "f-up-1" } })));
    let f = getDb().files.find((x) => x.id === "f-up-1")!;
    expect(f.state).toBe("decor");
    expect(f.link_banner_id).toBe(made.id);
    // 그대로 다시 저장해도 됨
    ok(await door.link_banner_update(made.id, B({ img: { file: "f-up-1" } })));
    // 다른 그림으로 바꾸면 옛 그림은 사라져요
    tempFile("f-up-2", PEOPLE.owner);
    ok(await door.link_banner_update(made.id, B({ img: { file: "f-up-2" } })));
    expect(getDb().files.some((x) => x.id === "f-up-1")).toBe(false);
    f = getDb().files.find((x) => x.id === "f-up-2")!;
    expect(f.link_banner_id).toBe(made.id);
    // 남이 올린 임시 그림 · 다른 배너의 그림 · 글에 붙은 사진은 거절
    tempFile("f-other", PEOPLE.member1);
    expect((await door.link_banner_update(made.id, B({ img: { file: "f-other" } }))).ok).toBe(false);
    const other = (await linksOf()).view!.links!.find((b) => b.img && b.id !== made.id)!;
    expect((await door.link_banner_update(made.id, B({ img: other.img }))).ok).toBe(false);
    const postPhoto = getDb().files.find((x) => x.post_id)!;
    expect((await door.link_banner_update(made.id, B({ img: { file: postPhoto.id } }))).ok).toBe(false);
    // 빼면 그림 파일도 같이
    ok(await door.link_banner_delete(made.id));
    expect(getDb().files.some((x) => x.id === "f-up-2")).toBe(false);
  });
  it("내 배너: 보이기 · 크기 · 이름 · 복사 단추 글자 · 그림 바꾸기(옛 그림은 지움)", async () => {
    as("owner");
    const was = readMyBanner((await linksOf()).view!.my_banner);
    const oldFile = was.img && "file" in was.img ? was.img.file : "";
    tempFile("f-my-2", PEOPLE.owner);
    const next = { show: false, img: { file: "f-my-2" }, size: "small" as const, name: "우리 홈", copy: "가져가기" };
    expect(ok(await door.my_banner_set(next))).toEqual(next);
    expect(readMyBanner((await linksOf()).view!.my_banner)).toEqual(next);
    expect(getDb().files.some((x) => x.id === oldFile)).toBe(false);
    expect(getDb().files.find((x) => x.id === "f-my-2")).toMatchObject({ state: "decor", link_banner_id: "my" });
    expect((await door.my_banner_set({ ...next, img: { file: "f-nope" } })).ok).toBe(false);
    expect((await door.my_banner_set({ ...next, size: "big" })).ok).toBe(false);
  });
});

describe("흐르는 공지 위젯", () => {
  it("레이아웃을 바꾸면 글자 크기 · 글꼴 · 기울기는 그 모양의 처음 값으로(공지 · 색은 그대로)", async () => {
    as("owner");
    const n = (await widgetsOf(S)).find((w) => w.kind === "notice" && w.layout === "tape")!;
    const c = { ...readNotice(n.cfg), fs: 40, font: "dot" as const, rot: -10, color: "custom" as const, color_v: "#123456" };
    ok(await door.widget_cfg(n.id, c));
    ok(await door.widget_update(n.id, { layout: "text" }));
    const after = readNotice((await widgetsOf(S)).find((w) => w.id === n.id)!.cfg);
    expect(after).toMatchObject({ fs: null, font: null, rot: null, color: "custom", color_v: "#123456" });
    expect(after.msgs).toEqual(c.msgs);
  });
  it("공지 저장: 주인 · 맡은 공동 작성자만 · 위험한 링크는 거절", async () => {
    as("owner");
    const n = (await widgetsOf(S)).find((w) => w.kind === "notice")!;
    const c = { ...readNotice(n.cfg), msgs: [{ t: "새 공지", link: "/b/b-diary" }] };
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect((await door.widget_cfg(n.id, c)).ok).toBe(false);
    }
    as("co");
    ok(await door.widget_cfg(n.id, c));
    expect((await door.widget_cfg(n.id, { ...c, msgs: [{ t: "x", link: "javascript:alert(1)" }] })).ok).toBe(false);
  });
  it('"모든 위젯을 이 색으로"는 창 없는 공지(글씨만 · 전광판 · 테이프 · 띠)를 건드리지 않고 창 공지는 바꿔요', async () => {
    as("owner");
    const C5 = { line: "#111111", bar: "#ffffff", bg: "#fafafa", tx: "#222222", ac: "#c4553f" };
    const tape = (await widgetsOf(S)).find((w) => w.kind === "notice" && w.layout === "tape")!;
    const bar = (await widgetsOf(S)).find((w) => w.kind === "notice" && w.layout === "bar")!;
    ok(await door.widget_update(bar.id, { layout: "win" }));
    ok(await door.widget_colors_all(S, C5));
    const ws = await widgetsOf(S);
    expect(ws.find((w) => w.id === tape.id)!.color_mode).toBe(tape.color_mode);
    expect(ws.find((w) => w.id === bar.id)!.color_mode).toBe("custom");
  });
});

describe("가짜 자료 모양 22 → 23(직접 쓴 공지 · 배너 그대로)", () => {
  it("배너 목록 · 내 배너 · 봄 나들이의 띠 · 테이프 공지를 더하고 비어 있는 공지에만 예시 문구", () => {
    const seed = buildSeed();
    const widgets = seed.widgets.filter((w) => !(w.kind === "notice" && w.theme_id === S)).map((w) => (w.kind === "notice" ? { ...w, cfg: {} } : w));
    const { link_banners: _lb, ...rest } = seed;
    void _lb;
    const { my_banner: _mb, ...hp } = seed.home_public;
    void _mb;
    const old = { ...rest, v: 22, widgets, home_public: hp, files: seed.files.filter((f) => f.link_banner_id === undefined) };
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.link_banners.length).toBe(seed.link_banners.length);
    expect(d.home_public.my_banner).toEqual(seed.home_public.my_banner);
    expect(d.widgets.filter((w) => w.kind === "notice" && w.theme_id === S).map((w) => w.layout).sort()).toEqual(["bar", "tape"]);
    expect(d.widgets.filter((w) => w.kind === "notice").every((w) => readNotice(w.cfg).msgs.length > 0)).toBe(true);
    const bannerFiles = d.files.filter((f) => f.link_banner_id);
    expect(bannerFiles.length).toBe(seed.files.filter((f) => f.link_banner_id).length);

    // 직접 쓴 공지 · 걸어 둔 배너 · 내 배너는 그대로
    _resetAllForTests();
    const mine = { ...NOTICE_0, msgs: [{ t: "내 공지", link: "" }] };
    const kept = seed.widgets.map((w) => (w.kind === "notice" ? { ...w, cfg: mine } : w));
    const myB = { show: false, img: null, size: "small", name: "내 홈", copy: "" };
    const now = new Date().toISOString();
    const ownBanners = [{ id: "lb-mine", img: null, name: "직접 건 배너", url: "https://a.example", bc: "#111111", ord: 1, created_at: now }];
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify({ ...seed, v: 22, widgets: kept, link_banners: ownBanners, home_public: { ...seed.home_public, my_banner: myB }, files: seed.files.filter((f) => f.link_banner_id === undefined) }));
    const d2 = getDb();
    expect(d2.link_banners).toEqual(ownBanners);
    expect(d2.home_public.my_banner).toEqual(myB);
    expect(d2.widgets.filter((w) => w.kind === "notice").every((w) => readNotice(w.cfg).msgs[0]?.t === "내 공지")).toBe(true);
    expect(d2.files.some((f) => f.link_banner_id)).toBe(false);
  });
});
