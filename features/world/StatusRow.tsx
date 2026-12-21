"use client";
/** 진행 상태 바꾸기(10-5 GM 탭 · 11-1 입장 · 상태가 같이 써요) — 늘 묻고 나서 바로. 준비 중으로는 못 돌아가요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { w_status } from "@/lib/world/data";
import { STATUS_NEXT, WORLD_STATUS, type WorldStatus } from "@/lib/world/keys";
import { STATUS_NAME, WT } from "@/lib/world/text";
import type { WorldDetail } from "@/lib/world/types";
import type { ListTab } from "@/lib/world/view";
import { useAct } from "./useAct";
import styles from "./world.module.css";

export function StatusRow({ d, onMoved }: { d: WorldDetail; onMoved?: (tab: ListTab) => void }) {
  const act = useAct();
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const open = (to: WorldStatus) =>
    setAsk({
      title: d.status === "prep" ? WT.start : WT.toOk(to),
      body: <p>{d.status === "prep" ? WT.startAsk(d.name, d.join) : WT.toAsk[to]}</p>,
      ok: d.status === "prep" ? WT.start : WT.toOk(to),
      testId: "world-status-ask",
      run: async () => {
        const ok = await act(() => w_status(d.id, d.status, to), WT.changed(d.name, to));
        if (ok) onMoved?.(to === "done" ? "done" : "mine");
        return true; // 안 됐어도 창은 닫아요(까닭은 알림 · 화면은 새로 받은 상태)
      },
    });
  return (
    <>
      {d.status === "prep" ? (
        <>
          <p className={styles.small}>{WT.prepNote}</p>
          <Button tone="solid" onClick={() => open("live")} data-testid="world-start">
            {WT.start}
          </Button>
        </>
      ) : (
        <div className={styles.segs} role="group" aria-label={WT.gmStatus}>
          {WORLD_STATUS.filter((s) => s !== "prep").map((s) => (
            <button key={s} type="button" aria-pressed={s === d.status} disabled={s !== d.status && !STATUS_NEXT[d.status].includes(s)} onClick={() => (s === d.status ? undefined : open(s))} data-testid={`world-to-${s}`}>
              {STATUS_NAME[s]}
            </button>
          ))}
        </div>
      )}
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </>
  );
}
