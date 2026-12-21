/**
 * "보이되 막힘"의 까닭 글(D4 3-8 · D2 5장).
 *
 * - 권한 함수 can()이 돌려주는 까닭(BlockReason)마다 글이 하나씩 있어요. 빠진 것이 있으면 형 검사가 잡아요.
 * - 권한이 아니라 "그때 상황"으로 막는 화면의 까닭(대표 테마 · 고른 것 없음 …)도 여기에 같이 둬요.
 * - 설정 · 역할로 금지한 것은 여기가 아니라 "아예 안 보임"이에요(까닭 글이 없어요).
 * - 글은 시안의 글 그대로예요. 따옴표 없는 것은 문서(D4 · D8)가 정한 글이에요.
 */

import type { BlockReason } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import { GUEST_FLOOD } from "@/lib/config/limits";

/** 화면에서만 쓰는 까닭(권한 함수 밖) */
export type UiBlockKey =
  /** 대표 테마의 [×] · [지우기] */
  | "theme_main"
  /** 테마가 하나뿐 */
  | "theme_last"
  /** "글을 쓸 수 있는 사람"을 볼 수 없는 사람까지 넓힘 */
  | "write_wider"
  /** 이 위젯 모양에서 안 쓰는 색 줄 */
  | "color_unused"
  /** 고른 것 없이 [되살리기] · [영구 삭제] — 흐리게만, 글 없음 */
  | "none_selected"
  /** 제어판: 고칠 곳이 있어 저장을 막음 */
  | "fix_first"
  /** 기기 알림을 못 켜는 까닭(F22 · D8 4-5) — 아이폰 · 아이패드의 브라우저 안 · 전에 거절함 · 알림을 못 받는 브라우저 */
  | "push_ios_home"
  | "push_denied"
  | "push_unsupported";

export type BlockKey = BlockReason | UiBlockKey;

/** 까닭 글을 고를 때 쓰는 그 자리의 형편 */
export type ReasonContext = {
  /** 게시판의 "볼 수 있는 사람"(board_narrower에서 씀) */
  boardView?: BoardView;
};

const FLOOD_TEXT = `${GUEST_FLOOD.windowMinutes}분 안에 댓글을 ${GUEST_FLOOD.max}개 넘게 달아서 ${GUEST_FLOOD.blockMinutes}분 동안 쓸 수 없어요.`;

const TEXT: Record<BlockKey, string | ((ctx: ReasonContext) => string)> = {
  password: "비밀번호가 걸린 글이에요",
  login: "로그인하면 볼 수 있어요",
  board_narrower: (ctx) => (ctx.boardView === "co" ? "이 게시판은 공동 작성자부터 봐요" : "이 게시판은 멤버부터 봐요"),
  flood: FLOOD_TEXT,
  memo_done: "완결된 메모예요 · 시작한 사람이 진행 중으로 바꾸면 다시 이을 수 있어요",
  join_closed: "지금은 가입을 받지 않아요",
  board_in_trash: "게시판이 휴지통에 있어요 · 게시판부터 되살려요",
  need_keep_login: "\"이 기기에서 로그인 유지\"를 켜고 로그인하면 알림을 켤 수 있어요",
  theme_main: "대표 테마는 못 지워요 · 먼저 다른 테마를 대표로 정해요",
  theme_last: "테마가 하나뿐이에요",
  write_wider: "볼 수 없는 사람은 쓸 수도 없어서 \"멤버까지\"는 못 골라요.",
  color_unused: "이 모양에는 이 색을 쓰는 곳이 없어요",
  none_selected: "",
  fix_first: "고칠 곳을 먼저 고쳐 주세요",
  push_ios_home: "홈 화면에 추가한 앱에서 켤 수 있어요",
  push_denied: "브라우저 설정에서 알림을 허용해 주세요",
  push_unsupported: "이 브라우저는 알림을 받을 수 없어요",
};

/** 까닭 글 하나. 빈 글이면 흐리게만 하고 글은 안 붙여요 */
export function reasonText(key: BlockKey, ctx: ReasonContext = {}): string {
  const t = TEXT[key];
  return typeof t === "function" ? t(ctx) : t;
}

/** 시험용 — 모든 까닭 열쇠 */
export const BLOCK_KEYS = Object.keys(TEXT) as BlockKey[];
