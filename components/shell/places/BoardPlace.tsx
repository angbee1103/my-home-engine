"use client";

/**
 * 게시판 주소의 자리(F5 · F7) — 게시판 종류마다의 화면은 features/boards/registry.ts에서 골라요.
 *
 * - 문(get_board)이 막으면 못 들어가는 화면(D4 3-7)이 떠요 — 볼 수 없는 게시판은 이름도 안 보여요.
 * - 페이지 제목에는 볼 수 있을 때만 게시판 이름을 넣어요(X1-05). 글 하나 · 글쓰기는 그 화면이 제목을 정해요.
 * - 아직 만들지 않은 종류는 "다음 묶음에서 만들어요" 자리예요(F8 ~ F15).
 */

import Link from "@/components/common/Link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import gate from "@/components/common/gate.module.css";
import { Icon } from "@/components/icons/Icon";
import { BoardLookApply } from "@/components/shell/BoardLookLayer";
import { BOARD_SCREENS, WORLD_DOOR } from "@/features/boards/registry";
import { get_board } from "@/lib/data";
import type { BoardItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { KIND_LABEL, SHELL } from "@/lib/text/shell";
import type { BoardKind } from "@/lib/config/keys";

const STAGE: Record<BoardKind, string> = {
  posting: "F7(포스팅형)",
  album: "F8(앨범형)",
  memo: "F9(메모형)",
  todo: "F9(투두/위시형)",
  card: "F10(프로필형)",
  pair: "F11 · F12(페어 정리형)",
  session: "F13 ~ F15(TRPG)",
  world: "V2(세계형)",
};

type Where = { at: "list" } | { at: "post"; postId: string } | { at: "write"; postId: string | null } | { at: "log"; postId: string; step: "view" | "import" | "book" };

/** 게시판을 받고, 볼 수 있으면 children(게시판)을 그려요 */
function WithBoard({ boardId, where, children }: { boardId: string; where: Where; children: (b: BoardItem) => ReactNode }) {
  const pathname = usePathname();
  const q = useDoor<BoardItem>("get_board", [boardId], () => get_board(boardId));
  const board = q.data?.ok ? q.data.data : null;
  useDocTitle(where.at === "list" ? (board?.name ?? null) : null);

  if (!q.data) return null;
  if (!q.data.ok) {
    const err = q.data.error === "forbidden" ? "forbidden" : "notfound";
    const blocked = (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.board(boardId)} />
      </main>
    );
    if (!WORLD_DOOR) return blocked;
    return (
      <WORLD_DOOR boardId={boardId} worldId={where.at === "post" || where.at === "write" ? where.postId : null} edit={where.at === "write"} off={q.data.reason === "world_off"}>
        {blocked}
      </WORLD_DOOR>
    );
  }
  return (
    <>
      {/* 게시판 꾸밈(색 넷 · 뒷배경 — 제어판에서 정함) — 이 게시판을 볼 수 있을 때만(못 보면 꾸밈도 안 받아요) */}
      <BoardLookApply board={q.data.data} />
      {children(q.data.data)}
    </>
  );
}

export function BoardPlace({ boardId, where = { at: "list" } }: { boardId: string; where?: Where }) {
  return (
    <WithBoard boardId={boardId} where={where}>
      {(b) => {
        const screens = b.kind ? BOARD_SCREENS[b.kind] : undefined;
        if (!screens) return <NotYet board={b} />;
        if (where.at === "post") return <screens.Post board={b} postId={where.postId} />;
        if (where.at === "write") return <screens.Write board={b} postId={where.postId} />;
        if (where.at === "log") {
          // 백업 로그는 세션에만 있어요 — 다른 게시판의 이 주소는 "없는 것처럼"
          if (!screens.Log) return <LogNotFound boardId={b.id} postId={where.postId} />;
          return <screens.Log board={b} postId={where.postId} step={where.step} />;
        }
        return <screens.List board={b} />;
      }}
    </WithBoard>
  );
}

function LogNotFound({ boardId, postId }: { boardId: string; postId: string }) {
  return (
    <main>
      <DoorGate error="notfound" next={ROUTES.sessionLog(boardId, postId)} />
    </main>
  );
}

function NotYet({ board: b }: { board: BoardItem }) {
  return (
    <main className={gate.gate} data-testid="board-place" data-board={b.id}>
      <section className={gate.card} aria-labelledby="board-title">
        <p className={gate.sub}>
          <Link href={ROUTES.home} style={{ display: "inline-flex", alignItems: "center", gap: 4, minHeight: "var(--touch)" }}>
            <Icon name="arrowLeft" size={16} />
            {SHELL.backHome}
          </Link>
        </p>
        <h1 id="board-title" className={gate.title}>
          {b.name}
        </h1>
        <p className={gate.sub}>
          {b.kind ? KIND_LABEL[b.kind] : ""} · 이 게시판 화면은 {b.kind ? STAGE[b.kind] : "다음"} 묶음에서 만들어요.
        </p>
        <div className={gate.acts}>
          <ButtonLink href={ROUTES.home} tone="solid">
            홈으로
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
