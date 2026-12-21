/**
 * 화면에 보이는 한글 이름 — 열쇠 이름(keys.ts)은 못 바꾸지만 이 이름은 바꿔도 돼요(D5 10장).
 */

import type { DelegateKey, Role, Visibility } from "@/lib/config/keys";

export const ROLE_LABEL: Record<Role, string> = {
  guest: "손님",
  pending: "승인 대기",
  world_only: "세계 전용 멤버",
  member: "멤버",
  co: "공동 작성자",
  owner: "주인",
};

/** 맡기기 스위치(D2 3-1 · 시안 12-5) */
export const DELEGATE_LABEL: Record<DelegateKey, string> = {
  info: "홈 정보",
  theme: "테마 · 꾸미기",
  boards: "게시판 설정",
  perm: "게시판 권한 · 지우기",
  approve: "가입 승인",
  members: "멤버 관리",
  join: "가입 방식",
  world: "세계형 홈 설정",
  trash: "모든 사람의 휴지통",
  backup: "백업 · 휴지통 비우기",
};

/** 공개 범위(D4 3-5) — "공동 작성자부터" 게시판에서는 맨 앞 칸 이름이 바뀌어요 */
export function visLabel(vis: Visibility, boardView: "all" | "member" | "co" = "all"): string {
  if (vis === "all") return boardView === "co" ? "공동 작성자만" : "전체 공개";
  return { member: "멤버 공개", password: "비밀번호", private: "비공개" }[vis];
}
