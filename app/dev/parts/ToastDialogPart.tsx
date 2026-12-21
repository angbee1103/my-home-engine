"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { TOAST_SEC } from "@/lib/config/limits";
import styles from "./parts.module.css";

/** 알림 · 창 */
export function ToastDialogPart() {
  const toast = useToast();
  const [log, setLog] = useState<string[]>([]);
  const add = (s: string) => setLog((l) => [`${new Date().toLocaleTimeString("ko-KR")} · ${s}`, ...l].slice(0, 6));
  const n = useRef(0);

  const [center, setCenter] = useState(false);
  const [text, setText] = useState("");
  const [small, setSmall] = useState<HTMLElement | null>(null);

  return (
    <div className={styles.grid}>
      <section className={styles.box} aria-labelledby="t-toast">
        <h2 id="t-toast" className={styles.h2}>
          알림(토스트)
        </h2>
        <p className={styles.note}>
          {TOAST_SEC}초 동안 떴다 사라져요. 한 번에 하나만 — 새 알림이 오면 앞의 것은 밀려나요. 마우스를 올려 두면 시간이 멈춰요. PC는 아래
          가운데, 폰은 아래 탭 위에 떠요.
        </p>
        <div className={styles.row}>
          <Button onClick={() => toast.show("저장했어요 · 홈에 바로 적용돼요")}>알림 하나</Button>
          <Button
            onClick={() => {
              const k = ++n.current;
              toast.show({
                text: `예시 ${k}번을 뺐어요`,
                onUndo: () => add(`예시 ${k}번 — 되돌림(지우지 않음)`),
                onExpire: () => add(`예시 ${k}번 — 알림이 사라져서 진짜로 지움`),
              });
            }}
          >
            되돌리기 있는 알림
          </Button>
          <Button
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              toast.show({ text: "누른 자리 근처에 뜨는 알림(PC)", anchor: { x: r.left + r.width / 2, y: r.bottom + 8 } });
            }}
          >
            누른 자리에 알림
          </Button>
        </div>
        <ul className={styles.log} aria-label="알림 기록" data-testid="toast-log">
          {log.length === 0 ? <li>되돌리기 있는 알림을 두 번 연달아 눌러 보세요 — 앞의 것은 밀려나면서 진짜로 지워져요.</li> : log.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </section>

      <section className={styles.box} aria-labelledby="t-dialog">
        <h2 id="t-dialog" className={styles.h2}>
          창
        </h2>
        <p className={styles.note}>
          Esc · 바깥 누르기 · [취소]로 닫혀요. 칸에 글을 쓰면 바깥을 눌러도 안 닫혀요(쓰던 내용 지키기). 열려 있는 동안 Tab을 눌러도 초점이 창
          밖으로 안 나가요. 폰에서는 아래에서 올라와요.
        </p>
        <div className={styles.row}>
          <Button onClick={() => setCenter(true)}>가운데 창 열기</Button>
          <Button onClick={(e) => setSmall(e.currentTarget)}>
            누른 버튼 아래 작은 창
          </Button>
        </div>
      </section>

      <Dialog
        open={center}
        onClose={() => setCenter(false)}
        title="예시 창"
        keepOnOutside={text.trim() !== ""}
        testId="demo-dialog"
        footer={
          <>
            <Button onClick={() => setCenter(false)}>취소</Button>
            <Button
              tone="solid"
              onClick={() => {
                setCenter(false);
                setText("");
                toast.show("예시 창을 닫았어요");
              }}
            >
              확인
            </Button>
          </>
        }
      >
        <p>여기에 쓰면 바깥을 눌러도 닫히지 않아요.</p>
        <label className={styles.label}>
          <span>예시 칸</span>
          <input className={styles.field} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </Dialog>

      <Dialog
        open={small !== null}
        anchor={small}
        alert
        onClose={() => setSmall(null)}
        title="이 예시를 뺄까요?"
        testId="demo-small"
        footer={
          <>
            <Button onClick={() => setSmall(null)}>취소</Button>
            <Button tone="solid" onClick={() => setSmall(null)}>
              빼기
            </Button>
          </>
        }
      />
    </div>
  );
}
