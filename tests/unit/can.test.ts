import { describe, expect, it } from "vitest";
import { can, type Action } from "@/lib/auth/can";
import type { Answer, BoardTarget, PostTarget, TrashTarget, Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";

/**
 * 권한 함수의 답안지 — D2 4장 표를 그대로 옮긴 시험이에요(D7 정답지의 "화면 쪽 절반").
 * 칸 순서: 손(손님) · 대(승인 대기) · 세(세계 전용 멤버) · 멤1(글쓴이) · 멤2 · 공(공동 작성자 · 스위치 다 켬) · 주(주인)
 * 답: ok · hidden · notfound · blocked:<까닭>
 */

const allOn = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;
const allOff = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, false])) as Record<DelegateKey, boolean>;

const person = (id: string | null, role: Role, delegate = allOff): Viewer => ({ id, role, delegate });
const P = {
  손: person(null, "guest"),
  대: person("p1", "pending"),
  세: person("w1", "world_only"),
  멤1: person("m1", "member"),
  멤2: person("m2", "member"),
  공: person("c1", "co", allOn),
  주: person("o1", "owner"),
};
const COLS = ["손", "대", "세", "멤1", "멤2", "공", "주"] as const;
type Col = (typeof COLS)[number];

/** 공동 작성자의 스위치를 몇 개만 켠 사람 */
const coWith = (...keys: DelegateKey[]) =>
  person("c1", "co", { ...allOff, ...Object.fromEntries(keys.map((k) => [k, true])) } as Record<DelegateKey, boolean>);

const show = (a: Answer) => (a.result === "blocked" ? `blocked:${a.reason}` : a.result);

function board(over: Partial<BoardTarget> = {}): BoardTarget {
  return { id: "b", kind: "posting", view: "all", write: "member", comments: "on", show_pw: "lock", show_member: "lock", deleted: false, ...over };
}
function post(over: Partial<PostTarget> = {}): PostTarget {
  return { id: "p", board: board(), author_id: "m1", author_is_owner: false, vis: "all", deleted: false, unlocked: false, comments_on: true, comment_photos: true, ...over };
}

/** 한 줄 = 칸마다 답. 칸을 다 적지 않으면 시험이 실패해요(빠뜨리지 않게) */
function expectRow(label: string, ask: (v: Viewer) => Answer, want: Record<Col, string>) {
  it(label, () => {
    const got = Object.fromEntries(COLS.map((c) => [c, show(ask(P[c]))]));
    expect(got).toEqual(want);
  });
}
const all = (s: string) => Object.fromEntries(COLS.map((c) => [c, s])) as Record<Col, string>;

