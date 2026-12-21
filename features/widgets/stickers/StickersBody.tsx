"use client";

/**
 * 스티커 보관함 위젯의 안(F19 · 시안 8-15 · 8-16 · D5 6장 stickers · D4 5-4).
 *
 * 레이아웃 셋: 스티커 시트(종이 위 칼선 스티커) · 칸칸 보관함(칸 나뉜 상자) · 스티커 앨범(탭 — 전체 / 최근 올린 / 붙인 것).
 * - 보관함 = 모든 테마 · 캘린더가 같이 쓰는 스티커 보관함(직접 올린 것만 — 기본 스티커 없음 · 결정 Version 286).
 * - 누구나(PC): 스티커를 끌어서 바탕화면에 놓으면 붙어요(위젯 창 위에도). 보관함 창 위에 놓으면 안 붙어요.
 *   **내 화면에서만**(새로고침하면 원래대로 — 위젯 옮기기와 같음 · 확정 2026-12-06). 꾸미는 사람이 위젯 서랍을 연 동안은 저장돼요.
 *   키보드면 스티커 칸에서 Enter → 지금 보이는 바탕화면 가운데에 붙어요(시안에 없음 — 끌기만으로는 키보드로 못 붙여서).
 * - 스티커가 세 줄을 넘으면 세 줄 높이에서 멈추고 그 안에서 굴려요(2026-12-16 — 굴리는 막대는 안 보여요 · 더 있으면 아래 끝이 흐려져요).
 *   손가락: 넘칠 때는 위아래로 밀면 굴러가고, 옆으로 끌면 스티커를 집어요.
 * - [+ 올리기] 칸 = 스티커 올리기(배경 투명 PNG · 여러 장 한꺼번에) — 꾸미는 사람만(보관함은 홈의 것).
 * - 모바일(쌓아서 그림 · 좁은 화면): 붙이기 없음 — 누르면 〈스티커 붙이기는 PC 화면에서 해요 …〉(시안 8-16 · CLAUDE.md 6장).
 */

