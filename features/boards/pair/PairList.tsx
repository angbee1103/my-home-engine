"use client";

/**
 * 페어 목록(시안 5-1 PC · 5-2 모바일 · D4 4-4) — 주소 `/b/<게시판>`.
 *
 * - 틀은 F3의 목록 틀(검색 "페어, 캐릭터, 커뮤로 검색" · 태그 줄 · "N / 전체 N개" · 정렬 최신순 · 오래된 순 · 가나다순 · 쪽 번호 · 편집).
 *   정렬은 올린 날 기준이에요(확정 2026-12-02 — 다른 게시판과 같게).
 * - 목록 모양은 게시판 값(제어판 F20 — 시안의 "목록 테마 미리보기" 막대는 옮기지 않아요). 띠지형은 옆으로 밀어서 보고 쪽 번호가 없어요.
 * - 목록 글자 폰트(--lf)는 게시판 값(list_font.body — 제어판 F20) · 페어 이름 글꼴은 페어마다(목록 카드의 이름 폰트).
 * - [새 페어](쓸 수 있는 사람에게만 · 폰은 연필 그림 버튼) → 창: 페어 이름 + 페어틀 테마 → [만들고 채우러 가기] → 페어 바로 편집.
 * - [편집]: 고르기 · [선택 삭제] · [완료] · 카드마다 페어틀 테마 딱지.
 */

import { useState } from "react";
import { ListShell } from "@/components/common/list/ListShell";
import { useListQuery } from "@/components/common/list/useListQuery";
import { useFontFaces } from "@/components/common/fonts/useFontFaces";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { get_home, list_posts, type BoardItem, type HomeInfo } from "@/lib/data";
import { pairListTheme, readPair } from "@/lib/data/pair";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { BASE_FONT_VAR } from "@/lib/shell/theme";
import { useNarrow } from "@/lib/shell/useNarrow";
import { LIST } from "@/lib/text/pair";
import { PairCards } from "./PairCards";
import { PairNewDialog } from "./PairNewDialog";
import styles from "./pair.module.css";

export function PairList({ board }: { board: BoardItem }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const narrow = useNarrow();
  const query = useListQuery();
  const theme = pairListTheme(board.list_theme);
  const paged = theme !== "obi";
  const device = narrow ? "mobile" : "pc";
  const result = useDoor("list_posts", [board.id, query.page, query.q, query.tag, query.sort, device, paged], () =>
    list_posts(board.id, { page: query.page, q: query.q, tag: query.tag, sort: query.sort, device, ...(paged ? {} : { all: true }) }),
  );
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const [newOpen, setNewOpen] = useState(false);

  const r = result.data?.ok ? result.data.data : null;
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));
  const homeName = home.data?.ok ? home.data.data.name_en || home.data.data.name : "";
  const rows = r?.rows ?? [];
  useFontFaces(rows.flatMap((row) => ("lock" in row ? [] : [readPair(row.data).card.name_font])));
  const lf = board.list_font?.body ? BASE_FONT_VAR[board.list_font.body] : undefined;

  return (
    <main className={styles.page} data-testid="pair-list" style={lf ? { ["--lf" as string]: lf } : undefined}>
      <ListShell
        kind="pair"
        boardName={board.name}
        query={query}
        result={result.data ? r : null}
        paged={paged}
        actions={
          canWrite ? (
            <>
              <Button tone="solid" className={styles.newWide} onClick={() => setNewOpen(true)}>
                {LIST.newPair}
              </Button>
              <button type="button" className={styles.newIcon} aria-label={LIST.newPairAria} title={LIST.newPair} onClick={() => setNewOpen(true)}>
                <Icon name="pencil" size={20} />
              </button>
            </>
          ) : null
        }
        first={canWrite ? { onClick: () => setNewOpen(true) } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        onChanged={refresh}
      >
        {(list, sel) => (
          <>
            {theme === "obi" && list.length > 0 && <p className={styles.obiNote}>{LIST.obiNote}</p>}
            <PairCards rows={list} sel={sel} board={board} theme={theme} role={me.role} narrow={narrow} homeName={homeName} count={r ? r.all : null} />
          </>
        )}
      </ListShell>
      {canWrite && <PairNewDialog open={newOpen} onClose={() => setNewOpen(false)} board={board} />}
    </main>
  );
}
