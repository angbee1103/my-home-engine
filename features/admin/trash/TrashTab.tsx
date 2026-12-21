"use client";

/**
 * 제어판 › 휴지통 · 백업 › [휴지통] 탭(F21 ② · 시안 12-7 p_t_trash · D2 4-6 · D4 3-1 다 · 8장 · X1-11).
 *
 * - 종류로 거르기(전체 · 글 · 사진 · 댓글 · 게시판 · 그 밖) · 고르기(줄마다 · 이 쪽 모두) · 쪽(TRASH_PER — D1 4-4).
 * - 줄: 종류 · 제목(주인에게 남의 비공개 글은 " · 비공개") · 게시판 · 지운 사람 · 지운 날 · 남은 날(TRASH_WARN 이하면 빨강).
 * - [되살리기 N개] = 바로(게시판이 휴지통에 있는 글 · 게시판 권한을 안 맡은 사람의 게시판 줄은 빼고 알려요).
 * - [영구 삭제 N개] = 확인 창 뒤 바로(되돌릴 수 없어요). 공동 작성자에게 게시판 줄은 영구 삭제가 없어요(X1-11 — 셈에서 빠지고 까닭 한 줄).
 * - [휴지통 비우기] = "비우기"를 그대로 써야 눌려요. 주인 · 두 스위치를 다 맡은 공동 작성자만(trash.empty) · 보이는 것만 지워요.
 * 누가 무엇을 보나는 문(trash_list)이 정해요 — 공동 작성자에게 남의 비공개 글은 줄도 개수도 없어요. 화면은 권한 함수로 버튼만 가려요.
 */

import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Segs } from "@/features/admin/home/parts";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { isOk } from "@/lib/auth/can";
import type { TrashTarget } from "@/lib/auth/types";
import { TRASH_PER, TRASH_WARN } from "@/lib/config/limits";
import { trash_empty, trash_list, trash_purge, trash_restore } from "@/lib/data";
import type { TrashItem } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN_TRASH, TRASH_KIND } from "@/lib/text/adminTrash";
import { shortDate } from "@/lib/text/date";
import home from "@/features/admin/home/home.module.css";
import mem from "@/features/admin/members/members.module.css";
import styles from "./trash.module.css";

const T = ADMIN_TRASH.trash;
type Filter = keyof typeof T.filters;

/** 거르기 갈래(시안 TF — 그 밖 = 위젯 · 메모 · 세션 · 페어 · 프로필 · 할 일) */
export function trashGroup(t: TrashItem): Exclude<Filter, "all"> {
  if (t.kind === "comment") return "comment";
  if (t.kind === "board") return "board";
  if (t.kind === "post" && t.post_kind === "posting") return "post";
  if (t.kind === "post" && t.post_kind === "album") return "photo";
  return "other";
}

export function trashKindLabel(t: TrashItem): string {
  if (t.kind === "post") return t.post_kind ? TRASH_KIND[t.post_kind] : TRASH_KIND.posting;
  return T.kind[t.kind];
}

export const targetOf = (t: TrashItem): TrashTarget => ({ kind: t.kind, deleted_by: t.deleted_by, author_id: t.author_id, author_is_owner: t.author_is_owner, vis: t.vis, board_deleted: t.board_deleted, prep: t.prep });

export function trashTitle(t: TrashItem): string {
  const base = t.kind === "board" ? T.boardTitle(t.label, t.post_count ?? 0) : t.label;
  return base + (t.private_mark ? T.priv : "");
}

