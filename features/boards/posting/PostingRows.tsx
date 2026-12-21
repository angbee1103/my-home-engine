"use client";

/**
 * 포스팅 목록의 줄 · 카드 — 목록 모양 셋(시안 2-1 · 2-2 · D5 15장 C posting list | thumb | photo).
 *
 * | 모양 | PC | 폰 |
 * |---|---|---|
 * | 리스트(list) | 번호 · 제목 · 날짜 · 댓글 · 관리 | 제목 · 태그 · 날짜 · 댓글 · ⋯ |
 * | 썸네일 목록(thumb) | 4:3 대표 이미지 160×120 · 제목 · 본문 두 줄 · 날짜 · 댓글 | 1:1 88×88 · 제목 두 줄 · ⋯ |
 * | 사진 카드(photo) | 3열 · 4:3 | 2열 · 1:1 |
 *
 * - 대표 이미지가 없는 글은 "글자 카드"(제목이 색 블록 위에 — 시안 2-1).
 * - 잠금 줄은 F3 부품(LockRowItem)이 그려요 — 문이 실어 준 칸만(제목 · 날짜 / 안내 문장).
 * - [수정] = 쓴 사람만 · [삭제] = 쓴 사람 · 주인 · 공동 작성자(주인의 글은 빼고)(D2 4-2) — can()이 정해요.
 * - 편집 중에는 눌러도 글로 가지 않아요(D4 3-10). 폰의 ⋯는 아래에서 올라오는 창(수정 · 삭제 · 닫기).
 */

import Link from "@/components/common/Link";
import { useRouter } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Role } from "@/lib/config/keys";
import { post_trash, trash_restore, type BoardItem, type ListPostsResult, type ListRow, type PostItem } from "@/lib/data";
import { readCover } from "@/lib/data/posting";
import { postTargetOf } from "@/lib/data/targets";
import { useCan } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { listDate, shortDate } from "@/lib/text/date";
import { visBadge } from "@/lib/text/list";
import { DEL, LIST_HEAD, ROW } from "@/lib/text/posting";
import styles from "./list.module.css";
import sheetCss from "./sheet.module.css";

export type PostingTheme = "list" | "thumb" | "photo";

type Props = {
  theme: PostingTheme;
  rows: ListRow[];
  sel: ListSelection;
  board: BoardItem;
  role: Role;
  result: ListPostsResult | null;
  narrow: boolean;
  onChanged: () => void;
};

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

