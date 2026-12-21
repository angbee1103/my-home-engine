import { describe, expect, it } from "vitest";
import { BOARD_KINDS_V1, ROLES, type BoardKind } from "@/lib/config/keys";
import { EMPTY_TEXT, noMatchText } from "@/lib/text/empty";
import { gateContent, gateForAdmin, gateForDoor, type GateKind } from "@/lib/text/gate";
import { BLOCK_KEYS, reasonText } from "@/lib/text/reasons";
import { ROUTES } from "@/lib/routes";

type V1Kind = Exclude<BoardKind, "world">;

describe("빈 화면 글(D4 3-2)", () => {
  it("V1 게시판 일곱 가지 모두 글이 있어요 · 세계형은 없어요", () => {
    expect(Object.keys(EMPTY_TEXT).sort()).toEqual([...BOARD_KINDS_V1].sort());
  });
  it("시안 글 그대로", () => {
    expect(EMPTY_TEXT.posting.none).toBe("아직 글이 없어요.");
    expect(EMPTY_TEXT.album.first).toBe("사진 올리기");
    expect(EMPTY_TEXT.todo.first).toBeNull(); // 맨 위 새 항목 칸이 늘 있음
    expect(noMatchText("posting", { q: "봄" })).toBe('"봄"에 맞는 글이 없어요');
    expect(noMatchText("posting", { tag: "산책" })).toBe("이 태그에 맞는 글이 없어요");
    expect(noMatchText("album")).toBe("맞는 사진이 없어요");
    expect(noMatchText("session")).toBe("맞는 세션이 없어요");
    expect(noMatchText("memo")).toBe("맞는 메모가 없어요");
    expect(noMatchText("todo", { q: "우유" })).toBe('"우유"에 맞는 항목이 없어요');
    expect(noMatchText("todo", { tag: "이번 주" })).toBe("이 태그에는 남은 항목이 없어요");
  });
  it("조사 묶음 글이 없어요", () => {
    for (const k of BOARD_KINDS_V1 as readonly V1Kind[]) {
      for (const t of [EMPTY_TEXT[k].none, noMatchText(k), noMatchText(k, { q: "A" })]) expect(t).not.toMatch(/\(으\)|\(를\)|\(가\)|\(이\)/);
    }
  });
});

describe("보이되 막힘의 까닭(D4 3-8)", () => {
  it("권한 함수가 주는 까닭마다 글이 있어요", () => {
    for (const k of ["password", "login", "board_narrower", "flood", "memo_done", "join_closed", "board_in_trash", "need_keep_login"] as const) {
      expect(reasonText(k).length, k).toBeGreaterThan(0);
    }
  });
  it("게시판보다 넓은 공개 범위의 까닭은 게시판에 맞춰요", () => {
    expect(reasonText("board_narrower", { boardView: "member" })).toBe("이 게시판은 멤버부터 봐요");
    expect(reasonText("board_narrower", { boardView: "co" })).toBe("이 게시판은 공동 작성자부터 봐요");
  });
  it("도배 막기 글의 숫자는 설정값에서", () => {
    expect(reasonText("flood")).toBe("10분 안에 댓글을 5개 넘게 달아서 10분 동안 쓸 수 없어요.");
  });
  it("고른 것 없음은 흐리게만(글 없음)", () => {
    expect(reasonText("none_selected")).toBe("");
    expect(BLOCK_KEYS).toContain("none_selected");
  });
});

describe("못 들어가는 화면 여섯(D4 3-7)", () => {
  it("문이 막은 까닭 + 보는 사람 → 화면", () => {
    expect(gateForDoor("notfound", "owner")).toBe("notfound");
    expect(gateForDoor("notfound", "guest")).toBe("notfound");
    expect(gateForDoor("forbidden", "guest")).toBe("member_only");
    expect(gateForDoor("forbidden", "pending")).toBe("member_only");
    expect(gateForDoor("forbidden", "world_only")).toBe("world_only");
    expect(gateForDoor("forbidden", "member")).toBe("no_access");
  });
  it("제어판: 손님 · 승인 대기만 막힘 화면(멤버 · 세계 전용 멤버는 [내 정보]로 들어감)", () => {
    expect(gateForAdmin("guest")).toBe("admin_login");
    expect(gateForAdmin("pending")).toBe("admin_pending");
    for (const r of ["world_only", "member", "co", "owner"] as const) expect(gateForAdmin(r)).toBeNull();
  });
  it("\"없는 글\"은 누구에게나 똑같은 화면", () => {
    const seen = new Set(ROLES.map((r) => JSON.stringify(gateContent("notfound", { role: r, joinOpen: true }))));
    expect(seen.size).toBe(1);
    const c = gateContent("notfound", { role: "member", joinOpen: true });
    expect(c.title).toBe("글을 찾을 수 없어요");
    expect(c.sub).toBe("지워졌거나 볼 수 없는 글이에요.");
    expect(c.title + c.sub).not.toMatch(/비공개|휴지통/); // 있다는 것을 알리지 않아요
  });
  it("가입을 받지 않으면 [가입 신청]이 없어요 · 손님의 멤버 글 화면 끝에 [홈으로](시안 13-1 · F23 다-03)", () => {
    expect(gateContent("member_only", { role: "guest", joinOpen: true }).actions).toEqual(["login", "join", "home"]);
    expect(gateContent("member_only", { role: "guest", joinOpen: false }).actions).toEqual(["login", "home"]);
    expect(gateContent("admin_login", { role: "guest", joinOpen: false }).actions).toEqual(["login"]);
  });
  it("시안 글 그대로", () => {
    const t = (k: GateKind) => gateContent(k, { role: "guest", joinOpen: true }).title;
    expect(t("member_only")).toBe("멤버에게만 보이는 글이에요");
    expect(t("no_access")).toBe("볼 수 있는 권한이 없어요");
    expect(t("world_only")).toBe("세계 전용 멤버는 이 게시판을 볼 수 없어요");
    expect(t("admin_login")).toBe("로그인이 필요해요");
    expect(t("admin_pending")).toBe("가입 승인을 기다리고 있어요");
    expect(gateContent("admin_pending", { role: "pending", joinOpen: true }).actions).toEqual(["cancel_join"]);
  });
  it("V1에서는 [내 세계로]가 없어요(세계형은 V2)", () => {
    for (const k of ["member_only", "no_access", "notfound", "world_only", "admin_login", "admin_pending"] as GateKind[]) {
      for (const r of ROLES) expect(gateContent(k, { role: r, joinOpen: true }).actions).not.toContain("my_world" as never);
    }
  });
});

describe("버튼이 가는 주소", () => {
  it("로그인 뒤 돌아올 곳은 홈 안의 경로만(D4 15장 D)", () => {
    expect(ROUTES.login("/dev/data?x=1")).toBe("/login?next=%2Fdev%2Fdata%3Fx%3D1");
    expect(ROUTES.login("https://evil.example/")).toBe("/login");
    expect(ROUTES.login("//evil.example")).toBe("/login");
    expect(ROUTES.login("/")).toBe("/login");
  });
});
