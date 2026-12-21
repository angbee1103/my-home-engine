"use client";

/**
 * 제어판 주소의 자리 — F20 ①: 틀(구역 · 탭 · 저장 줄) + 홈 · 테마 구역 · F20 ②: 게시판 구역 · F21 ①: 멤버 구역 · 내 정보 · F21 ②: 휴지통 · 백업 · 버전 · 공지.
 *
 * - 손님 · 승인 대기는 못 들어가는 화면(D4 3-7 · F2의 AdminGate).
 * - `/admin` = 볼 수 있는 첫 구역으로(주인 · 맡은 공동 작성자 = 홈 · 테마 · 멤버 = 내 정보).
 * - `/admin/cursor` · `/admin/fx` = 커서 이펙트 · 화면 효과(F19 ② — 바탕 · 효과 탭의 [바꾸러 가기]가 가리키는 화면 · 틀 밖).
 * - 안 맡은 구역 주소로 오면 볼 수 있는 첫 구역으로 보내요(게시판 구역은 F14부터 까닭 한 줄을 보여 줘요 — 그대로).
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isOk, type Action } from "@/lib/auth/can";
import type { Answer } from "@/lib/auth/types";
import { useEffect } from "react";
import { AdminGate } from "@/components/common/Gate";
import { AdminFrame } from "@/features/admin/AdminFrame";
import { BoardsSection } from "@/features/admin/boards/BoardsSection";
import { useBoardDraft } from "@/features/admin/boards/boardDraft";
import { EffectsPage } from "@/features/admin/effects/EffectsPage";
import { HomeSection } from "@/features/admin/home/HomeSection";
import { homeTabsFor, isHomeTab, isMemberTab, isSection, isTrashTab, memberTabsFor, sectionsFor, trashTabsFor } from "@/features/admin/sections";
import { TrashSection } from "@/features/admin/trash/TrashSection";
import { ADMIN_TRASH } from "@/lib/text/adminTrash";
import { MembersSection } from "@/features/admin/members/MembersSection";
import { usePendingCount } from "@/features/admin/members/PendingTab";
import { MeSection } from "@/features/admin/me/MeSection";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { useAdminDraft } from "@/features/admin/draft";
import { ROUTES } from "@/lib/routes";
import { useCan, useViewer } from "@/lib/data/useDoor";
import { useDocTitle } from "@/lib/shell/title";
import { gateForAdmin } from "@/lib/text/gate";
import { ADMIN } from "@/lib/text/admin";
import { ADMIN_BOARDS } from "@/lib/text/adminBoards";
import { SHELL } from "@/lib/text/shell";
import styles from "@/features/admin/admin.module.css";

export function AdminPlace({ section }: { section: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data } = useViewer();
  const ask = useCan();
  const d = useAdminDraft();
  const bd = useBoardDraft();
  const role = data?.ok ? data.data.role : null;
  const sections = role ? sectionsFor(ask) : [];
  const effects = section === "cursor" || section === "fx";
  // 게시판 구역만 "까닭 한 줄"을 보여 줘요 — 다른 구역을 맡은 공동 작성자에게만(멤버 · 세계 전용 멤버는 내 정보로 — F23 다-08)
  const ok = isSection(section) && (sections.includes(section) || (section === "boards" && isOk(ask("admin.misc"))));
  const first = sections[0] ?? null;
  useDocTitle(section === "me" || first === "me" ? SHELL.myInfo : SHELL.controlPanel);

  // 볼 수 있는 첫 구역으로(주소만 바꿔요)
  useEffect(() => {
    if (!role || gateForAdmin(role) || effects || ok || !first) return;
    router.replace(ROUTES.admin(first));
  }, [role, effects, ok, first, router]);

  if (!data) return null;
  if (role && gateForAdmin(role)) {
    return (
      <main>
        <AdminGate next={pathname ?? "/admin"} />
      </main>
    );
  }
  if (effects) return <EffectsPage kind={section} />;
  if (!ok || !isSection(section)) return null;

  if (section === "home") return <HomeRoute sections={sections} ask={ask} saveBar={d.canHome || d.canTheme} />;
  if (section === "boards") {
    return (
      <AdminFrame section="boards" sections={sections} desc={ADMIN.secDesc.boards} saveBar={bd.canManage}>
        {bd.canManage ? (
          <BoardsSection />
        ) : (
          <p className={styles.soon} role="status">
            {ADMIN_BOARDS.blocked}
          </p>
        )}
      </AdminFrame>
    );
  }
  if (section === "members") return <MembersRoute sections={sections} ask={ask} />;
  if (section === "me") {
    return (
      <AdminFrame section="me" sections={sections} desc={ADMIN.secDesc.me}>
        <MeSection />
      </AdminFrame>
    );
  }
  return <TrashRoute sections={sections} ask={ask} />;
}

/** 휴지통 · 백업 구역 — 탭(휴지통 · 백업 · 버전 · 공지)은 주소(?tab=)에 · [저장] 줄은 백업 탭에서만(시안 12-7 showSave) */
function TrashRoute({ sections, ask }: { sections: ReturnType<typeof sectionsFor>; ask: (action: Action, ...target: unknown[]) => Answer }) {
  const search = useSearchParams();
  const { data } = useViewer();
  const tabs = trashTabsFor(ask);
  const raw = search.get("tab");
  const tab = isTrashTab(raw) && tabs.includes(raw) ? raw : (tabs[0] ?? "trash");
  const me = data?.ok ? data.data : null;
  const desc = me?.role === "co" ? ADMIN_TRASH.descCo(!!me.delegate.trash, !!me.delegate.backup) : ADMIN.secDesc.trash;
  return (
    <AdminFrame section="trash" sections={sections} tabs={tabs} tab={tab} tabLabels={ADMIN_TRASH.tabs} tabListLabel={ADMIN_TRASH.tabList} desc={desc} saveBar={tab === "backup"}>
      <TrashSection tab={tab} />
    </AdminFrame>
  );
}

