import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { can } from "@/lib/auth/can";
import { AUDIT_ACTIONS } from "@/lib/config/keys";
import { AUDIT_TEXT } from "@/lib/text/audit";
import type { MemoInfo, PostItem } from "@/lib/data/types";

/**
 * 백엔드 B7 — 가짜 문 쪽(메모의 본 곳 · 남의 낱장 지우기 기록 · 앨범은 그림 파일만).
 * 서버 문과 같은 답인지는 tests/db/writes2.test.ts가 봐요. 여기서는 DB 없이 도는 몫(가짜 자료의 모양 29 → 30 · 화면 글)을 봐요.
 */
const as = (id: string | null) => {
  setSession({ id, keepLogin: false });
  clearPasses();
};
const memoOf = async (boardId: string, postId: string): Promise<MemoInfo | undefined> => {
  const r = await door.list_posts(boardId, { all: true });
  if (!r.ok) throw new Error("목록");
  return (r.data.rows.find((x) => x.id === postId) as PostItem | undefined)?.memo;
};

beforeEach(() => {
  _resetAllForTests();
  as(PEOPLE.member1);
});

describe("메모의 본 곳(가짜 문)", () => {
  it("29 → 30: 빈 본 곳 목록이 생기고 다른 자료는 그대로 · 처음 모습에는 멤버 1의 한 줄", () => {
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.memo_seen).toEqual([{ member_id: PEOPLE.member1, post_id: "p-memo-walk", seen_at: "2026-11-15T06:00:00.000Z" }]);
    const old = { ...d, v: 29 } as Record<string, unknown>;
    delete old.memo_seen;
    _resetAllForTests();
    writeRaw("local", "v2.fake.db", JSON.stringify(old));
    const up = getDb();
    expect(up.v).toBe(31);
    expect(up.memo_seen).toEqual([]);
    expect(up.posts.length).toBe(d.posts.length);
  });

  it("목록 · 글이 본 곳을 실어요 — 승인된 사람만 · 본 적이 없으면 승인한 때 · 손님 쪽은 칸 없음", async () => {
    expect((await memoOf("b-memo", "p-memo-walk"))?.seen).toBe("2026-11-15T06:00:00.000Z");
    expect((await memoOf("b-memo", "p-memo-idea"))?.seen).toBe(getDb().members.find((m) => m.id === PEOPLE.member1)!.approved_at);
    as(PEOPLE.member2);
    expect((await memoOf("b-memo", "p-memo-walk"))?.seen).toBe(getDb().members.find((m) => m.id === PEOPLE.member2)!.approved_at);
    as(null);
    expect((await memoOf("b-memo", "p-memo-walk"))?.seen).toBeUndefined();
    as(PEOPLE.pending);
    expect((await memoOf("b-memo", "p-memo-walk"))?.seen).toBeUndefined();
    const g = await door.get_post("p-memo-walk");
    expect(g.ok ? g.data.memo?.seen : "못 읽음").toBeUndefined();
  });

  it("memo_seen: 앞으로만 · 마지막 낱장까지만 · 손님 쪽 거절 · 못 읽는 타래는 없음", async () => {
    expect(await door.memo_seen("p-memo-walk", "2099-01-01T00:00:00.000Z"), "그 타래의 안 읽은 알림 한 줄도 읽음(noticed)").toEqual({ ok: true, data: { seen: "2026-11-16T01:00:00.000Z", noticed: 1 } });
    expect(await door.memo_seen("p-memo-walk", "2026-11-01T00:00:00.000Z")).toEqual({ ok: true, data: { seen: "2026-11-16T01:00:00.000Z" } });
    expect(await door.memo_seen("p-memo-walk", 7)).toEqual({ ok: false, error: "invalid", fields: ["at"] });
    as(PEOPLE.member2);
    expect(await door.memo_seen("p-memo-private", "2026-11-16T01:00:00.000Z")).toEqual({ ok: false, error: "notfound" });
    for (const id of [null, PEOPLE.pending]) {
      as(id);
      expect(await door.memo_seen("p-memo-walk", "2026-11-16T01:00:00.000Z")).toEqual({ ok: false, error: "forbidden" });
    }
    expect(getDb().memo_seen.filter((r) => r.member_id === PEOPLE.member1)).toEqual([{ member_id: PEOPLE.member1, post_id: "p-memo-walk", seen_at: "2026-11-16T01:00:00.000Z" }]);
  });

  it("can memo.seen = 승인된 사람(세계 전용 멤버 포함) · 손님 · 승인 대기는 아니요", () => {
    const v = (role: "guest" | "pending" | "world_only" | "member" | "co" | "owner") => ({ id: role === "guest" ? null : "x", role, delegate: {} as never, keepLogin: false });
    expect((["guest", "pending", "world_only", "member", "co", "owner"] as const).map((r) => can(v(r), "memo.seen").result)).toEqual(["hidden", "hidden", "ok", "ok", "ok", "ok"]);
  });
});

describe("남의 메모 낱장 지우기 · 앨범 사진(가짜 문)", () => {
  it("남의 낱장을 지우면 관리 기록 한 줄(memo.remove) · 내 낱장은 안 남아요", async () => {
    as(PEOPLE.owner);
    expect(await door.memo_entry_delete("p-memo-walk-e3")).toEqual({ ok: true, data: { count: 1 } });
    expect(await door.memo_entry_delete("p-memo-walk-e4")).toEqual({ ok: true, data: { count: 1 } });
    expect(getDb().audit_log.map((r) => [r.action, r.meta])).toEqual([["memo.remove", { count: 1 }]]);
    expect(AUDIT_ACTIONS).toContain("memo.remove");
    expect(AUDIT_TEXT.what("memo.remove", null, { count: 1 })).toBe("남의 메모 지우기 · 1개");
  });

  it("앨범 올리기는 그림 파일만 — 영상 파일을 섞으면 통째로 거절(사진은 그대로 떠돌아요)", async () => {
    const at = new Date().toISOString();
    mutate((db) => {
      db.files.push({ id: "f-b7-img", owner_id: PEOPLE.member1, state: "temp", post_id: null, draft_id: null, type: "image/png", bytes: 10, w: 4, h: 3, name: "a.png", created_at: at });
      db.files.push({ id: "f-b7-mov", owner_id: PEOPLE.member1, state: "temp", post_id: null, draft_id: null, type: "video/mp4", bytes: 10, w: 4, h: 3, name: "a.mp4", created_at: at });
    });
    const item = (file: string) => ({ img: { file }, thumb: { zoom: 100, x: 50, y: 50 }, desc: "", tags: [] });
    expect(await door.album_upload("b-album", { vis: "member", items: [item("f-b7-img"), item("f-b7-mov")] })).toEqual({ ok: false, error: "invalid", fields: ["image"] });
    expect(getDb().files.find((f) => f.id === "f-b7-img")!.state).toBe("temp");
    const ok = await door.album_upload("b-album", { vis: "member", items: [item("f-b7-img")] });
    expect(ok.ok).toBe(true);
  });
});
