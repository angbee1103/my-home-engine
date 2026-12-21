import { describe, expect, it } from "vitest";
import { pageWindow } from "@/components/common/list/pageWindow";
import { listDate, shortDate, stampText } from "@/lib/text/date";
import { DRAFT_TEXT, PW_DIALOG, SEARCH_PLACEHOLDER, countWord, memberLockText, perPageText, privateNote, sortLabel, visBadge } from "@/lib/text/list";
import { BOARD_KINDS_V1 } from "@/lib/config/keys";

/** F3의 글 — 시안 글 그대로인지 · 조사 · 숫자가 맞는지 */

describe("비밀번호 창 글(시안 13-1)", () => {
  it("잠김 · 틀림", () => {
    expect(PW_DIALOG.locked).toBe("다섯 번 틀려서 5분 동안 이 글을 열 수 없어요.");
    expect(PW_DIALOG.wrong(3)).toBe("비밀번호가 맞지 않아요. 3번 더 틀리면 5분 동안 못 열어요.");
    expect(countWord(1)).toBe("한");
    expect(countWord(4)).toBe("네");
    expect(countWord(12)).toBe("12");
  });
});

describe("잠금 줄", () => {
  it("멤버 공개 줄: 손님은 로그인 안내 · 승인 대기는 승인 안내 · 세계 전용 멤버는 안내 없음", () => {
    expect(memberLockText("guest")).toBe("멤버에게만 보이는 글이에요 · 로그인하면 볼 수 있어요");
    expect(memberLockText("pending")).toBe("멤버에게만 보이는 글이에요 · 가입이 승인되면 볼 수 있어요");
    expect(memberLockText("world_only")).toBe("멤버에게만 보이는 글이에요");
  });

  it("딱지는 전체 공개가 아닐 때만", () => {
    expect(visBadge("all")).toBeNull();
    expect(visBadge("member")).toBe("멤버 공개");
    expect(visBadge("password")).toBe("비밀번호");
    expect(visBadge("private")).toBe("비공개");
  });
});

describe("공개 범위 칸의 비공개 안내(조사)", () => {
  it("글은 · 사진은 · 페어는 · 세션은", () => {
    expect(privateNote("posting")).toBe("비공개 글은 쓴 사람과 홈 주인에게만 보여요. 공동 작성자도 못 봐요.");
    expect(privateNote("album")).toContain("비공개 사진은 ");
    expect(privateNote("pair")).toContain("비공개 페어는 ");
    expect(privateNote("session")).toContain("비공개 세션은 ");
  });
});

describe("목록 틀 글", () => {
  it("게시판마다 검색 안내가 있어요", () => {
    for (const k of BOARD_KINDS_V1) expect(SEARCH_PLACEHOLDER[k as keyof typeof SEARCH_PLACEHOLDER], k).toBeTruthy();
  });
  it("정렬 이름 — TRPG의 가나다순은 제목순", () => {
    expect(sortLabel("pair", "name")).toBe("가나다순");
    expect(sortLabel("session", "name")).toBe("제목순");
    expect(sortLabel("card", "manual")).toBe("내가 정한 순서");
  });
  it("한 페이지에 N개(시안 글)", () => {
    expect(perPageText(8, "개")).toBe("한 페이지에 8개 · 제어판에서 바꿀 수 있어요");
    expect(perPageText(12, "명")).toBe("한 페이지에 12명 · 제어판에서 바꿀 수 있어요");
  });
  it("쓰던 글 줄(시안 2-5 · D4 3-4)", () => {
    expect(DRAFT_TEXT.new.line("11.28 23:40")).toBe("쓰던 글이 있어요 · 11.28 23:40에 임시저장");
    expect(DRAFT_TEXT.edit.line("11.28 23:40")).toBe("고치던 내용이 있어요 · 11.28 23:40에 임시저장");
    expect([DRAFT_TEXT.new.resume, DRAFT_TEXT.new.discard, DRAFT_TEXT.edit.resume, DRAFT_TEXT.edit.discard]).toEqual(["이어 쓰기", "새로 쓰기", "이어 고치기", "올린 글대로"]);
  });
});

describe("날짜는 홈의 시간대(한국 시간)로", () => {
  it("세계 표준시 밤 3시 = 한국 낮 12시 · 날짜가 아침 9시에 바뀌지 않아요", () => {
    expect(listDate("2026-11-24T03:00:00.000Z")).toBe("2026.11.24");
    expect(listDate("2026-11-24T16:30:00.000Z")).toBe("2026.11.25");
    expect(shortDate("2026-11-24T16:30:00.000Z")).toBe("11.25");
    expect(stampText("2026-11-28T14:40:00.000Z")).toBe("11.28 23:40");
    expect(listDate("엉뚱한 값")).toBe("");
  });
});

describe("쪽 번호 창", () => {
  it("적으면 다 · 많으면 처음 · 끝 · 지금 둘레만", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(1, 10)).toEqual([1, 2, null, 10]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(3, 10)).toEqual([1, 2, 3, 4, null, 10]);
    expect(pageWindow(10, 10)).toEqual([1, null, 9, 10]);
  });
});
