/**
 * 그림 · 글이 닿는 사람의 넓이(Reach) — 게시판의 "볼 수 있는 사람"과 글의 공개 범위 가운데 좁은 쪽.
 * 앨범에서 고른 사진이 붙일 곳보다 좁게 열려 있는지 견줄 때 써요(D4 3-11). 화면 · 문이 같은 셈을 써요.
 */

import type { BoardView, Visibility } from "@/lib/config/keys";
import type { Reach } from "@/lib/data/types";

export function reachOf(view: BoardView, vis: Visibility): Reach {
  if (vis === "private") return "private";
  if (vis === "password") return "password";
  if (view === "co") return "co";
  if (view === "member" || vis === "member") return "member";
  return "all";
}
