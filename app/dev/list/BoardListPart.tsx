"use client";

import { useSyncExternalStore } from "react";
import { ButtonLink } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import { ListShell } from "@/components/common/list/ListShell";
import { replaceQuery, useListQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { isOk } from "@/lib/auth/can";
import type { ListKind } from "@/lib/data/sort";
import { get_board, list_boards, list_posts } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { EMPTY_TEXT } from "@/lib/text/empty";
import { OpenPanel } from "./OpenPanel";
import { DevRows } from "./DevRows";
import styles from "./check.module.css";

const MOBILE = "(max-width: 640px)";
function subscribeWidth(fn: () => void) {
  const m = window.matchMedia(MOBILE);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}
const isMobile = () => window.matchMedia(MOBILE).matches;

/** 이 확인용 화면 안의 주소(로그인 뒤 돌아올 곳 · 못 들어가는 화면) — 진짜 주소 모양은 F5 */
export const devPostHref = (boardId: string, postId: string) => `/dev/list?tab=list&board=${encodeURIComponent(boardId)}&open=${encodeURIComponent(postId)}`;

export function BoardListPart() {
  const boards = useDoor("list_boards", [], list_boards);
  const list = (boards.data?.ok ? boards.data.data : []).filter((b) => b.t === "board");
  const picked = useQueryParam("board");
  const boardId = picked || list[0]?.id || "";

  return (
    <div className={styles.stack}>
      <div className={styles.row} role="group" aria-label="게시판 고르기">
        {list.map((b) => (
          <button
            key={b.id}
            type="button"
            className={styles.pick}
            aria-pressed={b.id === boardId}
            onClick={() => replaceQuery({ board: b.id, page: null, q: null, tag: null, sort: null, open: null })}
          >
            {b.name}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        사진첩은 멤버부터 · 작업실은 공동 작성자부터 보는 게시판이에요. 볼 수 없는 게시판은 위 줄에 안 나와요. 기록 게시판은 권한 없는 글을 &quot;목록에서 숨기기&quot;로 정해 둬서
        잠금 줄이 없어요. 가짜 글 비밀번호는 <b>123456</b>이에요.
      </p>
      {boardId && <BoardList key={boardId} boardId={boardId} />}
    </div>
  );
}

function BoardList({ boardId }: { boardId: string }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const query = useListQuery();
  const open = useQueryParam("open");
  const mobile = useSyncExternalStore(subscribeWidth, isMobile, () => false);
  const board = useDoor("get_board", [boardId], () => get_board(boardId));
  const b = board.data?.ok ? board.data.data : null;
  const kind = (b?.kind ?? "posting") as ListKind;
  const paged = kind !== "session"; // TRPG는 쪽 번호 없이 이어서(D4 3-10)
  const device = mobile ? "mobile" : "pc";
  const result = useDoor("list_posts", [boardId, query.page, query.q, query.tag, query.sort, device, paged], () =>
    list_posts(boardId, { page: query.page, q: query.q, tag: query.tag, sort: query.sort, device, all: !paged }),
  );

  if (board.data && !board.data.ok) {
    const e = board.data.error;
    return <DoorGate error={e === "notfound" ? "notfound" : "forbidden"} next={`/dev/list?tab=list&board=${encodeURIComponent(boardId)}`} />;
  }
  if (!b) return null;

  if (open) return <OpenPanel boardId={boardId} postId={open} />;

  const bt = boardTargetOf(b);
  const canWrite = isOk(ask("post.create", bt));
  const writeHref = `/dev/list?tab=draft&board=${encodeURIComponent(boardId)}`;
  const firstLabel = EMPTY_TEXT[kind].first;
  const r = result.data?.ok ? result.data.data : null;

  return (
    <ListShell
      kind={kind}
      boardName={b.name}
      intro="[게시판 소개 한 줄]"
      back={{ href: "/dev", label: "확인용 화면" }}
      query={query}
      result={result.data ? r : null}
      paged={paged}
      actions={canWrite && firstLabel ? <ButtonLink href={writeHref} tone="solid">{firstLabel}</ButtonLink> : null}
      first={canWrite ? { href: writeHref } : null}
      canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, b)))}
      onChanged={refresh}
    >
      {(rows, sel) => (
        <DevRows kind={kind} rows={rows} sel={sel} role={me.role} postHref={(id) => devPostHref(boardId, id)} onOpen={(id) => replaceQuery({ open: id })} />
      )}
    </ListShell>
  );
}
