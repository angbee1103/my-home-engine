"use client";

/**
 * 제어판 틀(F20 · 시안 12-1 ~ 12-4 공통 틀): 머리줄(← 홈 · 제어판 · 누구로 보는지) → 구역(PC 왼쪽 세로 · 폰 위 한 줄) →
 * 구역 이름 · 설명 → 탭(홈 · 테마만 — 게시판 탭은 F20 ②) → 내용 → 아래 [저장] 줄(홈 · 테마 구역).
 *
 * - 보이는 구역 · 탭은 권한 함수로만 정해요(sections.ts). 안 맡은 구역 · 탭은 아예 안 보여요(D4 8장).
 * - 메뉴줄(PC) · 머리줄과 아래 탭(폰) 안에 그려요(브금이 이어지고 위젯 서랍 · 테마 ▾가 그대로 돼요 — 시안은 제어판만 그린 보드).
 */

import Link from "@/components/common/Link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { SaveBar } from "@/components/common/SaveBar";
import { useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { ADMIN } from "@/lib/text/admin";
import { ROLE_LABEL } from "@/lib/text/labels";
import { useAllDrafts } from "./useAllDrafts";
import type { Section } from "./sections";
import styles from "./admin.module.css";

type Props = {
  section: Section;
  sections: Section[];
  /** 구역의 탭(볼 수 있는 것만) · 지금 탭 · 탭 이름(없으면 홈 · 테마의 이름) · 탭 옆 숫자(가입 승인 — F21) */
  tabs?: string[];
  tab?: string;
  tabLabels?: Record<string, string>;
  tabCounts?: Record<string, number>;
  tabListLabel?: string;
  desc?: string;
  /** [저장] 줄을 그리나(홈 · 테마 구역) */
  saveBar?: boolean;
  children: ReactNode;
};

export function AdminFrame({ section, sections, tabs = [], tab, tabLabels, tabCounts, tabListLabel, desc, saveBar, children }: Props) {
  const router = useRouter();
  const { data } = useViewer();
  const d = useAllDrafts();
  const me = data?.ok ? data.data : null;
  const who = me?.nickname ? ADMIN.whoOf(me.nickname, ROLE_LABEL[me.role]) : "";
  const info = ADMIN.sections[section];

  const labels: Record<string, string> = tabLabels ?? ADMIN.tabs;
  const pickTab = (t: string) => router.replace(`${ROUTES.admin(section)}?tab=${t}`, { scroll: false });

  return (
    <div className={styles.ad} data-testid="admin">
      <header className={styles.top}>
        <Link className={styles.back} href={ROUTES.home}>
          {ADMIN.back}
        </Link>
        <b className={styles.pt}>{me?.role === "member" || me?.role === "world_only" ? ADMIN.sections.me.label : ADMIN.title}</b>
        {who ? <span className={styles.who}>{who}</span> : null}
      </header>
      <div className={styles.body}>
        <nav className={styles.nav} aria-label={ADMIN.sectionNav}>
          {sections.map((s) => (
            <Link key={s} className={styles.nv} href={ROUTES.admin(s)} aria-current={s === section ? "page" : undefined} data-testid={`admin-sec-${s}`}>
              <b>
                <span className={styles.nvLong}>{ADMIN.sections[s].label}</span>
                <span className={styles.nvShort}>{ADMIN.sections[s].short}</span>
              </b>
              <small className={styles.nd}>{ADMIN.sections[s].desc}</small>
            </Link>
          ))}
          {sections.length === 1 && sections[0] === "me" ? <p className={styles.nnote}>{ADMIN.memberNote}</p> : null}
        </nav>
        <main className={styles.main}>
          <div className={styles.sech}>
            <h1>{info.label}</h1>
            {desc ? <p>{desc}</p> : null}
          </div>
          {tabs.length > 1 ? (
            <div className={styles.tabs} role="tablist" aria-label={tabListLabel ?? ADMIN.tabList} data-n={tabs.length}>
              {tabs.map((t) => (
                <button key={t} type="button" role="tab" className={styles.tab} aria-selected={t === tab} onClick={() => pickTab(t)} data-testid={`admin-tab-${t}`}>
                  {labels[t]}
                  {tabCounts?.[t] ? <span className={styles.cnt}>{tabCounts[t]}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className={styles.pane} role={tabs.length > 1 ? "tabpanel" : undefined}>
            {children}
          </div>
        </main>
      </div>
      {saveBar ? (
        <SaveBar
          changed={d.changed}
          fixes={d.fixes.map((f) => ({ label: f.label, onGo: f.onGo }))}
          onSave={d.save}
          onRevert={d.revert}
        />
      ) : null}
    </div>
  );
}
