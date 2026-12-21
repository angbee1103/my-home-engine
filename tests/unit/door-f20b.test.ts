import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import { BOARD_LIMITS, PACK_MAX, THEME_WIDGETS_MAX } from "@/lib/config/limits";
import { checkBoardPatch, cleanLinkUrl, newBoardDefaults, writeFor } from "@/lib/data/boards";
import type { FileRow, Result } from "@/lib/data/types";
import { makeZip } from "@/lib/media/zip";
import { readZip } from "@/lib/media/zipRead";
import { capThemeWidgets, checkManifest, exportPack, mapRefs, PACK_MAGIC, packNameOk, readPackData, safeJson, versionLess } from "@/lib/pack/themePack";
import { ENGINE_VERSION } from "@/lib/config/keys";

/**
 * F20 ② — 제어판 › 게시판(시안 12-3 · D2 4-5 · D7 I3) · 테마 팩(D5 5장 · 9장 · D7 K1 · K2).
 * 누가 무엇을:
 * - 게시판 기본 · 목록 모양 · 만들기 · 바깥 링크 · 순서 = board.manage(주인 · "게시판 설정"을 맡은 공동 작성자)
 * - 권한 칸 · 지우기 = board.perm · board.delete("게시판 설정" + "게시판 권한 · 지우기")
 * - 테마 팩 = theme.manage · 팩에는 꾸밈 파일만 · 앨범 사진 · 주소 · 게시판 연결 · 디데이는 빠져요
 */

type Who = "guest" | keyof typeof PEOPLE;
const NOT_STAFF: Who[] = ["guest", "pending", "world", "member1"];
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
function tempFile(id: string, owner: string, type = "image/png", state: FileRow["state"] = "temp"): void {
  mutate((d) => {
    d.files.push({ id, owner_id: owner, state, post_id: null, draft_id: null, type, bytes: 100, w: 10, h: 10, name: `${id}`, pattern: { label: id, hue: 10 }, created_at: new Date().toISOString() });
  });
}
const row = (id: string) => getDb().boards.find((b) => b.id === id)!;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("게시판 설정 값(lib/data/boards)", () => {
  it("모르는 칸 · 종류에 없는 칸 · 범위 밖은 거절", () => {
    const posting = { t: "board" as const, kind: "posting" as const, view: "all" as const, write: "co" as const, list_theme: "list" };
    expect(checkBoardPatch(posting, { role: "owner" })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { todo_mode: "wish" })).toMatchObject({ ok: false, field: "todo_mode" });
    expect(checkBoardPatch(posting, { list_theme: "receipt" })).toMatchObject({ ok: false, field: "list_theme" });
    expect(checkBoardPatch(posting, { per_pc: 3 })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { per_pc: 49 })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { per_pc: 12.5 })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { name: "" })).toMatchObject({ ok: false, field: "name" });
    expect(checkBoardPatch(posting, { name: "가".repeat(BOARD_LIMITS.name + 1) })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { name: "이름‮뒤집기" })).toMatchObject({ ok: false });
    expect(checkBoardPatch(posting, { url: "https://a.example" })).toMatchObject({ ok: false, field: "url" });
    const album = { ...posting, kind: "album" as const, list_theme: null };
    expect(checkBoardPatch(album, { comments: "on" })).toMatchObject({ ok: false, field: "comments" });
    const todo = { ...posting, kind: "todo" as const, list_theme: "note" };
    expect(checkBoardPatch(todo, { show_pw: "hide" })).toMatchObject({ ok: false });
    expect(checkBoardPatch(todo, { todo_mode: "wish", list_theme: "mag" })).toMatchObject({ ok: true, perm: false });
  });
  it("볼 수 있는 사람이 공동 작성자부터면 쓸 수 있는 사람 \"멤버까지\"는 안 돼요 · 권한 칸이면 perm", () => {
    const b = { t: "board" as const, kind: "posting" as const, view: "all" as const, write: "member" as const, list_theme: "list" };
    expect(checkBoardPatch(b, { view: "co" })).toMatchObject({ ok: false, field: "write" });
    expect(checkBoardPatch(b, { view: "co", write: "co" })).toMatchObject({ ok: true, perm: true });
    expect(writeFor("co", "member")).toBe("co");
    expect(writeFor("member", "member")).toBe("member");
  });
  it("바깥 링크 주소는 https만", () => {
    expect(cleanLinkUrl("https://example.com/a")).toBe("https://example.com/a");
    for (const bad of ["http://example.com", "javascript:alert(1)", "https://", "https://localhost", "data:text/html,x", "https://ex ample.com"]) expect(cleanLinkUrl(bad)).toBeNull();
  });
  it("새 게시판의 처음 값 — 목록 모양 · 한 쪽 개수 · 잠금 표시", () => {
    expect(newBoardDefaults("posting")).toMatchObject({ list_theme: "list", per_pc: 8, per_mob: 6, comments: "on", show_pw: "lock", show_member: "lock", view: "all", write: "co" });
    expect(newBoardDefaults("card")).toMatchObject({ list_theme: "3x5", comments: "off" });
    expect(newBoardDefaults("todo")).toMatchObject({ list_theme: "note", todo_mode: "todo" });
    expect(newBoardDefaults("album")).toMatchObject({ list_theme: null, per_pc: 24, per_mob: 12 });
  });
});

