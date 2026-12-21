"use client";
/** 입장 주의사항 창(시안 10-5 warn) — 이 세계에서 첫 캐릭터를 만들기 시작할 때. "다 읽었어요"에 표시해야 계속할 수 있어요(읽었다는 기록은 W2-③) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { WT } from "@/lib/world/text";
import { CT } from "@/lib/world/textChar";
import world from "../world.module.css";
import styles from "./char.module.css";

export function NoticeDialog({ name, text, onGo, onStop }: { name: string; text: string; onGo: () => void; onStop: () => void }) {
  const [read, setRead] = useState(false);
  return (
    <Dialog
      open
      onClose={onStop}
      keepOnOutside
      title={CT.warnTitle}
      testId="world-notice"
      footer={
        <>
          <Button onClick={onStop}>{WT.stop}</Button>
          <Button tone="solid" disabled={!read} onClick={onGo} data-testid="world-notice-go">
            {CT.warnGo}
          </Button>
        </>
      }
    >
      <p className={world.small}>{CT.warnLead(name)}</p>
      <p className={`${world.body} ${world.notice}`}>{text}</p>
      <label className={styles.tick}>
        <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />
        {CT.warnTick}
      </label>
    </Dialog>
  );
}
