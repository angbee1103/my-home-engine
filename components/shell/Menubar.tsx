"use client";

/**
 * PC 메뉴줄(시안 1-1 · 1-3) — 로고 · 게시판 ▾ · 위젯 ▾ · 테마 ▾ … ♪ 소리 · 알림 · 시계 · 계정(사람 모양).
 * 모바일에서는 안 보이고(CSS) MobileTop · BottomTabs가 같은 일을 해요.
 *
 * 고침(2026-12-12 · 25-B10 기록 8장): 로고를 누르면 홈 바탕화면으로(모바일 머리줄의 로고와 같게). 로그인 · 내 정보 · 제어판 · 로그아웃은
 * 맨 오른쪽 사람 모양 버튼의 메뉴로 옮겼어요(칸은 전과 같은 EntryItems — 한 사람에게 맞는 것만).
 */

import Link from "@/components/common/Link";
import { HomeLogo } from "./HomeLogo";
import { BellButton } from "@/features/notify/BellButton";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { ROUTES } from "@/lib/routes";
import { SHELL, SOUND, soundLabel } from "@/lib/text/shell";
import { useDevicePref } from "@/lib/shell/device";
import { useBgm } from "./bgm/BgmProvider";
import { Dropdown, MenuNote } from "./Dropdown";
import { EntryItems, SoundItems, ThemeItems, WidgetItems } from "./MenuParts";
import { useTheme } from "./ThemeProvider";
import { useAccountEntries, useBoards, useCanNotify } from "./useShell";
import styles from "./shell.module.css";

type MenuKey = "account" | "boards" | "widgets" | "theme" | "sound" | null;

export function Menubar() {
  const [open, setOpen] = useState<MenuKey>(null);
  const t = useTheme();
  const boards = useBoards();
  const account = useAccountEntries();
  const notify = useCanNotify();
  const close = () => setOpen(null);
  const toggle = (k: Exclude<MenuKey, null>) => (v: boolean) => setOpen(v ? k : null);
  const homeName = t.home?.name ?? "";

  return (
    <header className={styles.menubar} data-testid="menubar">
      <Link
        href={ROUTES.home}
        className={`${styles.mb} ${styles.logo}`}
        // 홈 이름을 받기 전(처음 잠깐)에도 이름이 있게 — 화면 읽기 도구 · 화면 시험(이름 없는 단추)에서 비지 않게
        aria-label={homeName ? undefined : SHELL.homeTab}
        data-testid="menubar-home"
        onClick={close}
      >
        <HomeLogo home={t.home} fallback={SHELL.homeTab} />
      </Link>

      <Dropdown open={open === "boards"} onOpenChange={toggle("boards")} menuLabel={SHELL.boards} button={<>{SHELL.boards}<Icon name="chevronDown" size={14} /></>}>
        {boards.menu.length ? <EntryItems entries={boards.menu} onDone={close} /> : <MenuNote>{SHELL.menuBoardsEmpty}</MenuNote>}
      </Dropdown>

      <Dropdown open={open === "widgets"} onOpenChange={toggle("widgets")} menuLabel={SHELL.widgets} button={<>{SHELL.widgets}<Icon name="chevronDown" size={14} /></>}>
        <WidgetItems onDone={close} />
      </Dropdown>

      <Dropdown open={open === "theme"} onOpenChange={toggle("theme")} menuLabel={SHELL.theme} button={<>{SHELL.theme}<Icon name="chevronDown" size={14} /></>}>
        <ThemeItems onDone={close} />
      </Dropdown>

      <div className={styles.menubarRight}>
        <SoundButton open={open === "sound"} onOpenChange={toggle("sound")} align="right" />
        {notify && <NoticeButton className={styles.mb} />}
        <Clock />
        <Dropdown
          open={open === "account"}
          onOpenChange={toggle("account")}
          align="right"
          testId="account-menu"
          buttonClassName={`${styles.mb} ${styles.acctBtn}`}
          buttonLabel={SHELL.accountMenu}
          menuLabel={SHELL.accountMenu}
          button={<Icon name="user" size={16} />}
        >
          <EntryItems entries={account} onDone={close} />
        </Dropdown>
      </div>
    </header>
  );
}

/** ♪ 소리 메뉴 버튼(PC · 모바일 같이) */
export function SoundButton({ open, onOpenChange, align, short, className = `${styles.mb} ${styles.soundBtn}` }: { open: boolean; onOpenChange: (v: boolean) => void; align: "left" | "right"; short?: boolean; className?: string }) {
  const bgm = useBgm();
  const bgmOff = useDevicePref("bgmOff");
  const sfxOff = useDevicePref("sfxOff");
  const label = soundLabel({ status: bgmOff ? "paused" : bgm.status, title: bgm.title, muted: bgmOff || sfxOff, source: bgm.source, short });
  return (
    <Dropdown
      open={open}
      onOpenChange={onOpenChange}
      align={align}
      testId="sound-menu"
      buttonClassName={className}
      buttonLabel={`${SOUND.menu} · ${label}`}
      menuLabel={SOUND.menu}
      button={
        <>
          <Icon name="music" size={15} />
          <span className={styles.soundText}>{label}</span>
        </>
      }
    >
      <SoundItems />
    </Dropdown>
  );
}

/** 알림 — 로그인한 사람만(F22 — 알림 창 · 알림 설정은 features/notify · 창은 틀에 하나) */
export function NoticeButton({ className, iconOnly }: { className?: string; iconOnly?: boolean }) {
  return <BellButton className={className} iconOnly={iconOnly} />;
}

/** 메뉴줄 시계(시안 1-1 · 이 기기의 시각) — 서버에서 그릴 때는 비워 둬요 */
function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 20_000);
    return () => window.clearInterval(id);
  }, []);
  if (!now) return <span className={styles.clock} />;
  const h = now.getHours();
  const m = String(now.getMinutes()).padStart(2, "0");
  return (
    <span className={styles.clock} aria-hidden="true">
      {h < 12 ? "오전" : "오후"} {h % 12 || 12}:{m}
    </span>
  );
}