describe("게시판 문 — 누가", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버는 모든 게시판 문이 막혀요", async () => {
    for (const who of NOT_STAFF) {
      as(who);
      expect((await door.board_admin_list()).ok).toBe(false);
      expect((await door.board_create({ name: "새것", kind: "posting" })).ok).toBe(false);
      expect((await door.link_create({ name: "링크", url: "https://example.com" })).ok).toBe(false);
      expect((await door.board_update(BOARDS.diary, { name: "바꿈" })).ok).toBe(false);
      expect((await door.board_order([])).ok).toBe(false);
      expect((await door.board_delete(BOARDS.diary)).ok).toBe(false);
      expect((await door.link_delete(BOARDS.link)).ok).toBe(false);
    }
    expect(row(BOARDS.diary).name).toBe("일기");
    expect(row(BOARDS.diary).deleted_at).toBeNull();
  });
  it("공동 작성자: 게시판 설정을 끄면 다 막히고 · 권한 · 지우기만 끄면 기본은 되고 권한 칸 · 지우기는 막혀요", async () => {
    as("co");
    mutate((d) => void (d.home_private.delegates.boards = false));
    expect((await door.board_admin_list()).ok).toBe(false);
    expect((await door.board_update(BOARDS.diary, { name: "바꿈" })).ok).toBe(false);
    mutate((d) => {
      d.home_private.delegates.boards = true;
      d.home_private.delegates.perm = false;
    });
    ok(await door.board_update(BOARDS.diary, { name: "바꿈", per_pc: 10 }));
    expect(row(BOARDS.diary)).toMatchObject({ name: "바꿈", per_pc: 10 });
    expect((await door.board_update(BOARDS.diary, { view: "member" })).ok).toBe(false);
    expect((await door.board_update(BOARDS.diary, { show_pw: "hide" })).ok).toBe(false);
    expect((await door.board_delete(BOARDS.diary)).ok).toBe(false);
    expect(row(BOARDS.diary).view).toBe("all");
    mutate((d) => void (d.home_private.delegates.perm = true));
    ok(await door.board_update(BOARDS.diary, { view: "member", show_member: "hide" }));
    expect(row(BOARDS.diary)).toMatchObject({ view: "member", show_member: "hide" });
  });
  it("주인: 목록 · 글 수(읽을 수 있는 것만) · 세계형 없음", async () => {
    as("owner");
    const list = ok(await door.board_admin_list());
    expect(list.some((b) => b.id === BOARDS.link && b.t === "link")).toBe(true);
    expect(list.some((b) => b.id === BOARDS.old)).toBe(false); // 휴지통에 간 게시판은 없음
    expect(list.every((b) => b.kind !== "world")).toBe(true);
    const diary = list.find((b) => b.id === BOARDS.diary)!;
    expect(diary.count).toBeGreaterThan(0);
    // 공동 작성자에게는 남의 비공개 글을 안 세요
    as("co");
    const coDiary = ok(await door.board_admin_list()).find((b) => b.id === BOARDS.diary)!;
    expect(coDiary.count).toBeLessThan(diary.count);
  });
});

