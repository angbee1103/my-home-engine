"use client";

/**
 * 쓰던 글 · 고치던 내용(확인용 글쓰기) — 진짜 글쓰기 화면(서식 글 · 대표 그림 · 화면 효과 …)은 F4 · F7 · F10.
 * 여기서는 DraftBanner · useDraft · 공개 범위 칸 · 문(draft_* · post_create · post_update)이 맞게 도는지만 봐요.
 */

import { isOk } from "@/lib/auth/can";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { draftAllowed } from "@/lib/data/drafts";
import { get_post, list_boards, list_posts, type BoardItem } from "@/lib/data";
import type { ListKind } from "@/lib/data/sort";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { DevWriter } from "./DevWriter";
import styles from "./check.module.css";

/** 메모형(F9) · 프로필형(F10)은 제 쓰기 화면이 있어서 여기 시험 칸에서 빼요 — 문(post_create)도 메모 · 투두 · 프로필은 받지 않아요 */
export function DraftPart() {
  const ask = useCan();
  const boards = useDoor("list_boards", [], list_boards);
  const list = (boards.data?.ok ? boards.data.data : []).filter((b) => b.t === "board" && b.kind !== "memo" && b.kind !== "card" && draftAllowed(b.kind, "new") && isOk(ask("post.create", boardTargetOf(b))));
  const picked = useQueryParam("board");
  const edit = useQueryParam("edit");
  const b = list.find((x) => x.id === picked) ?? list[0];

  if (boards.data && list.length === 0) {
    return (
      <p className={styles.note} data-testid="draft-none">
        지금 보는 사람은 글을 쓸 수 있는 게시판이 없어요(쓰던 글은 로그인한 사람만 · 본인만 봐요). 왼쪽 아래 막대에서 멤버나 주인으로 바꿔 보세요.
      </p>
    );
  }
  if (!b) return null;

  return (
    <div className={styles.stack}>
      <div className={styles.row} role="group" aria-label="게시판 고르기">
        {list.map((x) => (
          <button key={x.id} type="button" className={styles.pick} aria-pressed={x.id === b.id} onClick={() => replaceQuery({ board: x.id, edit: null })}>
            {x.name}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        쓰던 글은 게시판마다 하나, 고치던 내용은 글마다 하나예요. [임시저장]을 누르거나 칸에서 나가면 저장돼요. 화면을 다시 열면 맨 위에 줄이 떠요(다른 탭 → 이 탭 · 새로 고침).
        사람을 바꾸면 그 사람의 쓰던 글만 보여요.
      </p>
      {edit ? <EditPick key={edit} board={b} postId={edit} /> : <NewOrPick board={b} />}
    </div>
  );
}

function NewOrPick({ board }: { board: BoardItem }) {
  const ask = useCan();
  const posts = useDoor("list_posts", [board.id, "mine"], () => list_posts(board.id, { all: true }));
  const mine = (posts.data?.ok ? posts.data.data.rows : []).filter((r) => !("lock" in r) && isOk(ask("post.edit", postTargetOf(r, board))));
  const canEdit = draftAllowed(board.kind, "edit");

  return (
    <>
      <DevWriter key={`${board.id}-new`} board={board} post={null} />
      {canEdit && mine.length > 0 && (
        <section className={styles.box} aria-labelledby="mine-title">
          <h2 id="mine-title" className={styles.h2}>
            내 글 고치기
          </h2>
          <div className={styles.row}>
            {mine.slice(0, 8).map((r) => (
              <button key={r.id} type="button" className={styles.pick} onClick={() => replaceQuery({ edit: r.id })}>
                {"title" in r ? r.title : r.id}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function EditPick({ board, postId }: { board: BoardItem; postId: string }) {
  const post = useDoor("get_post", [postId], () => get_post(postId));
  if (!post.data) return null;
  if (!post.data.ok || post.data.data.board_id !== board.id) {
    return (
      <p className={styles.note}>
        이 글은 고칠 수 없어요.{" "}
        <button type="button" className={styles.pick} onClick={() => replaceQuery({ edit: null })}>
          새 글 쓰기로
        </button>
      </p>
    );
  }
  return <DevWriter key={`${board.id}-${postId}`} board={board} post={post.data.data} kind={(board.kind ?? "posting") as ListKind} />;
}
