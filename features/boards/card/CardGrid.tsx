"use client";

/**
 * 프로필 칸(시안 6-1 PC: 216px 이상씩 채움 · 6-2 폰: 두 줄).
 *
 * - 칸 = 목록 흉상(전신에서 자른 부분 · PC / 폰 따로 맞춤) + 아래 그라데이션 위 "#태그 · 날짜" · 이름 · 한 줄 소개.
 * - 카드 비율은 게시판 값(3:5 · 3:4 · 1:1 — 제어판 F20). 공개 범위 딱지는 전체 공개가 아닐 때만(D4 3-5).
 * - 잠금 칸은 F3 부품(LockRowItem tile — 그림 자리에 자물쇠).
 * - 편집 중: 눌러도 보기로 가지 않고 골라요 · 내 카드는 이름 · 한 줄 소개를 그 자리에서 고쳐요(칸에서 나가면 저장 — 저절로 저장) ·
 *   주인 · [게시판 설정]에게는 [앞으로 / 뒤로 옮기기](D4 4-5 · 11장 8번) ·
 *   내 카드는 고르는 칸 아래 [그림 넣기 · 자르기](목록 흉상 — 시안 6-1 · 6-2 · 확인 2026-12-02 ⓒ).
 */

import Link from "@/components/common/Link";
import { useState } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import type { Role } from "@/lib/config/keys";
import { CARD_LIMITS, TITLE_MAX } from "@/lib/config/limits";
import type { BoardItem, ListRow, PostItem } from "@/lib/data";
import { bustImage, cardRatioOf, readCard } from "@/lib/data/card";
import { ROUTES } from "@/lib/routes";
import { LIST } from "@/lib/text/card";
import { visLabel } from "@/lib/text/labels";
import styles from "./card.module.css";

export type CardTextEdit = { id: string; title: string; line: string };

type Props = {
  rows: ListRow[];
  sel: ListSelection;
  board: BoardItem;
  role: Role;
  /** 이 카드를 내가 고칠 수 있나(글자 바로 고치기) */
  canEdit: (row: PostItem) => boolean;
  /** 순서를 바꿀 수 있나(주인 · [게시판 설정]) */
  canOrder: boolean;
  onText: (e: CardTextEdit, row: PostItem) => void;
  /** 내 카드의 목록 흉상 바꾸기 */
  onPickBust: (row: PostItem) => void;
  onMove: (id: string, dir: "up" | "down") => void;
};

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

export function CardGrid({ rows, sel, board, role, canEdit, canOrder, onText, onPickBust, onMove }: Props) {
  const ratio = cardRatioOf(board.list_theme);
  return (
    <div className={styles.box}>
      <div className={styles.grid} data-testid="card-grid" data-editing={sel.editing ? "1" : "0"}>
        {rows.map((row) =>
          isLock(row) ? (
            <div key={row.id} className={styles.lockCell} data-testid="card-lock">
              <LockRowItem row={row} look="tile" role={role} postHref={ROUTES.post(board.id, row.id)} onUnlocked={() => undefined} ratio={String(ratio)} caption={false} />
            </div>
          ) : (
            <Cell key={row.id} row={row} sel={sel} board={board} ratio={ratio} mine={canEdit(row)} canOrder={canOrder} onText={onText} onPickBust={onPickBust} onMove={onMove} />
          ),
        )}
      </div>
    </div>
  );
}

type CellProps = { row: PostItem; sel: ListSelection; board: BoardItem; ratio: number; mine: boolean; canOrder: boolean; onText: Props["onText"]; onPickBust: Props["onPickBust"]; onMove: Props["onMove"] };

