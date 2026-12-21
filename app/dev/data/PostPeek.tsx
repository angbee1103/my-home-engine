"use client";

import { useState } from "react";
import { guestLike, isOk } from "@/lib/auth/can";
import { comment_create, comment_delete, get_board, get_post, list_comments, post_trash, post_unlock, trash_restore, type PostItem } from "@/lib/data";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useViewer } from "@/lib/data/useDoor";
import { notifySessionChanged } from "@/lib/data/session";
import { visLabel } from "@/lib/text/labels";
import { GateText } from "./GateText";
import styles from "./peek.module.css";

/** 본문에서 글자만(확인용 — 서식 글 편집기 · 보기는 F4 · F7) */
function plainText(p: PostItem): string {
  const d = p.data as { body?: unknown; desc?: unknown; memo?: unknown; first?: unknown };
  if (d.body && typeof d.body === "object") {
    const blocks = (d.body as { blocks?: { c?: { text?: string }[] }[] }).blocks ?? [];
    return blocks.map((b) => (b.c ?? []).map((c) => c.text ?? "").join("")).join("\n");
  }
  return [d.body, d.desc, d.memo, d.first].find((x): x is string => typeof x === "string") ?? "";
}

/** 바뀐 것을 화면에 다시 받아요(자료 판 번호만 올림 — 사람은 그대로) */
const refresh = () => notifySessionChanged(false);

export function PostPeek({ postId, onOpen }: { postId: string | null; onOpen: (id: string) => void }) {
  if (!postId) return null;
  return <PostBody key={postId} postId={postId} onOpen={onOpen} />;
}

