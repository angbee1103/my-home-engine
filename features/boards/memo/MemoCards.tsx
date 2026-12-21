"use client";

/**
 * 메모 목록의 카드(시안 4-1 PC 격자 · 4-2 모바일 쌓인 카드 · D4 4-3 "타래(제목만 보임)").
 *
 * | | PC | 폰 |
 * |---|---|---|
 * | 위 | "#태그 · 날짜" · 압정 버튼 | 압정 표시 · "#태그 · 날짜" · 상태 · 새 N |
 * | 가운데 | 제목(명조) | 제목 |
 * | 아래 | 상태 · "새 N" · "고정됨" · [삭제] | ⋯ → [맨 앞에 고정 / 고정 풀기] · [타래 통째로 삭제] |
 *
 * - 압정(맨 앞에 고정 / 고정 풀기)은 **타래를 시작한 사람만** 눌러요(D3 12장 5번 · can post.edit). 다른 사람에게는 고정된 것만 표시.
 * - [삭제] = 쓴 사람 · 주인 · 공동 작성자(주인의 타래는 빼고 — D2 4-2) · 누른 버튼 아래 작은 창 "첫 메모와 이어진 메모 N개가 함께 지워져요."
 * - "새 N" = 내가 마지막으로 본 뒤 남이 이은 낱장 수(seen.ts — 승인된 사람은 사람마다 서버에 · 손님 쪽은 이 기기에).
 * - 잠금 줄은 F3 부품(LockRowItem)이 그려요. 편집 중에는 눌러도 타래로 가지 않고 골라요(D4 3-10).
 */

import Link from "@/components/common/Link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Role } from "@/lib/config/keys";
import { memo_update, post_trash, trash_restore, type BoardItem, type ListRow, type PostItem } from "@/lib/data";
import { readMemo } from "@/lib/data/memo";
import { postTargetOf } from "@/lib/data/targets";
import { useCan } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { shortDate } from "@/lib/text/date";
import { DEL, LIST, memoFailText, STATUS_LABEL } from "@/lib/text/memo";
import { freshCount, useSeen } from "./seen";
import { threadHref } from "./nav";
import styles from "./memo.module.css";

type Props = { rows: ListRow[]; sel: ListSelection; board: BoardItem; role: Role; narrow: boolean; onChanged: () => void };

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

export function MemoCards({ rows, sel, board, role, narrow, onChanged }: Props) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const guard = useSaveGuard();
  const seen = useSeen();
  const [sheet, setSheet] = useState<PostItem | null>(null);

  const rights = (p: PostItem) => {
    const t = postTargetOf(p, board);
    return { pin: isOk(ask("post.edit", t)), trash: isOk(ask("post.trash", t)) };
  };

  async function togglePin(p: PostItem) {
    const res = await guard(() => memo_update(p.id, { pinned: !p.pinned }));
    if (!res) return;
    if (!res.ok) {
      toast.show(memoFailText(res));
      return;
    }
    toast.show(p.pinned ? LIST.unpinned_done : LIST.pinned_done);
    onChanged();
  }

  function askTrash(p: PostItem, anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      question: DEL.threadQuestion,
      lines: [DEL.threadLine(Math.max(0, (p.memo?.count ?? 1) - 1))],
      count: 1,
      unit: "개",
      run: () => post_trash([p.id]),
      restore: () => trash_restore([p.id]),
      after: onChanged,
    });
  }

  const sheetRights = sheet ? rights(sheet) : null;
  return (
    <>
      <div className={styles.cards} data-testid="memo-cards" data-editing={sel.editing ? "1" : "0"}>
        {rows.map((row) => {
          if (isLock(row)) {
            return (
              <div key={row.id} className={[styles.card, styles.lockCard].join(" ")} data-testid="memo-lock">
                <LockRowItem row={row} look="row" role={role} postHref={ROUTES.post(board.id, row.id)} onUnlocked={(id) => router.push(ROUTES.post(board.id, id))} />
              </div>
            );
          }
          const r = rights(row);
          const fresh = freshCount(row.memo?.others ?? [], seen(row.id, row.memo?.seen));
          return (
            <MemoCard
              key={row.id}
              row={row}
              sel={sel}
              href={threadHref(board.id, row.id)}
              narrow={narrow}
              fresh={fresh}
              pinBtn={
                r.pin ? (
                  <button type="button" className={styles.pin} aria-pressed={row.pinned} aria-label={row.pinned ? LIST.unpin : LIST.pin} title={row.pinned ? LIST.unpin : LIST.pin} onClick={() => void togglePin(row)} hidden={sel.editing}>
                    <Icon name={row.pinned ? "pinFilled" : "pin"} size={17} />
                  </button>
                ) : row.pinned ? (
                  <span className={styles.pinMark} aria-label={LIST.pinned}>
                    <Icon name="pinFilled" size={15} />
                  </span>
                ) : null
              }
              delBtn={
                r.trash && !sel.editing ? (
                  <button type="button" className={styles.lnk} onClick={(e) => askTrash(row, e.currentTarget)}>
                    {LIST.del}
                  </button>
                ) : null
              }
              moreBtn={
                (r.pin || r.trash) && !sel.editing ? (
                  <button type="button" className={styles.more} aria-label={LIST.more(row.title)} onClick={() => setSheet(row)}>
                    <Icon name="more" size={20} />
                  </button>
                ) : null
              }
            />
          );
        })}
      </div>
      <Dialog open={!!sheet} onClose={() => setSheet(null)} title={sheet?.title ?? ""} testId="memo-sheet">
        <div className={styles.sheet}>
          {sheet && sheetRights?.pin && (
            <button
              type="button"
              className={styles.sheetBtn}
              onClick={() => {
                const p = sheet;
                setSheet(null);
                void togglePin(p);
              }}
            >
              {sheet.pinned ? LIST.unpin : LIST.pin}
            </button>
          )}
          {sheet && sheetRights?.trash && (
            <button
              type="button"
              className={styles.sheetBtn}
              onClick={() => {
                const p = sheet;
                setSheet(null);
                askTrash(p, null);
              }}
            >
              {LIST.deleteThread}
            </button>
          )}
          <button type="button" className={styles.sheetBtn} onClick={() => setSheet(null)}>
            {LIST.close}
          </button>
        </div>
      </Dialog>
    </>
  );
}

