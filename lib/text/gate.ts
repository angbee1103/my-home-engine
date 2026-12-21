/**
 * 못 들어가는 화면의 글과 버튼(D4 3-7 · 시안 13-1 "권한 없는 경우" · D2 6장).
 *
 * 문(lib/data)은 "forbidden" · "notfound"만 알려 줘요. 로그인 안내인지 권한 없음인지는
 * 보는 사람의 역할로 여기서 골라요(23 문서 10장 J). 화면은 이 함수의 답대로만 그려요.
 *
 * 여섯 화면:
 *  ① member_only  손님이 멤버 공개 글 · "멤버부터" 게시판의 주소로
 *  ② no_access    멤버가 "공동 작성자부터" 게시판의 주소로
 *  ③ notfound     남의 비공개 글 · 지워진 글 · 없는 글(셋이 똑같은 화면)
 *  ④ world_only   세계 전용 멤버가 "멤버부터" 게시판의 주소로 — [내 세계로](세계형이 있는 빌드에서만)
 *  ⑤ admin_login  손님이 제어판 주소로
 *  ⑥ admin_pending 승인 대기가 제어판 주소로
 */

import type { Role } from "@/lib/config/keys";
import { WORLD_UI } from "@/lib/world/built";

export type GateKind = "member_only" | "no_access" | "notfound" | "world_only" | "admin_login" | "admin_pending";

export type GateAction = "login" | "join" | "home" | "cancel_join" | "worlds";

export type GateContent = {
  title: string;
  sub: string;
  /** 버튼 차례대로. 첫 버튼이 진한 버튼이에요 */
  actions: GateAction[];
};

/** 문이 막았을 때 어느 화면인가(글 · 게시판 주소) */
export function gateForDoor(error: "forbidden" | "notfound", role: Role): GateKind {
  if (error === "notfound") return "notfound";
  if (role === "world_only") return "world_only";
  if (role === "guest" || role === "pending") return "member_only";
  return "no_access";
}

/** 제어판 주소로 왔는데 못 들어가는 사람(멤버 · 세계 전용 멤버는 [내 정보]로 들어가서 이 화면이 없어요) */
export function gateForAdmin(role: Role): GateKind | null {
  if (role === "guest") return "admin_login";
  if (role === "pending") return "admin_pending";
  return null;
}

/**
 * 화면의 글과 버튼.
 * @param joinOpen 이 홈이 가입을 받나(받지 않으면 [가입 신청]이 안 보여요)
 */
export function gateContent(kind: GateKind, ctx: { role: Role; joinOpen: boolean }): GateContent {
  switch (kind) {
    case "member_only":
      // 승인 대기는 이미 로그인한 사람이라 [로그인] 대신 기다림 안내(시안에 없음 — 23 문서 10장 K)
      if (ctx.role === "pending") return { title: "멤버에게만 보이는 글이에요", sub: "가입이 승인되면 볼 수 있어요.", actions: ["home"] };
      // 시안 13-1: [로그인](진하게) [가입 신청] [홈으로](흐리게) — F23 다-03
      return { title: "멤버에게만 보이는 글이에요", sub: "로그인하면 볼 수 있어요.", actions: ctx.joinOpen ? ["login", "join", "home"] : ["login", "home"] };
    case "no_access":
      return { title: "볼 수 있는 권한이 없어요", sub: "이 게시판은 볼 수 있는 사람이 정해져 있어요.", actions: ["home"] };
    case "notfound":
      return { title: "글을 찾을 수 없어요", sub: "지워졌거나 볼 수 없는 글이에요.", actions: ["home"] };
    case "world_only":
      return {
        title: "세계 전용 멤버는 이 게시판을 볼 수 없어요",
        sub: "초대받은 세계와 \"누구나\" 게시판은 볼 수 있어요.",
        actions: WORLD_UI ? ["worlds", "home"] : ["home"],
      };
    case "admin_login":
      return { title: "로그인이 필요해요", sub: "", actions: ctx.joinOpen ? ["login", "join"] : ["login"] };
    case "admin_pending":
      return { title: "가입 승인을 기다리고 있어요", sub: "", actions: ["cancel_join"] };
  }
}

export const GATE_ACTION_LABEL: Record<GateAction, string> = {
  login: "로그인",
  join: "가입 신청",
  home: "홈으로",
  cancel_join: "신청 취소",
  worlds: "내 세계로",
};
