"use client";

/**
 * 앨범형 목록(시안 3-1 PC · 3-2 모바일 · D4 4-2) — 주소 `/b/<게시판>`.
 * 사진 크게 보기는 같은 화면 위에 열리고 주소를 가져요 `/b/<게시판>/<사진>`(D4 11장 14번) — AlbumPhoto가 이 목록 위에 창을 얹어요.
 *
 * - 틀은 F3의 목록 틀(검색 · 태그 · 쪽 번호 · 편집 모드 · 빈 화면). 칸은 정방형 미리보기(AlbumGrid).
 * - 같이 올린 묶음은 1번 사진 한 칸(문이 묶어 줘요 — group_ids). 편집 모드에서 묶음 칸을 고르면 그 칸의 사진 전부예요.
 * - [사진 올리기]는 그 게시판에 쓸 수 있는 사람에게만. 편집 모드에는 [태그 붙이기]가 더 있어요(내 사진에만 붙어요).
 * - 칸을 누르면 지금 목록 칸(?page ?q ?tag)을 그대로 들고 크게 보기로 가요 — 닫으면 같은 쪽 · 같은 거르기예요.
 */

import Link from "@/components/common/Link";
import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { ListShell } from "@/components/common/list/ListShell";
import { useListQuery } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { list_posts, type BoardItem, type ListRow, type PostItem } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { LIST } from "@/lib/text/album";
import { AlbumGrid } from "./AlbumGrid";
import { TagSheet } from "./TagSheet";
import styles from "./album.module.css";

const isOpen = (r: ListRow): r is PostItem => !("lock" in r);

export function AlbumList({ board }: { board: BoardItem }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const narrow = useNarrow();
  const query = useListQuery();
  const device = narrow ? "mobile" : "pc";
  const result = useDoor("list_posts", [board.id, query.page, query.q, query.tag, query.sort, device], () =>
    list_posts(board.id, { page: query.page, q: query.q, tag: query.tag, sort: query.sort, device }),
  );
  const [tagFor, setTagFor] = useState<string[] | null>(null);

  const r = result.data?.ok ? result.data.data : null;
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));
  const uploadHref = ROUTES.write(board.id);

  // 묶음 칸 → 그 칸의 사진들(지우기 · 태그 붙이기가 칸이 아니라 사진에 걸려요)
  const cellIds = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const row of r?.rows ?? []) if (isOpen(row)) m.set(row.id, row.group_ids?.length ? row.group_ids : [row.id]);
    return m;
  }, [r]);
  const expandIds = (ids: string[]) => [...new Set(ids.flatMap((id) => cellIds.get(id) ?? [id]))];

  return (
    <main className={styles.page} data-testid="album-list">
      <ListShell
        kind="album"
        boardName={board.name}
        intro={narrow ? LIST.introShort : LIST.intro}
        query={query}
        result={result.data ? r : null}
        actions={
          canWrite ? (
            <>
              <ButtonLink href={uploadHref} tone="solid" className={styles.uploadWide}>
                {LIST.upload}
              </ButtonLink>
              <Link href={uploadHref} className={styles.uploadIcon} aria-label={LIST.upload} title={LIST.upload}>
                <Icon name="image" size={22} />
              </Link>
            </>
          ) : null
        }
        first={canWrite ? { href: uploadHref } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        expandIds={expandIds}
        editButtons={(ids) => (
          <Button disabled={ids.length === 0} onClick={() => setTagFor(expandIds(ids))}>
            <span className={styles.wideOnly}>{LIST.tagButton}</span>
            <span className={styles.narrowOnly}>{LIST.tagButtonShort}</span>
          </Button>
        )}
        onChanged={refresh}
      >
        {(rows, sel) => <AlbumGrid rows={rows} sel={sel} board={board} role={me.role} narrow={narrow} />}
      </ListShell>
      <TagSheet
        ids={tagFor}
        tags={r?.tags.map((t) => t.name) ?? []}
        onClose={() => setTagFor(null)}
        onDone={() => {
          setTagFor(null);
          refresh();
        }}
      />
    </main>
  );
}
