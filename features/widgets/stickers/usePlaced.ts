"use client";

/**
 * 붙인 스티커를 받고 고치는 손잡이(F19) — 바탕화면 · 보관함 창 · 설정 패널이 같이 써요.
 *
 * 두 길(위젯 배치와 똑같이 — 확정 2026-12-06):
 * - **저장 길**(save = 꾸미는 사람이 위젯 서랍을 연 동안): 문에 저장 → 처음 들어온 사람이 보는 모습.
 *   끄는 동안 stickerBus.over로 바로 보여 주고, 손을 떼면(또는 막대를 멈추면 0.3초 뒤) 문에 저장해요.
 *   저장하지 못하면 알림 + 원래 자리로(over를 지움). 문이 sticker.manage를 한 번 더 봐요.
 * - **내 화면 길**(그 밖 — 손님 · 멤버 · 서랍을 닫은 주인 누구나): stickerBus.local에만 — 새로고침하면 원래대로.
 *
 * 목록은 문 placed_sticker_list(지금 보이는 테마 · 누구나 · 못 읽는 앨범 스티커는 문이 빼요).
 */

import { useCallback, useMemo } from "react";
import { isOk } from "@/lib/auth/can";
import { useToast } from "@/components/common/toast/ToastProvider";
import { placed_sticker_add, placed_sticker_list, placed_sticker_order, placed_sticker_remove, placed_sticker_update, sticker_list } from "@/lib/data";
import type { PlacedStickerItem, StickerItem } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { STICKER_PLACE } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { STICKER_W } from "@/lib/text/widgetF19";
import { useDrawer } from "../drawer/DrawerProvider";
import { stickerBus, useStickerBus, type PlacedPatch } from "./stickerBus";

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** 지금 저장 길인가(꾸미는 사람 + 위젯 서랍을 연 동안) */
export function useStickerSave(): boolean {
  const drawer = useDrawer();
  return useCanStick() && drawer.editing;
}

/**
 * 지금 테마에 붙인 스티커.
 * local = 내 화면 길이면 내 화면에서만 붙인 것 · 뗀 것 · 바꾼 값까지 · 저장 길이면 숨김 · 끄는 중의 값까지.
 * raw = 문이 준 그대로(저장된 모습).
 */
export function usePlaced(themeId: string | null, local = false): { list: PlacedStickerItem[]; raw: PlacedStickerItem[]; ready: boolean } {
  const q = useDoor<PlacedStickerItem[]>("placed_sticker_list", [themeId], () => placed_sticker_list(themeId), !!themeId);
  const bus = useStickerBus();
  const raw = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const list = useMemo(() => {
    if (themeId && bus.hiddenAll.has(themeId)) return [];
    const shown = raw.filter((p) => !bus.hiddenStickers.has(p.sticker_id));
    if (!local) return shown.map((p) => ({ ...p, ...(bus.over.get(p.id) ?? {}) }));
    const mine = bus.localAdded.filter((a) => a.theme === themeId && !bus.hiddenStickers.has(a.item.sticker_id)).map((a) => a.item);
    return [...shown.filter((p) => !bus.localGone.has(p.id)), ...mine].map((p) => ({ ...p, ...(bus.local.get(p.id) ?? {}) })).sort((a, b) => a.z - b.z);
  }, [raw, bus.over, bus.hiddenAll, bus.hiddenStickers, bus.local, bus.localAdded, bus.localGone, themeId, local]);
  return { list, raw, ready: !!q.data };
}

/** 그 테마의 보관함 스티커(보관함은 테마마다 — D10-B12 190 · 지우는 중인 것은 숨김) */
export function useStickerBox(themeId: string | null): { list: StickerItem[]; ready: boolean } {
  const q = useDoor<StickerItem[]>("sticker_list", [themeId], () => sticker_list(themeId), !!themeId);
  const bus = useStickerBus();
  const list = useMemo(() => (q.data?.ok ? q.data.data : []).filter((s) => !bus.hiddenStickers.has(s.id)), [q.data, bus.hiddenStickers]);
  return { list, ready: !!q.data };
}

export function useCanStick(): boolean {
  const ask = useCan();
  return isOk(ask("sticker.manage"));
}

export type StickerOps = {
  /** 붙이기 — x · y는 바탕화면 판 위의 왼쪽 위(px) · 새 번호(못 붙이면 null) */
  add: (s: { id: string; img: ImageRef }, x: number, y: number, w: number) => Promise<string | null>;
  /** 끄는 동안 바로 보이기 */
  live: (id: string, p: PlacedPatch) => void;
  /** 끌기를 마침(저장 길이면 저장) */
  commit: (id: string) => void;
  /** 고치기 — 바로 보이고, 저장 길이면 wait ms 뒤 저장(0이면 바로) */
  patch: (id: string, p: PlacedPatch, wait?: number) => void;
  order: (id: string, to: "front" | "back") => Promise<void>;
  remove: (id: string, text?: string) => Promise<void>;
};

