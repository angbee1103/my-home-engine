"use client";

/**
 * 메뉴줄의 메뉴(드롭다운) — 로고 ▾ · 게시판 ▾ · 위젯 ▾ · 테마 ▾ · ♪ 소리가 같이 써요(시안 1-1 · 1-2).
 *
 * - 메뉴는 닫힌 채로 시작해요(17 문서 7-4). 한 번에 하나만 열려요(여는 쪽이 open을 정함).
 * - 바깥을 누르거나 Esc를 누르면 닫히고, Esc면 메뉴 버튼으로 초점이 돌아가요. ↑ ↓ · Home · End로 칸을 옮겨요.
 * - 칸을 누르면 할 일을 하고 닫혀요(켜고 끄는 칸은 열어 둔 채로 — keepOpen).
 */

import Link from "@/components/common/Link";
import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import type { IconName } from "@/components/icons/paths";
import styles from "./shell.module.css";

type DropdownProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 메뉴 버튼 안(글 · 아이콘) */
  button: ReactNode;
  buttonLabel?: string;
  buttonClassName?: string;
  menuLabel: string;
  align?: "left" | "right";
  testId?: string;
  children: ReactNode;
};

const ITEMS = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';

export function Dropdown({ open, onOpenChange, button, buttonLabel, buttonClassName, menuLabel, align = "left", testId, children }: DropdownProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = useCallback(() => Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []), []);

  // 열리면 첫 칸에 초점(키보드로 연 사람이 바로 고르게) — 칸이 아직 안 왔으면(게시판 목록을 받는 중) 처음 생길 때
  useEffect(() => {
    if (!open) return;
    const first = items()[0];
    if (first) {
      first.focus({ preventScroll: true });
      return;
    }
    const menu = menuRef.current;
    if (!menu || typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(() => {
      const el = items()[0];
      if (!el) return;
      mo.disconnect();
      if (!menu.contains(document.activeElement)) el.focus({ preventScroll: true });
    });
    mo.observe(menu, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [open, items]);

  // 바깥을 누르면 닫혀요
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, onOpenChange]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onOpenChange(false);
      btnRef.current?.focus();
      return;
    }
    if (e.key === "Tab") {
      onOpenChange(false);
      return;
    }
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % list.length;
    else if (e.key === "ArrowUp") next = (i - 1 + list.length) % list.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    if (next >= 0) {
      e.preventDefault();
      list[next]?.focus();
    }
  };

  return (
    <div ref={rootRef} className={styles.ddWrap} data-testid={testId}>
      <button
        ref={btnRef}
        type="button"
        className={buttonClassName ?? styles.mb}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={buttonLabel}
        onClick={() => onOpenChange(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            onOpenChange(true);
          }
        }}
      >
        {button}
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label={menuLabel} className={`${styles.dd} ${align === "right" ? styles.ddRight : ""}`} onKeyDown={onKey}>
          {children}
        </div>
      )}
    </div>
  );
}

/* ── 메뉴 칸 ────────────────────────────────────────────── */

type ItemBase = { label: ReactNode; sub?: ReactNode; icon?: IconName; onDone?: () => void };

/** 누르면 할 일을 하고 닫히는 칸 */
export function MenuAction({ label, sub, icon, onSelect, onDone, ariaLabel }: ItemBase & { onSelect: () => void; ariaLabel?: string }) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={styles.di}
      aria-label={ariaLabel}
      onClick={() => {
        onSelect();
        onDone?.();
      }}
    >
      <ItemInner label={label} sub={sub} icon={icon} />
    </button>
  );
}

/** 홈 안의 주소로 가는 칸 */
export function MenuLink({ label, sub, icon, href, onDone }: ItemBase & { href: string }) {
  return (
    <Link role="menuitem" tabIndex={-1} className={styles.di} href={href} onClick={() => onDone?.()}>
      <ItemInner label={label} sub={sub} icon={icon} />
    </Link>
  );
}

/** 바깥 링크 — https만 · 새 창은 안전 설정(opener · 리퍼러를 넘기지 않음 — D4 15장 D) */
export function MenuExternal({ label, sub, href, newTab, onDone }: ItemBase & { href: string; newTab: boolean }) {
  return (
    <a
      role="menuitem"
      tabIndex={-1}
      className={styles.di}
      href={href}
      target={newTab ? "_blank" : undefined}
      rel="noopener noreferrer"
      onClick={() => onDone?.()}
    >
      <ItemInner label={label} sub={sub} icon={newTab ? "external" : undefined} />
    </a>
  );
}

/** 켜고 끄는 칸(열어 둔 채로) */
export function MenuCheck({ label, checked, stateLabel, onToggle }: { label: ReactNode; checked: boolean; stateLabel: ReactNode; onToggle: () => void }) {
  return (
    <button type="button" role="menuitemcheckbox" tabIndex={-1} aria-checked={checked} className={styles.di} onClick={onToggle}>
      <span className={styles.diLabel}>{label}</span>
      <span className={styles.diState}>{stateLabel}</span>
    </button>
  );
}

/** 여럿 가운데 하나를 고르는 칸(테마) */
export function MenuRadio({ label, sub, checked, before, onSelect, onDone }: { label: ReactNode; sub?: ReactNode; checked: boolean; before?: ReactNode; onSelect: () => void; onDone?: () => void }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      tabIndex={-1}
      aria-checked={checked}
      className={styles.di}
      onClick={() => {
        onSelect();
        onDone?.();
      }}
    >
      <span className={styles.diLabel}>
        <span className={styles.check} aria-hidden="true">
          {checked && <Icon name="check" size={14} />}
        </span>
        {before}
        <span>{label}</span>
      </span>
      {sub && <span className={styles.diSub}>{sub}</span>}
    </button>
  );
}

export function MenuNote({ children }: { children: ReactNode }) {
  return <p className={styles.ddNote}>{children}</p>;
}

export function MenuSep() {
  return <hr className={styles.ddSep} />;
}

function ItemInner({ label, sub, icon }: { label: ReactNode; sub?: ReactNode; icon?: IconName }) {
  return (
    <>
      <span className={styles.diLabel}>
        {label}
        {icon && <Icon name={icon} size={14} />}
      </span>
      {sub && <span className={styles.diSub}>{sub}</span>}
    </>
  );
}
