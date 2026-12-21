"use client";

/**
 * 댓글(포스팅형만 · 시안 2-3 · 2-4 · D4 4-1 · D2 4-3).
 *
 * - 게시판 댓글이 "끔"이면 영역이 통째로 안 보여요(달린 댓글은 그대로 — 다시 켜면 돌아옴).
 * - 글의 "댓글 받기"만 꺼져 있으면 달린 댓글은 보이고 쓰는 칸만 없어요.
 * - 답글은 한 칸까지(REPLY_DEPTH) — 답글에 [답글]을 눌러도 같은 댓글 아래 나란히.
 *   [답글]을 누르면 **그 댓글 바로 아래에 답글 칸**이 열려요(F7 고칠 것) · 아래 큰 칸은 새 댓글만.
 * - 댓글 사진은 정한 크기 안에서 그림 비율 그대로 · 누르면 원본 보기(CommentPhoto).
 * - [수정]은 로그인한 사람이 자기 것만 · [삭제]는 내 것 / 주인 · 공동 작성자(주인의 것은 빼고 · 손님 댓글 포함).
 *   지우면 달린 답글도 같이 휴지통으로 · 알림 + [되돌리기](D4 3-1 가).
 * - PC는 펼친 채로, 폰은 "댓글 N 펼치기"로 접혀 있어요.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { isOk } from "@/lib/auth/can";
import type { Role } from "@/lib/config/keys";
import { COMMENT_MAX } from "@/lib/config/limits";
import { comment_delete, comment_update, list_comments, trash_restore, type BoardItem, type CommentItem, type PostDetail } from "@/lib/data";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { stampText } from "@/lib/text/date";
import { COMMENT, DEL } from "@/lib/text/posting";
import { useCommentsNoticed } from "@/features/notify/useNoticed";
import { CommentForm } from "./CommentForm";
import { CommentPhoto } from "./CommentPhoto";
import styles from "./comments.module.css";

type Props = { post: PostDetail; board: BoardItem; role: Role; narrow: boolean };

export function Comments({ post, board, role, narrow }: Props) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const list = useDoor<CommentItem[]>("list_comments", [post.id], () => list_comments(post.id));
  const [openPc, setOpenPc] = useState(true);
  // 댓글 알림을 누르면 글 주소 + #comments(F22) — 폰에서도 댓글 칸을 펼친 채로 열어요
  const [openMob, setOpenMob] = useState(() => typeof window !== "undefined" && window.location.hash === "#comments");
  /** 답글 칸이 열린 자리: at = 누른 댓글(칸이 그 아래 열림) · id = 답글이 달릴 댓글(한 칸까지라 답글이면 그 위 댓글) */
  const [replyTo, setReplyTo] = useState<{ at: string; id: string; name: string } | null>(null);
  const open = narrow ? openMob : openPc;
  const boxRef = useRef<HTMLElement | null>(null);
  const loaded = list.data?.ok ? list.data.data : null;
  useCommentsNoticed(post, loaded?.map((c) => c.author_id) ?? [], open && loaded !== null && board.comments === "on");
  // 그리고 그 자리로 내려가요
  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#comments") return;
    const t = window.setTimeout(() => boxRef.current?.scrollIntoView({ block: "start" }), 50);
    return () => window.clearTimeout(t);
  }, []);

  if (board.comments !== "on") return null; // 게시판 댓글 끔 — 영역이 통째로 없어요
  const target = postTargetOf(post, board);
  const canWrite = isOk(ask("comment.create", { post: target, flooded: false }));
  const canPhoto = isOk(ask("comment.photo", target));
  const rows = list.data?.ok ? list.data.data : [];

  return (
    <section ref={boxRef} id="comments" className={styles.box} aria-label={COMMENT.head(rows.length)} data-testid="comments">
      <button
        type="button"
        className={styles.head}
        aria-expanded={open}
        onClick={() => (narrow ? setOpenMob((x) => !x) : setOpenPc((x) => !x))}
        data-testid="comments-toggle"
      >
        <strong className={styles.headTitle}>{COMMENT.head(rows.length)}</strong>
        <span className={styles.headWord}>{open ? COMMENT.fold : narrow ? COMMENT.unfoldMobile(rows.length) : COMMENT.unfold}</span>
      </button>
      {open && (
        <div className={styles.body}>
          <ul className={styles.list} aria-label={COMMENT.head(rows.length)}>
            {rows.length === 0 && <li className={styles.empty}>{COMMENT.empty}</li>}
            {rows.map((c) => (
              <CommentLine
                key={c.id}
                c={c}
                canReply={canWrite}
                canEdit={isOk(ask("comment.edit", { post: target, author_id: c.author_id, author_is_owner: c.author_is_owner, guest: c.guest }))}
                canDelete={isOk(ask("comment.delete", { post: target, author_id: c.author_id, author_is_owner: c.author_is_owner, guest: c.guest }))}
                replying={replyTo?.at === c.id}
                onReply={() => setReplyTo((r) => (r?.at === c.id ? null : { at: c.id, id: c.parent_id ?? c.id, name: c.name ?? COMMENT.guestMark }))}
                onChanged={refresh}
                replyForm={
                  replyTo?.at === c.id && (
                    <CommentForm
                      key={c.id}
                      postId={post.id}
                      role={role}
                      canPhoto={canPhoto}
                      replyTo={replyTo}
                      onCancelReply={() => setReplyTo(null)}
                      onPosted={() => {
                        setReplyTo(null);
                        refresh();
                      }}
                    />
                  )
                }
              />
            ))}
          </ul>
          {canWrite ? (
            <CommentForm postId={post.id} role={role} canPhoto={canPhoto} replyTo={null} onCancelReply={() => undefined} onPosted={refresh} />
          ) : (
            target.comments_on === false && <p className={styles.note}>{COMMENT.closedForPost}</p>
          )}
        </div>
      )}
    </section>
  );
}