describe("게시판 문 — 하는 일", () => {
  it("새 게시판 · 같은 이름 거절 · 세계형 거절 · 메뉴 맨 아래 · 끝", async () => {
    as("owner");
    const b = ok(await door.board_create({ name: "그림 로그", kind: "posting" }));
    const all = ok(await door.board_admin_list());
    expect(all.at(-1)!.id).toBe(b.id);
    expect(b).toMatchObject({ kind: "posting", list_theme: "list", count: 0 });
    expect(await door.board_create({ name: " 그림 로그 ", kind: "album" })).toMatchObject({ ok: false, fields: ["name_taken"] });
    expect(await door.board_create({ name: "일기", kind: "album" })).toMatchObject({ ok: false });
    expect((await door.board_create({ name: "세계", kind: "world" })).ok).toBe(false);
    expect((await door.board_create({ name: "x", kind: "posting", view: "all" })).ok).toBe(false); // 모르는 칸
    mutate((d) => {
      for (let i = d.boards.filter((x) => x.deleted_at === null).length; i < BOARD_LIMITS.max; i++) d.boards.push({ ...newBoardDefaults("memo"), id: `b-fill-${i}`, name: `채움${i}`, ord: 100 + i, deleted_at: null, deleted_by: null });
    });
    expect(await door.board_create({ name: "넘침", kind: "memo" })).toMatchObject({ ok: false, error: "blocked", reason: "board_full" });
  });
  it("바깥 링크: https만 · 고치기 · 지우기(되돌리기 없음)", async () => {
    as("owner");
    expect((await door.link_create({ name: "링크", url: "javascript:alert(1)" })).ok).toBe(false);
    expect((await door.link_create({ name: "링크", url: "http://example.com" })).ok).toBe(false);
    const l = ok(await door.link_create({ name: "커미션", url: "https://example.com/c", new_tab: false }));
    expect(l).toMatchObject({ t: "link", kind: null, new_tab: false, url: "https://example.com/c" });
    expect((await door.board_update(l.id, { url: "https://evil.example/x", list_theme: "list" })).ok).toBe(false); // 링크에 목록 칸 없음
    ok(await door.board_update(l.id, { url: "https://example.org/", new_tab: true }));
    expect((await door.board_update(l.id, { url: "data:text/html,1" })).ok).toBe(false);
    ok(await door.link_delete(l.id));
    expect(getDb().boards.some((b) => b.id === l.id)).toBe(false);
    expect((await door.link_delete(BOARDS.diary)).ok).toBe(false); // 게시판은 링크 지우기로 못 지움
  });
  it("메뉴 순서는 메뉴에 있는 것 전부여야 해요", async () => {
    as("owner");
    const ids = ok(await door.board_admin_list()).map((b) => b.id);
    expect((await door.board_order(ids.slice(1))).ok).toBe(false);
    expect((await door.board_order([...ids, "b-none"])).ok).toBe(false);
    expect((await door.board_order([ids[0], ...ids.slice(0, -1)])).ok).toBe(false);
    const rev = [...ids].reverse();
    ok(await door.board_order(rev));
    expect(ok(await door.board_admin_list()).map((b) => b.id)).toEqual(rev);
  });
  it("지우기 = 글째 휴지통 → 휴지통에서 되살리면 메뉴 맨 아래로", async () => {
    as("owner");
    const r = ok(await door.board_delete(BOARDS.diary));
    expect(r.count).toBeGreaterThan(0);
    expect(row(BOARDS.diary).deleted_at).not.toBeNull();
    as("guest");
    expect(ok(await door.list_boards()).some((b) => b.id === BOARDS.diary)).toBe(false);
    as("owner");
    const trash = ok(await door.trash_list());
    expect(trash.some((t) => t.id === BOARDS.diary && t.kind === "board")).toBe(true);
    ok(await door.trash_restore([BOARDS.diary]));
    const list = ok(await door.board_admin_list());
    expect(list.at(-1)!.id).toBe(BOARDS.diary);
  });
  it("좁힌 게시판의 넓게 남은 포스팅 글도 제목은 고쳐요(넓히기만 막힘)", async () => {
    as("member1");
    const p = ok(await door.post_create(BOARDS.diary, { title: "누구나 글", vis: "all", tags: [], body: "본문" }));
    as("owner");
    ok(await door.board_update(BOARDS.diary, { view: "member" }));
    as("member1");
    ok(await door.post_update(p.id, { title: "고친 제목", vis: "all", tags: [], body: "본문" }));
    expect(getDb().posts.find((x) => x.id === p.id)!.title).toBe("고친 제목");
    ok(await door.post_update(p.id, { title: "고친 제목", vis: "member", tags: [], body: "본문" }));
    expect(await door.post_update(p.id, { title: "고친 제목", vis: "all", tags: [], body: "본문" })).toMatchObject({ ok: false });
  });
  it("목록 글꼴은 기본 글꼴 넷만 · 프로필 · 페어에만", async () => {
    as("owner");
    ok(await door.board_update(BOARDS.card, { list_font: { name: "serif", body: null } }));
    expect(row(BOARDS.card).list_font).toEqual({ name: "serif", body: null });
    expect((await door.board_update(BOARDS.card, { list_font: { name: "'x';}", body: null } })).ok).toBe(false);
    expect((await door.board_update(BOARDS.diary, { list_font: { name: "serif", body: null } })).ok).toBe(false);
  });
});

