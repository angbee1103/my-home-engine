"use client";

/**
 * 위젯 안 설정(cfg)을 고치는 손잡이(F17) — 설정 › 내용 탭 · 위젯 안에서 바로 고치는 글자가 같이 써요.
 *
 * - 고치면 화면은 바로 바뀌고(초안), 0.4초 동안 더 안 고치면 한 번에 저장해요(문 widget_cfg — 주인 쪽만).
 *   막대를 끄는 동안처럼 잇달아 바뀌어도 문을 덜 불러요(F16 색 패널의 0.3초와 같은 생각).
 * - 화면을 떠나거나(설정 창을 닫음) 위젯이 바뀌면 기다리지 않고 바로 저장해요.
 * - 저장하지 못하면 알림을 띄우고 저장된 값으로 돌아가요.
 * - 저장한 뒤 초안은 **새로 받은 설정이 화면에 들어온 뒤에** 내려놓아요(F18 ② — 그 전에 내려놓으면
 *   한순간 옛 설정이 보여서, 방금 더한 줄이 사라졌다 나타나고 그 사이 누른 칸이 엉뚱한 줄이 될 수 있었어요).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { widget_cfg } from "@/lib/data";
import type { WidgetItem } from "@/lib/data/types";
import { W_COMMON } from "@/lib/text/widgetContent";
import { useDrawer } from "../drawer/DrawerProvider";
import { SAVE_WAIT } from "@/lib/config/limits";

const WAIT_MS = SAVE_WAIT.ms;

export type CfgApi<T> = {
  cfg: T;
  /** 고치기 — now면 기다리지 않고 저장 */
  set(next: T | ((c: T) => T), now?: boolean): void;
  /** 저장하지 않고 화면에서만(지우기의 "숨김" — 알림이 사라지면 commit) */
  preview(next: T | null): void;
  commit(next: T): Promise<boolean>;
};

export function useCfg<T extends object>(w: WidgetItem, read: (raw: unknown) => T): CfgApi<T> {
  const drawer = useDrawer();
  const toast = useToast();
  const server = useMemo(() => read(w.cfg), [read, w.cfg]);
  const [draft, setDraft] = useState<T | null>(null);
  const cfg = draft ?? server;
  const pending = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gen = useRef(0);
  const refresh = drawer.refresh;
  // 지금 화면에 들어와 있는 저장된 설정(저장 뒤 새것이 들어왔는지 보려고)
  const serverRef = useRef(server);
  // 저장은 끝났는데 새 설정이 아직 화면에 안 들어왔으면 true — 들어오면 초안을 내려놓아요
  const settle = useRef(false);
  useEffect(() => {
    serverRef.current = server;
    if (settle.current && pending.current === null) {
      settle.current = false;
      setDraft(null);
    }
  }, [server]);

  const save = useCallback(
    async (c: T): Promise<boolean> => {
      const my = ++gen.current;
      const before = serverRef.current;
      settle.current = false;
      const r = await widget_cfg(w.id, c).catch(() => null);
      if (!r || !r.ok) {
        toast.show(r && !r.ok && r.fields?.includes("image") ? W_COMMON.imageBad : W_COMMON.saveFailed);
        if (my === gen.current) setDraft(null);
        return false;
      }
      await refresh();
      // 그사이 또 고쳤으면 그 초안을 그대로 둬요
      if (my === gen.current && pending.current === null) {
        if (serverRef.current !== before) setDraft(null);
        else settle.current = true;
      }
      return true;
    },
    [w.id, toast, refresh],
  );

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const c = pending.current;
    pending.current = null;
    if (c) void save(c);
  }, [save]);

  // 떠날 때 · 다른 위젯으로 바뀔 때 바로 저장
  useEffect(() => () => flush(), [flush]);

  const curRef = useRef(cfg);
  useEffect(() => {
    curRef.current = cfg;
  }, [cfg]);

  const set = useCallback(
    (next: T | ((c: T) => T), now = false) => {
      const base = pending.current ?? curRef.current;
      const v = typeof next === "function" ? (next as (c: T) => T)(base) : next;
      pending.current = v;
      curRef.current = v;
      setDraft(v);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, now ? 0 : WAIT_MS);
    },
    [flush],
  );

  const preview = useCallback((next: T | null) => {
    settle.current = false;
    setDraft(next);
  }, []);
  const commit = useCallback(
    async (next: T) => {
      pending.current = null;
      return save(next);
    },
    [save],
  );

  return { cfg, set, preview, commit };
}
