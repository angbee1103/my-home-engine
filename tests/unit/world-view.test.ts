import { describe, expect, it } from "vitest";
import { GUEST } from "@/lib/server/door";
import { FONT_STACK, designDefault, designVars, readDesign } from "@/lib/world/design";
import { introFit0, picFit0, readIntroFit, readPicFit } from "@/lib/world/fit";
import { WT } from "@/lib/world/text";
import type { WorldCard, WorldDetail } from "@/lib/world/types";
import { canWatch, enterAct, matches, notesOf, tabOf, tagsOf } from "@/lib/world/view";
import { PLACE, SECS, errorsOf, fieldsOf, say } from "@/features/world/set/fields";
import { FIELD_KEYS } from "@/lib/world/input";

/** 세계 목록의 탭 · 태그 · 안내(시안 10-5)와 세계 설정의 칸 표(11-1) */
const card = (p: Partial<WorldCard> = {}): WorldCard => ({ id: "w", name: "달빛 여관", one: "문이 열려요", status: "live", seat: null, join: "all", spec: "member", max: 10, n: 2, gm: "밤송이", pic: null, pic_fit: picFit0(), bright: "auto", design: designDefault(), created_at: "", apply: null, ...p });
const as = (role: "member" | "world_only" | "guest" | "pending") => ({ ...GUEST, id: role === "guest" ? null : "me", role });
const tags = (role: Parameters<typeof as>[0], p: Partial<WorldCard> = {}) => tagsOf(as(role), card(p), "all").map((t) => t.t);

describe("세계 목록", () => {
  it("탭: 완결은 늘 완결 · 이어진 세계는 내 세계 · 그 밖은 둘러보기", () => {
    expect(tabOf(card({ status: "done", seat: "gm" }))).toBe("done");
    for (const seat of ["gm", "cogm", "in", "invited"] as const) expect(tabOf(card({ seat }))).toBe("mine");
    expect(tabOf(card())).toBe("look");
  });
  it("찾기: 이름 · 한 줄 소개 · GM(없어도 안 깨져요)", () => {
    for (const q of ["달빛", "열려", "밤송", " ", ""]) expect(matches(card(), q), q).toBe(true);
    expect(matches(card({ gm: null }), "밤송")).toBe(false);
  });
  it("태그: 자리 · 참여 방식 · 자리 참 · 구경 · GM 없음", () => {
    expect(tags("member")).toEqual(["진행 중", "참여할 수 있어요"]);
    expect(tags("member", { seat: "cogm", status: "prep" })).toEqual(["준비 중", "공동 GM"]);
    expect(tags("member", { n: 10 })).toEqual(["진행 중", "자리 다 참"]);
    expect(tags("member", { join: "invite", spec: "no" })).toEqual(["진행 중", "초대받은 사람만", "구경 안 됨"]);
    expect(tags("world_only", { spec: "guest" })).toEqual(["진행 중", "초대받아야 참여"]);
    expect(tags("guest", { spec: "guest" })).toEqual(["진행 중"]);
    expect(tags("member", { status: "done", gm: null })).toEqual(["완결", "GM 없음"]);
  });
  it("들어가는 버튼: GM · 참여 중 · 구경 · 완결 · 준비 중과 구경이 막힌 세계에는 없어요", () => {
    const e = (role: Parameters<typeof as>[0], p: Partial<WorldCard> = {}) => {
      const a = enterAct(as(role), card(p), "all");
      return a ? `${a.label}${a.watch ? " (구경)" : ""}` : null;
    };
    expect(e("member", { seat: "gm" })).toBe("들어가기 (GM)");
    expect(e("member", { seat: "gm", status: "prep" })).toBeNull();
    expect(e("member", { seat: "in", spec: "no" })).toBe("들어가기");
    expect(e("world_only", { seat: "in", spec: "no", status: "rest" })).toBe("들어가기");
    expect(e("member")).toBe("구경하기 (구경)");
    expect(e("member", { seat: "invited", spec: "no" })).toBeNull();
    expect([e("guest"), e("guest", { spec: "guest" })]).toEqual([null, "구경하기 (구경)"]);
    expect([e("member", { seat: "in", status: "done" }), e("member", { status: "done" })]).toEqual(["읽기", "읽기 (구경)"]);
  });
  it("안내: 사람과 상태에 맞는 줄만 · 구경은 게시판 범위를 넘지 않아요", () => {
    const n = (role: Parameters<typeof as>[0], p: Partial<WorldCard> = {}) => notesOf(as(role), card(p), "all").map((x) => x.t);
    expect(n("guest", { spec: "guest" })).toEqual([WT.note.guest]);
    expect(n("world_only")).toEqual([WT.note.worldOnly]);
    expect(n("member", { join: "invite", spec: "no", status: "rest" })).toEqual([WT.note.rest, WT.note.inviteOnly, WT.note.noWatch]);
    expect(n("member", { n: 10 })).toEqual([WT.note.full(10, 10)]);
    expect(n("member", { seat: "gm", status: "prep" })).toEqual([WT.note.prep]);
    expect(n("member", { status: "rest", gm: null })[0]).toBe(WT.note.noGm);
    expect(canWatch(as("guest"), card({ spec: "guest" }), "member")).toBe(false);
  });
});

