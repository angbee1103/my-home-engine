"use client";

/**
 * 페어 목록의 카드들(시안 5-1 PC · 5-2 모바일) — 목록 모양은 게시판 값(영수증 · CD · 티켓 · 띠지 · 미니멀 — 제어판 F20).
 *
 * - 카드를 누르면 그 페어가 고른 페어틀 테마의 화면으로(D4 4-4 — 페어틀 화면은 F12 · 지금은 자리 화면).
 * - 편집 중: 눌러도 들어가지 않고 골라요(왼쪽 위 체크 · 고른 카드는 포인트 색 테두리) · 왼쪽 아래에 그 페어의 페어틀 테마 딱지.
 * - 잠금 칸은 F3 부품(LockRowItem tile). 띠지형은 옆으로 밀어서 보고 쪽 번호가 없어요.
 * - 들어올 때 살짝 떠오르고, 마우스를 올리면 살짝 떠요(동작 줄이기 · 모션 끄기면 없음 — 시안 2026-11-28).
 */

import Link from "@/components/common/Link";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { Role } from "@/lib/config/keys";
import type { BoardItem, ListRow, PostItem } from "@/lib/data";
import { cardModel, COVER_SLOT, readPair, type CardCtx, type PairData, type PairListTheme } from "@/lib/data/pair";
import { fontCss } from "@/lib/media/fonts";
import { ROUTES } from "@/lib/routes";
import { FRAME_NAME, LIST } from "@/lib/text/pair";
import { PAIR_CARDS } from "@/features/list-themes/pair/registry";
import type { CardImageSlot, PairCardKit } from "@/features/list-themes/pair/types";
import styles from "./pair.module.css";

type Props = {
  rows: ListRow[];
  sel: ListSelection;
  board: BoardItem;
  theme: PairListTheme;
  role: Role;
  narrow: boolean;
  homeName: string;
  /** 띠지 번호의 "전체"(내가 볼 수 있는 페어 수) */
  count: number | null;
};

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

/** 목록에서 카드 그림 칸 — 넣은 그림이 없거나 못 읽으면 빗금 빈칸 */
export function cardImage(p: PairData, theme: PairListTheme, slot: CardImageSlot) {
  if (slot === "cd") return <CroppedImage img={p.card.cd_img?.img} ratio={1} crop={p.card.cd_img?.crops.r11} className={styles.fill} />;
  if (slot === "name") return <CroppedImage img={p.card.name_img?.img} ratio={null} crop={p.card.name_img?.crops.r13} className={styles.fillCover} />;
  const s = COVER_SLOT[theme];
  return <CroppedImage img={p.card.cover_img?.img} ratio={s.ratio} crop={p.card.cover_img?.crops[s.key]} className={styles.fill} />;
}

export function viewKit(p: PairData, theme: PairListTheme): PairCardKit {
  return { editing: false, text: (_slot, value) => value, image: (slot) => cardImage(p, theme, slot) };
}

export function PairCards({ rows, sel, board, theme, role, narrow, homeName, count }: Props) {
  const { Card, grid } = PAIR_CARDS[theme];
  return (
    <div className={styles.cards} data-grid={grid} data-testid="pair-cards" data-theme={theme}>
      {rows.map((row) =>
        isLock(row) ? (
          <div key={row.id} className={[styles.cell, styles.lockCell].join(" ")} data-testid="pair-lock">
            <LockRowItem row={row} look="tile" role={role} postHref={ROUTES.post(board.id, row.id)} onUnlocked={() => undefined} ratio={theme === "obi" ? "0.2" : "0.8"} caption={false} />
          </div>
        ) : (
          <Cell key={row.id} row={row} sel={sel} board={board} theme={theme} narrow={narrow} ctx={{ title: row.title, tags: row.tags, createdAt: row.created_at, homeName, count }} Card={Card} />
        ),
      )}
    </div>
  );
}

type CellProps = { row: PostItem; sel: ListSelection; board: BoardItem; theme: PairListTheme; narrow: boolean; ctx: CardCtx; Card: (typeof PAIR_CARDS)[PairListTheme]["Card"] };

function Cell({ row, sel, board, theme, narrow, ctx, Card }: CellProps) {
  const p = readPair(row.data);
  const m = cardModel(p, ctx);
  const nameFont = fontCss(p.card.name_font, "var(--font-title)");
  const card = <Card m={m} nameFont={nameFont} kit={viewKit(p, theme)} narrow={narrow} namePhoto={theme === "obi" && p.card.name_mode === "photo"} />;
  const aria = LIST.open(row.title, m.a, m.b);

  if (!sel.editing) {
    return (
      <div className={styles.cell} data-testid="pair-cell" data-id={row.id}>
        <Link href={ROUTES.post(board.id, row.id)} className={styles.item} aria-label={aria}>
          {card}
        </Link>
      </div>
    );
  }
  const can = sel.canSelect(row);
  const picked = sel.isSelected(row.id);
  return (
    <div className={styles.cell} data-testid="pair-cell" data-id={row.id} data-picked={picked ? "1" : "0"}>
      <button type="button" className={styles.item} aria-label={LIST.pick(row.title)} aria-pressed={can ? picked : undefined} disabled={!can} onClick={() => can && sel.toggle(row.id)}>
        {card}
      </button>
      {can && (
        <label className={styles.check}>
          <input type="checkbox" checked={picked} onChange={() => sel.toggle(row.id)} aria-label={LIST.pick(row.title)} />
        </label>
      )}
      <span className={styles.badge}>{FRAME_NAME[p.frame]}</span>
    </div>
  );
}
