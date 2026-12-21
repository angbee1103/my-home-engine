import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, getSession, mutate, setSession } from "@/lib/data/fake/store";

/**
 * F2 — 지우기 세 갈래 · 신청 취소가 가짜 문에서 맞게 도는지.
 * 화면의 [되돌리기]는 "방금 그것만 되살리기"예요(D4 3-1 가) — 지운 사람이 자기가 지운 것을 되살릴 수 있어야 해요.
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("휴지통으로 → 되돌리기", () => {
  it("멤버가 자기 글을 지우고 바로 되돌려요", async () => {
    as("member1");
    expect((await door.post_trash(["p-일기-all"])).ok).toBe(true);
    expect((await door.get_post("p-일기-all")).ok).toBe(false);
    expect((await door.trash_restore(["p-일기-all"])).ok).toBe(true);
    expect((await door.get_post("p-일기-all")).ok).toBe(true);
  });

  it("공동 작성자가 남의 글을 지운 뒤(\"모든 사람의 휴지통\"을 꺼도) 방금 지운 것은 되돌려요", async () => {
    mutateDelegates({ trash: false });
    as("co");
    expect((await door.post_trash(["p-일기-all"])).ok).toBe(true);
    expect((await door.trash_restore(["p-일기-all"])).ok).toBe(true);
  });

  it("댓글을 지우면 답글도 같이 가고, 되돌리면 같이 와요", async () => {
    as("owner");
    const before = await door.list_comments("p-일기-all");
    const all = before.ok ? before.data : [];
    const parent = all.find((c) => all.some((r) => r.parent_id === c.id));
    expect(parent, "답글이 달린 댓글 예시").toBeDefined();
    if (!parent) return;
    const res = await door.comment_delete(parent.id);
    expect(res.ok && res.data.count).toBeGreaterThan(1);
    expect((await door.trash_restore([parent.id])).ok).toBe(true);
    const after = await door.list_comments("p-일기-all");
    expect(after.ok && after.data.length).toBe(all.length);
  });

  it("끝까지 지워도 목록은 멈추지 않고 비어요(R9 ②)", async () => {
    as("owner");
    const list = await door.list_posts(BOARDS.session, { all: true });
    const ids = list.ok ? list.data.rows.map((r) => r.id) : [];
    expect(ids.length).toBeGreaterThan(0);
    expect((await door.post_trash(ids)).ok).toBe(true);
    const empty = await door.list_posts(BOARDS.session, { page: 1 });
    expect(empty.ok && empty.data.rows).toEqual([]);
    expect(empty.ok && empty.data.total).toBe(0);
    expect(empty.ok && empty.data.pages).toBe(1);
  });
});

describe("되돌릴 수 없는 것 — 영구 삭제", () => {
  it("공동 작성자에게 휴지통의 게시판 줄은 영구 삭제가 거절돼요(X1-11)", async () => {
    as("co");
    const t = await door.trash_list();
    const board = t.ok ? t.data.find((x) => x.kind === "board") : undefined;
    expect(board).toBeDefined();
    expect((await door.trash_purge([board!.id])).ok).toBe(false);
    as("owner");
    expect((await door.trash_purge([board!.id])).ok).toBe(true);
  });
});

describe("가입 신청 취소(승인 대기만)", () => {
  it("승인 대기가 취소하면 계정이 지워지고 손님이 돼요", async () => {
    as("pending");
    expect((await door.join_cancel()).ok).toBe(true);
    expect(getSession().id).toBeNull();
    expect(getDb().members.some((m) => m.id === PEOPLE.pending)).toBe(false);
    const v = await door.get_viewer();
    expect(v.ok && v.data.role).toBe("guest");
  });

  it("승인 대기가 아니면 거절해요", async () => {
    for (const who of ["guest", "member1", "co", "owner"] as const) {
      as(who);
      expect((await door.join_cancel()).ok, who).toBe(false);
    }
    expect(getDb().members.length).toBeGreaterThan(0);
  });
});

function mutateDelegates(over: Record<string, boolean>) {
  mutate((d) => Object.assign(d.home_private.delegates, over));
}
