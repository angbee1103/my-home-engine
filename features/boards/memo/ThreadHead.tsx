"use client";

/**
 * 메모 타래의 머리(시안 4-1 · 4-2) — 판 이름 · "← 메모 목록" · "메모 N개" · 제목 · 타래 버튼 · 상태.
 *
 * - [완결로 바꾸기] / [진행 중으로 바꾸기] · [제목 고치기] · [태그 · 공개 범위] · [맨 앞에 고정] / [고정 풀기] = **타래를 시작한 사람만**
 *   (D3 12장 5번 · can post.edit — 주인도 남의 타래는 못 고침 · D7 E10).
 * - [글 정렬](시작한 사람만 · 2026-12-16) = 왼쪽 · 가운데 · 오른쪽 · 양쪽 — 누르면 바로 저장되고 타래의 모든 낱장과 쓰는 칸이 같이 바뀌어요.
 * - 타래 [삭제] = 시작한 사람 · 주인 · 공동 작성자(주인의 타래는 빼고 — D2 4-2) · "첫 메모와 이어진 메모 N개가 함께 지워져요." → 목록으로 + 알림 + [되돌리기].
 * - 폰: 위 줄 ← · 제목 · "#태그 · 상태 · 공개 범위" · ⋯(아래에서 올라오는 창).
 * - 태그는 하나(D4 4-3) — 이 게시판의 태그에서 고르거나 새로 써요. 공개 범위는 F3의 칸(게시판보다 넓게 못 엶 · 비밀번호 · 비공개 안내).
 */

import { useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { VisibilityField } from "@/components/common/VisibilityField";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Visibility } from "@/lib/config/keys";
import { TAG_MAX, TITLE_MAX } from "@/lib/config/limits";
import { list_posts, memo_update, post_trash, trash_restore, type BoardItem, type PostDetail } from "@/lib/data";
import { readMemo, type MemoAlign } from "@/lib/data/memo";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { visLabel } from "@/lib/text/labels";
import { VIS_FIELD } from "@/lib/text/list";
import { ALIGN, ALIGN_LABEL, DEL, LIST, memoFailText, STATUS_LABEL, THREAD, WRITE } from "@/lib/text/memo";
import { AlignPick } from "./AlignPick";
import { memoListHref } from "./nav";
import styles from "./memo.module.css";
import { useRouter } from "next/navigation";

type Props = { board: BoardItem; thread: PostDetail; count: number; narrow: boolean; onLeave: () => void; onBack: () => void };

