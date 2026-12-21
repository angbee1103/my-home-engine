"use client";

/**
 * 제어판 › 게시판 구역(F20 ② · 시안 12-3 · 12-4).
 *
 * - PC: 왼쪽 메뉴 순서 목록(게시판 · 바깥 링크 · ↑↓ · [+ 새 게시판] [+ 바깥 링크]) / 오른쪽 고른 줄의 탭(기본 · 목록 모양 · 권한).
 * - 폰: 목록 → 자세히 두 걸음(D4 8장 "모바일"). 자세히에서 [← 게시판 목록].
 * - 고른 줄 · 탭은 주소(?board= · ?tab=)에 담아요 — 뒤로 가기 · 새로 고침 · [고칠 곳]이 그 줄로 데려가요.
 * - 탭은 맡은 것만: 권한 탭은 "게시판 권한 · 지우기"까지 맡았을 때만(D2 4-5) · 바깥 링크는 기본 탭만.
 * 누가: board.manage(주인 · "게시판 설정"을 맡은 공동 작성자) — 그 밖은 AdminPlace가 까닭 한 줄만 보여 줘요.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { BasicTab } from "./BasicTab";
import { BoardList } from "./BoardList";
import { useBoardDraft, type BoardTab } from "./boardDraft";
import { ListTab } from "./ListTab";
import { NewBoardDialog, NewLinkDialog } from "./NewDialogs";
import { PermTab } from "./PermTab";
import styles from "./boards.module.css";

const TABS: BoardTab[] = ["basic", "list", "perm"];

export function BoardsSection() {
  const d = useBoardDraft();
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const narrow = useNarrow();
  const [adding, setAdding] = useState<"board" | "link" | null>(null);

  const raw = search.get("board");
  const sel = (raw && d.board(raw)) || (narrow ? null : d.list[0] ?? null);
  const isLink = sel?.t === "link";
  const tabs = isLink ? (["basic"] as BoardTab[]) : TABS.filter((t) => t !== "perm" || d.canPerm);
  const rawTab = search.get("tab") as BoardTab | null;
  const tab = rawTab && tabs.includes(rawTab) ? rawTab : "basic";

  const go = (board: string | null, t?: BoardTab) => {
    const q = new URLSearchParams();
    if (board) q.set("board", board);
    if (board && t && t !== "basic") q.set("tab", t);
    const s = q.toString();
    router.replace(`${pathname ?? ROUTES.admin("boards")}${s ? `?${s}` : ""}`, { scroll: false });
  };

  const showList = !narrow || !raw;
  const showDetail = !narrow || !!raw;

  return (
    <div className={styles.wrap} data-testid="admin-boards">
      {showList ? (
        <div className={styles.side}>
          <BoardList selected={sel?.id ?? null} onPick={(id) => go(id, tab)} />
          <div className={styles.add}>
            <Button tone="solid" onClick={() => setAdding("board")} data-testid="board-add">
              {T.addBoard}
            </Button>
            <Button onClick={() => setAdding("link")} data-testid="link-add">
              {T.addLink}
            </Button>
          </div>
          <p className={styles.hint}>
            {T.count(d.list.filter((b) => b.t === "board").length, d.list.filter((b) => b.t === "link").length)} · {T.countHint}
          </p>
        </div>
      ) : null}
      {showDetail ? (
        <div className={styles.detail}>
          {narrow ? (
            <button type="button" className={styles.backList} onClick={() => go(null)} data-testid="board-back">
              {T.backList}
            </button>
          ) : null}
          {sel ? (
            <>
              <div className={styles.bh}>
                <h2>{sel.name.trim() || T.noName}</h2>
                <span className={styles.chip}>{T.kindLabel(sel.kind)}</span>
              </div>
              {tabs.length > 1 ? (
                <div className={styles.tabs} role="tablist" aria-label={T.tabList}>
                  {tabs.map((t) => (
                    <button key={t} type="button" role="tab" className={styles.tab} aria-selected={t === tab} onClick={() => go(sel.id, t)} data-testid={`board-tab-${t}`}>
                      {T.tabs[t]}
                    </button>
                  ))}
                </div>
              ) : null}
              <div role={tabs.length > 1 ? "tabpanel" : undefined}>
                {tab === "basic" ? <BasicTab board={sel} onGone={() => go(null)} /> : null}
                {tab === "list" ? <ListTab board={sel} /> : null}
                {tab === "perm" ? <PermTab board={sel} /> : null}
              </div>
            </>
          ) : d.ready && !d.list.length ? (
            <div className={styles.empty}>{narrow ? T.emptyMobile : T.empty}</div>
          ) : null}
        </div>
      ) : null}
      <NewBoardDialog open={adding === "board"} onClose={() => setAdding(null)} onMade={(id) => go(id)} />
      <NewLinkDialog open={adding === "link"} onClose={() => setAdding(null)} onMade={(id) => go(id)} />
    </div>
  );
}
