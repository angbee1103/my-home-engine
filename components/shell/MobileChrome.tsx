"use client";

/**
 * 모바일 머리줄 · 아래 탭(시안 1-2) — PC에서는 안 보이고(CSS) 메뉴줄이 같은 일을 해요.
 * 아래 탭 넷: 홈 · 게시판 · 위젯 · 메뉴(D4 5-1). 탭마다 주소가 있어서 뒤로 가기 · 새로 고치기에도 그 탭이 남아요.
 */

import { HomeLogo } from "./HomeLogo";
import Link from "@/components/common/Link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { IconName } from "@/components/icons/paths";
import { useQueryParam } from "@/components/common/list/useListQuery";
import { ROUTES, toHomeTab, type HomeTab } from "@/lib/routes";
import { SHELL } from "@/lib/text/shell";
import { NoticeButton, SoundButton } from "./Menubar";
import { useTheme } from "./ThemeProvider";
import { useCanNotify } from "./useShell";
import styles from "./shell.module.css";

export function MobileTop() {
  const t = useTheme();
  const notify = useCanNotify();
  const [sound, setSound] = useState(false);
  return (
    <header className={styles.mTop} data-testid="mobile-top">
      <Link href={ROUTES.home} className={styles.mName} aria-label={t.home?.name ? undefined : SHELL.homeTab}>
        <HomeLogo home={t.home} fallback={SHELL.homeTab} />
      </Link>
      <div className={styles.mRight}>
        <SoundButton open={sound} onOpenChange={setSound} align="right" short className={styles.ib} />
        {notify && <NoticeButton className={styles.ib} iconOnly />}
      </div>
    </header>
  );
}

const TABS: { key: HomeTab; label: string; icon: IconName }[] = [
  { key: "home", label: SHELL.homeTab, icon: "home" },
  { key: "boards", label: SHELL.boards, icon: "folder" },
  { key: "widgets", label: SHELL.widgets, icon: "widgets" },
  { key: "menu", label: SHELL.menuTab, icon: "menu" },
];

export function BottomTabs() {
  const pathname = usePathname();
  const tab = toHomeTab(useQueryParam("tab"));
  const onHome = pathname === "/";
  return (
    <nav className={styles.tabs} aria-label={SHELL.bottomNav} data-testid="bottom-tabs" data-bottom-tabs="">
      {TABS.map((x) => (
        <Link key={x.key} href={ROUTES.homeTab(x.key)} className={styles.tab} aria-current={onHome && tab === x.key ? "page" : undefined}>
          <Icon name={x.icon} size={20} />
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
