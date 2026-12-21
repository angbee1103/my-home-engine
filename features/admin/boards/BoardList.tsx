"use client";

/** 제어판 › 게시판의 메뉴 순서 목록(시안 12-3 .bl) — 아이콘 · 이름 · 종류 · 보는 사람 · 메뉴에서 숨김 · ↑↓(손가락 규칙 — 끌기 대신 단추) */

import { Icon } from "@/components/icons/Icon";
import { FolderPicture } from "@/features/widgets/icons/IconDecorate";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { WT } from "@/lib/world/text";
import { useBoardDraft } from "./boardDraft";
import styles from "./boards.module.css";

export function BoardList({ selected, onPick }: { selected: string | null; onPick: (id: string) => void }) {
  const d = useBoardDraft();
  return (
    <div className={styles.bl} role="list" aria-label={T.listAria} data-testid="board-list">
      {d.list.map((b, i) => {
        const name = b.name.trim() || T.noName;
        const sub = b.t === "link" ? `${T.linkKind} · ${T.linkTab(b.new_tab)}` : `${T.kindLabel(b.kind)} · ${T.viewShort[b.view]}`;
        return (
          <div key={b.id} className={styles.br} role="listitem" aria-current={b.id === selected ? "true" : undefined} data-testid="board-row">
            <button type="button" className={styles.bp} onClick={() => onPick(b.id)}>
              <span className={styles.ic} aria-hidden>
                <FolderPicture icon={b.t === "board" ? b.icon : null} fallback={<i className={styles.fic} />} />
              </span>
              <span className={styles.bt}>
                <b>{name}</b>
                <small>
                  {sub}
                  {!b.in_menu ? ` · ${T.menuHidden}` : ""}
                  {b.kind === "world" && !b.world_on ? ` · ${WT.admin.boardOff}` : ""}
                </small>
              </span>
            </button>
            <span className={styles.ud}>
              <button type="button" className={styles.ib} disabled={i === 0} aria-label={T.upOf(name)} onClick={() => d.move(b.id, -1)}>
                <Icon name="arrowUp" size={16} />
              </button>
              <button type="button" className={styles.ib} disabled={i === d.list.length - 1} aria-label={T.downOf(name)} onClick={() => d.move(b.id, 1)}>
                <Icon name="arrowDown" size={16} />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
