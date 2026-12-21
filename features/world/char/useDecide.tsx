"use client";
/** 승인 · 거절(GM · 공동 GM) — GM 탭의 목록과 캐릭터 보기가 같이 써요. 거절에는 이유가 꼭 있어야 해요(1 ~ 200자 · 시안 10-5 · 10-7) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { w_char_decide } from "@/lib/world/data";
import { CHAR_LIMITS } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import { CT } from "@/lib/world/textChar";
import { CountField } from "../Field";
import { useAct } from "../useAct";
import world from "../world.module.css";

type One = { id: string; name: string; asked: string };

export function useDecide() {
  const act = useAct();
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const [no, setNo] = useState<One | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const shut = () => {
    setNo(null);
    setWhy("");
  };
  const send = async () => {
    if (!no || busy || !why.trim()) return;
    setBusy(true);
    if (await act(() => w_char_decide(no.id, no.asked, false, why.trim()), CT.rejected(no.name))) shut();
    setBusy(false);
  };
  return {
    approve: (c: One) =>
      setAsk({ title: CT.approveAsk(c.name), body: <p>{CT.approveBody}</p>, ok: CT.approve, testId: "char-approve-ask", run: async () => (await act(() => w_char_decide(c.id, c.asked, true, null), CT.approved(c.name)), true) }),
    reject: (c: One) => setNo(c),
    dialogs: (
      <>
        <AskDialog spec={ask} onClose={() => setAsk(null)} />
        <Dialog
          open={!!no}
          onClose={shut}
          title={CT.rejectTitle}
          keepOnOutside={!!why}
          testId="char-reject"
          footer={
            <>
              <Button onClick={shut}>{WT.cancel}</Button>
              <Button tone="dangerSolid" disabled={!why.trim() || busy} onClick={() => void send()} data-testid="char-reject-go">
                {CT.rejectGo}
              </Button>
            </>
          }
        >
          <p className={world.small}>{no ? CT.rejectLead(no.name) : ""}</p>
          <CountField label={CT.rejectWhy} value={why} max={CHAR_LIMITS.reason} rows={4} placeholder={CT.rejectPh} onChange={setWhy} testId="char-reject-why" />
        </Dialog>
      </>
    ),
  };
}
