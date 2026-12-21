"use client";

/**
 * 로그인 쪽 화면의 틀(시안 13-1 · 13-2) — 앱 틀(메뉴줄 · 아래 탭) 없이, 위 줄 "← 홈 · 홈 이름 · 화면 이름" + 가운데 카드.
 * 홈 이름은 자료에서 와요(엔진 이름 · 한 홈의 이름을 박지 않음). 페이지 제목은 "화면 이름 · 홈 이름"(useDocTitle).
 */

import Link from "@/components/common/Link";
import type { ReactNode } from "react";
import { cls } from "@/components/common/Button";
import { get_home } from "@/lib/data";
import type { HomeInfo } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { LOGIN } from "@/lib/text/login";
import { useDocTitle } from "@/lib/shell/title";
import styles from "./login.module.css";

/**
 * @param bare 홈으로 가는 링크 · 홈 이름 없이(설치 · 점검 · 못 닿음 화면 — 홈이 아직 없거나 열리지 않을 때)
 */
export function LoginFrame({ title, wide, bare, children, testId }: { title: string; wide?: boolean; bare?: boolean; children: ReactNode; testId?: string }) {
  useDocTitle(title);
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const name = home.data?.ok ? home.data.data.name : "";
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        {!bare && (
          <Link href={ROUTES.home} className={cls("plain")} aria-label={LOGIN.homeShort}>
            ←<span className={styles.homeText}>&nbsp;홈</span>
          </Link>
        )}
        {!bare && <span className={styles.homeName}>{name}</span>}
        <b className={bare ? undefined : styles.pageName}>{title}</b>
      </header>
      <main className={styles.wrap}>
        <section className={[styles.card, wide ? styles.wide : ""].join(" ")} data-testid={testId}>
          {children}
        </section>
      </main>
    </div>
  );
}
