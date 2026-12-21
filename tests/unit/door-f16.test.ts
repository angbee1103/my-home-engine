import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, buildSeed, CANARY, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { COLOR_SETS, LAYOUT_HISTORY, WIDGET_SIZE } from "@/lib/config/limits";
import type { Result, WidgetItem, WidgetPlace } from "@/lib/data/types";
import { checkColors, colorsOf, homeOf, offLines, widgetVars } from "@/lib/widgets/colors";
import { clampWidth, KINDS, mobileDefault, safeLayout } from "@/lib/widgets/kinds";
import { findSpot, mergePlaces, moveMobile, placesOf, samePlaces, tidy } from "@/lib/widgets/layout";

/**
 * F16 — 위젯 틀 · 서랍 · 색 다섯 줄 · 컬러 세트 · 아이콘 꾸미기의 가짜 문.
 * 누가 무엇을(D7 · X1-07): 손님 · 멤버는 꺼낸 위젯만 · 가리키는 칸(게시판 · 태그 · 앨범 글)은 빼고 / 주인 · "테마 · 꾸미기"를 맡은 공동 작성자는 전부.
 * D-day 위젯은 "손님에게 디데이 보이기"가 꺼져 있으면 손님 · 승인 대기 · 세계 전용 멤버에게 없는 것처럼.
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
const C5 = { line: "#111111", bar: "#ffffff", bg: "#fafafa", tx: "#222222", ac: "#c4553f" };
const T4 = { bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" };

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

/** 넣어 둔 위젯 · 가리키는 칸에 표식 낱말을 심어요 */
function plant() {
  mutate((d) => {
    const stashed = d.widgets.find((w) => w.theme_id === P && !w.out && w.kind !== "gallery")!;
    stashed.name = `${CANARY}900`;
    const out = d.widgets.find((w) => w.theme_id === P && w.out && w.kind === "calendar")!;
    // 표에 없는 칸(새로 생긴 칸이라고 치고 — secret)은 손님 쪽에 안 가요(보낼 칸 목록 · F23 가-06)
    out.cfg = { ...out.cfg, board: `${CANARY}901`, tag: `${CANARY}902`, months: { "2026-01": { album_post: `${CANARY}903` } }, secret: `${CANARY}905`, tx: { title: "보여도 되는 제목" } };
    const gal = d.widgets.find((w) => w.theme_id === P && w.kind === "gallery")!;
    gal.out = true;
    gal.cfg = { ...gal.cfg, board: `${CANARY}906`, tag: `${CANARY}907`, mine: [{ cap: "보여도 되는 글", img: { album_post: `${CANARY}904` } }] };
  });
}

describe("누가 무엇을 보나 (D7 · X1-07)", () => {
  for (const who of ["guest", "pending", "world", "member1", "member2"] as const) {
    it(`${who}: 꺼낸 위젯만 · manage 아님 · 가리키는 칸 없음`, async () => {
      plant();
      as(who);
      const r = ok(await door.list_widgets(P));
      expect(r.manage).toBe(false);
      expect(r.widgets.every((w) => w.out)).toBe(true);
      // 가리키는 칸(cfg)만 봐요 — 디데이 내용(view)은 멤버부터 보여서 표식 낱말이 있어도 돼요(F17 · door-f17에서 따로 봐요)
      const text = JSON.stringify({ ...r, widgets: r.widgets.map((w) => ({ ...w, view: undefined })) });
      expect(text).not.toContain(CANARY);
      if (who === "guest" || who === "pending" || who === "world") expect(JSON.stringify(r)).not.toContain(CANARY);
      expect(text).toContain("보여도 되는 제목");
      expect(text).toContain("보여도 되는 글");
    });
  }
  it("손님 · 승인 대기 · 세계 전용: 디데이 위젯이 없어요(손님 스위치 꺼짐) · 멤버는 보여요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect(ok(await door.list_widgets(P)).widgets.some((w) => w.kind === "dday")).toBe(false);
    }
    as("member1");
    expect(ok(await door.list_widgets(P)).widgets.some((w) => w.kind === "dday")).toBe(true);
    mutate((d) => void (d.home_public.guest_dday = true));
    as("guest");
    expect(ok(await door.list_widgets(P)).widgets.some((w) => w.kind === "dday")).toBe(true);
  });
  it("주인 · 공동 작성자(테마 맡음): 넣어 둔 것까지 · 가리키는 칸 그대로", async () => {
    plant();
    for (const who of ["owner", "co"] as const) {
      as(who);
      const r = ok(await door.list_widgets(P));
      expect(r.manage).toBe(true);
      expect(r.widgets.some((w) => !w.out)).toBe(true);
      expect(JSON.stringify(r)).toContain(`${CANARY}901`);
    }
  });
  it("공동 작성자의 테마 맡기기를 끄면 멤버와 같아요", async () => {
    plant();
    mutate((d) => void (d.home_private.delegates.theme = false));
    as("co");
    const r = ok(await door.list_widgets(P));
    expect(r.manage).toBe(false);
    expect(JSON.stringify({ ...r, widgets: r.widgets.map((w) => ({ ...w, view: undefined })) })).not.toContain(CANARY);
    expect(await door.color_sets_list()).toEqual({ ok: false, error: "forbidden" });
  });
  it("없는 테마는 없는 것처럼", async () => {
    expect(await door.list_widgets("t-없음")).toEqual({ ok: false, error: "notfound" });
  });
});