function Cell({ row, sel, board, ratio, mine, canOrder, onText, onPickBust, onMove }: CellProps) {
  const c = readCard(row.data);
  // 흉상은 맞춘 한 벌(pc 칸)을 PC와 폰에 같이 써요(2026-12-11 — mob 칸은 옛 값 · 같은 값으로 저장만)
  const crop = c.bust ? c.bust.pc : undefined;
  const meta = [row.tags[0] ? `#${row.tags[0]}` : c.aff, c.date].filter(Boolean).join(" · ");
  const can = sel.canSelect(row);
  const picked = sel.editing && sel.isSelected(row.id);
  const badge = row.vis !== "all" ? visLabel(row.vis, board.view) : null;
  const img = <CroppedImage img={bustImage(c)} ratio={ratio} crop={crop} className={styles.shotImg} />;

  if (!sel.editing) {
    return (
      <div className={styles.cell} data-testid="card-cell" data-id={row.id}>
        <Link href={ROUTES.post(board.id, row.id)} className={styles.card} aria-label={LIST.open(row.title, c.line)} style={{ ["--cc" as string]: c.color }}>
          <span className={styles.shot}>
            {img}
            {badge && <span className={styles.badge}>{badge}</span>}
            <span className={styles.cap}>
              {meta && <span className={styles.meta}>{meta}</span>}
              <span className={styles.name}>{row.title}</span>
              {c.line && <span className={styles.line}>{c.line}</span>}
            </span>
          </span>
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.cell} data-picked={picked ? "1" : "0"} data-testid="card-cell" data-id={row.id}>
      <div className={styles.card} role="group" aria-label={row.title}>
        <span className={styles.shot}>
          <button type="button" className={styles.shotBtn} aria-label={LIST.pick(row.title)} aria-pressed={can ? picked : undefined} disabled={!can} onClick={() => can && sel.toggle(row.id)}>
            {img}
          </button>
          {badge && <span className={styles.badge}>{badge}</span>}
          {mine ? (
            <TextFields key={`${row.id}-${row.updated_at}`} row={row} line={c.line} onText={onText} />
          ) : (
            <span className={styles.cap}>
              {meta && <span className={styles.meta}>{meta}</span>}
              <span className={styles.name}>{row.title}</span>
              {c.line && <span className={styles.line}>{c.line}</span>}
            </span>
          )}
        </span>
      </div>
      {mine && (
        <button type="button" className={styles.bustBtn} aria-label={LIST.bustPick(row.title)} title={LIST.bustPick(row.title)} onClick={() => onPickBust(row)} data-testid="card-bust-edit">
          <Icon name="image" size={18} />
        </button>
      )}
      {can && (
        <label className={styles.check}>
          <input type="checkbox" checked={picked} onChange={() => sel.toggle(row.id)} aria-label={LIST.pick(row.title)} />
        </label>
      )}
      {canOrder && (
        <span className={styles.ops}>
          <button type="button" className={styles.op} aria-label={`${row.title} · ${LIST.up}`} title={LIST.up} onClick={() => onMove(row.id, "up")}>
            <Icon name="arrowUp" size={16} />
          </button>
          <button type="button" className={styles.op} aria-label={`${row.title} · ${LIST.down}`} title={LIST.down} onClick={() => onMove(row.id, "down")}>
            <Icon name="arrowDown" size={16} />
          </button>
        </span>
      )}
    </div>
  );
}

/** 글자 바로 고치기 — 칸에서 나가면(초점이 빠지면) 바뀐 것만 저장해요 */
function TextFields({ row, line, onText }: { row: PostItem; line: string; onText: Props["onText"] }) {
  const [title, setTitle] = useState(row.title);
  const [ln, setLn] = useState(line);
  const commit = () => {
    const t = title.replace(/\s+/g, " ").trim();
    if (!t) {
      setTitle(row.title); // 이름은 비울 수 없어요 — 원래대로
      return;
    }
    if (t !== row.title || ln !== line) onText({ id: row.id, title: t, line: ln }, row);
  };
  return (
    <span className={[styles.cap, styles.capEdit].join(" ")}>
      <input className={[styles.capInput, styles.capInputName].join(" ")} value={title} maxLength={TITLE_MAX} aria-label={LIST.nameField(row.title)} onChange={(e) => setTitle(e.target.value)} onBlur={commit} />
      <input className={styles.capInput} value={ln} maxLength={CARD_LIMITS.field} aria-label={LIST.lineField(row.title)} onChange={(e) => setLn(e.target.value)} onBlur={commit} />
    </span>
  );
}
