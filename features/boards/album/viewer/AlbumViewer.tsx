"use client";

/**
 * 사진 크게 보기(시안 3-1 PC: 어두운 바탕 · 왼쪽 사진 + ‹ › · 오른쪽 260px 칸 / 3-2 폰: 화면 가득 · 사진 위 ‹ › · 아래 칸).
 *
 * - 사진은 원본 비율 그대로(목록의 정방형은 미리보기일 뿐 — 00 문서 8장 "누르면 원본").
 * - 처음에는 **스크롤 없이 한 화면에 다** 보여요(세로로 긴 사진도 · 2026-12-15). 폭이 남는 사진에는 [크게 채워 보기]가 생겨요 —
 *   누르면 사진 칸의 폭을 가득 채우고 사진 칸 안에서만 위아래로 굴려요(옆 칸 · 버튼은 제자리). 다른 사진으로 넘기면 다시 한 화면으로.
 * - ‹ › · 키보드 ← → · 옆으로 밀기(손가락 · 마우스 · 펜 공용)로 넘겨요. 넘기는 차례 = 지금 목록(태그 · 검색이 걸린 그대로)의
 *   칸 차례이고, 묶음 칸은 안에서 묶음 사진을 차례로 넘긴 뒤 다음 칸으로 가요(D4 4-2). 읽을 수 있는 사진끼리만(문이 준 것만).
 * - 넘기면 주소도 그 사진으로 바뀌어요(history.replaceState — 방문 기록은 쌓지 않고 창도 새로 만들지 않음). 닫으면 같은 목록 · 같은 쪽으로.
 * - 폰에서는 두 손가락으로 확대할 수 있어요(사진 칸이 손가락 확대를 브라우저에 맡겨요).
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useListQuery } from "@/components/common/list/useListQuery";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { Icon } from "@/components/icons/Icon";
import { list_posts, type BoardItem, type ListRow, type PostDetail } from "@/lib/data";
import { readAlbum } from "@/lib/data/album";
import { useDoor } from "@/lib/data/useDoor";
import { VIEWER } from "@/lib/text/album";
import { albumHref, albumListHref, takeOpenedFromList } from "../nav";
import { PhotoSide } from "./PhotoSide";
import styles from "./viewer.module.css";

const SWIPE = 48;
/** 작은 그림을 한 화면에 채울 때 원래 크기의 몇 배까지 키우나(너무 흐려지지 않게) */
const FIT_UP = 2;
/** 폭이 이만큼(비율) 넘게 남을 때만 [크게 채워 보기]를 보여요 */
const FILL_ROOM = 1.05;

type Props = {
  board: BoardItem;
  photo: PostDetail;
  /** 주소의 사진 번호 — 다음 사진을 받는 동안에도(화면엔 앞 사진) 넘기는 차례는 이 번호에서 세요(빨리 두 번 눌러도 안 씹히게) */
  currentId?: string;
  onLeave: () => void;
};