describe("고치는 문은 주인 쪽만 (D7 표 · 위젯 줄)", () => {
  const writes = (id: string, boardId: string) => [
    () => door.widget_create(P, { kind: "dday" }),
    () => door.widget_copy(id, P),
    () => door.widget_update(id, { name: "바꿈" }),
    () => door.widget_colors_all(P, C5),
    () => door.widget_layout_save(P, []),
    () => door.widget_trash(id),
    () => door.layout_history_list(P),
    () => door.list_other_widgets(P),
    () => door.color_sets_list(),
    () => door.color_set_save({ colors: C5 }),
    () => door.color_set_delete("cs-seed-1"),
    () => door.board_icon(boardId, { type: "folder" }),
  ];
  for (const who of ["guest", "pending", "world", "member1"] as const) {
    it(`${who}: 모두 막혀요 · 자료는 그대로`, async () => {
      const before = JSON.stringify(getDb().widgets) + JSON.stringify(getDb().color_sets);
      as(who);
      for (const f of writes("w-paper-1", BOARDS.diary)) {
        const r = await f();
        expect(r.ok, String(f)).toBe(false);
      }
      expect(JSON.stringify(getDb().widgets) + JSON.stringify(getDb().color_sets)).toBe(before);
    });
  }
  it("게시판만 맡은 공동 작성자: 폴더 아이콘은 되고 위젯은 안 돼요", async () => {
    mutate((d) => {
      d.home_private.delegates.theme = false;
      d.home_private.delegates.boards = true;
    });
    as("co");
    expect((await door.board_icon(BOARDS.diary, { type: "folder" })).ok).toBe(true);
    expect((await door.widget_update("w-paper-1", { name: "바꿈" })).ok).toBe(false);
  });
});

describe("만들기 · 복제 · 가져오기 · 지우기", () => {
  beforeEach(() => as("owner"));
  it("새 위젯은 넣어 둔 채로 · 처음 레이아웃 · 모르는 종류 · 레이아웃은 거절", async () => {
    const w = ok(await door.widget_create(P, { kind: "gallery" }));
    expect(w.out).toBe(false);
    expect(w.layout).toBe(KINDS.gallery.layouts[0]?.key);
    expect(w.on_mobile).toBe(mobileDefault("gallery"));
    expect(ok(await door.widget_create(P, { kind: "stickers" })).on_mobile).toBe(false);
    expect(ok(await door.widget_create(P, { kind: "todo" })).layout).toBe("");
    expect((await door.widget_create(P, { kind: "guestbook" })).ok).toBe(false);
    expect((await door.widget_create(P, { kind: "dday", layout: "<script>" })).ok).toBe(false);
  });
  it("복제는 \"○○ 복사\" · 다른 테마에서는 이름 그대로 · 넣어 둔 채로", async () => {
    const a = ok(await door.widget_copy("w-paper-1", P));
    expect(a.name).toBe("배너 복사");
    expect(a.out).toBe(false);
    const others = ok(await door.list_other_widgets(P));
    expect(others.every((w) => w.theme_id !== P)).toBe(true);
    const src = others.find((w) => w.theme_id === THEMES.night)!;
    expect(src.theme_name).toBe("밤 산책");
    const b = ok(await door.widget_copy(src.id, P));
    expect(b.name).toBe(src.name);
    expect(b.theme_id).toBe(P);
  });
  it("지우기 → 휴지통 → 되살리기", async () => {
    ok(await door.widget_trash("w-paper-2"));
    expect(ok(await door.list_widgets(P)).widgets.some((w) => w.id === "w-paper-2")).toBe(false);
    const t = ok(await door.trash_list());
    expect(JSON.stringify(t)).toContain("w-paper-2");
    ok(await door.trash_restore(["w-paper-2"]));
    expect(ok(await door.list_widgets(P)).widgets.some((w) => w.id === "w-paper-2")).toBe(true);
  });
});

