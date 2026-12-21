"use client";

/**
 * 제어판 전체의 "고치는 중" 값 — 홈 · 테마(draft.tsx) · 게시판(boards/boardDraft.tsx) · 멤버(members/memberDraft.tsx — F21 ①) · 백업 알림(trash/backupDraft.tsx — F21 ②)을
 * 한 [저장] 줄 · 한 "나갈 때 묻기"로 묶어요(F20 ②).
 * 구역을 옮겨도 고친 값은 남고, [저장]은 두 구역을 같이 저장해요(D4 8장 — 시안 12-1 ~ 12-4는 한 화면 · 한 저장 줄).
 */

import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { ROUTES } from "@/lib/routes";
import { useBoardDraft } from "./boards/boardDraft";
import { useAdminDraft } from "./draft";
import { useMemberDraft } from "./members/memberDraft";
import { useBackupDraft } from "./trash/backupDraft";

export type AnyFix = { label: string; onGo(): void };

export function useAllDrafts() {
  const home = useAdminDraft();
  const boards = useBoardDraft();
  const members = useMemberDraft();
  const backup = useBackupDraft();
  const router = useRouter();
  const changed = home.changed + boards.changed + members.changed + backup.changed;

  const fixes = useMemo<AnyFix[]>(
    () => [
      ...home.fixes.map((f) => ({
        label: f.label,
        onGo: () => {
          if (f.themeId) home.setEdId(f.themeId);
          router.replace(`${ROUTES.admin("home")}?tab=${f.tab}`, { scroll: false });
        },
      })),
      ...boards.fixes.map((f) => ({
        label: f.label,
        onGo: () => router.replace(`${ROUTES.admin("boards")}?board=${encodeURIComponent(f.boardId)}&tab=${f.tab}`, { scroll: false }),
      })),
      ...members.fixes.map((f) => ({
        label: f.label,
        onGo: () => router.replace(`${ROUTES.admin("members")}?tab=${f.tab}`, { scroll: false }),
      })),
    ],
    [home, boards.fixes, members.fixes, router],
  );

  const save = useCallback(async () => {
    if (fixes.length) return false;
    const a = home.changed ? await home.save() : true;
    if (!a) return false;
    const b = boards.changed ? await boards.save() : true;
    if (!b) return false;
    const c = members.changed ? await members.save() : true;
    if (!c) return false;
    return backup.changed ? backup.save() : true;
  }, [fixes.length, home, boards, members, backup]);

  const revert = useCallback(() => {
    home.revert();
    boards.revert();
    members.revert();
    backup.revert();
  }, [home, boards, members, backup]);

  return { changed, fixes, save, revert };
}
