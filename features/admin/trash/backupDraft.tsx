"use client";

/**
 * 제어판 › 휴지통 · 백업 › [백업] 탭의 "고치는 중" 값(F21 ② · 시안 12-7 showSave — 백업 탭에서만 [저장] 줄).
 *
 * - "한 달마다 백업 알려 주기" 스위치 하나 — [저장]을 눌러야 걸려요(홈 · 테마 · 게시판 · 멤버와 같은 [저장] 줄 · 같은 "나갈 때 묻기" — useAllDrafts).
 * - 백업 파일 만들기 · 가져오기 · 되돌리기는 확인 창 뒤 바로(문을 바로 불러요).
 * 누가: "백업 · 휴지통 비우기"(backup.create) — 문이 한 번 더 봐요.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { backup_remind_set, backup_status } from "@/lib/data";
import type { BackupStatus } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";

type Api = {
  canBackup: boolean;
  status: BackupStatus | null;
  remind: boolean | null;
  setRemind(on: boolean): void;
  changed: number;
  save(): Promise<boolean>;
  revert(): void;
};

const Ctx = createContext<Api | null>(null);

export function useBackupDraft(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBackupDraft는 BackupDraftProvider 안에서만 써요");
  return v;
}

export function BackupDraftProvider({ children }: { children: ReactNode }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const canBackup = isOk(ask("backup.create"));
  const q = useDoor<BackupStatus>("backup_status", [], backup_status, canBackup);
  const status = q.data?.ok ? q.data.data : null;
  const [edit, setEdit] = useState<boolean | null>(null);
  const remind = edit ?? status?.remind ?? null;
  const changed = edit !== null && status !== null && edit !== status.remind ? 1 : 0;

  const setRemind = useCallback((on: boolean) => setEdit(on), []);
  const revert = useCallback(() => setEdit(null), []);
  const save = useCallback(async (): Promise<boolean> => {
    if (!changed || edit === null) return true;
    const r = await backup_remind_set(edit);
    if (!r.ok) return false;
    setEdit(null);
    await refresh();
    return true;
  }, [changed, edit, refresh]);

  const api = useMemo<Api>(() => ({ canBackup, status, remind, setRemind, changed, save, revert }), [canBackup, status, remind, setRemind, changed, save, revert]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
