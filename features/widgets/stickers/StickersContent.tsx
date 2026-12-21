"use client";

/**
 * 스티커 보관함 · 설정 › 스티커 탭(F19 · 시안 8-15 오른쪽 패널 "스티커").
 * - 내가 올린 스티커(같이 쓰는 보관함 — 캘린더 스티커 탭과 같은 것) · ×로 지우기(묻기 → 지우기 → 알림 + 되돌리기 ·
 *   바탕화면 · 달력에 붙인 것도 같이 빠져요) · [스티커 올리기 (배경 투명 PNG)] · [앨범에서 고르기] — 둘 다 여러 장 한꺼번에(2026-12-16).
 * - 고른 스티커(바탕화면에서 누른 것)의 크기 · 돌리기 막대(시안 — 끌기와 같은 값).
 * - [붙인 스티커 모두 떼기] — 묻기 → 숨김 → 알림 + 되돌리기(알림이 사라질 때 진짜로 떼요 · 보관함에는 그대로).
 * 보관함 모양(시트 · 칸칸 · 앨범)은 공통 [레이아웃·크기] 탭에서 · 창 색은 [색] 탭에서.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { MultiPicker } from "@/components/common/media/MultiPicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { placed_sticker_clear, sticker_delete } from "@/lib/data";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { CAL_LIMITS, STICKER_PLACE } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { STICKER_W } from "@/lib/text/widgetF19";
import { W_COMMON } from "@/lib/text/widgetContent";
import { useDrawer } from "../drawer/DrawerProvider";
import { Hint, Range, Sec } from "../content/Fields";
import box from "../content/content.module.css";
import panel from "../quote/panel.module.css";
import { useStickerPic } from "./PlacedStickers";
import { addStickers } from "./addStickers";
import { stickerBus, useStickerBus } from "./stickerBus";
import { usePlaced, usePlacedOps, useStickerBox } from "./usePlaced";
import type { StickerItem } from "@/lib/data/types";

export function StickersContent() {
  const drawer = useDrawer();
  const themeId = drawer.themeId;
  const sbox = useStickerBox(themeId);
  const placed = usePlaced(themeId, false);
  const ops = usePlacedOps(themeId);
  const bus = useStickerBus();
  const del = useDelete();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [pick, setPick] = useState<"file" | "album" | null>(null);
  const cur = placed.list.find((p) => p.id === bus.sel) ?? null;

  const add = async (imgs: ImageRef[], how: string) => {
    const r = await addStickers(themeId, imgs);
    if (r.ids.length) await refresh();
    if (r.fail) toast.show(STICKER_W.addedSome(r.ids.length, r.fail === "full" ? STICKER_W.boxFull(CAL_LIMITS.stickers) : r.fail === "image" ? W_COMMON.imageBad : W_COMMON.saveFailed));
    else toast.show(STICKER_W.added(how, r.ids.length));
  };
  const openPick = (from: "file" | "album") => {
    if (sbox.list.length >= CAL_LIMITS.stickers) toast.show(STICKER_W.boxFull(CAL_LIMITS.stickers));
    else setPick(from);
  };

  return (
    <div data-sticker-keep="1" data-testid="sticker-content">
      <Hint>{STICKER_W.hint1}</Hint>
      <Hint>{STICKER_W.hint2}</Hint>
      <Hint>{STICKER_W.hintSave}</Hint>
      <Hint>{STICKER_W.shareNote}</Hint>
      <Sec>{STICKER_W.mine(sbox.list.length)}</Sec>
      <div className={panel.ulist}>
        {sbox.list.map((s) => (
          <Mine
            key={s.id}
            s={s}
            onRemove={(el) =>
              del.ask({
                kind: "soft",
                verb: "지우기",
                anchor: el,
                question: STICKER_W.rmQ,
                doneText: STICKER_W.rmDone,
                hide: () => stickerBus.hideSticker(s.id, true),
                unhide: () => stickerBus.hideSticker(s.id, false),
                commit: async () => {
                  const r = await sticker_delete(s.id);
                  await refresh();
                  stickerBus.hideSticker(s.id, false);
                  return r;
                },
              })
            }
          />
        ))}
      </div>
      <div className={box.btns}>
        <Button tone="solid" onClick={() => openPick("file")}>
          {STICKER_W.up}
        </Button>
        <Button onClick={() => openPick("album")}>{STICKER_W.album}</Button>
      </div>
      <div className={panel.sel}>
        <Sec>{STICKER_W.sel}</Sec>
        {cur ? (
          <>
            <Range label={STICKER_W.size} value={cur.w} min={STICKER_PLACE.w.min} max={STICKER_PLACE.w.max} unit="" onChange={(v) => ops.patch(cur.id, { w: v }, 300)} />
            <Range label={STICKER_W.turn} value={cur.rot} min={STICKER_PLACE.rot.min} max={STICKER_PLACE.rot.max} unit="°" onChange={(v) => ops.patch(cur.id, { rot: v }, 300)} />
          </>
        ) : (
          <Hint>{STICKER_W.selNone}</Hint>
        )}
      </div>
      <div className={box.btns}>
        <Button
          disabled={!themeId || placed.raw.length === 0}
          onClick={(e) => {
            if (!themeId) return;
            del.ask({
              kind: "soft",
              verb: "모두 떼기",
              anchor: e.currentTarget,
              question: STICKER_W.clearQ,
              doneText: STICKER_W.clearDone,
              hide: () => stickerBus.hideAll(themeId, true),
              unhide: () => stickerBus.hideAll(themeId, false),
              commit: async () => {
                const r = await placed_sticker_clear(themeId);
                await refresh();
                stickerBus.hideAll(themeId, false);
                return r;
              },
            });
          }}
          data-testid="sticker-clear"
        >
          {STICKER_W.clear}
        </Button>
      </div>
      {placed.raw.length === 0 && <Hint>{STICKER_W.clearNone}</Hint>}
      <Hint>{STICKER_W.mobileNote}</Hint>
      <MultiPicker
        open={pick !== null}
        onClose={() => setPick(null)}
        title={pick === "album" ? STICKER_W.album : STICKER_W.up}
        max={Math.max(0, CAL_LIMITS.stickers - sbox.list.length)}
        album={pick === "album"}
        startAlbum
        onPick={(imgs) => {
          const how = pick === "album" ? STICKER_W.howAlbum : STICKER_W.howUp;
          setPick(null);
          void add(imgs, how);
        }}
      />
    </div>
  );
}

function Mine({ s, onRemove }: { s: StickerItem; onRemove: (el: HTMLElement) => void }) {
  const { url } = useStickerPic(s.img);
  return (
    <span className={panel.u} title={s.name}>
      {url && <i style={{ backgroundImage: `url(${JSON.stringify(url)})`, backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center" }} />}
      <button type="button" aria-label={`${s.name} · ${STICKER_W.rmAria}`} onClick={(e) => onRemove(e.currentTarget)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </span>
  );
}