function PostBody({ postId, onOpen }: { postId: string; onOpen: (id: string) => void }) {
  const ask = useCan();
  const del = useDelete();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const post = useDoor("get_post", [postId], () => get_post(postId));
  const p = post.data?.ok ? post.data.data : null;
  const board = useDoor("get_board", [p?.board_id], () => get_board(p?.board_id ?? ""), p !== null);
  const comments = useDoor("list_comments", [postId], () => list_comments(postId), p !== null);
  const [pw, setPw] = useState("");
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [name, setName] = useState("");

  if (post.data && !post.data.ok) {
    const f = post.data;
    if (f.error === "locked" && f.lock?.lock === "password") {
      return (
        <section className={styles.box} aria-labelledby="peek-post">
          <h2 id="peek-post" className={styles.h2}>
            비밀번호가 걸린 글이에요
          </h2>
          <p className={styles.note}>
            {f.lock.title} · 글쓴이에게 받은 비밀번호를 써 주세요. (가짜 비밀번호: 123456)
          </p>
          <form
            className={styles.row}
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await post_unlock(postId, pw);
              setPw("");
              if (res.ok) return refresh();
              setStatus(res.reason === "locked" ? "다섯 번 틀려서 5분 동안 이 글을 열 수 없어요." : `비밀번호가 맞지 않아요. ${res.left ?? 0}번 더 틀리면 5분 동안 못 열어요.`);
            }}
          >
            <input className={styles.field} type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="글 비밀번호" autoComplete="off" />
            <button type="submit" className={styles.btn}>
              열기
            </button>
          </form>
          {status && <p className={styles.status}>{status}</p>}
        </section>
      );
    }
    return (
      <section className={styles.box} aria-label="글 보기">
        <GateText error={f.error} />
      </section>
    );
  }
  if (!p) return null;

  const b = board.data?.ok ? board.data.data : null;
  const t = b ? postTargetOf(p, b) : null;
  const canTrash = t ? isOk(ask("post.trash", t)) : false;
  const canEdit = t ? isOk(ask("post.edit", t)) : false;
  const canComment = t ? isOk(ask("comment.create", { post: t, flooded: false })) : false;
  const list = comments.data?.ok ? comments.data.data : [];

  return (
    <section className={styles.box} aria-labelledby="peek-post">
      <h2 id="peek-post" className={styles.h2}>
        {p.title}
      </h2>
      <p className={styles.small}>
        {p.author_name ?? "나간 멤버"} · {visLabel(p.vis, b?.view)} · {p.created_at.slice(0, 10)}
        {p.tags.length > 0 && ` · ${p.tags.map((x) => `#${x}`).join(" ")}`}
      </p>
      <p className={styles.body}>{plainText(p)}</p>
      <p className={styles.small}>
        [수정] {canEdit ? "보임" : "안 보임"} · [삭제] {canTrash ? "보임" : "안 보임"}
      </p>
      <div className={styles.row}>
        {p.prev && (
          <button type="button" className={styles.btn} onClick={() => onOpen(p.prev!.id)}>
            이전 글: {p.prev.title}
          </button>
        )}
        {p.next && (
          <button type="button" className={styles.btn} onClick={() => onOpen(p.next!.id)}>
            다음 글: {p.next.title}
          </button>
        )}
        {canTrash && (
          <button
            type="button"
            className={styles.btn}
            onClick={(e) =>
              // 묻기 → 지우기 → 알림 + [되돌리기] (F2 공통 부품 · D4 3-1 가)
              del.ask({
                kind: "trash",
                verb: "삭제",
                anchor: e.currentTarget,
                lines: [`글 1개 · "${p.title}"`, "이 글과 댓글이 지워져요."],
                count: 1,
                unit: "개",
                run: () => post_trash([p.id]),
                restore: () => trash_restore([p.id]),
                after: refresh,
              })
            }
          >
            휴지통으로
          </button>
        )}
      </div>
      {status && <p className={styles.status}>{status}</p>}

      {b?.kind === "posting" && (
        <>
          <h3 className={styles.h2} style={{ marginTop: 16 }}>
            댓글 {list.length}
          </h3>
          <ul className={styles.list}>
            {list.map((c) => {
              const canDel = t ? isOk(ask("comment.delete", { post: t, author_id: c.author_id, author_is_owner: c.author_is_owner, guest: c.guest })) : false;
              return (
                <li key={c.id} className={c.parent_id ? styles.reply : undefined}>
                  <div className={styles.item} style={{ cursor: "default" }}>
                    <span className={styles.itemMain}>
                      <b>
                        {c.name ?? "나간 멤버"}
                        {c.guest && " (손님)"}
                      </b>{" "}
                      {c.body}
                    </span>
                    {canDel && (
                      <button
                        type="button"
                        className={styles.btn}
                        aria-label={`${c.name ?? "나간 멤버"}의 댓글 지우기`}
                        onClick={(e) =>
                          del.ask({
                            kind: "trash",
                            verb: "삭제",
                            anchor: e.currentTarget,
                            question: "이 댓글을 지울까요?",
                            lines: ["달린 답글도 같이 지워져요."],
                            count: 1,
                            unit: "개",
                            doneText: "댓글을 휴지통으로 옮겼어요",
                            run: () => comment_delete(c.id),
                            restore: () => trash_restore([c.id]),
                            after: refresh,
                          })
                        }
                      >
                        삭제
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {canComment ? (
            <form
              className={styles.row}
              style={{ marginTop: 8 }}
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await comment_create(p.id, { body: text, guest_name: guestLike(me) ? name : undefined });
                if (res.ok) {
                  setText("");
                  setStatus("댓글을 달았어요");
                  refresh();
                } else setStatus(res.error === "blocked" ? "10분 안에 댓글을 5개 넘게 달아서 10분 동안 쓸 수 없어요." : `고칠 곳: ${(res.fields ?? []).join(", ") || res.error}`);
              }}
            >
              {guestLike(me) && <input className={styles.field} value={name} onChange={(e) => setName(e.target.value)} aria-label="이름" placeholder="이름" />}
              <input className={styles.field} value={text} onChange={(e) => setText(e.target.value)} aria-label="댓글 내용" placeholder="댓글" />
              <button type="submit" className={styles.btn}>
                올리기
              </button>
            </form>
          ) : (
            <p className={styles.small}>댓글 쓰는 칸: 안 보임</p>
          )}
        </>
      )}
    </section>
  );
}