describe("고치기 · 색", () => {
  beforeEach(() => as("owner"));
  it("이름: 빈칸 · 너무 긴 이름 거절", async () => {
    expect((await door.widget_update("w-paper-1", { name: "  " })).ok).toBe(false);
    expect((await door.widget_update("w-paper-1", { name: "가".repeat(40) })).ok).toBe(false);
    expect(ok(await door.widget_update("w-paper-1", { name: " 새 배너 " })).name).toBe("새 배너");
  });
  it("레이아웃: 그 종류의 열쇠만 · 투두는 바꿀 레이아웃이 없어요", async () => {
    expect(ok(await door.widget_update("w-paper-1", { layout: "tall" })).layout).toBe("tall");
    expect((await door.widget_update("w-paper-1", { layout: "row" })).ok).toBe(false);
    expect((await door.widget_update("w-paper-5", { layout: "mag" })).ok).toBe(false);
  });
  it("색: 다섯 줄 색 코드만(모르는 칸 · CSS 끼워 넣기 거절) · 따로 정하기는 색이 있어야", async () => {
    expect((await door.widget_update("w-paper-1", { color_mode: "custom", colors: { ...C5, bg: "red;background:url(x)" } })).ok).toBe(false);
    expect((await door.widget_update("w-paper-1", { color_mode: "custom", colors: { ...C5, extra: "#000000" } })).ok).toBe(false);
    expect((await door.widget_update("w-paper-1", { color_mode: "custom" })).ok).toBe(false);
    const w = ok(await door.widget_update("w-paper-1", { color_mode: "custom", colors: { ...C5, ac: "#ABCDEF" } }));
    expect(w.colors?.ac).toBe("#abcdef");
    expect(ok(await door.widget_update("w-paper-1", { color_mode: "follow" })).color_mode).toBe("follow");
  });
  it("모든 위젯을 이 색으로: 창 없는 대사 이미지는 빼요", async () => {
    const n = ok(await door.widget_colors_all(P, C5)).count;
    const mine = getDb().widgets.filter((w) => w.theme_id === P && w.deleted_at === null);
    expect(n).toBe(mine.length - 1);
    expect(mine.find((w) => w.kind === "quote")!.color_mode).toBe("follow");
  });
  it("컬러 세트: 이름 없으면 \"내 세트 N\" · 같은 이름은 덮어쓰기 · 꽉 차면 막힘", async () => {
    const a = ok(await door.color_set_save({ colors: C5 }));
    expect(a.name).toMatch(/^내 세트 \d+$/);
    const b = ok(await door.color_set_save({ name: a.name, colors: { ...C5, ac: "#000000" } }));
    expect(b.id).toBe(a.id);
    while (getDb().color_sets.length < COLOR_SETS.max) ok(await door.color_set_save({ colors: C5 }));
    expect(await door.color_set_save({ colors: C5 })).toEqual({ ok: false, error: "blocked", reason: "colorset_full" });
    ok(await door.color_set_delete(a.id));
    expect(getDb().color_sets.some((s) => s.id === a.id)).toBe(false);
  });
});

describe("배치 저장 · 지난 배치", () => {
  beforeEach(() => as("owner"));
  const places = async () => placesOf(ok(await door.list_widgets(P)).widgets);
  it("바뀐 게 없으면 지난 배치를 안 쌓아요 · 바뀌면 쌓고 테마마다 LAYOUT_HISTORY개까지", async () => {
    expect(ok(await door.widget_layout_save(P, await places())).changed).toBe(false);
    for (let i = 0; i < LAYOUT_HISTORY + 2; i++) {
      const p = (await places()).map((x) => (x.id === "w-paper-1" ? { ...x, x: 160 + i * 10 } : x));
      expect(ok(await door.widget_layout_save(P, p)).changed).toBe(true);
    }
    const h = ok(await door.layout_history_list(P));
    expect(h).toHaveLength(LAYOUT_HISTORY);
    expect(h[0]!.items.find((x) => x.id === "w-paper-1")!.x).toBe(160 + LAYOUT_HISTORY * 10);
    expect(ok(await door.layout_history_list(THEMES.night))).toHaveLength(0);
  });
  it("모르는 위젯 · 다른 테마 위젯 · 숫자 아님 · 겹친 번호는 통째로 거절", async () => {
    const p = await places();
    expect((await door.widget_layout_save(P, [...p, { ...p[0], id: "w-night-1" }])).ok).toBe(false);
    expect((await door.widget_layout_save(P, [{ ...p[0], id: "w-없음" }])).ok).toBe(false);
    expect((await door.widget_layout_save(P, [{ ...p[0], x: "10" }])).ok).toBe(false);
    expect((await door.widget_layout_save(P, [p[0], p[0]])).ok).toBe(false);
    expect((await door.widget_layout_save(P, "x")).ok).toBe(false);
  });
  it("폭은 그 종류의 범위로 · 스티커는 모바일에 안 나와요", async () => {
    const p = (await places()).map((x) => (x.id === "w-paper-1" ? { ...x, w: 99999 } : x.id === "w-paper-9" ? { ...x, on_mobile: true, out: true } : x));
    ok(await door.widget_layout_save(P, p));
    const ws = ok(await door.list_widgets(P)).widgets;
    expect(ws.find((w) => w.id === "w-paper-1")!.w).toBe(WIDGET_SIZE.max);
    const st = ws.find((w) => w.id === "w-paper-9")!;
    expect(st.kind).toBe("stickers");
    expect(st.on_mobile).toBe(false);
  });
});

