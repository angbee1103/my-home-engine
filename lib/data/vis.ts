/**
 * 공개 범위의 처음 값(D4 3-5 · D8 15장 ⑤) — 공개 범위 칸과 문이 같이 봐요.
 * - 그 게시판에서 고를 수 있는 가장 넓은 범위("멤버부터" 게시판 = 멤버 공개 · "공동 작성자부터" = "공동 작성자만")
 * - 세션만 멤버 공개(로그에 같이 한 사람들의 대사가 들어 있어서 — 확정). 게시판이 더 좁으면 그 값.
 */

import type { BoardView, Visibility } from "@/lib/config/keys";
import type { ListKind } from "./sort";

export function defaultVis(kind: ListKind, boardView: BoardView): Visibility {
  if (boardView === "member") return "member";
  if (kind === "session") return boardView === "co" ? "all" : "member";
  return "all";
}