export function ThreadHead({ board, thread, count, narrow, onLeave, onBack }: Props) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const t = postTargetOf(thread, board);
  const canEdit = isOk(ask("post.edit", t));
  const canTrash = isOk(ask("post.trash", t));
  const { status, align } = readMemo(thread.data);
  const tag = thread.tags[0] ?? null;
  const vis = visLabel(thread.vis, board.view);

  const [titleEdit, setTitleEdit] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ tag: string; vis: Visibility; pw: string } | null>(null);
  const [pwError, setPwError] = useState<string | undefined>(undefined);
  const [sheet, setSheet] = useState(false);
  const [aligning, setAligning] = useState(false);
  const tagsQ = useDoor("list_posts", [board.id, "tags"], () => list_posts(board.id, {}), meta !== null);
  const boardTags = tagsQ.data?.ok ? tagsQ.data.data.tags.map((x) => x.name) : [];

  async function save(input: Parameters<typeof memo_update>[1], done: string): Promise<boolean> {
    const res = await guard(() => memo_update(thread.id, input));
    if (!res) return false;
    if (!res.ok) {
      if (res.error === "invalid" && res.fields?.includes("password")) setPwError(VIS_FIELD.pwShort); // 숫자는 POSTPW_MIN에서(F23 나-09)
      toast.show(memoFailText(res));
      return false;
    }
    toast.show(done);
    await refresh();
    return true;
  }

  function askTrash(anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      question: DEL.threadQuestion,
      lines: [DEL.threadLine(Math.max(0, count - 1))],
      count: 1,
      unit: "개",
      run: () => post_trash([thread.id]),
      restore: () => trash_restore([thread.id]),
      leave: () => {
        onLeave();
        router.push(memoListHref(board.id));
      },
      // 지운 뒤 · 되돌린 뒤 자료를 다시 받아요(목록이 예전 자료를 30초 들고 있어서 지운 타래가 남아 보이거나 되돌려도 안 돌아오던 것 — F9 고칠 것)
      after: () => void refresh(),
    });
  }

  type Action = { key: string; label: string; run: () => void };
  const actions: Action[] = (canEdit ? [
    { key: "status", label: status === "done" ? THREAD.toOpen : THREAD.toDone, run: () => void save({ status: status === "done" ? "open" : "done" }, status === "done" ? THREAD.toOpenDone : THREAD.toDoneDone) },
    { key: "title", label: THREAD.editTitle, run: () => setTitleEdit(thread.title) },
    { key: "meta", label: narrow ? THREAD.editMetaLong : THREAD.editMeta, run: () => setMeta({ tag: tag ?? "", vis: thread.vis, pw: "" }) },
    { key: "align", label: ALIGN.action, run: () => setAligning((x) => !x) },
    { key: "pin", label: thread.pinned ? LIST.unpin : LIST.pin, run: () => void save({ pinned: !thread.pinned }, thread.pinned ? LIST.unpinned_done : LIST.pinned_done) },
  ] : []);

  const titleForm = titleEdit !== null && (
    <form
      className={styles.titleForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!titleEdit.trim()) return toast.show(WRITE.titleEmpty);
        void save({ title: titleEdit }, THREAD.saved).then((ok) => ok && setTitleEdit(null));
      }}
    >
      <input className={styles.titleInput} value={titleEdit} maxLength={TITLE_MAX} onChange={(e) => setTitleEdit(e.target.value)} aria-label={THREAD.titleLabel} autoFocus />
      <Button onClick={() => setTitleEdit(null)}>{THREAD.cancel}</Button>
      <Button tone="solid" type="submit">
        {THREAD.save}
      </Button>
    </form>
  );

  const metaForm = meta && (
    <form
      className={styles.metaForm}
      data-testid="memo-meta"
      onSubmit={(e) => {
        e.preventDefault();
        setPwError(undefined);
        const tags = meta.tag.trim().replace(/^#+/, "") ? [meta.tag.trim().replace(/^#+/, "")] : [];
        void save({ tags, vis: meta.vis, password: meta.vis === "password" ? meta.pw : undefined }, THREAD.saved).then((ok) => ok && setMeta(null));
      }}
    >
      <label className={styles.metaTag}>
        <span>{THREAD.tagLabel}</span>
        <input list={`memo-tags-${thread.id}`} value={meta.tag} maxLength={TAG_MAX.length + 1} placeholder={THREAD.noTag} onChange={(e) => setMeta({ ...meta, tag: e.target.value })} aria-label={THREAD.tagLabel} />
        <datalist id={`memo-tags-${thread.id}`}>
          {boardTags.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <VisibilityField kind="memo" board={boardTargetOf(board)} value={meta.vis} onChange={(v) => setMeta({ ...meta, vis: v })} password={meta.pw} onPassword={(pw) => setMeta({ ...meta, pw })} mode="edit" savedVis={thread.vis} pwError={pwError} />
      <span className={styles.metaBtns}>
        <Button onClick={() => setMeta(null)}>{THREAD.cancel}</Button>
        <Button tone="solid" type="submit">
          {THREAD.save}
        </Button>
      </span>
    </form>
  );

  const alignForm = canEdit && aligning && (
    <div className={styles.metaForm} data-testid="memo-align-form">
      <div className={styles.metaTag}>
        <span>{ALIGN.title}</span>
        <AlignPick value={align} onPick={(a: MemoAlign) => a !== align && void save({ align: a }, ALIGN.done(ALIGN_LABEL[a]))} />
        <span className={styles.soft}>{ALIGN.help}</span>
      </div>
      <span className={styles.metaBtns}>
        <Button onClick={() => setAligning(false)}>{LIST.close}</Button>
      </span>
    </div>
  );

  const stChip = (
    <span className={styles.st} data-st={status} data-testid="memo-status">
      {STATUS_LABEL[status]}
    </span>
  );

  if (narrow) {
    const sub = [tag ? `#${tag}` : null, STATUS_LABEL[status], vis].filter(Boolean).join(" · ");
    return (
      <header className={styles.headM}>
        <div className={styles.headMRow}>
          <button type="button" className={styles.iconBtn} aria-label={THREAD.backShort} onClick={onBack}>
            <Icon name="arrowLeft" size={20} />
          </button>
          {titleEdit === null ? (
            <div className={styles.headMTitle}>
              <h1>{thread.title}</h1>
              <span>{sub}</span>
            </div>
          ) : (
            titleForm
          )}
          {titleEdit === null && (actions.length > 0 || canTrash) && (
            <button type="button" className={styles.iconBtn} aria-label={THREAD.menu} onClick={() => setSheet(true)}>
              <Icon name="more" size={20} />
            </button>
          )}
        </div>
        {metaForm}
        {alignForm}
        <Dialog open={sheet} onClose={() => setSheet(false)} title={thread.title} testId="thread-sheet">
          <div className={styles.sheet}>
            {actions.map((a) => (
              <button
                key={a.key}
                type="button"
                className={styles.sheetBtn}
                onClick={() => {
                  setSheet(false);
                  a.run();
                }}
              >
                {a.label}
              </button>
            ))}
            {canTrash && (
              <button
                type="button"
                className={styles.sheetBtn}
                onClick={() => {
                  setSheet(false);
                  askTrash(null);
                }}
              >
                {LIST.deleteThread}
              </button>
            )}
            <button type="button" className={styles.sheetBtn} onClick={() => setSheet(false)}>
              {LIST.close}
            </button>
          </div>
        </Dialog>
      </header>
    );
  }

  return (
    <header className={styles.head}>
      <div className={styles.ttl}>
        <span>{THREAD.head(tag, vis)}</span>
      </div>
      <div className={styles.headBody}>
        <div className={styles.headRow}>
          <button type="button" className={styles.lnk} onClick={onBack}>
            {THREAD.back}
          </button>
          <span className={styles.soft}>{THREAD.count(count)}</span>
        </div>
        {titleEdit === null ? (
          <div className={styles.titleRow}>
            <h1 className={styles.threadTitle}>{thread.title}</h1>
            <span className={styles.headActs}>
              {actions.map((a) => (
                <button key={a.key} type="button" className={styles.lnk} onClick={a.run}>
                  {a.label}
                </button>
              ))}
              {canTrash && (
                <button type="button" className={styles.lnk} onClick={(e) => askTrash(e.currentTarget)}>
                  {THREAD.deleteThread}
                </button>
              )}
            </span>
          </div>
        ) : (
          titleForm
        )}
        {metaForm}
        {alignForm}
        <div className={styles.headFoot}>
          {thread.pinned && <span className={styles.pinText}>{LIST.pinned}</span>}
          {stChip}
        </div>
      </div>
    </header>
  );
}
