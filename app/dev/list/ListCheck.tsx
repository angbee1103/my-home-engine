"use client";

import Link from "@/components/common/Link";
import { Icon } from "@/components/icons/Icon";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useViewer } from "@/lib/data/useDoor";
import { ROLE_LABEL } from "@/lib/text/labels";
import { BoardListPart } from "./BoardListPart";
import { DraftPart } from "./DraftPart";
import { VisPart } from "./VisPart";
import styles from "../parts/parts.module.css";

/** 탭 — 한 화면에 담고 탭으로 넘겨 봐요(원칙: 스크롤이 길어지지 않게) */
const TABS = [
  { key: "list", label: "게시판 목록" },
  { key: "vis", label: "공개 범위 칸" },
  { key: "draft", label: "쓰던 글 · 고치던 내용" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function ListCheck() {
  const raw = useQueryParam("tab");
  const tab: TabKey = TABS.find((t) => t.key === raw)?.key ?? "list";
  const viewer = useViewer();
  const v = viewer.data?.ok ? viewer.data.data : null;

  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.top}>
          <Link href="/dev" className={styles.back}>
            <Icon name="arrowLeft" size={18} />
            <span>확인용 화면</span>
          </Link>
          <h1 className={styles.h1}>목록 틀 눌러 보기 (F3)</h1>
          <p className={styles.lead}>
            지금 보는 사람: <b data-testid="list-viewer">{v ? `${v.nickname ?? "로그인 안 함"} · ${ROLE_LABEL[v.role]}` : "…"}</b> · 왼쪽 아래 막대에서 바꿔요.
            줄 · 카드의 모양은 아직 확인용이고, 진짜 게시판 화면(F7부터)이 이 틀을 가져다 써요.
          </p>
        </header>

        <div className={styles.tabs} role="tablist" aria-label="부품">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`panel-${t.key}`}
              className={styles.tab}
              onClick={() => replaceQuery({ tab: t.key })}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
          {tab === "list" && <BoardListPart />}
          {tab === "vis" && <VisPart />}
          {tab === "draft" && <DraftPart />}
        </div>
      </div>
    </div>
  );
}