describe("4-1 ① 게시판 보기", () => {
  expectRow("누구나", (v) => can(v, "board.view", board({ view: "all" })), all("ok"));
  expectRow("멤버부터", (v) => can(v, "board.view", board({ view: "member" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("공동 작성자부터", (v) => can(v, "board.view", board({ view: "co" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("지워진 게시판", (v) => can(v, "board.view", board({ deleted: true })), all("notfound"));
  expectRow("세계형을 끈 홈의 세계형 게시판", (v) => can(v, "board.view", board({ kind: "world" })), all("hidden"));
  expectRow("세계형을 켠 홈의 세계형 게시판 — 다른 게시판과 같은 '볼 수 있는 사람'", (v) => can(v, "board.view", board({ kind: "world", view: "member", world_on: true })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("세계형 게시판에 글 쓰기 — 누구도(세계는 글이 아니에요)", (v) => can(v, "post.create", board({ kind: "world", write: "member", world_on: true })), all("hidden"));
});

describe("4-1 ② 글 열기 (게시판은 누구나)", () => {
  expectRow("전체 공개", (v) => can(v, "post.view", post({ vis: "all" })), all("ok"));
  expectRow("멤버 공개", (v) => can(v, "post.view", post({ vis: "member" })), { 손: "blocked:login", 대: "blocked:login", 세: "blocked:login", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("비밀번호 — 안 풂", (v) => can(v, "post.view", post({ vis: "password" })), { 손: "blocked:password", 대: "blocked:password", 세: "blocked:password", 멤1: "ok", 멤2: "blocked:password", 공: "blocked:password", 주: "ok" });
  expectRow("비밀번호 — 풂", (v) => can(v, "post.view", post({ vis: "password", unlocked: true })), all("ok"));
  expectRow("비공개(공동 작성자도 없는 글)", (v) => can(v, "post.view", post({ vis: "private" })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "ok", 멤2: "notfound", 공: "notfound", 주: "ok" });
  expectRow("휴지통에 간 글", (v) => can(v, "post.view", post({ deleted: true })), all("notfound"));
  expectRow("게시판이 먼저 — 멤버부터 게시판의 자기 글도 게시판 권한대로", (v) => can(v, "post.view", post({ board: board({ view: "co" }), author_id: "m1" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("나간 멤버의 비공개 글은 주인만", (v) => can(v, "post.view", post({ vis: "private", author_id: null })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "notfound", 공: "notfound", 주: "ok" });
});

describe("4-1 목록의 한 줄 (잠금 표시 / 숨기기)", () => {
  expectRow("멤버 공개 · 잠금 표시", (v) => can(v, "post.list", post({ vis: "member" })), { 손: "blocked:login", 대: "blocked:login", 세: "blocked:login", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("멤버 공개 · 숨기기", (v) => can(v, "post.list", post({ vis: "member", board: board({ show_member: "hide" }) })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("비밀번호 · 숨기기(주소로 열면 창은 뜸)", (v) => can(v, "post.list", post({ vis: "password", board: board({ show_pw: "hide" }) })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "ok" });
  it("비밀번호 · 숨기기 게시판의 글도 주소로 열면 비밀번호 창", () => {
    expect(show(can(P.멤2, "post.view", post({ vis: "password", board: board({ show_pw: "hide" }) })))).toBe("blocked:password");
  });
});

describe("4-2 글 쓰기 · 고치기 · 지우기", () => {
  expectRow("새 글 — 멤버까지", (v) => can(v, "post.create", board({ write: "member" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("새 글 — 공동 작성자까지", (v) => can(v, "post.create", board({ write: "co" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("새 글 — 주인만", (v) => can(v, "post.create", board({ write: "owner" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "ok" });
  expectRow("고치기 = 쓴 사람만(주인도 남의 글은 못 고침)", (v) => can(v, "post.edit", post()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "hidden" });
  expectRow("남의 비공개 글 고치기는 없는 글", (v) => can(v, "post.edit", post({ vis: "private" })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "ok", 멤2: "notfound", 공: "notfound", 주: "hidden" });
  expectRow("휴지통으로 — 멤버의 글", (v) => can(v, "post.trash", post()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("휴지통으로 — 주인의 글(공동 작성자는 못 지움)", (v) => can(v, "post.trash", post({ author_id: "o1", author_is_owner: true })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "ok" });
  expectRow("휴지통으로 — 안 푼 비밀번호 글도 공동 작성자가 지움(D7 9장 4번)", (v) => can(v, "post.trash", post({ vis: "password" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("휴지통으로 — 남의 비공개 글", (v) => can(v, "post.trash", post({ vis: "private" })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "ok", 멤2: "notfound", 공: "notfound", 주: "ok" });
  expectRow("투두 항목은 쓸 수 있는 사람이 남의 것도 고침(D2 8장 13번)", (v) => can(v, "post.edit", post({ board: board({ kind: "todo" }) })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("쓰던 글은 본인만(주인도 못 봄)", (v) => can(v, "draft.own", { owner_id: "m1" }), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "hidden" });
  expectRow("사진 올리기는 승인된 사람만(F4 · D8 3-2)", (v) => can(v, "file.upload"), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("안 붙은 사진 · 쓰던 글의 사진은 올린 본인만(주인도 못 봄 — X1-15)", (v) => can(v, "file.own", { owner_id: "m1" }), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "hidden" });
  expectRow("TRPG 로그 가져오기 · 리플레이북 = 그 세션을 고칠 수 있는 사람", (v) => can(v, "book.make", post({ board: board({ kind: "session" }) })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "hidden" });

  it("공개 범위 칸 — 게시판보다 넓게 못 엶(D4 3-5)", () => {
    const pick = (view: BoardTarget["view"], vis: PostTarget["vis"]) => show(can(P.주, "post.vis_choice", { board: board({ view }), vis }));
    expect(pick("all", "all")).toBe("ok");
    expect(pick("member", "all")).toBe("blocked:board_narrower");
    expect(pick("member", "member")).toBe("ok");
    expect(pick("co", "all")).toBe("ok"); // 이 게시판에서는 "공동 작성자만"
    expect(pick("co", "member")).toBe("blocked:board_narrower");
    expect(pick("co", "private")).toBe("ok");
  });

  it("다른 버전은 내 카드끼리만(D7 10장 ①)", () => {
    const card = (author: string) => post({ board: board({ kind: "card" }), author_id: author });
    expect(show(can(P.멤1, "link.manage", { kind: "version", from: card("m1"), to: card("m1") }))).toBe("ok");
    expect(show(can(P.멤1, "link.manage", { kind: "version", from: card("m1"), to: card("m2") }))).toBe("hidden");
    expect(show(can(P.멤1, "link.manage", { kind: "card_log", from: card("m1"), to: post({ author_id: "m2" }) }))).toBe("ok");
    expect(show(can(P.멤1, "link.manage", { kind: "related", from: post(), to: post({ author_id: "m2", vis: "private" }) }))).toBe("hidden");
  });
});

describe("4-3 댓글", () => {
  const comment = (over: { author_id?: string | null; author_is_owner?: boolean; guest?: boolean } = {}) => ({ post: post(), author_id: "m1", author_is_owner: false, guest: false, ...over });
  expectRow("쓰기 — 댓글 켬 · 읽을 수 있는 글", (v) => can(v, "comment.create", { post: post(), flooded: false }), all("ok"));
  expectRow("쓰기 — 게시판 댓글 끔", (v) => can(v, "comment.create", { post: post({ board: board({ comments: "off" }) }), flooded: false }), all("hidden"));
  expectRow("쓰기 — 글의 댓글 받기 끔", (v) => can(v, "comment.create", { post: post({ comments_on: false }), flooded: false }), all("hidden"));
  expectRow("쓰기 — 포스팅형이 아닌 글", (v) => can(v, "comment.create", { post: post({ board: board({ kind: "album" }) }), flooded: false }), all("hidden"));
  expectRow("쓰기 — 손님 도배", (v) => can(v, "comment.create", { post: post(), flooded: true }), { 손: "blocked:flood", 대: "blocked:flood", 세: "blocked:flood", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("읽기 — 안 푼 비밀번호 글의 댓글", (v) => can(v, "comment.view", post({ vis: "password" })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "ok" });
  expectRow("고치기 = 쓴 멤버만(남의 댓글은 주인도 못 고침)", (v) => can(v, "comment.edit", comment()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "hidden", 주: "hidden" });
  expectRow("지우기 — 멤버의 댓글", (v) => can(v, "comment.delete", comment()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("지우기 — 주인의 댓글", (v) => can(v, "comment.delete", comment({ author_id: "o1", author_is_owner: true })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "ok" });
  expectRow("지우기 — 손님 댓글", (v) => can(v, "comment.delete", comment({ author_id: null, guest: true })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "ok", 주: "ok" });
  expectRow("댓글 사진은 로그인한 멤버부터(D4 11장 5번)", (v) => can(v, "comment.photo", post()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
});

describe("메모 타래", () => {
  const thread = (over: Partial<PostTarget> = {}) => post({ board: board({ kind: "memo" }), ...over });
  expectRow("잇기 = 그 게시판에 쓸 수 있는 사람", (v) => can(v, "memo.append", thread()), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("완결한 타래에 잇기는 막힘", (v) => can(v, "memo.append", thread({ memo_done: true })), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "blocked:memo_done", 멤2: "blocked:memo_done", 공: "blocked:memo_done", 주: "blocked:memo_done" });
  expectRow("첫 메모는 따로 못 지움", (v) => can(v, "memo.entry_delete", { post: thread(), author_id: "m1", author_is_owner: false, first: true }), all("hidden"));
  expectRow("남의 낱장 고치기는 쓴 사람만", (v) => can(v, "memo.entry_edit", { post: thread(), author_id: "m2", author_is_owner: false, first: false }), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "ok", 공: "hidden", 주: "hidden" });
});

describe("4-4 · 4-5 꾸미기와 제어판 — 스위치를 다 켠 공동 작성자", () => {
  const ownerAndCo = { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "ok", 주: "ok" };
  const ownerOnly = { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "ok" };
  const plain: Action[] = ["home.info", "theme.manage", "widget.manage", "sticker.manage", "widget.guest_visibility", "board.manage", "board.perm", "board.delete", "board.restore", "member.list", "join.config", "invite.manage", "trash.all", "trash.empty", "backup.create", "backup.import", "backup.log", "admin.misc"];
  for (const a of plain) expectRow(a, (v) => can(v, a as "home.info"), ownerAndCo);
  expectRow("맡기기 화면은 늘 주인만", (v) => can(v, "delegate.manage"), ownerOnly);
  expectRow("관리 기록은 늘 주인만", (v) => can(v, "audit.view"), ownerOnly);
  expectRow("백업 안내의 \"주인에게 알림이 가요\"가 없는 사람은 주인만(F23 가-05)", (v) => can(v, "backup.no_owner_note"), ownerOnly);
  expectRow("제어판 들어가기", (v) => can(v, "admin.enter"), { 손: "hidden", 대: "hidden", 세: "ok", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("내 정보", (v) => can(v, "account.self"), { 손: "hidden", 대: "hidden", 세: "ok", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("탈퇴(주인은 없음)", (v) => can(v, "account.leave"), { 손: "hidden", 대: "hidden", 세: "ok", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "hidden" });
  expectRow("신청 취소는 승인 대기만", (v) => can(v, "account.cancel"), { 손: "hidden", 대: "ok", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "hidden" });
  expectRow("홈의 세계형 설정 — 다 맡은 공동 작성자 · 주인(Y17)", (v) => can(v, "home.world_config"), ownerAndCo);
  expectRow("캘린더 — 손님 스위치 끔", (v) => can(v, "calendar.view", { guest_calendar: false }), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("캘린더 — 손님 스위치 켬", (v) => can(v, "calendar.view", { guest_calendar: true }), all("ok"));
  expectRow("D-day — 손님 스위치 끔", (v) => can(v, "dday.view", { guest_dday: false }), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("알림(종 모양)", (v) => can(v, "notify.own"), { 손: "hidden", 대: "hidden", 세: "ok", 멤1: "ok", 멤2: "ok", 공: "ok", 주: "ok" });
});

describe("3-1 스위치를 하나씩 끈 공동 작성자(D7 I3)", () => {
  const cases: [DelegateKey, Action[]][] = [
    ["info", ["home.info"]],
    ["theme", ["theme.manage", "widget.manage", "sticker.manage", "widget.guest_visibility", "calendar.manage", "dday.manage", "banner.manage", "colorset.manage"]],
    ["boards", ["board.manage", "board.card_order", "board.perm", "board.delete", "board.restore"]],
    ["perm", ["board.perm", "board.delete", "board.restore"]],
    ["approve", ["join.approve"]],
    ["members", ["member.list"]],
    ["join", ["join.config", "invite.manage"]],
    ["trash", ["trash.all", "trash.empty"]],
    ["backup", ["backup.create", "backup.import", "backup.log", "trash.empty"]],
  ];
  for (const [off, actions] of cases) {
    it(`"${off}"를 끄면 그 일만 안 보임`, () => {
      const co = coWith(...DELEGATE_KEYS.filter((k) => k !== off));
      for (const a of actions) expect(show(can(co, a as "home.info")), a).toBe("hidden");
      // 다른 스위치의 일은 그대로 됨
      if (off !== "info") expect(show(can(co, "home.info"))).toBe("ok");
      if (off !== "backup") expect(show(can(co, "backup.create"))).toBe("ok");
    });
  }

  it("스위치를 다 끈 공동 작성자는 버전 · 공지 · 내 정보 · 내가 지운 것만(D7 I2)", () => {
    const co = coWith();
    expect(show(can(co, "admin.misc"))).toBe("ok");
    expect(show(can(co, "account.self"))).toBe("ok");
    expect(show(can(co, "trash.own"))).toBe("ok");
    for (const a of ["home.info", "theme.manage", "board.manage", "member.list", "join.config", "trash.all", "backup.create"] as const) {
      expect(show(can(co, a)), a).toBe("hidden");
    }
  });
});

describe("3-3 하나만 켜서는 안 되는 일 — 한쪽만 켠 두 경우 모두 거절", () => {
  const pairs: [Action, DelegateKey, DelegateKey][] = [
    ["board.perm", "boards", "perm"],
    ["board.delete", "boards", "perm"],
    ["trash.empty", "trash", "backup"],
  ];
  for (const [a, x, y] of pairs) {
    it(`${a}: ${x}만 / ${y}만 / 둘 다`, () => {
      expect(show(can(coWith(x), a as "board.perm"))).toBe("hidden");
      expect(show(can(coWith(y), a as "board.perm"))).toBe("hidden");
      expect(show(can(coWith(x, y), a as "board.perm"))).toBe("ok");
    });
  }
  it("세계 전용 멤버를 홈 멤버로 올리기: 세계형 홈 설정만 / 멤버 관리만 / 둘 다", () => {
    expect(show(can(coWith("world"), "world.promote"))).toBe("hidden");
    expect(show(can(coWith("members"), "world.promote"))).toBe("hidden");
    expect(show(can(coWith("world", "members"), "world.promote"))).toBe("ok");
    expect(show(can(P.주, "world.promote"))).toBe("ok");
  });
});

describe("2-7 누가 누구의 역할을 바꾸나", () => {
  const t = (id: string, role: Role, to?: Role) => ({ id, role, to });
  it("주인", () => {
    expect(show(can(P.주, "member.role", t("m1", "member", "co")))).toBe("ok");
    expect(show(can(P.주, "member.role", t("c1", "co", "member")))).toBe("ok");
    expect(show(can(P.주, "member.kick", t("c1", "co")))).toBe("ok");
    expect(show(can(P.주, "member.role", t("o1", "owner", "member")))).toBe("hidden"); // 자기 자신
    expect(show(can(P.주, "member.role", t("m1", "member", "world_only")))).toBe("hidden"); // 세계형을 안 쓰는 홈(쓰는 홈은 world-can.test.ts의 Y30)
  });
  it("공동 작성자(멤버 관리)", () => {
    const co = coWith("members");
    expect(show(can(co, "member.kick", t("m1", "member")))).toBe("ok");
    expect(show(can(co, "member.resetcode", t("w1", "world_only")))).toBe("ok");
    expect(show(can(co, "member.role", t("m1", "member", "co")))).toBe("hidden"); // 공동 작성자를 못 만듦
    expect(show(can(co, "member.kick", t("o1", "owner")))).toBe("hidden");
    expect(show(can(co, "member.resetcode", t("c2", "co")))).toBe("hidden");
    expect(show(can(co, "member.resetcode", t("c1", "co")))).toBe("hidden"); // 자기 자신
    expect(show(can(coWith(), "member.kick", t("m1", "member")))).toBe("hidden");
  });
  it("가입 승인", () => {
    expect(show(can(P.주, "join.approve", { to: "co" }))).toBe("ok");
    expect(show(can(coWith("approve"), "join.approve", { to: "member" }))).toBe("ok");
    expect(show(can(coWith("approve"), "join.approve", { to: "co" }))).toBe("hidden");
    expect(show(can(P.주, "join.approve", { to: "world_only" }))).toBe("hidden");
    expect(show(can(coWith(), "join.approve", { to: "member" }))).toBe("hidden");
  });
  it("가입 신청은 손님만 · 받지 않으면 막힘", () => {
    expect(show(can(P.손, "join.apply", { mode: "open" }))).toBe("ok");
    expect(show(can(P.손, "join.apply", { mode: "closed" }))).toBe("blocked:join_closed");
    expect(show(can(P.멤1, "join.apply", { mode: "open" }))).toBe("hidden");
  });
});

describe("4-6 휴지통 (X1-11 포함)", () => {
  const item = (over: Partial<TrashTarget> = {}): TrashTarget => ({ kind: "post", deleted_by: "m2", author_id: "m2", author_is_owner: false, vis: "all", ...over });
  expectRow("남이 지운 글 보기", (v) => can(v, "trash.see", item()), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "ok", 공: "ok", 주: "ok" });
  expectRow("남이 지운 남의 비공개 글(공동 작성자에게 없는 것처럼)", (v) => can(v, "trash.see", item({ vis: "private" })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "ok", 공: "notfound", 주: "ok" });
  expectRow("게시판 줄 영구 삭제는 주인만(X1-11)", (v) => can(v, "trash.purge", item({ kind: "board", deleted_by: "c1", author_id: null })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "notfound", 공: "hidden", 주: "ok" });
  expectRow("게시판 줄 되살리기는 게시판 설정 + 권한 · 지우기", (v) => can(v, "trash.restore", item({ kind: "board", deleted_by: "o1", author_id: null })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "notfound", 공: "ok", 주: "ok" });
  expectRow("게시판이 휴지통에 있는 글 되살리기는 막힘", (v) => can(v, "trash.restore", item({ board_deleted: true })), { 손: "notfound", 대: "notfound", 세: "notfound", 멤1: "notfound", 멤2: "blocked:board_in_trash", 공: "blocked:board_in_trash", 주: "blocked:board_in_trash" });
  it("\"모든 사람의 휴지통\"이 꺼진 공동 작성자는 내가 지운 것만", () => {
    const co = coWith();
    expect(show(can(co, "trash.see", item()))).toBe("notfound");
    expect(show(can(co, "trash.see", item({ deleted_by: "c1" })))).toBe("ok");
  });
});

describe("기기 알림(X1-14)", () => {
  it("로그인 유지 없이 들어오면 보이되 막힘", () => {
    expect(show(can({ ...P.멤1, keepLogin: false }, "push.enable"))).toBe("blocked:need_keep_login");
    expect(show(can({ ...P.멤1, keepLogin: true }, "push.enable"))).toBe("ok");
    expect(show(can(P.손, "push.enable"))).toBe("hidden");
  });
  expectRow("시험 알림 보내기는 주인만(Z38-owner)", (v) => can(v, "push.test"), { 손: "hidden", 대: "hidden", 세: "hidden", 멤1: "hidden", 멤2: "hidden", 공: "hidden", 주: "ok" });
});

describe("정답지에 없는 일", () => {
  it("모르는 일은 막아요(D7 2장 6번)", () => {
    expect(show(can(P.주, "nothing.here" as unknown as "admin.misc"))).toBe("hidden");
  });
});
