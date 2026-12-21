"use client";

/**
 * 제어판 [저장] 줄(D4 2장 약속 8 · 8장 · 시안 12-1).
 *
 * - 고친 값은 [저장]을 눌러야 홈에 적용돼요. [되돌리기] = 저장 전으로.
 * - 고칠 곳이 있으면 저장을 막고 "고칠 곳: …"을 보여 줘요. 누르면 그 칸으로 가요.
 * - 만들기 · 지우기 · 승인 · 역할 바꾸기는 이 줄이 아니라 확인 창 뒤 바로 돼요.
 * - 저장하지 않고 나갈 때 묻는 창은 제어판 틀(features/admin/LeaveGuard — F20)이 같이 붙여요.
 * - 폰에서는 아래 탭 위에 붙고, 떠 있는 동안 알림이 이 줄 위로 떠요(html[data-select-bar] — 목록 고르기 줄과 같은 자리 셈).
 */

import { useEffect, useState } from "react";
import { Button } from "./Button";
import { useToast } from "./toast/ToastProvider";
import styles from "./savebar.module.css";

export type FixItem = { label: string; onGo?: () => void };

type SaveBarProps = {
  /** 바뀐 곳의 수 */
  changed: number;
  /** 고칠 곳(빨간 글이 붙은 칸) */
  fixes?: FixItem[];
  /** 저장 — 되면 true */
  onSave: () => Promise<boolean> | boolean;
  onRevert: () => void;
};

export const SAVE_HINT = "고친 값은 [저장]을 눌러야 홈에 적용돼요 · 만들기 · 지우기 · 승인은 확인 창 뒤 바로 돼요";

export function SaveBar({ changed, fixes = [], onSave, onRevert }: SaveBarProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const hasFix = fixes.length > 0;
  const status = changed > 0 ? `바뀐 곳 ${changed}개 · 저장 전이에요` : "바뀐 것 없음";
  const fixText = hasFix ? `${fixes[0]!.label}${fixes.length > 1 ? ` 외 ${fixes.length - 1}곳` : ""}` : "";

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.selectBar = "1";
    return () => {
      delete root.dataset.selectBar;
    };
  }, []);

  return (
    <div className={styles.bar} role="region" aria-label="저장" data-testid="savebar">
      <span className={styles.status} aria-live="polite">
        {status}
      </span>
      <span className={styles.hint}>{SAVE_HINT}</span>
      {hasFix && (
        <button type="button" className={styles.fix} onClick={() => fixes[0]?.onGo?.()}>
          고칠 곳: {fixText}
        </button>
      )}
      <span className={styles.space} />
      <Button
        disabled={changed === 0 || busy}
        onClick={() => {
          onRevert();
          toast.show("바꾼 것을 되돌렸어요");
        }}
      >
        되돌리기
      </Button>
      <Button
        tone="solid"
        disabled={changed === 0 || hasFix || busy}
        onClick={async () => {
          setBusy(true);
          let ok = false;
          try {
            ok = await onSave();
          } catch {
            ok = false;
          }
          setBusy(false);
          toast.show(ok ? "저장했어요 · 홈에 바로 적용돼요" : "저장하지 못했어요 · 다시 해 주세요");
        }}
      >
        저장
      </Button>
    </div>
  );
}
