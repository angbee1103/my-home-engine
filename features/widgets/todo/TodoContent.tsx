"use client";

/**
 * 투두 / 위시 위젯 › 설정 › 게시판 탭(F18 ① · D4 5-4 "게시판 고르기 · 모양 · 색" · D5 6장 todo `{ board }`).
 * 모양은 따로 고르지 않아요 — 게시판의 목록 모양을 따라가요(D5 6장). 게시판은 내가 볼 수 있는 투두 / 위시 게시판만(문도 다시 봐요).
 */

import { list_boards } from "@/lib/data";
import type { BoardItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { TODO_W } from "@/lib/text/widgetF18";
import { readTodoW } from "@/lib/widgets/f18Cfg";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, Seg } from "../content/Fields";

export function TodoContent({ widget: w }: WidgetBodyProps) {
  const c = useCfg(w, readTodoW);
  const q = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const boards = (q.data?.ok ? q.data.data : []).filter((b) => b.t === "board" && b.kind === "todo");
  const cur = c.cfg.board && boards.some((b) => b.id === c.cfg.board) ? c.cfg.board : (boards[0]?.id ?? "");
  return (
    <div data-testid="todo-content">
      {boards.length === 0 ? (
        <Hint>{TODO_W.noBoards}</Hint>
      ) : (
        <Seg label={TODO_W.boardLabel} value={cur} options={boards.map((b) => [b.id, b.name] as const)} onPick={(v) => c.set({ board: v }, true)} />
      )}
      <Hint>{TODO_W.boardHint}</Hint>
    </div>
  );
}
