"use client";

/**
 * 프로필 목록(시안 6-1 PC · 6-2 모바일 · D4 4-5) — 주소 `/b/<게시판>`.
 *
 * - 틀은 F3의 목록 틀(검색 · 태그 · 정렬 4가지 · 쪽 번호 · 편집 모드 · 빈 화면). 칸은 CardGrid.
 * - [새 카드]는 그 게시판에 쓸 수 있는 사람에게만(폰은 그림 버튼).
 * - 태그 줄 끝 [편집] 하나: 카드 고르기 · [선택 삭제](카드 N명) · [태그 바꾸기](내 카드에만) · 글자 바로 고치기(내 카드) ·
 *   내 카드의 [그림 넣기 · 자르기](목록 흉상) · [앞으로 / 뒤로 옮기기] · [글꼴](주인 · [게시판 설정]만) ·
 *   [되돌리기](이번 편집에서 고친 글자 · 목록 그림을 이번 편집을 시작할 때 = 마지막 [완료] 모습으로 — 고침 2026-12-03) · [완료].
 * - 목록 글꼴은 게시판 값(list_font) — 이름 · 제목 / 본문.
 */

import Link from "@/components/common/Link";
import { useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ImagePicker, type PickValue } from "@/components/common/media/ImagePicker";
import { ListShell } from "@/components/common/list/ListShell";
import { useListQuery } from "@/components/common/list/useListQuery";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { card_list_font, card_move, card_update, list_posts, type BoardItem, type PostItem } from "@/lib/data";
import { bustImage, cardRatioOf, readCard, type CardFont } from "@/lib/data/card";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import type { Reach } from "@/lib/data/types";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { reachOf } from "@/lib/media/reach";
import { useNarrow } from "@/lib/shell/useNarrow";
import { LIST, REVERT, WRITE } from "@/lib/text/card";
import { CardFontDialog, fontVars } from "./CardFontDialog";
import { CardGrid, type CardTextEdit } from "./CardGrid";
import { CardTagSheet } from "./CardTagSheet";
import styles from "./card.module.css";

