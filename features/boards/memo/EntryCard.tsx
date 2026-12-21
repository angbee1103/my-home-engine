"use client";

/**
 * 메모 낱장 한 장(시안 4-1 · 4-2 · D4 4-3).
 *
 * - 위 줄: 쓴 사람 · 때(· 수정됨) · "새" · [링크 복사] [수정] [삭제] (폰은 ⋯ 창).
 * - [링크 복사] = 읽을 수 있는 사람 누구나 · 〈이 메모 링크를 복사했어요〉(받는 사람도 권한대로만 열려요).
 * - [수정] = 그 낱장을 쓴 사람만 · 그 자리가 고치는 칸(굵게만) + [취소] [저장] → "· 수정됨"(D4 3-4 끝줄: 고치던 내용은 남기지 않아요).
 * - [삭제] = 쓴 사람 · 주인 · 공동 작성자(주인의 낱장은 빼고) · "이 메모를 삭제할까요? 이 메모 하나만 지워져요."
 *   첫 메모에는 낱장 삭제가 없고 타래 삭제만 있어요(시안 4-2 "삭제 (타래 통째로)").
 * - 글 정렬은 타래의 것(타래 하나에 하나 — 2026-12-16) · 바탕은 그 낱장의 바탕을 연하게(글자 색은 바탕 밝기로) · 글 속 https 주소는 저절로 링크(새 창).
 */

import { useRouter } from "next/navigation";
import { useState, type MouseEvent } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { RichView } from "@/components/common/editor/RichView";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { MemoEntryTarget } from "@/lib/auth/types";
import { memo_entry_delete, memo_entry_update, post_trash, trash_restore, type BoardItem, type MemoEntryItem, type PostDetail } from "@/lib/data";
import { readMemo } from "@/lib/data/memo";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useRefreshDoors } from "@/lib/data/useDoor";
import { isEmptyBlocks, type Blocks } from "@/lib/richtext/blocks";
import { stampText } from "@/lib/text/date";
import { DEL, LIST, memoFailText, THREAD } from "@/lib/text/memo";
import { bgStyle, ENTRY_LINE_HEIGHT } from "./EntryFields";
import { EntryPhotos } from "./EntryPhotos";
import { entryUrl, memoListHref } from "./nav";
import styles from "./memo.module.css";

type Props = { entry: MemoEntryItem; board: BoardItem; thread: PostDetail; fresh: boolean; narrow: boolean; onLeave: () => void };

