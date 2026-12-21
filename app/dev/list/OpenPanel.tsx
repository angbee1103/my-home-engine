"use client";

/**
 * 열린 글(확인용) — 줄을 누르거나 주소(?open=)로 왔을 때. 진짜 글 보기 화면은 F7부터.
 * - 비밀번호 글을 주소로 바로 열면 비밀번호 창(D4 3-6 — "숨기기" 게시판의 글은 주소를 아는 사람만 이 창을 봐요)
 * - 못 읽는 글은 못 들어가는 화면(F2) — 남의 비공개 · 지운 글 · 없는 글은 같은 화면
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { replaceQuery } from "@/components/common/list/useListQuery";
import { get_board, get_post } from "@/lib/data";
import { useDoor } from "@/lib/data/useDoor";
import { listDate } from "@/lib/text/date";
import { visLabel } from "@/lib/text/labels";
import { PW_DIALOG } from "@/lib/text/list";
import styles from "./check.module.css";

export function OpenPanel({ boardId, postId }: { boardId: string; postId: string }) {
  const post = useDoor("get_post", [postId], () => get_post(postId));
  const board = useDoor("get_board", [boardId], () => get_board(boardId));
  const [asking, setAsking] = useState(false);
  const back = () => replaceQuery({ open: null });
  const b = board.data?.ok ? board.data.data : null;

  const backLink = (
    <Button tone="text" onClick={back}>
      ← {b?.name ?? "게시판"} 목록
    </Button>
  );

  if (!post.data) return null;
  if (!post.data.ok) {
    const f = post.data;
    if (f.error === "locked" && f.lock?.lock === "password") {
      return (
        <section className={styles.box} aria-labelledby="open-title" data-testid="open-locked">
          {backLink}
          <h2 id="open-title" className={styles.h2}>
            {f.lock.title}
          </h2>
          <p className={styles.note}>{PW_DIALOG.title}</p>
          <p>
            <Button tone="solid" onClick={() => setAsking(true)}>
              비밀번호 쓰기
            </Button>
          </p>
          <PasswordDialog open={asking} postId={postId} onClose={() => setAsking(false)} onOpened={() => setAsking(false)} />
        </section>
      );
    }
    return (
      <section aria-label="열린 글" data-testid="open-gate">
        {backLink}
        <DoorGate error={f.error === "notfound" ? "notfound" : "forbidden"} next={`/dev/list?tab=list&board=${encodeURIComponent(boardId)}&open=${encodeURIComponent(postId)}`} />
      </section>
    );
  }

  const p = post.data.data;
  return (
    <section className={styles.box} aria-labelledby="open-title" data-testid="open-post">
      {backLink}
      <h2 id="open-title" className={styles.h2}>
        {p.title}
      </h2>
      <p className={styles.note}>
        {p.author_name ?? "나간 멤버"} · {visLabel(p.vis, b?.view)} · {listDate(p.created_at)}
        {p.tags.length > 0 && ` · ${p.tags.map((t) => `#${t}`).join(" ")}`}
      </p>
      <p className={styles.note}>진짜 글 보기 화면(이전 글 · 다음 글 · 댓글)은 F7에서 만들어요.</p>
    </section>
  );
}
