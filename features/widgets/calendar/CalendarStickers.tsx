"use client";

/**
 * 캘린더 · 설정 › 스티커 탭(F17 ② · 시안 8-7).
 *
 * - 스티커 보관함 = 기본 스티커 다섯(엔진이 그리는 선 그림 · 포인트 색) + 내 스티커(올린 그림 · 앨범에서 고른 사진).
 *   보관함은 **같은 테마의 스티커 보관함 위젯(F19)과 같은 보관함**이에요(테마마다 따로 — D10-B12 190) — 여기서 넣은 스티커는 그쪽에서도 보여요.
 * - [내 스티커 올리기] · [앨범에서 고르기]는 여러 장 한꺼번에(2026-12-16). 한 장만 넣으면 바로 "붙이는 중"이 되고, 여러 장이면 고르게 둬요.
 * - 스티커를 누르면 "붙이는 중"이 되고, 위젯의 날짜를 누르면 그날에 붙어요(calBus — 이 화면에서만 · 저장 안 함).
 *   다시 누르거나 [그만 붙이기]로 끝.
 * - 내 스티커의 ×: 묻기 → 알림 + 되돌리기(알림이 사라질 때 진짜로 지움 — 달력에 붙인 것도 같이 빠져요).
 * - 넣기 · 빼기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(sticker.manage — 문이 한 번 더 봐요).
 */

import { useState } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { MultiPicker } from "@/components/common/media/MultiPicker";
import { Button } from "@/components/common/Button";
import { calendar_month, sticker_delete, sticker_list } from "@/lib/data";
import type { CalendarMonth, StickerItem } from "@/lib/data/types";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { CAL_LIMITS } from "@/lib/config/limits";
import { CALENDAR_STICKERS } from "@/lib/config/keys";
import type { ImageRef } from "@/lib/media/refs";
import { CAL } from "@/lib/text/calendar";
import { W_COMMON } from "@/lib/text/widgetContent";
import { STICKER_W } from "@/lib/text/widgetF19";
import type { WidgetBodyProps } from "../registry";
import { Hint, Sec } from "../content/Fields";
import { addStickers } from "../stickers/addStickers";
import { setCal, useCal } from "./calBus";
import { BaseSticker, MineSticker } from "./Sticker";
import styles from "./panel.module.css";

export function CalendarStickers({ widget: w }: WidgetBodyProps) {
  const bus = useCal(w.id);
  // 내 스티커는 이 위젯이 있는 테마(= 지금 보는 테마)의 보관함에서 골라요(D10-B12 191)
  const sq = useDoor<StickerItem[]>("sticker_list", [w.theme_id], () => sticker_list(w.theme_id));
  const q = useDoor<CalendarMonth>("calendar_month", [bus.ym], () => calendar_month(bus.ym));
  const refresh = useRefreshDoors();
  const toast = useToast();
  const del = useDelete();
  const [hidden, setHidden] = useState<string[]>([]);
  const [pick, setPick] = useState<"file" | "album" | null>(null);
  const mine = (sq.data?.ok ? sq.data.data : []).filter((s) => !hidden.includes(s.id));
  const placed = q.data?.ok ? q.data.data.stickers.length : 0;
  const all: { key: string; label: string; item?: StickerItem }[] = [
    ...CALENDAR_STICKERS.map((k) => ({ key: k, label: CAL.stkNames[k] ?? k })),
    ...mine.map((it) => ({ key: `u:${it.id}`, label: it.name, item: it })),
  ];

  const add = async (imgs: ImageRef[], how: string) => {
    const r = await addStickers(w.theme_id, imgs);
    if (r.ids.length) await refresh();
    if (r.ids.length === 1) setCal(w.id, { armed: `u:${r.ids[0]}` });
    if (r.fail) toast.show(STICKER_W.addedSome(r.ids.length, r.fail === "full" ? CAL.stkFull(CAL_LIMITS.stickers) : r.fail === "image" ? W_COMMON.imageBad : W_COMMON.saveFailed));
    else toast.show(CAL.stkAdded(how, r.ids.length));
  };
  const openPick = (from: "file" | "album") => {
    if (mine.length >= CAL_LIMITS.stickers) toast.show(CAL.stkFull(CAL_LIMITS.stickers));
    else setPick(from);
  };

  return (
    <div data-testid="cal-stickers">
      <Hint>{CAL.stkHint}</Hint>
      <Sec>{CAL.stkTitle(CALENDAR_STICKERS.length, mine.length)}</Sec>
      <div className={styles.stray}>
        {all.map((s) => (
          <span key={s.key} className={styles.it}>
            <button type="button" className={styles.pk} aria-pressed={bus.armed === s.key} aria-label={CAL.stkPick(s.label)} onClick={() => setCal(w.id, { armed: bus.armed === s.key ? null : s.key })}>
              {s.item ? <MineSticker item={s.item} /> : <BaseSticker name={s.key} />}
            </button>
            {s.item && (
              <button
                type="button"
                className={styles.rm}
                aria-label={CAL.stkRm(s.label)}
                onClick={(e) => {
                  const id = s.item!.id;
                  del.ask({
                    kind: "soft",
                    verb: "지우기",
                    anchor: e.currentTarget,
                    question: CAL.stkRmQ,
                    doneText: CAL.stkRemoved,
                    hide: () => {
                      setHidden((h) => [...h, id]);
                      if (bus.armed === `u:${id}`) setCal(w.id, { armed: null });
                    },
                    unhide: () => setHidden((h) => h.filter((x) => x !== id)),
                    commit: async () => {
                      const r = await sticker_delete(id);
                      await refresh();
                      setHidden((h) => h.filter((x) => x !== id));
                      return r;
                    },
                  });
                }}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            )}
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0 4px" }}>
        <Button tone="solid" onClick={() => openPick("file")}>
          {CAL.stkUp}
        </Button>
        <Button onClick={() => openPick("album")}>{CAL.stkAlbum}</Button>
      </div>
      <Hint>{CAL.stkUpHint}</Hint>
      {bus.armed && (
        <div className={styles.armed} role="status">
          <span>{CAL.armed}</span>
          <button type="button" onClick={() => setCal(w.id, { armed: null })}>
            {CAL.disarm}
          </button>
        </div>
      )}
      <Hint>{CAL.stkCount(placed)}</Hint>
      <MultiPicker
        open={pick !== null}
        onClose={() => setPick(null)}
        title={pick === "album" ? CAL.stkAlbum : CAL.stkUp}
        max={Math.max(0, CAL_LIMITS.stickers - mine.length)}
        album={pick === "album"}
        startAlbum
        onPick={(imgs) => {
          const how = pick === "album" ? CAL.stkHowAlbum : CAL.stkHowUp;
          setPick(null);
          void add(imgs, how);
        }}
      />
    </div>
  );
}
