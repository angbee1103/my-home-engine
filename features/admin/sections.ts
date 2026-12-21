/**
 * 제어판의 구역 · 탭과 "누가 보나"(F20 · 시안 12-1 can() · D2 4-5 · D4 8장 "안 맡은 구역 · 탭은 아예 안 보임").
 *
 * - 보이는지는 권한 함수 can() 하나로만 물어요(화면에서 역할을 견주지 않아요 — 23 문서 2장 3번).
 * - 멤버 · 세계 전용 멤버는 [내 정보]만 · 손님 · 승인 대기는 제어판 자체가 막혀요(AdminGate).
 * - 세계형 탭(V2 W1-①)은 진짜 서버로 도는 빌드에서 home.world_config가 되는 사람에게만.
 */

import { isOk, type Action } from "@/lib/auth/can";
import type { Answer } from "@/lib/auth/types";
import { WORLD_UI } from "@/lib/world/built";

export const SECTIONS = ["home", "boards", "members", "trash", "me"] as const;
export type Section = (typeof SECTIONS)[number];
export const HOME_TABS = ["info", "themes", "look", "wall"] as const;
export type HomeTab = (typeof HOME_TABS)[number];

type Ask = (action: Action, ...target: unknown[]) => Answer;

/** 홈 · 테마 구역의 탭(홈 정보 = home.info · 나머지 셋 = theme.manage) */
export function homeTabsFor(ask: Ask): HomeTab[] {
  const info = isOk(ask("home.info"));
  const theme = isOk(ask("theme.manage"));
  return HOME_TABS.filter((t) => (t === "info" ? info : theme));
}

/** 이 사람이 열 수 있는 구역(차례는 시안 그대로) */
export function sectionsFor(ask: Ask): Section[] {
  const out: Section[] = [];
  if (homeTabsFor(ask).length) out.push("home");
  if (isOk(ask("board.manage"))) out.push("boards");
  if (memberTabsFor(ask).length) out.push("members");
  if (isOk(ask("admin.misc"))) out.push("trash");
  if (isOk(ask("account.self"))) out.push("me");
  return out;
}

export const MEMBER_TABS = ["list", "pending", "join", "delegate", "world"] as const;
export type MemberTabKey = (typeof MEMBER_TABS)[number];

/** 멤버 구역의 탭(F21 ① · D2 4-5): 멤버 = member.list · 가입 승인 = join.approve · 가입 방식 = join.config · 맡기기 = 주인만 · 세계형 = home.world_config */
export function memberTabsFor(ask: Ask): MemberTabKey[] {
  const on: Record<MemberTabKey, boolean> = {
    list: isOk(ask("member.list")),
    pending: isOk(ask("join.approve", {})),
    join: isOk(ask("join.config")),
    delegate: isOk(ask("delegate.manage")),
    world: WORLD_UI && isOk(ask("home.world_config")),
  };
  return MEMBER_TABS.filter((t) => on[t]);
}

export const TRASH_TABS = ["trash", "backup", "ver"] as const;
export type TrashTabKey = (typeof TRASH_TABS)[number];

/** 휴지통 · 백업 구역의 탭(F21 ② · 시안 12-7 can().trash · D2 4-5 · 4-6): 휴지통 · 버전 · 공지 = 주인 · 공동 작성자 · 백업 = backup.create */
export function trashTabsFor(ask: Ask): TrashTabKey[] {
  const misc = isOk(ask("admin.misc"));
  const on: Record<TrashTabKey, boolean> = { trash: misc, backup: isOk(ask("backup.create")), ver: misc };
  return TRASH_TABS.filter((t) => on[t]);
}

export const isTrashTab = (s: string | null): s is TrashTabKey => !!s && (TRASH_TABS as readonly string[]).includes(s);
export const isMemberTab = (s: string | null): s is MemberTabKey => !!s && (MEMBER_TABS as readonly string[]).includes(s);
export const isSection = (s: string | null): s is Section => !!s && (SECTIONS as readonly string[]).includes(s);
export const isHomeTab = (s: string | null): s is HomeTab => !!s && (HOME_TABS as readonly string[]).includes(s);
