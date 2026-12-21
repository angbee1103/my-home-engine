"use client";

/**
 * 제어판 › 멤버 · 내 정보의 확인 창(시안 12-5 · 12-8 ask() — D4 3-1 다 · 8장 "확인 창 뒤 바로").
 * 역할 바꾸기 · 내보내기 · 거절 · 초대 코드 지우기 · 다시 정하기 코드 · 탈퇴가 같이 써요.
 * - 위험한 일(danger)은 빨간 버튼 · 글자를 그대로 써야 하는 일(typed)은 칸이 생기고, 같게 쓰기 전에는 안 눌려요.
 * - 누르는 동안 버튼은 한 번만 눌려요(busy).
 */

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ADMIN_ME } from "@/lib/text/adminMembers";
import home from "@/features/admin/home/home.module.css";
import styles from "./members.module.css";

export type AskSpec = {
  title: string;
  body?: ReactNode;
  ok: string;
  danger?: boolean;
  typed?: string;
  cancel?: string;
  /** 참이면 창을 닫아요(거짓이면 그대로 — 실패 알림은 부른 쪽이 띄움) */
  run: () => Promise<boolean>;
  testId?: string;
};

export function AskDialog({ spec, onClose }: { spec: AskSpec | null; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const close = () => {
    setTyped("");
    onClose();
  };
  const blocked = !!spec?.typed && typed.trim() !== spec.typed;
  const go = async () => {
    if (!spec || blocked || busy) return;
    setBusy(true);
    const ok = await spec.run();
    setBusy(false);
    if (ok) close();
  };
  return (
    <Dialog
      open={!!spec}
      onClose={close}
      alert
      title={spec?.title ?? ""}
      keepOnOutside={!!typed}
      testId={spec?.testId ?? "admin-ask"}
      footer={
        <>
          {blocked && typed ? <span className={styles.why}>{ADMIN_ME.typeWhy}</span> : null}
          <Button onClick={close}>{spec?.cancel ?? ADMIN_ME.cancel}</Button>
          <Button tone={spec?.danger ? "dangerSolid" : "solid"} onClick={go} disabled={blocked || busy} data-testid="admin-ask-ok">
            {spec?.ok}
          </Button>
        </>
      }
    >
      {spec?.body ? <div className={styles.askBody}>{spec.body}</div> : null}
      {spec?.typed ? (
        <div className={home.row} style={{ marginBottom: 0 }}>
          <label className={home.lab} htmlFor={id}>
            {ADMIN_ME.typeIt(spec.typed)}
          </label>
          <input
            id={id}
            className={home.inp}
            value={typed}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void go();
            }}
            data-testid="admin-ask-typed"
          />
        </div>
      ) : null}
    </Dialog>
  );
}