export function AlbumViewer({ board, photo: p, currentId, onLeave }: Props) {
  const router = useRouter();
  const query = useListQuery();
  const [editing, setEditing] = useState(false);
  /** [크게 채워 보기]를 켰나 */
  const [fill, setFill] = useState(false);
  const [prevId, setPrevId] = useState(p.id);
  if (p.id !== prevId) {
    setPrevId(p.id);
    setEditing(false);
    setFill(false);
  }

  // 넘기는 차례 = 지금 목록 전체(쪽 없이)를 칸 차례로 편 것
  const seqQ = useDoor("list_posts", [board.id, "seq", query.q, query.tag, query.sort], () => list_posts(board.id, { q: query.q, tag: query.tag, sort: query.sort, all: true }));
  const rows: ListRow[] = seqQ.data?.ok ? seqQ.data.data.rows : [];
  const tags = seqQ.data?.ok ? seqQ.data.data.tags.map((t) => t.name) : [];
  const flat = rows.flatMap((r) => ("lock" in r ? [] : r.group_ids?.length ? r.group_ids : [r.id]));
  const cur = currentId ?? p.id;
  const seq = flat.includes(cur) ? flat : p.group_ids?.length ? p.group_ids : [p.id];
  const at = Math.max(0, seq.indexOf(cur));
  const many = seq.length > 1;
  const group = p.group_ids && p.group_ids.length > 1 ? { i: p.group_ids.indexOf(p.id) + 1, n: p.group_ids.length } : null;

  // 방금 보낸 사진 — 주소는 바뀌었는데 화면이 아직 따라오지 않은 사이에 또 눌러도 그 사진에서 세요
  const heading = useRef<string | null>(null);
  useEffect(() => {
    if (heading.current === cur) heading.current = null;
  }, [cur]);
  const go = (d: number) => {
    if (!many || editing) return;
    const from = heading.current && seq.includes(heading.current) ? seq.indexOf(heading.current) : at;
    const next = seq[(from + d + seq.length) % seq.length];
    if (!next || next === (heading.current ?? cur)) return;
    heading.current = next;
    // 라우터로 옮기면 사진마다 화면(창)을 통째로 새로 만들어 초점이 날아가요 — 주소만 바꾸고 창은 그대로
    // (Next.js 공식: 브라우저의 history.replaceState도 usePathname과 맞춰짐 · 방문 기록은 안 쌓음)
    window.history.replaceState(null, "", albumHref(board.id, next));
  };
  const close = () => {
    onLeave();
    if (takeOpenedFromList()) router.back();
    else router.replace(albumListHref(board.id));
  };
  /** 태그를 누르면 그 태그만 보기(D4 4-2) — 목록으로 가서 그 태그로 거르기 */
  const showTag = (tag: string) => {
    onLeave();
    takeOpenedFromList();
    router.replace(`/b/${encodeURIComponent(board.id)}?tag=${encodeURIComponent(tag)}`);
  };

  const a = readAlbum(p.data);
  const img = useImageUrl(a.img);
  const down = useRef<{ x: number; id: number } | null>(null);
  // 사진 칸의 가로 ÷ 세로 — 사진이 이보다 길쭉하면(세로로 길면) 폭이 남아서 크게 채워 볼 수 있어요
  const stage = useRef<HTMLDivElement>(null);
  const [stageRatio, setStageRatio] = useState<number | null>(null);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = () => setStageRatio(el.clientHeight ? el.clientWidth / el.clientHeight : null);
    read();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const size = img.status === "ok" && img.image.w > 0 && img.image.h > 0 ? { w: img.image.w, h: img.image.h } : null;
  const canFill = !!size && stageRatio !== null && (size.w / size.h) * FILL_ROOM < stageRatio;
  const filled = fill && canFill;

  return (
    <Dialog open onClose={close} title={VIEWER.title} className={styles.viewer} testId="album-viewer" initialFocus={() => document.querySelector<HTMLElement>("[data-viewer-stage]")}>
      <div className={styles.layout} data-editing={editing ? "1" : "0"}>
        <div className={styles.top}>
          <span className={styles.pos} aria-live="polite" data-testid="viewer-pos">
            {VIEWER.pos(at + 1, seq.length)}
          </span>
          <button type="button" className={styles.icon} aria-label={VIEWER.close} onClick={close} data-testid="viewer-close">
            <Icon name="close" />
          </button>
        </div>
        <div className={styles.stageRow}>
          {many && (
            <button type="button" className={[styles.icon, styles.nav, styles.navPrev].join(" ")} aria-label={VIEWER.prev} onClick={() => go(-1)} disabled={editing} data-testid="viewer-prev">
              <Icon name="chevronLeft" />
            </button>
          )}
          <div
            ref={stage}
            className={styles.stage}
            data-viewer-stage
            data-fill={filled ? "1" : undefined}
            tabIndex={0}
            role="group"
            aria-label={many ? VIEWER.stage : p.title}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") go(-1);
              if (e.key === "ArrowRight") go(1);
            }}
            onPointerDown={(e) => {
              if (e.isPrimary) down.current = { x: e.clientX, id: e.pointerId };
            }}
            onPointerUp={(e) => {
              const s = down.current;
              down.current = null;
              if (!s || s.id !== e.pointerId) return;
              const dx = e.clientX - s.x;
              if (Math.abs(dx) >= SWIPE) go(dx < 0 ? 1 : -1);
            }}
            onPointerCancel={() => (down.current = null)}
          >
            {img.status === "ok" ? (
              // eslint-disable-next-line @next/next/no-img-element -- 원본 비율 그대로 · 잠깐 쓰는 주소
              <img src={img.image.url} alt={a.desc || p.title} className={styles.img} style={size && !filled ? { maxWidth: `min(100%, ${size.w * FIT_UP}px)`, maxHeight: `min(100%, ${size.h * FIT_UP}px)` } : undefined} draggable={false} data-testid="viewer-img" />
            ) : (
              <span className={styles.empty}>{img.status === "loading" ? VIEWER.loading : VIEWER.cannot}</span>
            )}
            {group && <span className={styles.groupNote}>{VIEWER.bundle(group.i, group.n)}</span>}
          </div>
          {many && (
            <button type="button" className={[styles.icon, styles.nav, styles.navNext].join(" ")} aria-label={VIEWER.next} onClick={() => go(1)} disabled={editing} data-testid="viewer-next">
              <Icon name="chevronRight" />
            </button>
          )}
        </div>
        <PhotoSide board={board} photo={p} boardTags={tags} editing={editing} onEditing={setEditing} fill={canFill ? filled : null} onFill={setFill} onShowTag={showTag} onLeave={onLeave} />
      </div>
    </Dialog>
  );
}
