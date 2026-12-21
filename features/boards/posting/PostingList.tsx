"use client";

/**
 * 포스팅형 목록(시안 2-1 PC · 2-2 모바일 · D4 4-1).
 *
 * - 틀은 F3의 목록 틀(검색 · 태그 · 쪽 번호 · 편집 모드 · 빈 화면)이고, 줄 · 카드의 모양만 여기서 그려요.
 * - 목록 모양은 게시판 값(list_theme — 제어판에서 고름 · F20): 리스트 · 썸네일 목록 · 사진 카드.
 * - [새 글 쓰기]는 그 게시판에 쓸 수 있는 사람에게만(D4 4장). 폰에서는 이름 옆 연필 버튼(시안 2-2).
 * - 한 쪽 개수는 게시판 값(PER_PAGE — PC / 모바일 따로).
 */

import Link from "@/components/common/Link";
import { ButtonLink } from "@/components/common/Button";
import { ListShell } from "@/components/common/list/ListShell";
import { useListQuery } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { list_posts, type BoardItem } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { EMPTY_TEXT } from "@/lib/text/empty";
import { PostingRows, type PostingTheme } from "./PostingRows";
import styles from "./list.module.css";

const THEMES: readonly PostingTheme[] = ["list", "thumb", "photo"];

export function PostingList({ board }: { board: BoardItem }) {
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

  const theme: PostingTheme = (THEMES as readonly string[]).includes(board.list_theme ?? "") ? (board.list_theme as PostingTheme) : "list";
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));
  const writeHref = ROUTES.write(board.id);
  const r = result.data?.ok ? result.data.data : null;
  const label = EMPTY_TEXT.posting.first ?? "새 글 쓰기";

  return (
    <main className={styles.page} data-testid="posting-list" data-theme={theme}>
      <ListShell
        kind="posting"
        boardName={board.name}
        query={query}
        result={result.data ? r : null}
        actions={
          canWrite ? (
            <>
              <ButtonLink href={writeHref} tone="solid" className={styles.writeWide}>
                {label}
              </ButtonLink>
              <Link href={writeHref} className={styles.writeIcon} aria-label={label} title={label}>
                <Icon name="pencil" size={20} />
              </Link>
            </>
          ) : null
        }
        first={canWrite ? { href: writeHref } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        onChanged={refresh}
      >
        {(rows, sel) => <PostingRows theme={theme} rows={rows} sel={sel} board={board} role={me.role} result={r} narrow={narrow} onChanged={refresh} />}
      </ListShell>
    </main>
  );
}