export function PostingRows({ theme, rows, sel, board, role, result, narrow, onChanged }: Props) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const [sheet, setSheet] = useState<PostItem | null>(null);
  const showComments = board.comments === "on";
  const start = result ? (result.page - 1) * result.per : 0;
  const numberOf = (i: number) => (result ? result.total - (start + i) : 0);
  const href = (id: string) => ROUTES.post(board.id, id);

  const rights = (p: PostItem) => {
    const t = postTargetOf(p, board);
    return { edit: isOk(ask("post.edit", t)), trash: isOk(ask("post.trash", t)) };
  };

  /** 한 줄의 [삭제] — 누른 버튼 바로 아래 작은 창(D4 3-1) · 폰의 ⋯ 창에서는 가운데 창 */
  function askTrash(p: PostItem, anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      lines: [DEL.one],
      count: 1,
      unit: "개",
      run: () => post_trash([p.id]),
      restore: () => trash_restore([p.id]),
      after: onChanged,
    });
  }

  const lockLook = theme === "photo" ? "tile" : "row";
  const lockRatio = narrow ? "1 / 1" : "4 / 3";

  const body = rows.map((row, i) => {
    if (isLock(row)) {
      return (
        <div key={row.id} className={[styles.item, styles.lockItem].join(" ")} data-testid="posting-lock">
          <LockRowItem row={row} look={lockLook} role={role} postHref={href(row.id)} onUnlocked={(id) => router.push(href(id))} ratio={lockRatio} />
        </div>
      );
    }
    const r = rights(row);
    const common = { row, sel, href: href(row.id), rights: r, showComments, narrow };
    const actions = (
      <RowActions
        title={row.title}
        editHref={r.edit ? ROUTES.edit(board.id, row.id) : null}
        onTrash={r.trash ? (e) => askTrash(row, e.currentTarget) : null}
        onMore={r.edit || r.trash ? () => setSheet(row) : null}
        hidden={sel.editing}
      />
    );
    if (theme === "photo") return <PhotoCard key={row.id} {...common} actions={actions} />;
    if (theme === "thumb") return <ThumbRow key={row.id} {...common} actions={actions} />;
    return <ListLine key={row.id} {...common} no={numberOf(i)} actions={actions} />;
  });

  const sheetRights = sheet ? rights(sheet) : null;
  return (
    <>
      {theme === "list" && (
        <div className={styles.listHead} aria-hidden="true" data-comments={showComments ? "1" : "0"} data-editing={sel.editing ? "1" : "0"}>
          {sel.editing && <span />}
          <span>{LIST_HEAD.no}</span>
          <span>{LIST_HEAD.title}</span>
          <span>{LIST_HEAD.date}</span>
          {showComments && <span>{LIST_HEAD.comments}</span>}
          <span className={styles.end}>{LIST_HEAD.manage}</span>
        </div>
      )}
      <div className={styles[theme]} data-testid="posting-rows" data-comments={showComments ? "1" : "0"} data-editing={sel.editing ? "1" : "0"}>
        {body}
      </div>
      <Dialog open={!!sheet} onClose={() => setSheet(null)} title={sheet?.title ?? ""} testId="row-sheet">
        <div className={sheetCss.sheet}>
          {sheet && sheetRights?.edit && (
            <Link href={ROUTES.edit(board.id, sheet.id)} className={sheetCss.sheetBtn}>
              {ROW.edit}
            </Link>
          )}
          {sheet && sheetRights?.trash && (
            <button
              type="button"
              className={sheetCss.sheetBtn}
              onClick={() => {
                const p = sheet;
                setSheet(null);
                askTrash(p, null);
              }}
            >
              {ROW.del}
            </button>
          )}
          <button type="button" className={sheetCss.sheetBtn} onClick={() => setSheet(null)}>
            {ROW.close}
          </button>
        </div>
      </Dialog>
    </>
  );
}

/* ── 줄 · 카드 ──────────────────────────────────────────── */

type RowProps = {
  row: PostItem;
  sel: ListSelection;
  href: string;
  rights: { edit: boolean; trash: boolean };
  showComments: boolean;
  narrow: boolean;
  actions: ReactNode;
};

/** 고르기 칸(편집 중 · 고를 수 있는 줄만 — 44px 자리) */
function Check({ row, sel, overlay }: { row: PostItem; sel: ListSelection; overlay?: boolean }) {
  if (!sel.editing || !sel.canSelect(row)) return sel.editing && !overlay ? <span className={styles.checkGap} /> : null;
  return (
    <label className={overlay ? styles.checkOver : styles.check}>
      <input type="checkbox" checked={sel.isSelected(row.id)} onChange={() => sel.toggle(row.id)} aria-label={ROW.pick(row.title)} />
    </label>
  );
}

/** 제목 — 평소엔 글로 가는 링크 · 편집 중엔 고르기(고를 수 없는 줄은 아무 일 없음) */
function TitleLink({ row, sel, href, className, children }: { row: PostItem; sel: ListSelection; href: string; className?: string; children?: ReactNode }) {
  if (sel.editing) {
    const can = sel.canSelect(row);
    return (
      <button type="button" className={className} onClick={() => can && sel.toggle(row.id)} aria-pressed={can ? sel.isSelected(row.id) : undefined} disabled={!can}>
        {children ?? row.title}
      </button>
    );
  }
  return (
    <Link href={href} className={className}>
      {children ?? row.title}
    </Link>
  );
}

