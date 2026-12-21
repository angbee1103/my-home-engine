"use client";

/**
 * 사진 하나의 주소 `/b/<게시판>/<사진>` — 목록 위에 크게 보기 창을 얹어요(D4 11장 14번 · 시안 3-1 · 3-2).
 *
 * - 문(get_post)이 읽을 수 있다고 준 사진만 그려요.
 * - 비밀번호 사진이면 목록 위에 비밀번호 창(맞으면 그 사진이 열림 · 닫으면 목록으로).
 * - 못 읽는 사진 · 지운 사진 · 없는 사진 · 다른 게시판의 번호는 똑같은 "글을 찾을 수 없어요"(D4 3-7).
 * - 페이지 제목은 이 사진을 읽을 수 있을 때만 사진 이름(X1-05).
 */

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { get_post, type BoardItem, type PostDetail } from "@/lib/data";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { AlbumList } from "../AlbumList";
import { albumListHref } from "../nav";
import { AlbumViewer } from "./AlbumViewer";

/** 주소 `/b/<게시판>/<사진>`에서 사진 번호 — 크게 보기에서 넘기면 주소만 바뀌고(history.replaceState) 이 화면은 그대로라서 주소에서 읽어요 */
function photoIdOf(pathname: string | null, boardId: string): string | null {
  if (!pathname) return null;
  const [b, board, photo, ...rest] = pathname.split("/").filter(Boolean);
  if (b !== "b" || !board || !photo || rest.length) return null;
  try {
    return decodeURIComponent(board) === boardId ? decodeURIComponent(photo) : null;
  } catch {
    return null;
  }
}

export function AlbumPhoto({ board, postId: routeId }: { board: BoardItem; postId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const postId = photoIdOf(pathname, board.id) ?? routeId;
  const refresh = useRefreshDoors();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const [leaving, setLeaving] = useState(false);
  const p = q.data?.ok && q.data.data.board_id === board.id && q.data.data.kind === "album" ? q.data.data : null;
  // 넘기는 동안(다음 사진을 받는 중) 창을 닫지 않고 앞 사진을 그대로 둬요 — 깜빡이지 않고 키보드 초점도 그대로
  const [last, setLast] = useState<PostDetail | null>(null);
  if (p && p !== last) setLast(p);
  useDocTitle(p ? p.title : null);

  // 창을 닫고 목록으로 가는 중(지우기 · 닫기 · 태그 누르기)이면 목록만 — 방금 지운 사진을 다시 받아
  // "글을 찾을 수 없어요"가 목록으로 옮기기 전에 잠깐 끼어들지 않게
  const loading = !q.data;
  const fail = q.data && !q.data.ok ? q.data : null;
  const locked = !leaving && fail?.error === "locked" && fail.lock?.lock === "password";
  if (!leaving && !loading && !p && !locked) {
    // 다른 게시판 · 다른 종류의 글 번호를 이 주소로 가져와도 "없는 것처럼"
    return (
      <main>
        <DoorGate error={fail?.error === "forbidden" ? "forbidden" : "notfound"} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  const toList = () => {
    setLeaving(true);
    router.replace(albumListHref(board.id));
  };
  // 받는 중이면 앞 사진을 그대로 · 늘 같은 자리에 그려요(받는 중 ↔ 받음이 바뀌어도 창을 새로 열지 않게 — 키보드 초점이 그대로)
  const shown = leaving ? null : (p ?? (loading ? last : null));
  return (
    <>
      <AlbumList board={board} />
      {locked && <PasswordDialog open postId={postId} onClose={toList} onOpened={() => refresh()} />}
      {shown && <AlbumViewer board={board} photo={shown} currentId={postId} onLeave={() => setLeaving(true)} />}
    </>
  );
}