/**
 * 홈 · 테마 구역 — 탭은 주소(?tab=)에 담아요(뒤로 가기 · 새로 고침에도 그 탭).
 * 주소의 물음표 뒤를 읽는 일은 이 구역에서만 해요(구역 주소는 늘 서버가 그려서 미리 그려 두는 /admin과 섞이지 않게).
 */
function HomeRoute({ sections, ask, saveBar }: { sections: ReturnType<typeof sectionsFor>; ask: (action: Action, ...target: unknown[]) => Answer; saveBar: boolean }) {
  const search = useSearchParams();
  const tabs = homeTabsFor(ask);
  const raw = search.get("tab");
  const tab = isHomeTab(raw) && tabs.includes(raw) ? raw : (tabs[0] ?? "info");
  const desc = tabs.includes("info") && tabs.length > 1 ? ADMIN.secDesc.home : tabs.includes("info") ? ADMIN.secDesc.homeInfoOnly : ADMIN.secDesc.homeThemeOnly;
  return (
    <AdminFrame section="home" sections={sections} tabs={tabs} tab={tab} desc={desc} saveBar={saveBar}>
      <HomeSection tab={tab} />
    </AdminFrame>
  );
}

/** 멤버 구역 — 탭(멤버 · 가입 승인 · 가입 방식 · 맡기기)은 주소(?tab=)에 · [저장] 줄은 가입 방식 · 맡기기 탭에서만(시안 12-5 showSave) */
function MembersRoute({ sections, ask }: { sections: ReturnType<typeof sectionsFor>; ask: (action: Action, ...target: unknown[]) => Answer }) {
  const search = useSearchParams();
  const tabs = memberTabsFor(ask);
  const raw = search.get("tab");
  const tab = isMemberTab(raw) && tabs.includes(raw) ? raw : (tabs[0] ?? "list");
  const pending = usePendingCount(tabs.includes("pending"));
  return (
    <AdminFrame
      section="members"
      sections={sections}
      tabs={tabs}
      tab={tab}
      tabLabels={ADMIN_MEMBERS.tabs}
      tabCounts={{ pending }}
      tabListLabel={ADMIN_MEMBERS.tabList}
      desc={ADMIN.secDesc.members}
      saveBar={tab === "join" || tab === "delegate"}
    >
      <MembersSection tab={tab} />
    </AdminFrame>
  );
}
