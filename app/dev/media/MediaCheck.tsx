"use client";

import Link from "@/components/common/Link";
import { Icon } from "@/components/icons/Icon";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useViewer } from "@/lib/data/useDoor";
import { ROLE_LABEL } from "@/lib/text/labels";
import { EditorPart } from "./EditorPart";
import { FxPart } from "./FxPart";
import { PickerPart } from "./PickerPart";
import { UploadPart } from "./UploadPart";
import styles from "../parts/parts.module.css";

/** 탭 — 한 화면에 담고 탭으로 넘겨 봐요(원칙: 스크롤이 길어지지 않게) */
const TABS = [
  { key: "picker", label: "그림 넣기 · 자르기" },
  { key: "upload", label: "올리기 줄" },
  { key: "editor", label: "서식 글" },
  { key: "fx", label: "화면 효과 칸" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function MediaCheck() {
  const raw = useQueryParam("tab");
  const tab: TabKey = TABS.find((t) => t.key === raw)?.key ?? "picker";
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
          <h1 className={styles.h1}>그림과 글 눌러 보기 (F4)</h1>
          <p className={styles.lead}>
            지금 보는 사람: <b data-testid="media-viewer">{v ? `${v.nickname ?? "로그인 안 함"} · ${ROLE_LABEL[v.role]}` : "…"}</b> · 왼쪽 아래 막대에서 바꿔요.
            올린 사진은 이 브라우저 안에만 남아요(다른 기기 · 저장소로 안 가요).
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
          {tab === "picker" && <PickerPart />}
          {tab === "upload" && <UploadPart />}
          {tab === "editor" && <EditorPart />}
          {tab === "fx" && <FxPart />}
        </div>
      </div>
    </div>
  );
}