type LineProps = {
  c: CommentItem;
  canReply: boolean;
  canEdit: boolean;
  canDelete: boolean;
  replying: boolean;
  onReply: () => void;
  onChanged: () => void;
  replyForm: ReactNode;
};

function CommentLine({ c, canReply, canEdit, canDelete, replying, onReply, onChanged, replyForm }: LineProps) {
  const del = useDelete();
  const guard = useSaveGuard();
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  async function save() {
    if (editing === null) return;
    if (!editing.trim()) return setProblem(COMMENT.bodyEmpty);
    const res = await guard(() => comment_update(c.id, { body: editing }));
    if (!res) return; // 못 닿음 — 알림은 guard가 · 고치던 글은 그대로
    if (!res.ok) return setProblem(res.error === "invalid" && res.fields?.includes("body") ? (res.long?.includes("body") ? COMMENT.bodyLong : COMMENT.bodyEmpty) : COMMENT.failed); // F23 나-05 · 빈 칸 / 너무 김을 문이 따로(D9 3장 12번)
    setEditing(null);
    setProblem("");
    onChanged();
  }

  function askDelete(anchor: HTMLElement) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      question: DEL.commentQ,
      lines: [DEL.commentLine],
      count: 1,
      unit: "개",
      doneText: DEL.commentDone,
      run: () => comment_delete(c.id),
      restore: () => trash_restore([c.id]),
      after: onChanged,
    });
  }

  return (
    <li className={[styles.item, c.parent_id ? styles.reply : ""].join(" ")} data-testid="comment" data-guest={c.guest ? "1" : "0"}>
      <p className={styles.who}>
        <strong>{c.name ?? "나간 멤버"}</strong>
        {c.guest && <span className={styles.soft}> {COMMENT.guestMark}</span>}
        <span className={styles.soft}>
          {" "}
          · {stampText(c.created_at)}
          {c.edited && ` ${COMMENT.edited}`}
        </span>
      </p>
      {editing === null ? (
        <p className={styles.text}>{c.body}</p>
      ) : (
        <div className={styles.editBox}>
          <label className="sr-only" htmlFor={`ce-${c.id}`}>
            {COMMENT.editLabel}
          </label>
          <textarea id={`ce-${c.id}`} className={styles.textarea} value={editing} maxLength={COMMENT_MAX} onChange={(e) => setEditing(e.target.value)} />
          {problem && (
            <p className={styles.warn} role="alert">
              {problem}
            </p>
          )}
          <div className={styles.editBtns}>
            <button type="button" className={styles.btn} onClick={() => { setEditing(null); setProblem(""); }}>
              {COMMENT.cancel}
            </button>
            <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => void save()}>
              {COMMENT.save}
            </button>
          </div>
        </div>
      )}
      {c.photo && <CommentPhoto img={c.photo} />}
      {editing === null && (canReply || canEdit || canDelete) && (
        <div className={styles.acts}>
          {canReply && (
            <button type="button" className={styles.lnk} onClick={onReply} aria-expanded={replying} data-testid="reply-open">
              {COMMENT.reply}
            </button>
          )}
          {canEdit && (
            <button type="button" className={styles.lnk} onClick={() => setEditing(c.body)}>
              {COMMENT.edit}
            </button>
          )}
          {canDelete && (
            <button type="button" className={styles.lnk} onClick={(e) => askDelete(e.currentTarget)}>
              {COMMENT.del}
            </button>
          )}
        </div>
      )}
      {replyForm && <div className={styles.replyWrap}>{replyForm}</div>}
    </li>
  );
}
