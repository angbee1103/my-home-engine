"use client";

import Link from "@/components/common/Link";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { list_boards } from "@/lib/data";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import { ROLE_LABEL } from "@/lib/text/labels";
import { BoardPeek } from "./BoardPeek";
import { PostPeek } from "./PostPeek";
import { SidePeek } from "./SidePeek";
import styles from "./peek.module.css";

/** 확인용 화면의 뼈대 — 왼쪽: 게시판 · 글 / 오른쪽: 이 사람에게 보이는 버튼 · 휴지통 · 캘린더 */
export function DataPeek() {
  const viewer = useViewer();
  const boards = useDoor("list_boards", [], list_boards);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(null);

  const me = viewer.data?.ok ? viewer.data.data : null;
  const list = boards.data?.ok ? boards.data.data : [];

  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면으로</span>
        </Link>
        <h1 className={styles.h1}>가짜 자료 들여다보기</h1>
        <p className={styles.lead}>
          왼쪽 아래 <b>보는 사람</b> 막대로 사람을 바꾸면, 이 화면에 오는 자료가 그 사람이 받을 수 있는 것만으로 바뀌어요. 진짜 화면 모양은 다음 묶음부터 시안대로 만들어요.
        </p>

        <section className={styles.box} aria-labelledby="peek-me">
          <h2 id="peek-me" className={styles.h2}>
            지금 보는 사람
          </h2>
          <p className={styles.note} data-testid="viewer-now">
            {me ? `${me.nickname ?? "로그인 안 함"} · ${ROLE_LABEL[me.role]}` : "불러오는 중…"}
          </p>
        </section>

        <div className={styles.grid}>
          <div className={styles.col}>
            <section className={styles.box} aria-labelledby="peek-boards">
              <h2 id="peek-boards" className={styles.h2}>
                게시판 ({list.length})
              </h2>
              <p className={styles.note}>이 사람이 볼 수 있는 게시판만 와요. 볼 수 없는 게시판은 메뉴에 없어요.</p>
              <div className={styles.row} role="group" aria-label="게시판 고르기">
                {list.map((b) =>
                  b.t === "link" ? (
                    <a key={b.id} className={styles.btn} href={b.url ?? "#"} target="_blank" rel="noopener noreferrer">
                      <Icon name="link" size={16} />
                      {b.name}
                    </a>
                  ) : (
                    <button
                      key={b.id}
                      type="button"
                      className={styles.btn}
                      aria-pressed={b.id === boardId}
                      onClick={() => {
                        setBoardId(b.id);
                        setPostId(null);
                      }}
                    >
                      {b.name}
                    </button>
                  ),
                )}
              </div>
            </section>

            {boardId && <BoardPeek key={boardId} boardId={boardId} onOpen={setPostId} />}
            <PostPeek postId={postId} onOpen={setPostId} />
          </div>
          <div className={styles.col}>
            <SidePeek onOpen={setPostId} />
          </div>
        </div>
      </div>
    </main>
  );
}
