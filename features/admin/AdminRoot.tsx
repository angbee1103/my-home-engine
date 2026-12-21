"use client";

/** 제어판의 뿌리 — 고치는 중 값(홈 · 테마 draft + 게시판 boardDraft + 멤버 memberDraft + 백업 알림 backupDraft) + 저장 안 하고 나갈 때 묻기(LeaveGuard) · F20 · F21 */

import type { ReactNode } from "react";
import { BoardDraftProvider } from "./boards/boardDraft";
import { AdminDraftProvider } from "./draft";
import { MemberDraftProvider } from "./members/memberDraft";
import { BackupDraftProvider } from "./trash/backupDraft";
import { LeaveGuard } from "./LeaveGuard";

export function AdminRoot({ children }: { children: ReactNode }) {
  return (
    <AdminDraftProvider>
      <BoardDraftProvider>
        <MemberDraftProvider>
          <BackupDraftProvider>
            <LeaveGuard>{children}</LeaveGuard>
          </BackupDraftProvider>
        </MemberDraftProvider>
      </BoardDraftProvider>
    </AdminDraftProvider>
  );
}
