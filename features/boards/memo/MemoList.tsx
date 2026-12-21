"use client";

/**
 * 메모형 목록(시안 4-1 PC · 4-2 모바일 · D4 4-3) — 주소 `/b/<게시판>` (+ `?st=open|done` 진행 상태).
 * 타래는 같은 화면 안에서 열리는 것이라 글 주소를 가져요 `/b/<게시판>/<타래>`(D4 11장 14번) — MemoThread가 이 자리에 그려요.
 *
 * - 틀은 F3의 목록 틀(검색 · 태그 · 쪽 번호 · 편집 모드 · 빈 화면). 칸은 메모 카드(MemoCards — 목록에는 제목만).
 * - "맨 앞 고정"은 문(list_posts)이 맨 앞으로 보내 줘요(F3에서 넘긴 것). 진행 상태 거르기도 문이 해요(?st).
 * - [새 메모]는 그 게시판에 쓸 수 있는 사람에게만. 편집 모드: 고르기 · 전체 선택 · [선택 삭제] · [완료].
 */

import Link from "@/components/common/Link";
import { ButtonLink } from "@/components/common/Button";
import { ListShell } from "@/components/common/list/ListShell";
import { replaceQuery, useListQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { list_posts, type BoardItem } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { DEL, LIST, STATUS_LABEL } from "@/lib/text/memo";
import { MemoCards } from "./MemoCards";
import styles from "./memo.module.css";

export function MemoList({ board }: { board: BoardItem }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const narrow = useNarrow();
  const query = useListQuery();
  const stRaw = useQueryParam("st");
  const st = stRaw === "open" || stRaw === "done" ? stRaw : "";
  const device = narrow ? "mobile" : "pc";
  const result = useDoor("list_posts", [board.id, query.page, query.q, query.tag, st, device], () =>
    list_posts(board.id, { page: query.page, q: query.q, tag: query.tag, status: st || undefined, device }),
  );
  const r = result.data?.ok ? result.data.data : null;
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));
  const writeHref = ROUTES.write(board.id);

  const statusSelect = (
    <label className={styles.stSel}>
      <span className="sr-only">{LIST.statusLabel}</span>
      <select aria-label={LIST.statusLabel} value={st} onChange={(e) => replaceQuery({ st: e.target.value || null, page: null })}>
        <option value="">{LIST.statusAll}</option>
        <option value="open">{STATUS_LABEL.open}</option>
        <option value="done">{STATUS_LABEL.done}</option>
      </select>
    </label>
  );

  return (
    <main className={styles.page} data-testid="memo-list">
      <ListShell
        kind="memo"
        boardName={board.name}
        intro={narrow && r ? LIST.count(r.all) : undefined}
        query={query}
        result={result.data ? r : null}
        actions={
          <>
            {statusSelect}
            {canWrite && (
              <>
                <ButtonLink href={writeHref} tone="solid" className={styles.wideOnly}>
                  {LIST.newMemo}
                </ButtonLink>
                <Link href={writeHref} className={styles.writeIcon} aria-label={LIST.newMemo} title={LIST.newMemo}>
                  <Icon name="pencil" size={22} />
                </Link>
              </>
            )}
          </>
        }
        first={canWrite ? { href: writeHref } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        filtered={!!st}
        deleteText={(ids) => {
          const replies = ids.reduce((n, id) => {
            const row = r?.rows.find((x) => x.id === id);
            return n + (row && !("lock" in row) ? Math.max(0, (row.memo?.count ?? 1) - 1) : 0);
          }, 0);
          return { question: ids.length > 1 ? DEL.manyQuestion(ids.length) : DEL.threadQuestion, lines: [DEL.threadLine(replies)] };
        }}
        onChanged={refresh}
      >
        {(rows, sel) => <MemoCards rows={rows} sel={sel} board={board} role={me.role} narrow={narrow} onChanged={refresh} />}
      </ListShell>
    </main>
  );
}
