"use client";

/**
 * 목록 틀(D4 3-10 · 시안 2-1 · 3-1 · 4-1 · 5-1 · 6-1 · 7-1 · 9-1) — 게시판 일곱 개가 이 하나를 써요.
 *
 * 위에서부터: (주면) 돌아가는 줄 · 게시판 이름과 소개 · 검색 칸과 [새 글 쓰기] 자리 · 태그 줄(전체 N · #태그 N) ·
 * 정렬 · [편집] · (편집 중) 고르기 줄 · 줄들(그리는 것은 게시판마다) · 쪽 번호 · "한 페이지에 N개".
 *
 * - 자료는 문(list_posts)이 걸러 준 것만 그려요. 잠금 줄도 문이 정한 자리 그대로예요.
 * - 쪽 · 검색어 · 태그 · 정렬은 주소에 있어요(useListQuery).
 * - 하나도 없거나 맞는 것이 없으면 빈 화면(F2 BoardEmpty)이고, 쪽 번호와 "한 페이지에 N개"를 숨겨요(D4 3-2).
 * - 편집 모드: 지울 수 있는 줄만 고를 수 있어요. 잠금 줄은 고를 수 없어요(내용을 모르는 글을 한꺼번에 지우지 않게).
 *   [편집]은 이 쪽에 지울 수 있는 줄이 하나라도 있을 때 보여요.
 * - 지우기는 F2의 "묻기 → 지우기 → 알림 + 되돌리기"(가 갈래)를 거쳐요.
 */

import Link from "@/components/common/Link";
import { useEffect, useState, type ReactNode } from "react";
import { BoardEmpty } from "@/components/common/EmptyState";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { post_trash, trash_restore, type ListPostsResult, type ListRow } from "@/lib/data";
import { sortsFor, type ListKind, type SortKey } from "@/lib/data/sort";
import { EMPTY_TEXT } from "@/lib/text/empty";
import { withJosa } from "@/lib/text/josa";
import { COUNT_UNIT, EDIT_HINT, EDIT_WORD, SEARCH_PLACEHOLDER, SELECT_ALL_LABEL, perPageText, searchLabel, selectedText, sortLabel } from "@/lib/text/list";
import { Pager } from "./Pager";
import { SearchBox } from "./SearchBox";
import { TagRow } from "./TagRow";
import type { ListQueryApi } from "./useListQuery";
import styles from "./list.module.css";

export type ListSelection = {
  editing: boolean;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  /** 이 줄을 고를 수 있나(잠금 줄은 늘 아니에요) */
  canSelect: (row: ListRow) => boolean;
};

type FirstAction = { href: string } | { onClick: () => void };

export type ListShellProps = {
  kind: ListKind;
  boardName: string;
  intro?: string;
  /** 돌아가는 줄 — 안 주면 없어요(고침 2026-12-12 · 홈으로는 메뉴줄의 로고 · 모바일 아래 탭으로 — 25-B10 기록 8장) */
  back?: { href: string; label: string };
  query: ListQueryApi;
  /** null = 아직 받는 중 */
  result: ListPostsResult | null;
  /** 검색 칸 옆 버튼([새 글 쓰기] — 쓸 수 있는 사람에게만 넘겨요) */
  actions?: ReactNode;
  /** 빈 화면의 첫 글 버튼(쓸 수 있는 사람에게만) */
  first?: FirstAction | null;
  /** 쪽 번호 없이 이어서 보는 목록(TRPG · 페어 띠지형) — 문에 all: true로 받아요 */
  paged?: boolean;
  /** [완료]로 편집을 마칠 때(카드 목록 [되돌리기]의 기준을 "마지막 완료"로 — 고침 2026-12-03) */
  onEditEnd?: () => void;
  /** 지울 수 있는 줄인가(can("post.trash") — 주지 않으면 편집 모드가 없어요) */
  canDelete?: (row: Exclude<ListRow, { lock: unknown }>) => boolean;
  /** 고르기 줄에 더할 버튼(앨범 [태그 붙이기] · 프로필 [태그 바꾸기] …) */
  editButtons?: (ids: string[]) => ReactNode;
  /** 고른 줄 → 실제로 지울 글들(앨범 묶음 칸 = 그 칸의 사진 전부 · F8). 개수 · 지우기 · 되돌리기가 이것을 써요 */
  expandIds?: (ids: string[]) => string[];
  /** 지운 뒤 · 되돌린 뒤 자료 새로 받기 */
  onChanged?: () => void;
  /** 고른 것을 지울 때 묻는 말 · 같이 지워지는 것(메모 "첫 메모와 이어진 메모 N개가 함께 지워져요." — D4 3-1 · F9). 없으면 "N개를 삭제해요." */
  deleteText?: (ids: string[]) => { question?: string; lines: string[] };
  /** 검색 · 태그 말고도 거르는 칸이 켜져 있나(메모의 진행 상태 — F9 · 세션의 룰 — F13). 켜져 있으면 빈 화면이 "맞는 ○○ 없어요"예요 */
  filtered?: boolean;
  /** 태그 줄 아래에 늘 보이는 줄(세션의 RULE 줄과 "N개 · 총 X" — 빈 화면이어도 보여요 · F13) */
  below?: ReactNode;
  children: (rows: ListRow[], sel: ListSelection) => ReactNode;
};

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