type CardProps = { row: PostItem; sel: ListSelection; href: string; narrow: boolean; fresh: number; pinBtn: ReactNode; delBtn: ReactNode; moreBtn: ReactNode };

function MemoCard({ row, sel, href, narrow, fresh, pinBtn, delBtn, moreBtn }: CardProps) {
  const status = readMemo(row.data).status;
  const canPick = sel.editing && sel.canSelect(row);
  const picked = sel.isSelected(row.id);
  const meta = [row.tags[0] ? `#${row.tags[0]}` : null, shortDate(row.created_at)].filter(Boolean).join(" · ");
  const chips = (
    <>
      <span className={styles.st} data-st={status}>
        {STATUS_LABEL[status]}
      </span>
      {fresh > 0 && <span className={styles.fresh}>{LIST.fresh(fresh)}</span>}
    </>
  );
  const title = sel.editing ? (
    <button type="button" className={styles.cardTitle} onClick={() => canPick && sel.toggle(row.id)} aria-pressed={canPick ? picked : undefined} disabled={!canPick}>
      {row.title}
    </button>
  ) : (
    <Link href={href} className={styles.cardTitle}>
      {row.title}
    </Link>
  );
  const check = canPick ? (
    <label className={styles.check}>
      <input type="checkbox" checked={picked} onChange={() => sel.toggle(row.id)} aria-label={LIST.pick(row.title)} />
    </label>
  ) : null;

  if (narrow) {
    return (
      <div className={styles.card} data-testid="memo-card" data-picked={picked ? "1" : "0"} data-pinned={row.pinned ? "1" : "0"}>
        {check}
        <div className={styles.cardMain}>
          <span className={styles.meta}>
            {row.pinned && (
              <span className={styles.pinMark} aria-label={LIST.pinned}>
                <Icon name="pinFilled" size={13} />
              </span>
            )}
            <span>{meta}</span>
            {chips}
          </span>
          {title}
        </div>
        {moreBtn}
      </div>
    );
  }
  return (
    <div className={styles.card} data-testid="memo-card" data-picked={picked ? "1" : "0"} data-pinned={row.pinned ? "1" : "0"}>
      <div className={styles.cardTop}>
        <span className={styles.meta}>
          {check}
          <span>{meta}</span>
        </span>
        {pinBtn}
      </div>
      {title}
      <div className={styles.cardBottom}>
        <span className={styles.chips}>
          {chips}
          {row.pinned && <span className={styles.pinText}>{LIST.pinned}</span>}
        </span>
        {delBtn}
      </div>
    </div>
  );
}