export function EntryCard({ entry, board, thread, fresh, narrow, onLeave }: Props) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const [editing, setEditing] = useState<Blocks | null>(null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);

  const t = postTargetOf(thread, board);
  const et: MemoEntryTarget = { post: t, author_id: entry.author_id, author_is_owner: entry.author_is_owner, first: entry.first };
  const canEdit = isOk(ask("memo.entry_edit", et));
  const canDel = entry.first ? isOk(ask("post.trash", t)) : isOk(ask("memo.entry_delete", et));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(entryUrl(board.id, thread.id, entry.id));
      toast.show(THREAD.copied);
    } catch {
      toast.show(THREAD.copyFail);
    }
  }

  function askDelete(anchor: HTMLElement | null) {
    if (entry.first) {
      del.ask({
        kind: "trash",
        anchor,
        verb: "삭제",
        question: DEL.threadQuestion,
        lines: [DEL.threadLine(Math.max(0, (thread.memo?.count ?? 1) - 1))],
        count: 1,
        unit: "개",
        run: () => post_trash([thread.id]),
        restore: () => trash_restore([thread.id]),
        leave: () => {
          onLeave();
          router.push(memoListHref(board.id));
        },
        after: () => void refresh(),
      });
      return;
    }
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      question: DEL.entryQuestion,
      lines: [DEL.entryLine],
      count: 1,
      unit: "개",
      doneText: DEL.entryDone,
      run: () => memo_entry_delete(entry.id),
      restore: () => trash_restore([entry.id]),
      after: () => void refresh(),
    });
  }

  async function saveEdit() {
    if (!editing || busy) return;
    if (isEmptyBlocks(editing) && entry.photos.length === 0) {
      toast.show("글을 써 주세요");
      return;
    }
    setBusy(true);
    const res = await guard(() => memo_entry_update(entry.id, { body: editing }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      toast.show(memoFailText(res));
      return;
    }
    setEditing(null);
    await refresh();
  }

  const who = entry.name ?? THREAD.leftMember;
  const menu = (
    <span className={styles.entryActs}>
      {fresh && <span className={styles.freshDot}>{THREAD.fresh}</span>}
      {narrow ? (
        <button type="button" className={styles.iconBtn} aria-label={THREAD.entryMenu} onClick={() => setSheet(true)}>
          <Icon name="more" size={18} />
        </button>
      ) : (
        editing === null && (
          <>
            <button type="button" className={styles.lnk} onClick={() => void copyLink()}>
              {THREAD.copyLink}
            </button>
            {canEdit && (
              <button type="button" className={styles.lnk} onClick={() => setEditing(entry.body)}>
                {THREAD.edit}
              </button>
            )}
            {canDel && (
              <button type="button" className={styles.lnk} onClick={(e: MouseEvent<HTMLButtonElement>) => askDelete(e.currentTarget)}>
                {THREAD.del}
              </button>
            )}
          </>
        )
      )}
    </span>
  );

  return (
    <article className={styles.entry} style={bgStyle(entry.bg)} data-entry={entry.id} data-align={readMemo(thread.data).align} data-testid="memo-entry" data-fresh={fresh ? "1" : "0"}>
      <div className={styles.entryHead}>
        <span>
          <strong className={styles.who}>{who}</strong>
          <span className={styles.soft}>
            {" · "}
            {stampText(entry.created_at)}
            {entry.edited ? THREAD.edited : ""}
          </span>
        </span>
        {menu}
      </div>
      {editing === null ? (
        <RichView value={entry.body} mode="bold" autoLink baseLineHeight={ENTRY_LINE_HEIGHT} className={styles.entryText} />
      ) : (
        <div className={styles.entryEdit}>
          <RichEditor value={entry.body} onChange={setEditing} mode="bold" baseLineHeight={ENTRY_LINE_HEIGHT} label={THREAD.edit} />
          <div className={styles.entryEditBtns}>
            <Button onClick={() => setEditing(null)}>{THREAD.cancel}</Button>
            {/* 폰에서 꾸미기 줄이 내려가며 단추가 밀려 첫 누름이 헛도는 일이 없게(ThreadView의 [메모 잇기]와 같은 생각) */}
            <Button tone="solid" onMouseDown={(e) => e.preventDefault()} onClick={() => void saveEdit()} disabled={busy}>
              {THREAD.save}
            </Button>
          </div>
        </div>
      )}
      {entry.photos.length > 0 && <EntryPhotos photos={entry.photos} />}

      <Dialog open={sheet} onClose={() => setSheet(false)} title="메모" testId="entry-sheet">
        <div className={styles.sheet}>
          <button
            type="button"
            className={styles.sheetBtn}
            onClick={() => {
              setSheet(false);
              void copyLink();
            }}
          >
            {THREAD.copyLink}
          </button>
          {canEdit && (
            <button
              type="button"
              className={styles.sheetBtn}
              onClick={() => {
                setSheet(false);
                setEditing(entry.body);
              }}
            >
              {THREAD.edit}
            </button>
          )}
          {canDel && (
            <button
              type="button"
              className={styles.sheetBtn}
              onClick={() => {
                setSheet(false);
                askDelete(null);
              }}
            >
              {entry.first ? THREAD.delFirst : THREAD.del}
            </button>
          )}
          <button type="button" className={styles.sheetBtn} onClick={() => setSheet(false)}>
            {LIST.close}
          </button>
        </div>
      </Dialog>
    </article>
  );
}
