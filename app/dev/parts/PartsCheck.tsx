"use client";

import Link from "@/components/common/Link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { useViewer } from "@/lib/data/useDoor";
import { ROLE_LABEL } from "@/lib/text/labels";
import { BlockedPart } from "./BlockedPart";
import { DeletePart } from "./DeletePart";
import { EmptyPart } from "./EmptyPart";
import { GatePart } from "./GatePart";
import { JosaPart } from "./JosaPart";
import { SaveBarPart } from "./SaveBarPart";
import { ToastDialogPart } from "./ToastDialogPart";
import styles from "./parts.module.css";

/** 탭 — 한 화면에 담고 탭으로 넘겨 봐요(원칙: 스크롤이 길어지지 않게) */
const TABS = [
  { key: "toast", label: "알림 · 창" },
  { key: "delete", label: "지우기 세 갈래" },
  { key: "empty", label: "빈 화면" },
  { key: "blocked", label: "보이되 막힘" },
  { key: "gate", label: "못 들어가는 화면" },
  { key: "josa", label: "조사" },
  { key: "save", label: "저장 줄" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function readTab(): TabKey {
  if (typeof window === "undefined") return "toast";
  const t = new URLSearchParams(window.location.search).get("tab");
  return (TABS.find((x) => x.key === t)?.key ?? "toast") as TabKey;
}

export function PartsCheck() {
  const [tab, setTab] = useState<TabKey>("toast");
  const viewer = useViewer();
  const v = viewer.data?.ok ? viewer.data.data : null;

  // 주소의 ?tab= 을 읽어요(새로 고쳐도 그 탭 · 확인 표에서 바로 열기)
  useEffect(() => {
    const sync = () => setTab(readTab());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const pick = (k: TabKey) => {
    setTab(k);
    const u = new URL(window.location.href);
    u.searchParams.set("tab", k);
    window.history.replaceState(null, "", u);
  };

  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.top}>
          <Link href="/dev" className={styles.back}>
            <Icon name="arrowLeft" size={18} />
            <span>확인용 화면</span>
          </Link>
          <h1 className={styles.h1}>공통 부품 눌러 보기 (F2)</h1>
          <p className={styles.lead}>
            지금 보는 사람: <b data-testid="parts-viewer">{v ? `${v.nickname ?? "로그인 안 함"} · ${ROLE_LABEL[v.role]}` : "…"}</b> · 왼쪽 아래
            막대에서 바꿔요. 진짜 화면(게시판 · 제어판)은 다음 묶음부터 이 부품들을 가져다 써요.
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
              onClick={() => pick(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
          {tab === "toast" && <ToastDialogPart />}
          {tab === "delete" && <DeletePart />}
          {tab === "empty" && <EmptyPart />}
          {tab === "blocked" && <BlockedPart />}
          {tab === "gate" && <GatePart />}
          {tab === "josa" && <JosaPart />}
          {tab === "save" && <SaveBarPart />}
        </div>
      </div>
    </div>
  );
}