import { useRef, useState, type MouseEvent, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { MultiPicker } from "@/components/common/media/MultiPicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import type { StickerItem } from "@/lib/data/types";
import { CAL_LIMITS, STICKER_BOX, STICKER_PLACE } from "@/lib/config/limits";
import { useNarrow } from "@/lib/shell/useNarrow";
import { STICKER_W } from "@/lib/text/widgetF19";
import { W_COMMON } from "@/lib/text/widgetContent";
import type { ImageRef } from "@/lib/media/refs";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import { overStickerBox, useStickerPic } from "./PlacedStickers";
import { addStickers } from "./addStickers";
import { stickerBus } from "./stickerBus";
import { useCanStick, usePlaced, useStickerBox, useStickerOps, useStickerSave, type StickerOps } from "./usePlaced";
import styles from "./stickers.module.css";

type Tab = "all" | "recent" | "used";

/** 바탕화면 판 위의 자리(판 왼쪽 위 기준 px) — 판 밖이면 null */
function deskPoint(cx: number, cy: number): { x: number; y: number } | null {
  const desk = document.querySelector<HTMLElement>("[data-desk]");
  if (!desk) return null;
  const r = desk.getBoundingClientRect();
  if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
  return { x: cx - r.left, y: cy - r.top };
}

export function StickersBody({ widget: w, mobile }: WidgetBodyProps) {
  const drawer = useDrawer();
  const themeId = drawer.themeId;
  const box = useStickerBox(themeId);
  const manage = useCanStick();
  const save = useStickerSave();
  const placed = usePlaced(themeId, !save);
  const narrow = useNarrow();
  const ops = useStickerOps(themeId, save);
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [tab, setTab] = useState<Tab>("all");
  const [pick, setPick] = useState(false);
  const noStick = mobile || narrow;
  const ly = w.layout === "tin" || w.layout === "tabs" ? w.layout : "sheet";

  const used = new Set(placed.raw.map((p) => p.sticker_id));
  const all = box.list;
  const shown = ly !== "tabs" || tab === "all" ? all : tab === "recent" ? [...all].reverse().slice(0, 8) : all.filter((s) => used.has(s.id));

  const upload = async (imgs: ImageRef[]) => {
    const r = await addStickers(themeId, imgs);
    if (r.ids.length) await refresh();
    if (r.fail) toast.show(STICKER_W.addedSome(r.ids.length, r.fail === "full" ? STICKER_W.boxFull(CAL_LIMITS.stickers) : r.fail === "image" ? W_COMMON.imageBad : W_COMMON.saveFailed));
    else toast.show(STICKER_W.added(STICKER_W.howUp, r.ids.length));
  };
  const openPick = () => {
    if (all.length >= CAL_LIMITS.stickers) toast.show(STICKER_W.boxFull(CAL_LIMITS.stickers));
    else setPick(true);
  };

  // 세 줄(STICKER_BOX.rows)을 넘으면 그 안에서 굴려요 — 높이는 CSS가 칸 크기로 셈해요
  const long = Math.ceil((shown.length + (manage ? 1 : 0)) / STICKER_BOX.cols) > STICKER_BOX.rows;
  const [atEnd, setAtEnd] = useState(false);

  const hint = noStick ? STICKER_W.hintMobile : save ? STICKER_W.hintOwner : STICKER_W.hintGuest;

  return (
    <div className={styles.box} data-ly={ly} data-mobile={noStick ? "1" : undefined} aria-label={STICKER_W.boxAria} data-testid="sticker-box">
      {ly === "tabs" && (
        <div className={styles.tabs}>
          {(["all", "recent", "used"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {STICKER_W.tabs[t]}
            </button>
          ))}
        </div>
      )}
      {all.length === 0 && box.ready ? (
        <p className={styles.none}>
          {STICKER_W.empty}
          {manage && (
            <>
              <br />
              {STICKER_W.emptyOwner}
            </>
          )}
        </p>
      ) : (
        <>
          <div className={styles.grWrap}>
            <div
              className={styles.gr}
              data-scroll={long ? "1" : undefined}
              data-more={long && !atEnd ? "1" : undefined}
              onScroll={(e) => {
                const el = e.currentTarget;
                setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
              }}
              data-testid="sticker-grid"
            >
              {shown.map((s) => (
                <Cell key={s.id} s={s} noStick={noStick} placedMsg={save ? STICKER_W.placed : manage ? STICKER_W.placedLocalOwner : STICKER_W.placedLocal} ops={ops} />
              ))}
              {manage && (
                <button type="button" className={styles.cell} data-add="1" onClick={openPick} aria-label={STICKER_W.up}>
                  <Icon name="plus" size={16} />
                  <span>{STICKER_W.upload}</span>
                </button>
              )}
            </div>
          </div>
          {ly === "tabs" && shown.length === 0 && <p className={styles.none}>{STICKER_W.noneHere}</p>}
        </>
      )}
      {ly !== "tabs" && (
        <div className={styles.foot}>
          <span>{ly === "tin" ? STICKER_W.countPlaced(placed.list.length) : STICKER_W.countAll(all.length)}</span>
          <span>{hint}</span>
        </div>
      )}
      <MultiPicker
        open={pick}
        onClose={() => setPick(false)}
        title={STICKER_W.up}
        max={Math.max(0, CAL_LIMITS.stickers - all.length)}
        album={false}
        onPick={(imgs) => {
          setPick(false);
          void upload(imgs);
        }}
      />
    </div>
  );
}

/** 보관함의 스티커 한 칸 — 끌어서 붙이기(포인터 공용) · Enter = 화면 가운데에 */
function Cell({ s, noStick, placedMsg, ops }: { s: StickerItem; noStick: boolean; placedMsg: string; ops: StickerOps }) {
  const { url, ar } = useStickerPic(s.img);
  const toast = useToast();
  const dragged = useRef(false);
  const wide = ar >= 2.5 ? "3" : ar >= 1.6 ? "2" : undefined;
  const w0 = STICKER_PLACE.w0;

  const down = (e: RPointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (noStick || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 그대로 */
    }
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    let last = { x: sx, y: sy };
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      moved = true;
      last = { x: ev.clientX, y: ev.clientY };
      stickerBus.ghost({ sticker_id: s.id, img: s.img, name: s.name, cx: ev.clientX, cy: ev.clientY, w: w0, ar });
    };
    const stop = () => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", stop);
      stickerBus.ghost(null);
    };
    const up = () => {
      stop();
      if (!moved) return;
      dragged.current = true;
      const pt = deskPoint(last.x, last.y);
      if (!pt || overStickerBox(last.x, last.y)) {
        toast.show(STICKER_W.dropHere);
        return;
      }
      void ops.add(s, pt.x - w0 / 2, pt.y - w0 / ar / 2, w0).then((id) => id && toast.show(placedMsg));
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    // 손가락으로 위아래로 밀어 굴리기가 시작되면 브라우저가 끌기를 거둬 가요 — 붙이지 않고 그만둬요
    el.addEventListener("pointercancel", stop);
  };

  const click = (e: MouseEvent<HTMLButtonElement>) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (noStick) return toast.show(STICKER_W.tapMobile);
    // 키보드(Enter · Space)로 누르면 지금 보이는 바탕화면 가운데에 붙여요
    if (e.detail === 0) {
      const desk = document.querySelector<HTMLElement>("[data-desk]");
      if (!desk) return;
      const r = desk.getBoundingClientRect();
      const cx = (Math.max(r.left, 0) + Math.min(r.right, window.innerWidth)) / 2;
      const cy = (Math.max(r.top, 0) + Math.min(r.bottom, window.innerHeight)) / 2;
      void ops.add(s, cx - r.left - w0 / 2, cy - r.top - w0 / ar / 2, w0).then((id) => id && toast.show(placedMsg));
      return;
    }
    toast.show(STICKER_W.dragHint);
  };

  return (
    <button type="button" className={styles.cell} data-w={wide} aria-label={STICKER_W.cellAria(s.name)} onPointerDown={down} onClick={click} data-testid="sticker-cell">
      {url && <i className={styles.in} style={{ backgroundImage: `url(${JSON.stringify(url)})` }} />}
    </button>
  );
}