function Chips({ row }: { row: PostItem }) {
  const badge = visBadge(row.vis);
  return (
    <>
      {row.tags[0] && <span className={styles.chip}>#{row.tags[0]}</span>}
      {badge && <span className={[styles.chip, styles.lockChip].join(" ")}>{badge}</span>}
    </>
  );
}

const picked = (row: PostItem, sel: ListSelection) => (sel.editing && sel.isSelected(row.id) ? styles.picked : "");

function ListLine({ row, sel, href, showComments, no, actions }: RowProps & { no: number }) {
  return (
    <div className={[styles.item, styles.line, picked(row, sel)].join(" ")} data-testid="posting-row">
      <Check row={row} sel={sel} />
      <span className={styles.no}>{no}</span>
      <span className={styles.lineMain}>
        <TitleLink row={row} sel={sel} href={href} className={styles.title} />
        <span className={styles.chips}>
          <Chips row={row} />
          <span className={styles.metaInline}>{ROW.commentsMeta(shortDate(row.created_at), showComments ? row.comment_count : null)}</span>
        </span>
      </span>
      <span className={styles.date}>{listDate(row.created_at)}</span>
      {showComments && <span className={styles.cm}>{row.comment_count ?? 0}</span>}
      {actions}
    </div>
  );
}

/** 대표 이미지 칸 — 없으면 글자 카드(제목이 색 블록 위에) */
function Cover({ row, narrow, className }: { row: PostItem; narrow: boolean; className?: string }) {
  const cover = readCover(row.cover);
  if (!cover)
    return (
      <span className={[className, styles.textCard].join(" ")} aria-hidden="true">
        <span className={styles.clamp2}>{row.title}</span>
      </span>
    );
  return <CroppedImage img={cover.img} ratio={narrow ? 1 : 4 / 3} crop={narrow ? cover.mob : cover.pc} className={className} />;
}

function ThumbRow({ row, sel, href, showComments, narrow, actions }: RowProps) {
  return (
    <div className={[styles.item, styles.thumbRow, picked(row, sel)].join(" ")} data-testid="posting-row">
      <Check row={row} sel={sel} />
      <TitleLink row={row} sel={sel} href={href} className={styles.thumbLink}>
        <Cover row={row} narrow={narrow} className={styles.thumbImg} />
        <span className={styles.thumbMain}>
          <span className={[styles.title, styles.clamp2].join(" ")}>{row.title}</span>
          <span className={styles.chips}>
            <Chips row={row} />
            <span className={styles.metaInline}>{ROW.commentsMeta(shortDate(row.created_at), showComments ? row.comment_count : null)}</span>
          </span>
          {row.excerpt && <span className={styles.excerpt}>{row.excerpt}</span>}
          <span className={styles.metaBlock}>{ROW.commentsMeta(listDate(row.created_at), showComments ? row.comment_count : null)}</span>
        </span>
      </TitleLink>
      {actions}
    </div>
  );
}

function PhotoCard({ row, sel, href, showComments, narrow, actions }: RowProps) {
  return (
    <div className={[styles.card, picked(row, sel)].join(" ")} data-testid="posting-row">
      <div className={styles.cardImgBox}>
        <TitleLink row={row} sel={sel} href={href} className={styles.cardImgLink}>
          <Cover row={row} narrow={narrow} className={styles.cardImg} />
          <span className="sr-only">{ROW.open(row.title)}</span>
        </TitleLink>
        <Check row={row} sel={sel} overlay />
      </div>
      <div className={styles.cardBody}>
        <span className={styles.cardText}>
          <TitleLink row={row} sel={sel} href={href} className={[styles.title, styles.clamp2].join(" ")} />
          <span className={styles.chips}>
            <Chips row={row} />
            <span className={styles.metaInline}>{ROW.commentsMeta(narrow ? shortDate(row.created_at) : listDate(row.created_at), showComments && !narrow ? row.comment_count : null)}</span>
          </span>
        </span>
        {actions}
      </div>
    </div>
  );
}

/** [수정] [삭제](PC) · ⋯(폰) — 할 수 있는 것만 */
function RowActions({ title, editHref, onTrash, onMore, hidden }: { title: string; editHref: string | null; onTrash: ((e: MouseEvent<HTMLButtonElement>) => void) | null; onMore: (() => void) | null; hidden: boolean }) {
  if (hidden || (!editHref && !onTrash)) return <span className={styles.actions} />;
  return (
    <span className={styles.actions}>
      <span className={styles.actionsWide}>
        {editHref && (
          <Link href={editHref} className={styles.lnk}>
            {ROW.edit}
          </Link>
        )}
        {onTrash && (
          <button type="button" className={styles.lnk} onClick={onTrash}>
            {ROW.del}
          </button>
        )}
      </span>
      {onMore && (
        <button type="button" className={styles.more} aria-label={ROW.more(title)} onClick={onMore}>
          <Icon name="more" size={20} />
        </button>
      )}
    </span>
  );
}