/** 두 길 중 하나의 손잡이 — save면 문에 저장 · 아니면 내 화면에서만 */
export function useStickerOps(themeId: string | null, save: boolean): StickerOps {
  const saving = usePlacedOps(themeId);
  const local = useLocalOps(themeId);
  return save ? saving : local;
}

/** 내 화면 길 — 새로고침하면 원래대로 */
function useLocalOps(themeId: string | null): StickerOps {
  const toast = useToast();
  return useMemo<StickerOps>(
    () => ({
      add: async (s, x, y, w) => {
        if (!themeId) return null;
        const st = stickerBus.get();
        if (st.localAdded.filter((a) => a.theme === themeId).length >= STICKER_PLACE.max) {
          toast.show(STICKER_W.full(STICKER_PLACE.max));
          return null;
        }
        // 처음 기울기는 0°(확정 2026-12-13 — 돌리기는 손잡이 · 설정에서)
        return stickerBus.localAdd(themeId, { sticker_id: s.id, img: s.img, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), w, rot: 0, flip: false });
      },
      live: (id, p) => stickerBus.localPatch(id, p),
      commit: () => {},
      patch: (id, p) => stickerBus.localPatch(id, p),
      order: async (id, to) => stickerBus.localOrder(id, to),
      remove: async (id, text = STICKER_W.removedLocal) => {
        stickerBus.localRemove(id);
        toast.show(text);
      },
    }),
    [themeId, toast],
  );
}

/** 저장 길(꾸미는 사람 · 서랍을 연 동안) */
export function usePlacedOps(themeId: string | null): StickerOps {
  const refresh = useRefreshDoors();
  const toast = useToast();

  const failed = useCallback(
    (id: string | null, reason?: string) => {
      if (id) stickerBus.clearOver(id);
      toast.show(reason === "placed_full" ? STICKER_W.full(STICKER_PLACE.max) : STICKER_W.saveFailed);
    },
    [toast],
  );

  const add = useCallback(
    async (s: { id: string }, x: number, y: number, w: number): Promise<string | null> => {
      if (!themeId) return null;
      // 처음 기울기는 0°(확정 2026-12-13)
      const r = await placed_sticker_add(themeId, { sticker_id: s.id, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), w, rot: 0 }).catch(() => null);
      if (!r || !r.ok) {
        failed(null, r && !r.ok && r.error === "blocked" ? r.reason : undefined);
        return null;
      }
      await refresh();
      return r.data.id;
    },
    [themeId, refresh, failed],
  );

  const patch = useCallback(
    (id: string, p: PlacedPatch, wait = 0) => {
      stickerBus.patch(id, p);
      const prev = timers.get(id);
      if (prev) clearTimeout(prev);
      const run = async () => {
        timers.delete(id);
        const all = stickerBus.get().over.get(id);
        if (!all) return;
        const clean: PlacedPatch = {};
        if (all.x !== undefined) clean.x = Math.max(0, Math.round(all.x));
        if (all.y !== undefined) clean.y = Math.max(0, Math.round(all.y));
        if (all.w !== undefined) clean.w = Math.round(Math.min(STICKER_PLACE.w.max, Math.max(STICKER_PLACE.w.min, all.w)));
        if (all.rot !== undefined) clean.rot = Math.round(Math.min(STICKER_PLACE.rot.max, Math.max(STICKER_PLACE.rot.min, normRot(all.rot))));
        if (all.flip !== undefined) clean.flip = all.flip;
        const r = await placed_sticker_update(id, clean).catch(() => null);
        if (!r || !r.ok) return failed(id);
        await refresh();
        // 그사이 또 고치지 않았으면 끄는 중의 값을 내려놓아요(새 목록이 같은 값)
        if (!timers.has(id)) stickerBus.clearOver(id);
      };
      if (wait <= 0) void run();
      else timers.set(id, setTimeout(() => void run(), wait));
    },
    [refresh, failed],
  );

  const order = useCallback(
    async (id: string, to: "front" | "back") => {
      const r = await placed_sticker_order(id, to).catch(() => null);
      if (!r || !r.ok) return failed(null);
      await refresh();
    },
    [refresh, failed],
  );

  const remove = useCallback(
    async (id: string, text = STICKER_W.removed) => {
      stickerBus.select(null);
      const r = await placed_sticker_remove(id).catch(() => null);
      if (!r || !r.ok) return failed(id);
      await refresh();
      stickerBus.clearOver(id);
      toast.show(text);
    },
    [refresh, failed, toast],
  );

  const live = useCallback((id: string, p: PlacedPatch) => stickerBus.patch(id, p), []);
  const commit = useCallback((id: string) => patch(id, {}, 0), [patch]);

  return useMemo(() => ({ add, live, commit, patch, order, remove }), [add, live, commit, patch, order, remove]);
}

/** 돌린 각을 -180 ~ 180으로 */
export function normRot(r: number): number {
  let v = r % 360;
  if (v > 180) v -= 360;
  if (v < -180) v += 360;
  return v;
}