describe("그림 맞춤 · 제목 글꼴", () => {
  it("맞춤: 모르는 값 · 범위 밖은 처음 값이나 끝 값으로 · 빈 묶음 = 한가운데 꽉 채움", () => {
    expect(readPicFit({})).toEqual(picFit0());
    expect(readPicFit({ card: { zoom: 9999, x: -5, y: 33.3 }, hero: "x", more: 1 })).toEqual({ card: { zoom: 300, x: 0, y: 33 }, hero: { zoom: 100, x: 50, y: 50 } });
    expect(readIntroFit({ shape: "url(x)", crop: null })).toEqual(introFit0());
    expect(readIntroFit({ shape: "sq", crop: { zoom: 150, x: 10, y: 90 } })).toEqual({ shape: "sq", crop: { zoom: 150, x: 10, y: 90 } });
  });
  it("제목 글꼴: 안 정하면 본문을 따라가고 · 모르는 값은 안 정한 것으로(옛 묶음도)", () => {
    expect(designVars(designDefault("dodum"))["--w-ft"]).toBe(FONT_STACK.dodum);
    // 밝은 색 세계 · 어두운 색 세계(날짜 칸의 달력 그림이 보이게)
    expect([designVars(designDefault())["--w-scheme"], designVars({ ...designDefault(), style: "sf", pal: "teal" })["--w-scheme"]]).toEqual(["light", "dark"]);
    expect(designVars({ ...designDefault("dodum"), tfont: "batang" })).toMatchObject({ "--w-fn": FONT_STACK.dodum, "--w-ft": FONT_STACK.batang });
    expect(readDesign({ v: 1, font: "plex" }).tfont).toBeNull();
    expect(readDesign({ v: 1, tfont: "'; x" }).tfont).toBeNull();
  });
});

describe("세계 설정의 칸 표", () => {
  const d = { ...card(), intro: "", intro_pic: null, intro_fit: introFit0(), notice_on: false, notice: "", credit: "", per_char: 0, sys_name: "시스템", sys_pic: { t: "mark" }, gm_side: { allow_copy: false, allow_reexport: false } } as unknown as WorldDetail;
  it("모든 칸이 있는 구역 · 작은 탭에 놓였고 · 값이 글로 나와요", () => {
    const f = fieldsOf(d);
    expect(Object.keys(PLACE).sort()).toEqual([...FIELD_KEYS].sort());
    for (const k of FIELD_KEYS) {
      const [sec, sub] = PLACE[k];
      expect((SECS[sec] as readonly string[]).includes(sub), k).toBe(true);
      expect(say(k, f[k]), k).toMatch(/\S/);
      expect(say(k, f[k])).not.toContain("[object");
    }
  });
  it("저장을 막는 것: 고친 빈칸 · 켰는데 빈 주의사항 · 겹친 이름(안 고친 칸은 안 막아요)", () => {
    const f = fieldsOf({ ...d, one: "" });
    expect(errorsOf(f, {}, null)).toEqual({});
    expect(errorsOf({ ...f, one: " " }, { one: { from: "가", to: " " } }, null)).toHaveProperty("one");
    expect(errorsOf({ ...f, notice_on: true }, { notice_on: { from: false, to: true } }, null)).toHaveProperty("notice");
    expect(errorsOf(f, { name: { from: "옛", to: f.name } }, f.name).name).toBe(WT.nameDup);
  });
});