/* ── 테마 팩 ───────────────────────────────────────────── */

describe("zip 읽기 — 받은 파일은 믿지 않아요", () => {
  const enc = new TextEncoder();
  const lim = { maxBytes: 1_000_000, maxEntries: 10, maxTotal: 1_000_000, maxRatio: 200, allow: packNameOk };
  it("우리가 만든 zip을 그대로 읽고 · 허용 목록에 없는 이름 · 폴더 밖 이름은 건너뛰어요", async () => {
    const z = makeZip(
      [
        { name: "manifest.json", data: enc.encode("{}") },
        { name: "files/f1.png", data: new Uint8Array([1, 2, 3]) },
        { name: "../evil.json", data: enc.encode("x") },
        { name: "files/f2.svg", data: enc.encode("<svg/>") },
        { name: "/abs.json", data: enc.encode("x") },
      ],
      new Date(),
      { keepPaths: true },
    );
    const r = await readZip(z, lim);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([...r.files.keys()].sort()).toEqual(["files/f1.png", "manifest.json"]);
    expect(r.skipped.sort()).toEqual(["../evil.json", "/abs.json", "files/f2.svg"]);
  });
  it("크기 · 항목 수 · 망가진 파일 · CRC가 다르면 거절", async () => {
    const z = makeZip([{ name: "theme.json", data: enc.encode("{}") }], new Date(), { keepPaths: true });
    expect(await readZip(z, { ...lim, maxBytes: 10 })).toMatchObject({ ok: false, why: "size" });
    const many = makeZip(Array.from({ length: 12 }, (_, i) => ({ name: `files/f${i}.png`, data: new Uint8Array([i]) })), new Date(), { keepPaths: true });
    expect(await readZip(many, lim)).toMatchObject({ ok: false, why: "entries" });
    expect(await readZip(new Uint8Array([1, 2, 3, 4]), lim)).toMatchObject({ ok: false, why: "format" });
    const bad = z.slice();
    bad[30 + "theme.json".length]! ^= 0xff; // 내용 한 바이트를 바꿈
    expect(await readZip(bad, lim)).toMatchObject({ ok: false, why: "crc" });
  });
  it("부풀린 묶음(압축 비율 · 푼 크기 합)은 거절", async () => {
    const big = new Uint8Array(200_000); // 0만 → 아주 작게 눌림
    const cs = new CompressionStream("deflate-raw");
    const packed = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(cs)).arrayBuffer());
    // deflate로 눌린 항목 하나짜리 zip을 손으로 만들어요
    const { crc32 } = await import("@/lib/media/zip");
    const name = enc.encode("theme.json");
    const crc = crc32(big);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(8, 8, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, packed.length, true);
    lh.setUint32(22, big.length, true);
    lh.setUint16(26, name.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(10, 8, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, packed.length, true);
    cd.setUint32(24, big.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, 0, true);
    const localLen = 30 + name.length + packed.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    end.setUint32(12, 46 + name.length, true);
    end.setUint32(16, localLen, true);
    const zip = new Uint8Array([...new Uint8Array(lh.buffer), ...name, ...packed, ...new Uint8Array(cd.buffer), ...name, ...new Uint8Array(end.buffer)]);
    expect(await readZip(zip, { ...lim, maxRatio: 1000, maxTotal: 300_000 })).toMatchObject({ ok: true });
    expect(await readZip(zip, { ...lim, maxRatio: 50 })).toMatchObject({ ok: false, why: "bomb" });
    expect(await readZip(zip, { ...lim, maxRatio: 1000, maxTotal: 1000 })).toMatchObject({ ok: false, why: "bomb" });
  });
});