export function CardList({ board }: { board: BoardItem }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const toast = useToast();
  const guard = useSaveGuard();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const narrow = useNarrow();
  const query = useListQuery();
  const device = narrow ? "mobile" : "pc";
  const result = useDoor("list_posts", [board.id, query.page, query.q, query.tag, query.sort, device], () =>
    list_posts(board.id, { page: query.page, q: query.q, tag: query.tag, sort: query.sort, device }),
  );
  const [tagFor, setTagFor] = useState<string[] | null>(null);
  const [fontOpen, setFontOpen] = useState(false);
  const [font, setFont] = useState<CardFont | null>(null);
  const [revertAsk, setRevertAsk] = useState(false);
  const [bustFor, setBustFor] = useState<PostItem | null>(null);
  // 이번 편집에서 처음 고치기 전의 글자(되돌리기용) — 카드 번호마다 한 번만 적고, [완료]로 편집을 마치면 비워요(기준 = 마지막 완료)
  const before = useRef(new Map<string, { title: string; line: string; data: unknown }>());
  const [edited, setEdited] = useState(0);

  const r = result.data?.ok ? result.data.data : null;
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));
  const canOrder = isOk(ask("board.card_order"));
  const newHref = ROUTES.write(board.id);
  const listFont = font ?? board.list_font ?? { name: null, body: null };

  async function saveText(e: CardTextEdit, row: PostItem) {
    const c = readCard(row.data);
    if (!before.current.has(row.id)) before.current.set(row.id, { title: row.title, line: c.line, data: row.data });
    const res = await guard(() => card_update(row.id, { title: e.title, card: { ...c, line: e.line } }));
    if (!res) return;
    if (!res.ok) {
      toast.show(LIST.notMineText);
      return;
    }
    setEdited((n) => n + 1);
    toast.show(LIST.saved);
    void refresh();
  }

  async function saveBust(row: PostItem, v: PickValue) {
    setBustFor(null);
    const c = readCard(row.data);
    if (!before.current.has(row.id)) before.current.set(row.id, { title: row.title, line: c.line, data: row.data });
    const bust = { from: v.from === true, img: v.from ? null : v.img, pc: v.crops.pc!, mob: v.crops.pc! };
    const res = await guard(() => card_update(row.id, { card: { ...c, bust } }));
    if (!res) return;
    if (!res.ok) {
      toast.show(LIST.notMineText);
      return;
    }
    setEdited((n) => n + 1);
    toast.show(LIST.bustSaved);
    void refresh();
  }

  async function move(id: string, dir: "up" | "down") {
    const res = await guard(() => card_move(id, dir));
    if (!res || !res.ok) return;
    if (query.sort !== "manual") query.set({ sort: "manual" });
    toast.show(LIST.moved);
    void refresh();
  }

  async function changeFont(f: CardFont) {
    setFont(f);
    const res = await guard(() => card_list_font(board.id, f));
    if (res?.ok) void refresh();
  }

  async function revert() {
    setRevertAsk(false);
    const list = [...before.current.entries()];
    before.current.clear();
    setEdited(0);
    for (const [id, b] of list) await guard(() => card_update(id, { title: b.title, card: { ...readCard(b.data), line: b.line } }));
    toast.show(REVERT.done);
    void refresh();
  }

  return (
    <main className={styles.page} data-testid="card-list" style={fontVars(listFont)}>
      <ListShell
        kind="card"
        boardName={board.name}
        query={query}
        result={result.data ? r : null}
        actions={
          canWrite ? (
            <>
              <ButtonLink href={newHref} tone="solid" className={styles.newWide}>
                {LIST.newCard}
              </ButtonLink>
              <Link href={newHref} className={styles.newIcon} aria-label={LIST.newCardAria} title={LIST.newCard}>
                <Icon name="pencil" size={20} />
              </Link>
            </>
          ) : null
        }
        first={canWrite ? { href: newHref } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        editButtons={(ids) => (
          <>
            <Button disabled={ids.length === 0} onClick={() => setTagFor(ids)}>
              <span className={styles.wideOnly}>{LIST.tagButton}</span>
              <span className={styles.narrowOnly}>태그</span>
            </Button>
            {canOrder && <Button onClick={() => setFontOpen(true)}>{LIST.font}</Button>}
            <Button disabled={edited === 0} onClick={() => setRevertAsk(true)}>
              {LIST.revert}
            </Button>
          </>
        )}
        onChanged={refresh}
        onEditEnd={() => {
          before.current.clear();
          setEdited(0);
        }}
      >
        {(rows, sel) => (
          <CardGrid
            rows={rows}
            sel={sel}
            board={board}
            role={me.role}
            canEdit={(row) => isOk(ask("post.edit", postTargetOf(row, board)))}
            canOrder={canOrder}
            onText={(e, row) => void saveText(e, row)}
            onPickBust={setBustFor}
            onMove={(id, dir) => void move(id, dir)}
          />
        )}
      </ListShell>
      <CardTagSheet
        ids={tagFor}
        tags={r?.tags.map((t) => t.name) ?? []}
        onClose={() => setTagFor(null)}
        onDone={() => {
          setTagFor(null);
          void refresh();
        }}
      />
      {canOrder && <CardFontDialog open={fontOpen} onClose={() => setFontOpen(false)} value={listFont} onChange={(f) => void changeFont(f)} scope="list" />}
      {bustFor && <BustPicker row={bustFor} ratio={cardRatioOf(board.list_theme)} reach={reachOf(board.view, bustFor.vis)} onClose={() => setBustFor(null)} onPick={(v) => void saveBust(bustFor, v)} />}
      <Dialog
        open={revertAsk}
        onClose={() => setRevertAsk(false)}
        title={REVERT.title}
        testId="card-revert"
        footer={
          <>
            <Button onClick={() => setRevertAsk(false)}>{REVERT.keep}</Button>
            <Button tone="solid" onClick={() => void revert()}>
              {REVERT.go}
            </Button>
          </>
        }
      >
        <p>{REVERT.list}</p>
      </Dialog>
    </main>
  );
}

/** 목록 편집의 [그림 넣기 · 자르기] — 쓰기 화면의 흉상 칸과 같은 창(전신에서 자르기 / 따로 올리기 · 맞춘 한 벌을 PC와 폰에 같이 — 2026-12-11) */
function BustPicker({ row, ratio, reach, onClose, onPick }: { row: PostItem; ratio: number; reach: Reach; onClose: () => void; onPick: (v: PickValue) => void }) {
  const c = readCard(row.data);
  const img = bustImage(c);
  return (
    <ImagePicker
      open
      onClose={onClose}
      title={`${row.title} · ${WRITE.bust}`}
      slots={[{ key: "pc", label: WRITE.bust, ratio }]}
      value={c.bust && img ? { img, crops: { pc: c.bust.pc }, from: c.bust.from } : c.full ? { img: c.full, crops: {}, from: true } : null}
      source={{ label: WRITE.bustFrom, img: c.full, hint: WRITE.bustFromHint }}
      reach={reach}
      onPick={onPick}
    />
  );
}