describe("폴더 아이콘 (아이콘 꾸미기 · X1-15)", () => {
  function pngBytes(w: number, h: number): Uint8Array {
    const b = new Uint8Array(64);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, w);
    new DataView(b.buffer).setUint32(20, h);
    return b;
  }
  async function upload() {
    const bytes = pngBytes(64, 64);
    const t = ok(await door.upload_begin({ name: "아이콘.png", type: "image/png", bytes: bytes.length }));
    ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
    const r = ok(await door.upload_finish(t.upload_id));
    return (r.ref as { file: string }).file;
  }
  it("내가 올린 그림 → 이 게시판의 꾸밈 그림 · 손님도 그림을 봐요 · 폴더로 되돌리면 옛 그림은 지워요", async () => {
    as("owner");
    const file = await upload();
    ok(await door.board_icon(BOARDS.diary, { type: "image", file }));
    const f = getDb().files.find((x) => x.id === file)!;
    expect(f.state).toBe("decor");
    as("guest");
    const b = ok(await door.list_boards()).find((x) => x.id === BOARDS.diary)!;
    expect(b.icon).toEqual({ type: "image", file });
    expect((await door.file_url({ file })).ok).toBe(true);
    as("owner");
    ok(await door.board_icon(BOARDS.diary, { type: "folder" }));
    expect(getDb().files.some((x) => x.id === file)).toBe(false);
  });
  it("남이 올린 그림 · 모르는 모양은 거절", async () => {
    as("member1");
    const file = await upload();
    as("owner");
    expect((await door.board_icon(BOARDS.diary, { type: "image", file })).ok).toBe(false);
    expect((await door.board_icon(BOARDS.diary, { type: "image", file: "f-없음" })).ok).toBe(false);
    expect((await door.board_icon(BOARDS.diary, { type: "folder", extra: 1 })).ok).toBe(false);
    expect((await door.board_icon(BOARDS.diary, { type: "emoji" })).ok).toBe(false);
  });
});

describe("옛 자료 바꾸기 18 → 19", () => {
  it("위젯 · 지난 배치 · 컬러 세트가 생기고 다른 자료는 그대로", () => {
    const old = buildSeed() as unknown as Record<string, unknown>;
    old.v = 18;
    delete old.widgets;
    delete old.layout_history;
    delete old.color_sets;
    const posts = JSON.stringify(old.posts);
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.widgets.filter((w) => w.theme_id === P).length).toBeGreaterThan(3);
    expect(d.layout_history).toEqual([]);
    expect(d.color_sets.length).toBe(3);
    expect(JSON.stringify(d.posts)).toBe(posts);
  });
});