describe("테마 팩 겉봉 · 안의 값", () => {
  it("표식 · 큰 버전 · 필요한 엔진 버전이 틀리면 하나도 안 가져와요", () => {
    const m = { magic: PACK_MAGIC, kind: "theme", spec: "1.0", engine_min: ENGINE_VERSION, files: [] };
    expect(checkManifest(m).ok).toBe(true);
    expect(checkManifest({ ...m, magic: "NOPE" })).toMatchObject({ ok: false, why: "magic" });
    expect(checkManifest({ ...m, kind: "backup" })).toMatchObject({ ok: false, why: "magic" });
    expect(checkManifest({ ...m, spec: "2.0" })).toMatchObject({ ok: false, why: "spec" });
    expect(checkManifest({ ...m, spec: "1.7" }).ok).toBe(true); // 같은 큰 버전
    expect(checkManifest({ ...m, engine_min: "99.0.0" })).toMatchObject({ ok: false, why: "engine", need: "99.0.0" });
    expect(checkManifest({ ...m, files: Array.from({ length: PACK_MAX.files + 1 }, () => ({})) })).toMatchObject({ ok: false });
    expect(versionLess("0.1.0", "0.2.0")).toBe(true);
    expect(versionLess("1.0.0", "0.9.9")).toBe(false);
  });
  it("만든 사람 글은 글자로만 · 길이 끝 · 이상한 파일 줄은 빼요", () => {
    const r = checkManifest({ magic: PACK_MAGIC, kind: "theme", spec: "1.0", engine_min: "0.0.1", credit: { by: "<script>alert(1)</script>", terms: "a‮b".repeat(200), from: 3 }, files: [{ id: "f1", path: "files/f1.png", kind: "image", sha256: "a".repeat(64) }, { id: "f2", path: "../x.png", kind: "image", sha256: "a".repeat(64) }, { id: "f3", path: "files/f3.svg", kind: "image", sha256: "a".repeat(64) }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.credit.by).toBe("<script>alert(1)</script>"); // 글자 그대로(화면은 글자로만 그림)
    expect([...r.value.credit.terms].length).toBeLessThanOrEqual(200);
    expect(r.value.credit.terms).not.toContain("‮");
    expect(r.value.credit.from).toBe("");
    expect(r.value.files.map((f) => f.id)).toEqual(["f1"]);
  });
  it("JSON 깊이 · 길이 끝", () => {
    expect(safeJson('{"a":1}')).toEqual({ a: 1 });
    expect(safeJson("[".repeat(40) + "]".repeat(40))).toBeNull();
    expect(safeJson("{", 10)).toBeNull();
    expect(safeJson("x".repeat(20), 10)).toBeNull();
  });
  it("위젯 줄은 앞에서 THEME_WIDGETS_MAX개까지만 읽어요 — 넘는 수를 한 줄로 알려요(SEC1 · 27 문서 8장 ⑥)", () => {
    const many = (n: number, kind: string) => Array.from({ length: n }, (_, i) => ({ kind, name: `w${i}` }));
    const r = readPackData({ v: 1, theme: { name: "팩" }, widgets: many(THEME_WIDGETS_MAX + 5, "notice") }, () => null, "팩")!;
    expect(r.widgets).toHaveLength(THEME_WIDGETS_MAX);
    expect(r.widgets.at(-1)!.name).toBe(`w${THEME_WIDGETS_MAX - 1}`);
    expect(r.notes).toContainEqual({ kind: "widgets", n: 5 });
    // 모르는 종류만 수만 줄이어도 알림 줄이 그만큼 늘지 않아요
    const junk = readPackData({ v: 1, theme: { name: "팩" }, widgets: many(50_000, "rocket") }, () => null, "팩")!;
    expect(junk.widgets).toHaveLength(0);
    expect(junk.notes.length).toBeLessThanOrEqual(THEME_WIDGETS_MAX + 1);
    expect(junk.notes).toContainEqual({ kind: "widgets", n: 50_000 - THEME_WIDGETS_MAX });
    // 딱 그 수면 알림 없음
    expect(readPackData({ v: 1, theme: { name: "팩" }, widgets: many(THEME_WIDGETS_MAX, "notice") }, () => null, "팩")!.notes).toEqual([]);
    // 다른 홈의 백업: 테마마다 따로 세요
    const rows = [...many(THEME_WIDGETS_MAX + 3, "notice").map((w) => ({ ...w, theme_id: "t-a" })), ...many(2, "notice").map((w) => ({ ...w, theme_id: "t-b" }))];
    const c = capThemeWidgets(rows);
    expect(c.cut).toBe(3);
    expect(c.kept.filter((w) => w.theme_id === "t-a")).toHaveLength(THEME_WIDGETS_MAX);
    expect(c.kept.filter((w) => w.theme_id === "t-b")).toHaveLength(2);
  });
  it("모르는 위젯 · 레이아웃 · 효과 · 색 · 소리는 처음 값으로 · 사람 쪽 칸은 떨어져 나가요", () => {
    const raw = {
      v: 1,
      role: "owner",
      theme: { name: "팩", colors: { bg: "red", sf: "#FFFFFF", tx: "#000000", ac: "#123456" }, font: { body: { google: "Gowun'); x" }, title: "comic" }, shadow: "9", wall: { kind: "lava", photos: [{ file: "f1" }, { file: "f9" }, { album_post: "p" }] }, fx: { p: "unicorn", f: "noise" }, bgm: { url: "https://evil.example/x" }, sfx: "boom", delegate: { info: true }, guest_dday: true },
      widgets: [{ kind: "rocket", layout: "x" }, { kind: "banner", layout: "nope", cfg: { slides: [{ img: { file: "f1" }, cap: "a", link: "javascript:x" }] } }, { kind: "theme", layout: "list", cfg: { pics: { self: { img: { file: "f1" } } } } }],
      stickers: [{ id: "s1", img: { file: "f2" }, name: "스" }],
      placed_stickers: [{ sticker: "s1", x: -50, y: 99999, w: 9999, rot: 999 }, { sticker: "s9", x: 1, y: 1 }],
    };
    const files = (id: string) => (id === "f1" ? { id: "home-1", kind: "image" as const } : id === "f2" ? { id: "home-2", kind: "font" as const } : null);
    const r = readPackData(raw, files, "팩")!;
    expect(r.theme.colors.bg).not.toBe("red");
    expect(r.theme.colors.sf).toBe("#ffffff");
    expect(r.theme.font.body).toBe("sans");
    expect(r.theme.font.title).toBe("sans");
    expect(r.theme.shadow).toBe("4");
    expect(r.theme.wall).toEqual({ kind: "grid", photos: [{ file: "home-1" }], look: [] });
    expect(r.theme.fx.p).toBe("none");
    expect(r.theme.bgm.url).toBe("");
    expect(r.theme.sfx).toBe("none");
    expect(JSON.stringify(r)).not.toContain("delegate");
    expect(JSON.stringify(r)).not.toContain("guest_dday");
    expect(JSON.stringify(r)).not.toContain("owner");
    expect(r.widgets.map((w) => w.kind)).toEqual(["banner", "theme"]);
    expect(r.widgets[0]!.layout).toBe("web");
    expect(r.notes).toEqual(expect.arrayContaining([{ kind: "widget_kind", what: "rocket" }, { kind: "layout", what: "banner" }, { kind: "effects", n: 1 }]));
    // 글꼴 파일을 스티커 그림 칸에 끼우면 빠져요 → 스티커 · 붙인 자리도 없음
    expect(r.stickers).toEqual([]);
    expect(r.placed).toEqual([]);
  });
  it("내보내기: 꾸밈 파일만 · 앨범 사진 · 주소 · 게시판 연결 · 디데이는 빠지고 파일 번호는 팩 번호로", () => {
    const d = getDb();
    const theme = d.themes.find((t) => t.id === THEMES.paper)!;
    const widgets = [
      { ...d.widgets[0]!, theme_id: theme.id, kind: "banner" as const, deleted_at: null, cfg: { slides: [{ img: { file: "decor-1" }, cap: "a", link: "https://x.example" }, { img: { album_post: "p-1" }, cap: "b", link: "/b/x" }] } },
      { ...d.widgets[0]!, theme_id: theme.id, kind: "gallery" as const, deleted_at: null, cfg: { src: "album", board: "b-album", mine: [] } },
      { ...d.widgets[0]!, theme_id: theme.id, kind: "dday" as const, deleted_at: null, cfg: { show: ["dd-1"], photo: { "dd-1": { on: true, img: { file: "dday-1" } } } } },
      { ...d.widgets[0]!, theme_id: "other", kind: "banner" as const, deleted_at: null, cfg: {} },
    ];
    const out = exportPack({ theme: { ...theme, wall: { kind: "photo", photos: [{ file: "decor-1" }, { file: "post-1" }] } }, widgets, placed: [], stickers: [], fileOk: (id) => (id.startsWith("decor") ? "image" : null) });
    const text = JSON.stringify(out.data);
    expect(text).not.toContain("decor-1");
    expect(text).not.toContain("post-1");
    expect(text).not.toContain("p-1");
    expect(text).not.toContain("x.example");
    expect(text).not.toContain("b-album");
    expect(text).not.toContain("dd-1");
    expect(out.files).toEqual([{ packId: "f1", fileId: "decor-1", kind: "image" }]);
    expect(out.dropped).toMatchObject({ album: 1, urls: 2, boards: 1 });
    expect(out.data.widgets).toHaveLength(3);
    expect(mapRefs({ a: [{ file: "x" }, { album_post: "y" }] }, () => null)).toEqual({ a: [] });
  });
});

describe("테마 팩 문 — 누가 · 무엇이 남나", () => {
  it("손님 · 승인 대기 · 세계 전용 · 멤버 · 맡기기를 끈 공동 작성자는 내보내기 · 가져오기가 막혀요", async () => {
    for (const who of NOT_STAFF) {
      as(who);
      expect((await door.theme_export(THEMES.paper)).ok).toBe(false);
      expect((await door.theme_import({ data: { theme: {} } })).ok).toBe(false);
    }
    as("co");
    mutate((d) => void (d.home_private.delegates.theme = false));
    expect((await door.theme_export(THEMES.paper)).ok).toBe(false);
    expect((await door.theme_import({ data: { theme: {} } })).ok).toBe(false);
  });
  it("내보낸 팩에 글 · 일정 · 디데이 · 배너 링크 · 컬러 세트 · 멤버가 없어요(D7 K2)", async () => {
    as("owner");
    const e = ok(await door.theme_export(THEMES.paper));
    const text = JSON.stringify(e);
    const d = getDb();
    for (const p of d.posts.slice(0, 20)) expect(text).not.toContain(p.id);
    for (const ev of d.calendar_events) expect(text).not.toContain(ev.name);
    for (const m of d.members) expect(text).not.toContain(m.login_id);
    for (const s of d.color_sets) expect(text).not.toContain(s.id);
    for (const b of d.link_banners) if (b.url) expect(text).not.toContain(b.url);
    expect(text).not.toContain("CANARY");
    for (const f of e.files) expect(d.files.find((x) => x.id === f.fileId)!.state).toBe("decor");
  });
  it("가져오기: 늘 새 테마 · 대표 그대로 · 같은 이름이면 2 · 내가 올린 임시 파일만 · 남의 파일은 빠짐", async () => {
    as("owner");
    const before = getDb().home_public.main_theme;
    const exp = ok(await door.theme_export(THEMES.paper));
    tempFile("mine-1", PEOPLE.owner);
    tempFile("others-1", PEOPLE.co);
    tempFile("posted-1", PEOPLE.owner, "image/png", "post");
    const data = structuredClone(exp.data) as typeof exp.data;
    data.theme.wall = { kind: "photo", photos: [{ file: "f90" }, { file: "f91" }, { file: "f92" }] };
    const got = ok(await door.theme_import({ data, title: exp.title, files: { f90: "mine-1", f91: "others-1", f92: "posted-1" } }));
    expect(got.theme.id).not.toBe(THEMES.paper);
    expect(got.theme.name).toBe(`${exp.title} 2`);
    expect(got.theme.wall.photos).toEqual([{ file: "mine-1" }]);
    expect(getDb().files.find((f) => f.id === "mine-1")!.state).toBe("decor");
    expect(getDb().files.find((f) => f.id === "others-1")!.state).toBe("temp");
    expect(getDb().home_public.main_theme).toBe(before);
    expect(getDb().widgets.filter((w) => w.theme_id === got.theme.id).length).toBe(exp.data.widgets.length);
    // 손님도 새 테마의 바탕 그림을 읽어요(꾸밈 = 공개 통)
    as("guest");
    expect((await door.file_url({ file: "mine-1" })).ok).toBe(true);
  });
  it("테마 수 끝 · 이상한 자료", async () => {
    as("owner");
    expect(await door.theme_import({ data: "x" })).toMatchObject({ ok: false, error: "invalid" });
    mutate((d) => {
      const t = d.themes[0]!;
      for (let i = d.themes.length; i < 20; i++) d.themes.push({ ...structuredClone(t), id: `t-fill-${i}`, name: `채움 ${i}`, ord: 100 + i });
    });
    expect(await door.theme_import({ data: { theme: {} } })).toMatchObject({ ok: false, error: "blocked", reason: "theme_full" });
  });
});