export function TrashTab() {
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const q = useDoor<TrashItem[]>("trash_list", [], trash_list, isOk(ask("trash.own")));
  const all = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [dlg, setDlg] = useState<AskSpec | null>(null);

  // 휴지통 전부를 못 보는 사람(맡기기 "휴지통"을 끈 공동 작성자)은 내 것만 — 판단은 can()에서만(F23 가-05)
  const mineOnly = !isOk(ask("trash.all"));
  const list = filter === "all" ? all : all.filter((t) => trashGroup(t) === filter);
  const per = narrow ? TRASH_PER.mobile : TRASH_PER.pc;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const cur = Math.min(page, pages);
  const rows = list.slice((cur - 1) * per, cur * per);
  const picked = list.filter((t) => sel[t.id]);
  const purgeable = picked.filter((t) => isOk(ask("trash.purge", targetOf(t))));
  const coCant = (kind: string) => picked.some((t) => t.kind === kind && !isOk(ask("trash.purge", targetOf(t))));
  const allOn = rows.length > 0 && rows.every((t) => sel[t.id]);
  const canEmpty = isOk(ask("trash.empty"));

  const pick = (f: Filter) => {
    setFilter(f);
    setPage(1);
    setSel({});
  };

  const after = async (msg: string) => {
    setSel({});
    await refresh();
    toast.show(msg);
  };

  const restore = async () => {
    if (!picked.length) return;
    const go: TrashItem[] = [];
    let boardSkip = 0;
    let inTrash = 0;
    for (const t of picked) {
      const a = ask("trash.restore", targetOf(t));
      if (isOk(a)) go.push(t);
      else if (a.result === "blocked") inTrash++;
      else boardSkip++;
    }
    if (!go.length) {
      toast.show(boardSkip ? T.boardSkip(0) : T.boardFirst);
      return;
    }
    const r = await trash_restore(go.map((t) => t.id));
    if (!r.ok) {
      await refresh();
      toast.show(r.error === "blocked" ? T.boardFirst : ADMIN_TRASH.failed);
      return;
    }
    const board = go.some((t) => t.kind === "board");
    await after(boardSkip ? T.boardSkip(r.data.count) : inTrash ? `${T.restored(r.data.count)} · ${T.boardFirst}` : board ? T.restoredBoard(r.data.count) : T.restored(r.data.count));
  };

  const purge = () =>
    setDlg({
      title: T.purgeTitle(purgeable.length),
      body: T.purgeBody,
      ok: T.purgeOk,
      danger: true,
      testId: "trash-purge-ask",
      run: async () => {
        const r = await trash_purge(purgeable.map((t) => t.id));
        if (!r.ok) {
          await refresh();
          toast.show(ADMIN_TRASH.failed);
          return false;
        }
        await after(T.purged(r.data.count));
        return true;
      },
    });

  const empty = () =>
    setDlg({
      title: T.emptyTitle,
      body: (
        <>
          <p>{T.emptyBody(all.length)}</p>
          {all.some((t) => t.kind === "board" && !isOk(ask("trash.purge", targetOf(t)))) ? <p>{T.emptyCoBoards}</p> : null}
        </>
      ),
      ok: T.emptyBtn,
      danger: true,
      typed: T.emptyWord,
      testId: "trash-empty-ask",
      run: async () => {
        const r = await trash_empty();
        if (!r.ok) {
          toast.show(ADMIN_TRASH.failed);
          return false;
        }
        setPage(1);
        await after(r.data.kept_boards ? T.emptiedKept(r.data.count) : T.emptied(r.data.count));
        return true;
      },
    });

  const togglePage = () => {
    const o = { ...sel };
    for (const t of rows) o[t.id] = !allOn;
    setSel(o);
  };

  return (
    <div data-testid="trash-tab">
      <div className={mem.tbar}>
        <Segs label={T.filter} items={(Object.keys(T.filters) as Filter[]).map((k) => [k, T.filters[k]])} value={filter} onPick={pick} testId="trash-filter" />
        <span style={{ flex: 1 }} />
        {canEmpty ? (
          <Button tone="danger" onClick={empty} disabled={all.length === 0} data-testid="trash-empty">
            {T.emptyBtn}
          </Button>
        ) : null}
      </div>

      {list.length === 0 ? (
        <div className={styles.empty} data-testid="trash-none">
          {T.empty}
        </div>
      ) : (
        <>
          <div className={mem.tbar}>
            <button type="button" className={styles.ckall} role="checkbox" aria-checked={allOn} onClick={togglePage} data-testid="trash-all">
              <i aria-hidden="true" />
              {allOn ? T.unpickPage : T.pickPage}
            </button>
          </div>
          <div className={styles.tt} role="table" aria-label={T.table}>
            <div className={`${styles.tr} ${styles.thd}`} role="row">
              <span role="columnheader">
                <span className={mem.vh}>{T.cols.pick}</span>
              </span>
              <span role="columnheader">{T.cols.kind}</span>
              <span role="columnheader">{T.cols.title}</span>
              <span role="columnheader">{T.cols.board}</span>
              <span role="columnheader">{T.cols.by}</span>
              <span role="columnheader">{T.cols.at}</span>
              <span role="columnheader">{T.cols.left}</span>
            </div>
            {rows.map((t) => {
              const title = trashTitle(t);
              return (
                <div key={t.id} className={styles.tr} role="row" data-testid={`trash-row-${t.id}`}>
                  <span role="cell" className={styles.ckc}>
                    <button type="button" className={styles.ck} role="checkbox" aria-checked={!!sel[t.id]} aria-label={T.pickOf(title)} onClick={() => setSel({ ...sel, [t.id]: !sel[t.id] })}>
                      <i aria-hidden="true" />
                    </button>
                  </span>
                  <span role="cell" className={styles.kc}>
                    <span className={home.chip}>{trashKindLabel(t)}</span>
                  </span>
                  <span role="cell" className={styles.tc}>
                    <b>{title}</b>
                  </span>
                  <span role="cell" className={styles.sm}>
                    {t.board_name ?? T.noBoard}
                  </span>
                  <span role="cell" className={styles.sm}>
                    {t.deleted_by_name ?? T.gone}
                  </span>
                  <span role="cell" className={styles.sm}>
                    {shortDate(t.deleted_at)}
                  </span>
                  <span role="cell" className={styles.lf} data-soon={t.days_left <= TRASH_WARN.daysLeft}>
                    {T.left(t.days_left)}
                  </span>
                </div>
              );
            })}
          </div>
          {pages > 1 ? (
            <nav className={mem.pg} aria-label={T.pages}>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className={mem.pgb} aria-current={n === cur ? "page" : undefined} onClick={() => setPage(n)}>
                  {n}
                </button>
              ))}
            </nav>
          ) : null}
          <div className={styles.tact}>
            <Button tone="solid" onClick={() => void restore()} disabled={!picked.length} data-testid="trash-restore">
              {T.restore(picked.length)}
            </Button>
            <Button tone="danger" onClick={purge} disabled={!purgeable.length} data-testid="trash-purge">
              {T.purge(purgeable.length)}
            </Button>
            <span className={home.hint} data-testid="trash-total">
              {T.total(mineOnly, list.length)}
            </span>
          </div>
          {coCant("board") ? <p className={home.hint}>{T.coNoPurgeBoard}</p> : null}
          {coCant("world") ? <p className={home.hint}>{T.coNoPurgeWorld}</p> : null}
        </>
      )}
      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
    </div>
  );
}
