"use client";

/** 제어판 › 휴지통 · 백업 구역 — 탭 셋(휴지통 · 백업 · 버전 · 공지)을 고른 탭대로 그려요(F21 ② · 시안 12-7) */

import type { TrashTabKey } from "@/features/admin/sections";
import { BackupTab } from "./BackupTab";
import { TrashTab } from "./TrashTab";
import { VersionTab } from "./VersionTab";

export function TrashSection({ tab }: { tab: TrashTabKey }) {
  if (tab === "backup") return <BackupTab />;
  if (tab === "ver") return <VersionTab />;
  return <TrashTab />;
}
