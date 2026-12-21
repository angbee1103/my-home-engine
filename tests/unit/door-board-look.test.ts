import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { BOARD_LOOK_0, checkBoardLook, readBoardLook } from "@/lib/data/boardLook";
import type { Result } from "@/lib/data/types";

/**
 * 게시판 꾸밈(요청 2026-12-04): 색 넷 · 뒷배경(단색 · 사진) — 바꾸는 사람은 주인 · "게시판 설정"을 맡은 공동 작성자만(board.manage) ·
 * 보는 사람은 게시판을 볼 수 있는 누구나(get_board에 실림) · 사진은 내가 올린 떠도는 그림만 이 게시판의 꾸밈 그림으로 · 안 쓰게 되면 지움.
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
const B = BOARDS.diary;
const colors = { bg: "#101820", sf: "#1c2733", tx: "#f2efe6", ac: "#e2b33c" };
const look = (over: Record<string, unknown> = {}) => ({ v: 1, colors, back: { mode: "color", color: "#203040", img: null, dim: 40 }, ...over });

async function uploadGif() {
  const bytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x3b]);
  const t = ok(await door.upload_begin({ name: "뒷배경.gif", type: "image/gif", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/gif" })));
  return ok(await door.upload_finish(t.upload_id));
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("게시판 꾸밈 — 값 (lib/data/boardLook.ts)", () => {
  it("너그럽게 읽기: 모르는 값 · 그림 없는 사진은 홈 테마로 / 엄하게: 색 코드 · 뒷배경 종류 · 덮개 걸음 · 사진에는 그림", () => {
    expect(readBoardLook(null)).toEqual(BOARD_LOOK_0);
    expect(readBoardLook({ colors: { bg: "red" }, back: { mode: "photo", img: null, dim: 33 } })).toEqual(BOARD_LOOK_0);
    expect(readBoardLook(look()).colors).toEqual(colors);
    expect(checkBoardLook(look()).ok).toBe(true);
    expect(checkBoardLook(look({ colors: null })).ok).toBe(true);
    expect(checkBoardLook(look({ colors: { ...colors, tx: "url(x)" } }))).toEqual({ ok: false, field: "colors" });
    expect(checkBoardLook(look({ back: { mode: "video", color: "#000000", img: null, dim: 40 } }))).toEqual({ ok: false, field: "back" });
    expect(checkBoardLook(look({ back: { mode: "color", color: "#000000", img: null, dim: 45 } }))).toEqual({ ok: false, field: "dim" });
    expect(checkBoardLook(look({ back: { mode: "photo", color: "#000000", img: null, dim: 40 } }))).toEqual({ ok: false, field: "img" });
    expect(checkBoardLook(look({ back: { mode: "photo", color: "#000000", img: { pattern: "a" }, dim: 40 } }))).toEqual({ ok: false, field: "img" });
  });

  it("사진 맞춤(B5 고침 2026-12-10): 없는 옛 값은 처음 값 · 있으면 홈 바탕 사진과 같은 칸 넷만 · 범위 밖 · 모르는 맞춤 · 군더더기 칸은 거절", () => {
    const base = { mode: "color", color: "#203040", img: null, dim: 40 };
    const c0 = checkBoardLook(look({ back: base }));
    expect(c0.ok && c0.value.back.pc).toEqual(BOARD_LOOK_0.back.pc);
    expect(c0.ok && c0.value.back.mob).toEqual(BOARD_LOOK_0.back.mob);
    const pc = { fit: "cover", zoom: 150, x: 20.5, y: 80 };
    const mob = { fit: "contain", zoom: 100, x: 50, y: 50 };
    const c1 = checkBoardLook(look({ back: { ...base, pc, mob } }));
    expect(c1.ok && c1.value.back.pc).toEqual(pc);
    expect(c1.ok && c1.value.back.mob).toEqual(mob);
    expect(checkBoardLook(look({ back: { ...base, pc: { ...pc, x: 101 }, mob } }))).toEqual({ ok: false, field: "adj" });
    expect(checkBoardLook(look({ back: { ...base, pc, mob: { ...mob, fit: "stretch" } } }))).toEqual({ ok: false, field: "adj" });
    expect(checkBoardLook(look({ back: { ...base, pc: { ...pc, css: "x" }, mob } }))).toEqual({ ok: false, field: "adj" });
    // 너그럽게 읽기: 모르는 값은 처음 값으로
    expect(readBoardLook(look({ back: { ...base, pc: { fit: "?", zoom: "big" } } })).back.pc).toEqual(BOARD_LOOK_0.back.pc);
    expect(readBoardLook(look({ back: { ...base, mob } })).back.mob).toEqual(mob);
  });
});

describe("게시판 꾸밈 — 문 board_look", () => {
  it("바꾸는 사람: 주인 · 게시판 설정을 맡은 공동 작성자만 / 멤버 · 손님은 거절 · 못 보는 게시판은 없는 것처럼", async () => {
    for (const who of ["guest", "member1", "pending", "world"] as const) {
      as(who);
      expect((await door.board_look(B, look())).ok).toBe(false);
    }
    as("guest");
    expect(await door.board_look(BOARDS.studio, look())).toEqual({ ok: false, error: "notfound" }); // 공동 작성자부터인 게시판
    as("co");
    ok(await door.board_look(B, look()));
    as("owner");
    ok(await door.board_look(B, look({ colors: null })));
    // 보는 사람은 누구나 받아요(게시판을 볼 수 있으면)
    as("guest");
    expect(ok(await door.get_board(B)).look?.back.mode).toBe("color");
  });

  it("사진: 내가 올린 그림 → 이 게시판의 꾸밈 그림(공개) · 남이 올린 그림 · 글 사진은 거절 · 단색으로 바꾸면 그림을 지움", async () => {
    as("member1");
    const mine = await uploadGif();
    as("owner");
    expect(await door.board_look(B, look({ back: { mode: "photo", color: "#000000", img: mine.ref, dim: 40 } }))).toMatchObject({ ok: false, error: "invalid" });
    const postPhoto = getDb().files.find((f) => f.state === "post")!;
    expect((await door.board_look(B, look({ back: { mode: "photo", color: "#000000", img: { file: postPhoto.id }, dim: 40 } }))).ok).toBe(false);
    const gif = await uploadGif();
    const gifId = "file" in gif.ref ? gif.ref.file : "";
    ok(await door.board_look(B, look({ back: { mode: "photo", color: "#000000", img: gif.ref, dim: 60 } })));
    expect(getDb().files.find((f) => f.id === gifId)).toMatchObject({ state: "decor", board_id: B });
    // 손님도 그 그림을 읽어요(꾸밈 그림 = 공개 통)
    as("guest");
    const got = ok(await door.get_board(B));
    expect(got.look?.back).toMatchObject({ mode: "photo", dim: 60, img: gif.ref });
    // 이미 붙은 그림 그대로 다시 저장 → 남음 · 다른 게시판에 그 그림을 쓰려 하면 거절
    as("owner");
    ok(await door.board_look(B, look({ back: { mode: "photo", color: "#000000", img: gif.ref, dim: 20 } })));
    expect(getDb().files.some((f) => f.id === gifId)).toBe(true);
    expect((await door.board_look(BOARDS.session, look({ back: { mode: "photo", color: "#000000", img: gif.ref, dim: 20 } }))).ok).toBe(false);
    ok(await door.board_look(B, look()));
    expect(getDb().files.some((f) => f.id === gifId)).toBe(false);
    expect(ok(await door.get_board(B)).look?.back.img).toBeNull();
  });
});
