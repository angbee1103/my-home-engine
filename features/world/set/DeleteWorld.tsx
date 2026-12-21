"use client";
/** 세계 지우기(11-1 — GM만) — 한 번 묻고 · 세계 이름을 그대로 쓰면 휴지통으로(TRASH_DAYS 동안 되살릴 수 있어요) */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { AskDialog } from "@/features/admin/members/AskDialog";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { w_delete } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import type { WorldDetail } from "@/lib/world/types";
import { reasonOf } from "../useAct";

const S = WT.set;

export function DeleteWorld({ d, boardId }: { d: WorldDetail; boardId: string }) {
  const router = useRouter();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const body = (
    <>
      {S.delBody.map((x) => (
        <p key={x}>{x}</p>
      ))}
    </>
  );
  const go = async (): Promise<boolean> => {
    const r = await w_delete(d.id, d.name).catch(() => null);
    if (!r?.ok) {
      toast.show(whyText(r ? reasonOf(r) : undefined, WT.failed));
      return false;
    }
    toastAfterNav(S.deleted(d.name));
    router.replace(ROUTES.board(boardId));
    void refresh();
    return true;
  };
  return (
    <>
      <Button tone="danger" onClick={() => setStep(1)} data-testid="world-delete">
        {S.del}
      </Button>
      <AskDialog spec={step === 1 ? { title: S.delTitle(d.name), body, ok: S.delNext, danger: true, testId: "world-del-1", run: async () => (setTimeout(() => setStep(2)), true) } : null} onClose={() => setStep(0)} />
      <AskDialog spec={step === 2 ? { title: S.delName, body, ok: S.delOk, danger: true, typed: d.name, testId: "world-del-2", run: go } : null} onClose={() => setStep(0)} />
    </>
  );
}
