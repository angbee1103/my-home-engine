import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import { copyName } from "@/lib/data/fake/themeManage";
import { THEME_BGM, THEME_NAME_MAX, THEMES_MAX, TODO_WIDGET } from "@/lib/config/limits";
import type { FileRow, Result, WidgetItem } from "@/lib/data/types";
import { checkCfg } from "@/lib/widgets/content";
import { BGM_0, checkBgm, checkThemeW, checkTodoW, LOOK_0, readBgm, readThemeW, readTodoW, themeText } from "@/lib/widgets/f18Cfg";
import { publicCfg } from "@/lib/data/fake/widgets";
import { todoRows } from "@/features/widgets/todo/TodoBody";

/**
 * F18 ① — 브금 플레이어 · 투두/위시 · 테마 위젯 · 테마 만들기 / 지우기 · 테마의 플레이리스트 칸.
 * 누가 무엇을(D3 6장 · D4 5-4 · D7 G6 · 9장 6번 · X1-07 · R4-54):
 * - 투두 위젯의 항목 · 남은 수 · 게시판 이름은 그 게시판을 볼 수 있는 사람에게만(못 보면 null). 넣기 · 체크는 그 게시판에 쓸 수 있는 사람만.
 * - 위젯 안 설정 · 테마 고치기 · 만들기 · 지우기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자.
 * - 곡 그림은 직접 올린 그림만(테마는 손님도 읽어요) · 판 사진이 앨범 글이면 못 읽는 사람에게 번호가 안 감.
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
const widgetsOf = async (theme: string) => ok(await door.list_widgets(theme)).widgets;
const byKind = (ws: WidgetItem[], kind: string) => ws.find((w) => w.kind === kind);
const VID = "abcdefghijk";

function tempFile(id: string, owner: string, type = "image/png"): void {
  mutate((d) => {
    const f: FileRow = { id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 100, w: 10, h: 10, name: `${id}.png`, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() };
    d.files.push(f);
  });
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("위젯 안 설정 모양(D5 15장 D)", () => {
  it("브금: 읽기는 너그럽게 · 검사는 엄하게(모르는 칸 · 범위 밖 · 틀린 그림 거절)", () => {
    expect(readBgm({ disc: "zzz", rpm: 999 })).toEqual({ ...BGM_0, rpm: 90 });
    expect(checkBgm({ disc: "mine", disc_img: { file: "f-1" }, rpm: 45, tx: { plName: "겨울" } })).toEqual({ disc: "mine", disc_img: { file: "f-1" }, disc_look: LOOK_0, rpm: 45, tx: { plName: "겨울" } });
    // 판 사진 보이는 모양(F18 ① 6장): 범위 안만 · 모르는 칸 거절 · 읽을 때는 범위로 맞춤
    const look = { fit: "contain", zoom: 180, x: 20, y: 80 } as const;
    expect(checkBgm({ disc: "mine", disc_img: { file: "f-1" }, disc_look: look, rpm: 45, tx: {} })?.disc_look).toEqual(look);
    expect(checkBgm({ disc: "mine", disc_img: null, disc_look: { ...look, zoom: 50 }, rpm: 45, tx: {} })).toBeNull();
    expect(checkBgm({ disc: "mine", disc_img: null, disc_look: { ...look, css: "x" }, rpm: 45, tx: {} })).toBeNull();
    expect(readBgm({ disc_look: { fit: "zzz", zoom: 9999, x: -5, y: 50 } }).disc_look).toEqual({ fit: "cover", zoom: 300, x: 0, y: 50 });
    expect(checkBgm({ disc: "track", disc_img: null, rpm: 4, tx: {} })).toBeNull();
    expect(checkBgm({ disc: "track", disc_img: null, rpm: 33, tx: {}, css: "x" })).toBeNull();
    expect(checkBgm({ disc: "track", disc_img: "javascript:1", rpm: 33, tx: {} })).toBeNull();
    expect(checkBgm({ disc: "track", disc_img: null, rpm: 33, tx: { plName: "a".repeat(41) } })).toBeNull();
  });
  it("투두: 게시판 하나 / 테마: 글자 세 곳 — 처음 값 대표 · 지금 · 모든 테마 같이 씀", () => {
    expect(readTodoW({})).toEqual({ board: null });
    expect(checkTodoW({ board: "b-todo" })).toEqual({ board: "b-todo" });
    expect(checkTodoW({ board: "<script>" })).toBeNull();
    expect(checkTodoW({ board: "b-todo", tag: "x" })).toBeNull();
    expect(themeText(readThemeW({}), "main")).toBe("대표");
    expect(themeText(readThemeW({ tx: { now: "  " } }), "now")).toBe("지금");
    expect(checkThemeW({ tx: { shared: "같이 써요" } })).toEqual({ tx: { shared: "같이 써요" }, pics: {} });
    expect(checkThemeW({ tx: { other: "x" } })).toBeNull();
    expect(checkCfg("theme", { tx: {} })).toEqual({ tx: {}, pics: {} });
    // 테마마다 사진(F18 ① 6장): 테마 번호 · 그림 · 보이는 모양만
    const pic = { img: { file: "f-1" }, fit: "cover", zoom: 120, x: 40, y: 60 };
    expect(checkThemeW({ tx: {}, pics: { [P]: pic } })?.pics[P]).toEqual(pic);
    expect(checkThemeW({ tx: {}, pics: { "../x": pic } })).toBeNull();
    expect(checkThemeW({ tx: {}, pics: { [P]: { ...pic, img: "javascript:1" } } })).toBeNull();
    expect(checkThemeW({ tx: {}, pics: { [P]: { ...pic, zoom: 999 } } })).toBeNull();
    expect(checkThemeW({ tx: {}, pics: { [P]: { ...pic, url: "x" } } })).toBeNull();
    expect(readThemeW({ pics: { [P]: { img: "x" }, "<b>": pic } }).pics).toEqual({});
    // 앨범 글 번호가 섞일 수 있어 손님 쪽에는 통째로 빼요
    expect(publicCfg("theme", { tx: {}, pics: { [P]: pic } })).toEqual({ tx: {} });
  });
});

describe("투두 위젯 보이는 줄 — 폭에 비례(F18 ① 6장)", () => {
  it("처음 폭 260px = 4줄 · 두 배면 8줄 · 2 ~ 14줄 · 잴 수 없으면 4줄", () => {
    expect(todoRows(0)).toBe(TODO_WIDGET.rows);
    expect(todoRows(260)).toBe(4);
    expect(todoRows(520)).toBe(8);
    // 목록 밖(제목 · 넣는 칸)이 2줄 높이면 두 배 폭에서 목록은 10줄(전체 높이가 두 배)
    expect(todoRows(520, 2)).toBe(10);
    // 경계에서는 지금 줄 수를 지켜요
    expect(todoRows(260 * 1.12, 0, 4)).toBe(4);
    expect(todoRows(100)).toBe(TODO_WIDGET.rowsMin);
    expect(todoRows(5000)).toBe(TODO_WIDGET.rowsMax);
  });
});

describe("투두 / 위시 위젯 — 그 게시판을 볼 수 있는 사람에게만(D7 G6)", () => {
  it("할 일 게시판(누구나 봄): 손님은 이름 · 남은 수 · 항목은 받고 넣기 · 체크는 못 함 / 멤버는 됨", async () => {
    const g = byKind(await widgetsOf(P), "todo")!;
    expect(g.view?.todo?.board.id).toBe("b-todo");
    expect(g.view?.todo?.can_add).toBe(false);
    expect(g.view?.todo?.items.length).toBeLessThanOrEqual(TODO_WIDGET.max);
    expect(g.view?.todo?.open).toBe(g.view?.todo?.items.length);
    // 게시판 탭과 같은 숫자(list_posts의 counts)
    const counts = ok(await door.list_posts("b-todo", { todo: "open" })).counts!;
    expect(g.view?.todo?.open).toBe(counts.open);
    expect(g.view?.todo?.done).toBe(counts.done);
    expect((await door.todo_check([g.view!.todo!.items[0]!.id], true)).ok).toBe(false);
    as("member1");
    const m = byKind(await widgetsOf(P), "todo")!;
    expect(m.view?.todo?.can_add).toBe(true);
    ok(await door.todo_check([m.view!.todo!.items[0]!.id], true));
    const after = byKind(await widgetsOf(P), "todo")!;
    expect(after.view?.todo?.open).toBe(m.view!.todo!.open - 1);
    expect(after.view?.todo?.done).toBe(m.view!.todo!.done + 1);
  });
  it("위시 게시판(멤버부터)을 고르면 손님 · 승인 대기 · 세계 전용에게는 null — 이름 · 수 · 항목 0 / 고른 게시판 번호도 안 감(X1-07)", async () => {
    as("owner");
    const t = byKind(await widgetsOf(P), "todo")!;
    ok(await door.widget_cfg(t.id, { board: "b-wish" }));
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      const w = byKind(await widgetsOf(P), "todo")!;
      expect(w.view?.todo).toBeNull();
      const text = JSON.stringify(w);
      expect(text).not.toContain("b-wish");
      expect(text).not.toContain("위시");
    }
    as("member2");
    const m = byKind(await widgetsOf(P), "todo")!;
    expect(m.view?.todo?.board).toMatchObject({ id: "b-wish", mode: "wish" });
    expect(m.cfg.board).toBeUndefined();
  });
  it("설정: 주인 · 맡은 공동 작성자만 · 볼 수 없는 / 투두가 아닌 게시판은 거절", async () => {
    as("owner");
    const t = byKind(await widgetsOf(P), "todo")!;
    expect((await door.widget_cfg(t.id, { board: "b-diary" })).ok).toBe(false);
    expect((await door.widget_cfg(t.id, { board: "b-없는-게시판" })).ok).toBe(false);
    as("member1");
    expect((await door.widget_cfg(t.id, { board: "b-wish" })).ok).toBe(false);
    as("co");
    ok(await door.widget_cfg(t.id, { board: "b-wish" }));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect((await door.widget_cfg(t.id, { board: "b-todo" })).ok).toBe(false);
  });
  it("위젯에서 넣으면 태그 없이 맨 위에(00 문서 10-5)", async () => {
    as("member1");
    const id = ok(await door.todo_add("b-todo", { title: "위젯에서 넣은 일", tags: [] })).id;
    const w = byKind(await widgetsOf(P), "todo")!;
    expect(w.view?.todo?.items[0]).toMatchObject({ id, title: "위젯에서 넣은 일", tags: [] });
  });
});

describe("브금 위젯 — 판 사진", () => {
  it("직접 올린 판 사진은 누구나 · 앨범 글이면 못 읽는 사람에게 번호째 안 감", async () => {
    as("owner");
    tempFile("f-t18-disc-1", PEOPLE.owner);
    const b = byKind(await widgetsOf(P), "bgm")!;
    ok(await door.widget_cfg(b.id, { disc: "mine", disc_img: { file: "f-t18-disc-1" }, rpm: 45, tx: {} }));
    expect(getDb().files.find((f) => f.id === "f-t18-disc-1")?.state).toBe("decor");
    as("guest");
    expect(byKind(await widgetsOf(P), "bgm")!.view?.disc).toEqual({ file: "f-t18-disc-1" });
    // 멤버 공개 앨범 글 사진
    as("owner");
    const memberPhoto = getDb().posts.find((p) => p.kind === "album" && p.vis === "member" && p.deleted_at === null)!;
    ok(await door.widget_cfg(b.id, { disc: "mine", disc_img: { album_post: memberPhoto.id }, rpm: 45, tx: {} }));
    as("guest");
    const g = byKind(await widgetsOf(P), "bgm")!;
    expect(g.view?.disc).toBeNull();
    expect(JSON.stringify(g)).not.toContain(memberPhoto.id);
    as("member2");
    expect(byKind(await widgetsOf(P), "bgm")!.view?.disc).toEqual({ album_post: memberPhoto.id });
  });
  it("판 사진 보이는 모양은 저장되고 누구나 받아요(가리키는 것이 아니라 모양뿐)", async () => {
    as("owner");
    tempFile("f-t18-disc-2", PEOPLE.owner);
    const b = byKind(await widgetsOf(P), "bgm")!;
    const look = { fit: "contain", zoom: 150, x: 30, y: 70 } as const;
    ok(await door.widget_cfg(b.id, { disc: "mine", disc_img: { file: "f-t18-disc-2" }, disc_look: look, rpm: 33, tx: {} }));
    as("guest");
    expect(readBgm(byKind(await widgetsOf(P), "bgm")!.cfg).disc_look).toEqual(look);
    // 빼기 = 판 사진 없음 · 모양은 처음으로
    as("owner");
    ok(await door.widget_cfg(b.id, { disc: "mine", disc_img: null, disc_look: LOOK_0, rpm: 33, tx: {} }));
    as("guest");
    expect(byKind(await widgetsOf(P), "bgm")!.view?.disc).toBeNull();
  });
  it("남이 올린 그림 · 글에 붙은 사진 번호는 거절", async () => {
    as("owner");
    tempFile("f-t18-other", PEOPLE.member1);
    const b = byKind(await widgetsOf(P), "bgm")!;
    expect((await door.widget_cfg(b.id, { disc: "mine", disc_img: { file: "f-t18-other" }, rpm: 33, tx: {} })).ok).toBe(false);
  });
});

describe("테마의 플레이리스트 칸 · 이름(theme_update)", () => {
  it("주인: 뺀 곡 · 반복 · 처음 곡 · 소리 크기 · 이름 / 틀린 값은 통째로 거절", async () => {
    as("owner");
    const t = ok(await door.theme_update(P, { name: "새 이름", bgm_skip: [VID], bgm_rep: "one", bgm_start: "rand", bgm_vol: 30 }));
    expect(t.name).toBe("새 이름");
    expect(t.bgm).toMatchObject({ skip: [VID], rep: "one", start: "rand", vol: 30 });
    for (const bad of [{ bgm_skip: ["짧음"] }, { bgm_rep: "loop" }, { bgm_vol: 101 }, { bgm_vol: 3.5 }, { name: "" }, { name: "가".repeat(THEME_NAME_MAX + 1) }, { bgm_skip: Array.from({ length: THEME_BGM.skip + 1 }, () => VID) }]) {
      expect((await door.theme_update(P, bad as never)).ok).toBe(false);
    }
  });
  it("곡 그림: 내가 올린 그림만 → 꾸밈 그림 · 앨범 글 · 남의 그림 거절 · null이면 유튜브 사진으로", async () => {
    as("owner");
    tempFile("f-t18-cover-1", PEOPLE.owner);
    tempFile("f-t18-cover-other", PEOPLE.member1);
    ok(await door.theme_update(P, { bgm_covers: { [VID]: { file: "f-t18-cover-1" } } }));
    expect(getDb().themes.find((x) => x.id === P)!.bgm.covers).toEqual({ [VID]: { file: "f-t18-cover-1" } });
    expect(getDb().files.find((f) => f.id === "f-t18-cover-1")?.state).toBe("decor");
    expect((await door.theme_update(P, { bgm_covers: { [VID]: { file: "f-t18-cover-other" } } })).ok).toBe(false);
    const album = getDb().posts.find((p) => p.kind === "album" && p.vis === "all")!;
    expect((await door.theme_update(P, { bgm_covers: { [VID]: { album_post: album.id } } })).ok).toBe(false);
    expect((await door.theme_update(P, { bgm_covers: { "../x": { file: "f-t18-cover-1" } } as never })).ok).toBe(false);
    ok(await door.theme_update(P, { bgm_covers: { [VID]: null } }));
    expect(getDb().themes.find((x) => x.id === P)!.bgm.covers).toEqual({});
  });
  it("손님 · 멤버 · 맡기기를 끈 공동 작성자는 못 고침", async () => {
    for (const who of ["guest", "pending", "world", "member1"] as const) {
      as(who);
      expect((await door.theme_update(P, { bgm_vol: 10 })).ok).toBe(false);
    }
    as("co");
    ok(await door.theme_update(P, { bgm_vol: 10 }));
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect((await door.theme_update(P, { bgm_vol: 20 })).ok).toBe(false);
  });
});

describe("테마 만들기 · 지우기(R4-02 · R4-54)", () => {
  it("[+ 지금 홈을 새 테마로]: 한 벌 + 위젯 전부(넣어 둔 것 포함)를 새 번호로 · 지난 배치 · 휴지통 위젯은 안 따라감", async () => {
    as("owner");
    const before = getDb().widgets.filter((w) => w.theme_id === P && w.deleted_at === null);
    const t = ok(await door.theme_copy(P));
    expect(t.name).toBe("종이 복사");
    const copies = getDb().widgets.filter((w) => w.theme_id === t.id);
    expect(copies.length).toBe(before.length);
    expect(copies.every((w) => !before.some((b) => b.id === w.id))).toBe(true);
    expect(getDb().layout_history.some((h) => h.theme_id === t.id)).toBe(false);
    // 한 번 더 복사하면 "복사 2"
    expect(ok(await door.theme_copy(P)).name).toBe("종이 복사 2");
    expect(copyName("가".repeat(THEME_NAME_MAX), [])).toHaveLength(THEME_NAME_MAX);
  });
  it("대표 테마 · 마지막 테마는 못 지움 · 그 밖은 위젯 · 지난 배치까지 같이 지움", async () => {
    as("owner");
    expect(await door.theme_delete(P)).toMatchObject({ ok: false, error: "blocked", reason: "theme_main" });
    ok(await door.theme_delete(THEMES.night));
    expect(getDb().themes.some((x) => x.id === THEMES.night)).toBe(false);
    expect(getDb().widgets.some((w) => w.theme_id === THEMES.night)).toBe(false);
    ok(await door.theme_delete(THEMES.spring));
    mutate((d) => void (d.home_public.main_theme = "t-none"));
    expect(await door.theme_delete(P)).toMatchObject({ ok: false, reason: "theme_last" });
  });
  it("테마 수 끝 · 손님 · 멤버는 못 만들고 못 지움", async () => {
    for (const who of ["guest", "member1", "member2", "pending"] as const) {
      as(who);
      expect((await door.theme_copy(P)).ok).toBe(false);
      expect((await door.theme_delete(THEMES.night)).ok).toBe(false);
    }
    as("owner");
    while (getDb().themes.length < THEMES_MAX) ok(await door.theme_copy(P));
    expect(await door.theme_copy(P)).toMatchObject({ ok: false, reason: "theme_full" });
  });
});

describe("테마 위젯 — 테마마다 사진(F18 ① 6장)", () => {
  const pic = (img: object) => ({ img, fit: "cover", zoom: 100, x: 50, y: 50 });
  beforeEach(() => {
    // 처음 홈에는 테마 위젯이 없어요 — 종이 테마에 하나 놓아요
    mutate((d) => {
      const base = d.widgets.find((w) => w.theme_id === P && w.deleted_at === null)!;
      d.widgets.push({ ...structuredClone(base), id: "w-t18-theme", kind: "theme", layout: "card", cfg: {} });
    });
  });
  it("직접 올린 사진은 누구나 · 앨범 글이면 읽을 수 있는 사람에게만 · 번호는 손님 쪽에 안 감", async () => {
    as("owner");
    tempFile("f-t18-tp-1", PEOPLE.owner);
    const memberPhoto = getDb().posts.find((p) => p.kind === "album" && p.vis === "member" && p.deleted_at === null)!;
    const w = byKind(await widgetsOf(P), "theme")!;
    ok(await door.widget_cfg(w.id, { tx: {}, pics: { [P]: pic({ file: "f-t18-tp-1" }), [THEMES.night]: pic({ album_post: memberPhoto.id }) } }));
    expect(getDb().files.find((f) => f.id === "f-t18-tp-1")?.state).toBe("decor");
    as("guest");
    const g = byKind(await widgetsOf(P), "theme")!;
    expect(g.view?.theme_pics?.[P]?.img).toEqual({ file: "f-t18-tp-1" });
    expect(g.view?.theme_pics?.[THEMES.night]).toBeUndefined();
    expect(JSON.stringify(g)).not.toContain(memberPhoto.id);
    expect((g.cfg as { pics?: unknown }).pics).toBeUndefined();
    as("member2");
    expect(byKind(await widgetsOf(P), "theme")!.view?.theme_pics?.[THEMES.night]?.img).toEqual({ album_post: memberPhoto.id });
  });
  it("남이 올린 그림은 거절 · 없는 테마 칸은 버림 · 테마를 지우면 그 칸도 지움 · 손님 · 멤버는 못 고침", async () => {
    as("owner");
    tempFile("f-t18-tp-2", PEOPLE.owner);
    tempFile("f-t18-tp-other", PEOPLE.member1);
    const w = byKind(await widgetsOf(P), "theme")!;
    expect((await door.widget_cfg(w.id, { tx: {}, pics: { [P]: pic({ file: "f-t18-tp-other" }) } })).ok).toBe(false);
    ok(await door.widget_cfg(w.id, { tx: {}, pics: { [THEMES.night]: pic({ file: "f-t18-tp-2" }), "t-nothere": pic({ file: "f-t18-tp-2" }) } }));
    const saved = () => (getDb().widgets.find((x) => x.id === w.id)!.cfg as { pics: Record<string, unknown> }).pics;
    expect(Object.keys(saved())).toEqual([THEMES.night]);
    ok(await door.theme_delete(THEMES.night));
    expect(saved()).toEqual({});
    for (const who of ["guest", "member1", "pending"] as const) {
      as(who);
      expect((await door.widget_cfg(w.id, { tx: {}, pics: {} })).ok).toBe(false);
    }
  });
});