export function ListShell(props: ListShellProps) {
  const { kind, boardName, intro, query, result, actions, first, paged = true, canDelete, editButtons, expandIds, onChanged, deleteText, filtered = false, below, children } = props;
  const back = props.back ?? null;
  const del = useDelete();
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState<string[]>([]);

  const sorts = sortsFor(kind);
  const unit = COUNT_UNIT[kind];
  const rows = result?.rows ?? [];
  const canSelect = (r: ListRow) => !isLock(r) && !!canDelete?.(r);
  const selectable = rows.filter(canSelect);
  const showEdit = !!canDelete && (editing || selectable.length > 0);
  const filtering = !!(query.q.trim() || query.tag) || filtered;

  // 문이 쪽을 줄였으면(끝까지 지움 · 거르기) 주소도 맞춰요
  const { page: askedPage, set: setUrl } = query;
  useEffect(() => {
    if (result && paged && result.page !== askedPage) setUrl({ page: result.page });
  }, [result, paged, askedPage, setUrl]);

  // 모바일: 고르기 줄이 아래에 붙는 동안 알림을 그 위로 올려요(시안 2-2)
  useEffect(() => {
    if (!editing) return;
    document.documentElement.dataset.selectBar = "1";
    return () => {
      delete document.documentElement.dataset.selectBar;
    };
  }, [editing]);

  const stopEdit = () => {
    setEditing(false);
    setSel([]);
    props.onEditEnd?.();
  };
  const setQuery: ListQueryApi["set"] = (patch) => {
    if ("q" in patch || "tag" in patch || "sort" in patch) setSel([]);
    query.set(patch);
  };

  const selection: ListSelection = {
    editing,
    isSelected: (id) => sel.includes(id),
    toggle: (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])),
    canSelect,
  };
  const pageIds = selectable.map((r) => r.id);
  const pageAll = pageIds.length > 0 && pageIds.every((id) => sel.includes(id));
  const selectAllLabel = SELECT_ALL_LABEL[kind];
  const hint = EDIT_HINT[kind];
  const noun = kind === "memo" ? "메모 타래" : EMPTY_TEXT[kind].noun;

  /** 목록에서 고른 것을 지울 때는 가운데 창이에요(D4 3-1 — 한 줄 · 한 칸의 [삭제]만 누른 자리 아래 작은 창) */
  const realIds = (ids: string[]) => (expandIds ? expandIds(ids) : ids);
  function askDelete() {
    const ids = realIds([...sel]);
    if (ids.length === 0) return;
    const many = ids.length > 1;
    const custom = deleteText?.(ids);
    del.ask({
      kind: "trash",
      verb: "삭제",
      ...(custom?.question ? { question: custom.question } : {}),
      lines: custom ? custom.lines : [`${many ? "선택한 " : ""}${withJosa(`${noun} ${ids.length}${unit}`, "을/를")} 삭제해요.`],
      count: ids.length,
      unit,
      run: () => post_trash(ids),
      restore: () => trash_restore(ids),
      after: () => {
        setSel([]);
        onChanged?.();
      },
    });
  }

  return (
    <div className={styles.shell} data-testid="list-shell" data-editing={editing ? "1" : "0"}>
      {back && (
        <Link href={back.href} className={styles.back}>
          <Icon name="arrowLeft" size={16} />
          <span>{back.label}</span>
        </Link>
      )}

      <div className={styles.head}>
        <div className={styles.titleBox}>
          <h1 className={styles.title}>{boardName}</h1>
          {intro && <p className={styles.intro}>{intro}</p>}
        </div>
        <div className={styles.tools}>
          <SearchBox value={query.q} onChange={(q) => setQuery({ q })} label={searchLabel(boardName)} placeholder={SEARCH_PLACEHOLDER[kind]} />
          {actions}
        </div>
      </div>

      <div className={styles.bar}>
        <TagRow query={query} result={result} setQuery={setQuery} />
        <div className={styles.barEnd}>
          {sorts.length > 0 && <SortSelect kind={kind} sorts={sorts} value={(result?.sort ?? sorts[0]) as SortKey} onChange={(sort) => setQuery({ sort })} />}
          {showEdit && (
            <button type="button" className={styles.editToggle} aria-pressed={editing} onClick={() => (editing ? stopEdit() : setEditing(true))}>
              {editing ? EDIT_WORD.off : EDIT_WORD.on}
            </button>
          )}
        </div>
      </div>

      {below}

      {editing && (
        <div className={styles.editBar} role="region" aria-label="고르기" data-testid="edit-bar">
          {selectAllLabel && (
            <label className={styles.selectAll}>
              <input
                type="checkbox"
                checked={pageAll}
                disabled={pageIds.length === 0}
                onChange={() => setSel((s) => (pageAll ? s.filter((id) => !pageIds.includes(id)) : [...new Set([...s, ...pageIds])]))}
              />
              {selectAllLabel}
            </label>
          )}
          <span className={styles.selCount} aria-live="polite">
            {selectedText(realIds(sel).length, unit)}
            {hint && <span className={styles.hint}> · {hint}</span>}
          </span>
          <span className={styles.editBtns}>
            {editButtons?.(sel)}
            <Button disabled={sel.length === 0} onClick={askDelete}>
              선택 삭제
            </Button>
            <Button onClick={stopEdit}>완료</Button>
          </span>
        </div>
      )}

      {result === null ? (
        <p className={styles.loading} role="status">
          불러오는 중…
        </p>
      ) : rows.length === 0 ? (
        <BoardEmpty kind={kind} filter={filtering ? { q: query.q, tag: query.tag, other: filtered } : undefined} first={first} />
      ) : (
        <>
          {children(rows, selection)}
          {paged && (
            <>
              <Pager page={result.page} pages={result.pages} onGo={(page) => setQuery({ page })} />
              <p className={styles.perPage}>{perPageText(result.per, unit)}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** 정렬 — 글자 + 화살표(테두리 없음 · 시안 5-1 · 6-1). 고르는 칸은 기기의 것을 써요(폰에서 편함) */
function SortSelect({ kind, sorts, value, onChange }: { kind: ListKind; sorts: readonly SortKey[]; value: SortKey; onChange: (s: SortKey) => void }) {
  return (
    <span className={styles.sort}>
      <span aria-hidden="true">{sortLabel(kind, value)}</span>
      <Icon name="chevronDown" size={14} />
      <select aria-label="정렬" value={value} onChange={(e) => onChange(e.target.value as SortKey)}>
        {sorts.map((s) => (
          <option key={s} value={s}>
            {sortLabel(kind, s)}
          </option>
        ))}
      </select>
    </span>
  );
}
