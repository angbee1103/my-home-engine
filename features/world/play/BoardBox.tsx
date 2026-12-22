"use client";
/**
 * 게시판 창(W6-② · 시안 World-Play 게시판) — 이 게시판에 걸린 퀘스트만. 받을 수 없는 것 · 끝낸 것은 서버가 아예 안 보내요(D11-W6-2 2장 ①).
 * 창을 닫아도 대화는 계속돼요. 방이 다른 장소로 옮기면 이 카드로는 더 못 받아요(서버가 누를 때마다 봐요)
 */
import { useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useDoor } from "@/lib/data/useDoor";
import { w_board } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { QT } from "@/lib/world/textQuest";
import type { PlayRoom, QuestBoardView } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import { QuestWindow } from "./QuestParts";
import styles from "./quest.module.css";

export function BoardBox({ room, board, name, char: char0, onClose, onDone }: { room: PlayRoom; board: string; name: string; char: string | null; onClose: () => void; onDone: () => void }) {
  const [char, setChar] = useState<string | null>(char0);
  const q = useDoor("w_board", [room.id, board, char], () => w_board(room.id, board, char), true, true);
  const v: QuestBoardView | null = q.data?.ok ? q.data.data : null;
  return (
    <Dialog open onClose={onClose} title={v?.name ?? name} testId="board-box">
      {!v ? (
        <p className={world.small}>{q.isPending ? QT.pane.loading : whyText(q.data && !q.data.ok ? q.data.reason : undefined, QT.board.fail)}</p>
      ) : (
        <div className={styles.pane} data-k="board">
          {v.chars.length > 1 ? (
            <div className={play.seg} data-k="seg" role="group" aria-label={QT.pane.pick}>
              {v.chars.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === v.me} onClick={() => setChar(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          ) : null}
          {!v.me ? <p className={world.small}>{QT.board.gm}</p> : null}
          <QuestWindow key={v.me ?? ""} room={room.id} char={v.me} can={v.can} quests={v.quests} none={QT.board.none} onDone={onDone} />
          <p className={world.small}>{v.rand ? QT.board.rand(v.rand) : QT.board.note}</p>
        </div>
      )}
    </Dialog>
  );
}
