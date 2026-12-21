"use client";

/**
 * 제어판 › 멤버 구역(F21 ① · 시안 12-5 · 12-6) — 탭 넷: 멤버 · 가입 승인 · 가입 방식 · 맡기기 + 세계형(V2 W1-① — 탭 속은 features/world).
 * 탭은 주소(?tab=)에 담아요(뒤로 가기 · 새로 고침에도 그 탭). 보이는 탭은 권한 함수로만(sections.ts memberTabsFor).
 */

import dynamic from "next/dynamic";
import type { MemberTabKey } from "@/features/admin/sections";
import { DelegateTab } from "./DelegateTab";
import { JoinTab } from "./JoinTab";
import { MemberList } from "./MemberList";
import { PendingTab } from "./PendingTab";

const WorldTab = dynamic(() => import("@/features/world/admin/WorldTab").then((m) => m.WorldTab));

export function MembersSection({ tab }: { tab: MemberTabKey }) {
  if (tab === "pending") return <PendingTab />;
  if (tab === "join") return <JoinTab />;
  if (tab === "delegate") return <DelegateTab />;
  if (tab === "world") return <WorldTab />;
  return <MemberList />;
}
