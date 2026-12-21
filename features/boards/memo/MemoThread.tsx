"use client";

/**
 * 메모 타래의 주소 `/b/<게시판>/<타래>`(+ `?entry=<낱장>` — 링크 복사 · 알림이 가리키는 낱장) — 목록 자리에 타래를 열어요(시안 4-1 · 4-2).
 *
 * - 문(get_post)이 읽을 수 있다고 준 타래만 그려요. 낱장은 문(list_memo_entries)이 따로 줘요(그 타래를 읽을 수 있을 때만).
 * - 비밀번호 타래면 목록 위에 비밀번호 창(맞으면 열림 · 닫으면 목록으로) — 앨범 크게 보기와 같은 짜임(F8).
 * - 못 읽는 · 지운 · 없는 · 다른 게시판 · 다른 종류의 번호는 똑같은 "글을 찾을 수 없어요"(D4 3-7).
 * - 페이지 제목은 읽을 수 있을 때만 타래 제목(X1-05).
 */

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { get_post, type BoardItem, type PostDetail } from "@/lib/data";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { MemoList } from "./MemoList";
import { memoListHref } from "./nav";
import { ThreadView } from "./ThreadView";

export function MemoThread({ board, postId }: { board: BoardItem; postId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const refresh = useRefreshDoors();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const [leaving, setLeaving] = useState(false);
  const p = q.data?.ok && q.data.data.board_id === board.id && q.data.data.kind === "memo" ? q.data.data : null;
  useDocTitle(p ? p.title : null);

  if (leaving) return <MemoList board={board} />;
  if (!q.data) return null;
  const fail = q.data.ok ? null : q.data;
  if (!p && fail?.error === "locked" && fail.lock?.lock === "password") {
    return (
      <>
        <MemoList board={board} />
        <PasswordDialog
          open
          postId={postId}
          onClose={() => {
            setLeaving(true);
            router.replace(memoListHref(board.id));
          }}
          onOpened={() => void refresh()}
        />
      </>
    );
  }
  if (!p) {
    return (
      <main>
        <DoorGate error={fail?.error === "forbidden" ? "forbidden" : "notfound"} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  return (
    <ThreadView
      board={board}
      thread={p}
      onLeave={() => {
        setLeaving(true);
      }}
    />
  );
}
