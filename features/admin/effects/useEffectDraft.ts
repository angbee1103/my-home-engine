"use client";

/**
 * 효과 설정 화면의 고치는 값(F19 ②) — 고르면 화면(미리보기 판 · 홈)에 바로, 0.4초 기다렸다 문 theme_update에 한 번 저장(위젯 설정과 같은 박자).
 *
 * - 고칠 테마는 처음에 지금 보는 테마(제어판에서 왔으면 거기서 고치던 테마 — ?theme=). 위 "테마" 줄에서 바꾸면 남은 저장을 먼저 보내요.
 * - 문이 거절하면(값 검사 · 권한) 알림 + 저장된 값으로 되돌려요. 서버에 못 닿으면 F6 useSaveGuard 알림.
 * - 화면을 떠날 때 남은 것을 보내요.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { theme_update } from "@/lib/data";
import type { ThemeRow } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { readCursor, readScreenFx, type CursorCfg, type ScreenFxCfg } from "@/lib/effects/config";
import { EFFECTS } from "@/lib/text/effects";
import { SAVE_WAIT } from "@/lib/config/limits";

const WAIT_MS = SAVE_WAIT.ms;

type Kind = "fx" | "cursor";
type CfgOf<K extends Kind> = K extends "fx" ? ScreenFxCfg : CursorCfg;

export function useEffectDraft<K extends Kind>(kind: K) {
  const t = useTheme();
  const guard = useSaveGuard();
  const toast = useToast();
  const refresh = useRefreshDoors();
  // 제어판 › 바탕 · 효과의 [바꾸러 가기]가 고치는 테마를 주소(?theme=)로 넘겨요(F20)
  const [tid, setTid] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("theme")));
  const theme: ThemeRow | null = t.themes.find((x) => x.id === tid) ?? t.current ?? t.themes[0] ?? null;
  const saved = useMemo(() => (theme ? ((kind === "fx" ? readScreenFx(theme.fx) : readCursor(theme.cursor)) as CfgOf<K>) : null), [theme, kind]);
  const [draft, setDraft] = useState<{ tid: string; cfg: CfgOf<K> } | null>(null);
  const value = draft && theme && draft.tid === theme.id ? draft.cfg : saved;
  const pending = useRef<{ tid: string; patch: Partial<CfgOf<K>> } | null>(null);
  const timer = useRef<number | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    const res = await guard(() => theme_update(p.tid, { [kind]: p.patch }));
    if (res && !res.ok) {
      toast.show(EFFECTS.saveFail);
      setDraft(null);
    }
    await refresh();
  }, [guard, kind, refresh, toast]);

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);
  useEffect(() => () => void flushRef.current(), []);

  const set = useCallback(
    (patch: Partial<CfgOf<K>>) => {
      if (!theme || !value) return;
      setDraft({ tid: theme.id, cfg: { ...value, ...patch } });
      const prev = pending.current && pending.current.tid === theme.id ? pending.current.patch : {};
      if (pending.current && pending.current.tid !== theme.id) void flush();
      pending.current = { tid: theme.id, patch: { ...prev, ...patch } };
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flushRef.current(), WAIT_MS);
    },
    [theme, value, flush],
  );

  const pickTheme = useCallback(
    (id: string) => {
      void flush();
      setDraft(null);
      setTid(id);
    },
    [flush],
  );

  return { theme, themes: t.themes, value, set, pickTheme, colors: theme?.colors ?? null, canManage: t.canManage };
}
