"use client";

/**
 * 확인용 줄 · 카드 — 진짜 모양(리스트 · 썸네일 · 사진 카드 · 앨범 · 페어 · 프로필 · 세션)은 F7 ~ F15에서 시안대로 만들어요.
 * 여기서는 목록 틀이 넘겨 준 줄을 두 가지(글자 줄 / 카드)로만 그려요. 잠금 줄은 F3 공통 부품(LockRowItem) 그대로예요.
 */

import type { CSSProperties } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import type { Role } from "@/lib/config/keys";
import type { ListRow, PostItem } from "@/lib/data";
import type { ListKind } from "@/lib/data/sort";
import { listDate } from "@/lib/text/date";
import { visBadge } from "@/lib/text/list";
import styles from "./check.module.css";

const TILE_KINDS: ListKind[] = ["album", "card", "pair", "session"];
const RATIO: Partial<Record<ListKind, string>> = { album: "1 / 1", card: "3 / 5", pair: "4 / 3", session: "4 / 3" };

type Props = {
  kind: ListKind;
  rows: ListRow[];
  sel: ListSelection;
  role: Role;
  postHref: (id: string) => string;
  onOpen: (id: string) => void;
};

export function DevRows({ kind, rows, sel, role, postHref, onOpen }: Props) {
  const tile = TILE_KINDS.includes(kind);
  return (
    <div className={tile ? styles.grid : styles.lines} data-testid="post-rows">
      {rows.map((row) =>
        "lock" in row ? (
          <div key={row.id} className={styles.item}>
            <LockRowItem row={row} look={tile ? "tile" : "row"} role={role} postHref={postHref(row.id)} onUnlocked={onOpen} ratio={RATIO[kind]} />
          </div>
        ) : (
          <OpenRow key={row.id} row={row} tile={tile} ratio={RATIO[kind]} sel={sel} onOpen={onOpen} />
        ),
      )}
    </div>
  );
}

function OpenRow({ row, tile, ratio, sel, onOpen }: { row: PostItem; tile: boolean; ratio?: string; sel: ListSelection; onOpen: (id: string) => void }) {
  const can = sel.canSelect(row);
  const picked = sel.isSelected(row.id);
  const badge = visBadge(row.vis);
  const meta = `${row.author_name ?? "나간 멤버"} · ${listDate(row.created_at)}`;
  const check = sel.editing && can && (
    <label className={styles.check}>
      <input type="checkbox" checked={picked} onChange={() => sel.toggle(row.id)} aria-label={`${row.title} 고르기`} />
    </label>
  );
  // 편집 중에는 눌러도 글로 가지 않아요 — 고를 수 있는 줄은 고르기, 고를 수 없는 줄은 아무 일 없음(D4 3-10)
  const press = () => (sel.editing ? can && sel.toggle(row.id) : onOpen(row.id));

  return (
    <div className={[styles.item, picked ? styles.picked : ""].join(" ")} data-testid="open-row" data-selectable={sel.editing ? (can ? "1" : "0") : undefined}>
      {check}
      <button type="button" className={tile ? styles.card : styles.line} onClick={press} aria-pressed={sel.editing && can ? picked : undefined} disabled={sel.editing && !can}>
        {tile && (
          <span className={styles.cover} style={{ aspectRatio: ratio } as CSSProperties}>
            <span>{row.title}</span>
          </span>
        )}
        <span className={styles.lineMain}>
          <span className={styles.title}>{row.title}</span>
          {row.tags.slice(0, 2).map((t) => (
            <span key={t} className={styles.chip}>
              #{t}
            </span>
          ))}
          {badge && <span className={styles.lockChip}>{badge}</span>}
        </span>
        <span className={styles.meta}>{meta}</span>
      </button>
    </div>
  );
}