describe("색 다섯 줄 표 (R8 · 순수한 함수)", () => {
  it("홈 테마 따라가기: 선 = 글씨 · 윗부분 = 면 · 배경 = 면 · 글자 = 글씨 · 포인트 = 포인트", () => {
    expect(homeOf("banner", "web", T4)).toEqual({ line: T4.tx, bar: T4.sf, bg: T4.sf, tx: T4.tx, ac: T4.ac });
  });
  it("뒤집힌 모양(LMAP): 동그라미 캘린더는 \"포인트\" 줄이 몸통 · 밀착 인화지는 \"글자\" 줄이 몸통 · 따라가기일 땐 홈 위젯과 같은 모습", () => {
    expect(widgetVars("calendar", "dots", C5)["--sf"]).toBe(C5.ac);
    expect(widgetVars("calendar", "dots", C5)["--ac"]).toBe(C5.bg);
    expect(widgetVars("gallery", "film", C5)["--sf"]).toBe(C5.tx);
    expect(widgetVars("gallery", "film", C5)["--tx"]).toBe(C5.bg);
    expect(widgetVars("calendar", "dots", homeOf("calendar", "dots", T4))["--sf"]).toBe(T4.sf);
    expect(widgetVars("gallery", "film", homeOf("gallery", "film", T4))["--sf"]).toBe(T4.sf);
  });
  it("늘 같은 처음 색(LFIX): 턴테이블은 어두운 몸통", () => {
    expect(homeOf("bgm", "turn", T4).bg).toBe("#1c1c1c");
  });
  it("안 쓰는 줄(LOFF): 배너 · 디데이의 포인트 · 대사 이미지는 다섯 줄 모두", () => {
    expect(offLines("banner", "web")).toEqual(["ac"]);
    expect(offLines("dday", "poster")).toEqual(["ac"]);
    expect(offLines("quote", "")).toHaveLength(5);
    expect(offLines("calendar", "dots")).toEqual([]);
  });
  it("따로 정한 색이 있으면 그대로", () => {
    expect(colorsOf("banner", "web", "custom", C5, T4)).toBe(C5);
    expect(colorsOf("banner", "web", "custom", null, T4)).toEqual(homeOf("banner", "web", T4));
  });
  it("색 검사: 대문자는 작게 · 빠진 줄 · 남는 줄 · 배열은 거절", () => {
    expect(checkColors({ ...C5, ac: "#ABCDEF" })?.ac).toBe("#abcdef");
    const { ac: _ac, ...four } = C5;
    void _ac;
    expect(checkColors(four)).toBeNull();
    expect(checkColors([C5])).toBeNull();
    expect(checkColors({ ...C5, x: "#000000" })).toBeNull();
  });
});

describe("배치 도우미 (순수한 함수)", () => {
  const wi = (id: string, x: number, y: number, w = 200, extra: Partial<WidgetItem> = {}) => ({ id, out: true, x, y, w, z: 1, on_mobile: true, mobile_ord: 1, kind: "dday", ...extra }) as WidgetItem;
  it("빈자리 찾기: 겹치지 않는 첫 자리", () => {
    const at = findSpot([{ x: 150, y: 24, w: 300, h: 200 }], 200, 1200);
    expect(at.x >= 150 + 300 || at.y >= 24 + 200).toBe(true);
  });
  it("줄 맞추기: 꺼낸 것만 · 화면 폭 안 · 겹침 없음", () => {
    const ws = [wi("a", 900, 900, 400), wi("b", 10, 10, 400), wi("c", 50, 50, 400), wi("d", 0, 0, 200, { out: false })];
    const kinds = new Map(ws.map((w) => [w.id, w.kind]));
    const out = tidy(placesOf(ws), kinds, 1000);
    const outs = out.filter((p) => p.out);
    for (const p of outs) expect(p.x + p.w).toBeLessThanOrEqual(1000);
    expect(out.find((p) => p.id === "d")).toEqual(placesOf(ws).find((p) => p.id === "d"));
  });
  it("모바일 차례: 위로 · 아래로 바꾸고 번호를 다시 매겨요", () => {
    const p: WidgetPlace[] = placesOf([wi("a", 0, 0, 200, { mobile_ord: 1 }), wi("b", 0, 0, 200, { mobile_ord: 2 }), wi("c", 0, 0, 200, { mobile_ord: 3 })]);
    const q = moveMobile(p, "c", -1);
    expect([...q].sort((x, y) => x.mobile_ord - y.mobile_ord).map((x) => x.id)).toEqual(["a", "c", "b"]);
  });
  it("초안과 서버 맞추기: 지운 것은 빠지고 새것은 서버 자리로", () => {
    const draft = placesOf([wi("a", 300, 0), wi("b", 0, 0)]);
    const merged = mergePlaces(draft, [wi("a", 0, 0), wi("c", 10, 10)]);
    expect(merged.map((x) => x.id).sort()).toEqual(["a", "c"]);
    expect(merged.find((x) => x.id === "a")!.x).toBe(300);
    expect(samePlaces(merged, mergePlaces(merged, [wi("a", 0, 0), wi("c", 10, 10)]))).toBe(true);
  });
  it("폭 범위 · 모르는 레이아웃은 처음 것", () => {
    expect(clampWidth("dday", 99999)).toBe(WIDGET_SIZE.wide);
    expect(clampWidth("banner", 1)).toBe(WIDGET_SIZE.min);
    expect(safeLayout("dday", "nope")).toBe(KINDS.dday.layouts[0]?.key);
  });
});
