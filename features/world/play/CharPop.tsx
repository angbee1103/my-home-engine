"use client";
/**
 * 프로필 창 — 대화 · 상태 · 멤버 목록 · 방 관리의 프로필 사진을 누르면 그 자리에서 떠요(확정 2026-12-18). 닫으면 보던 자리 그대로예요.
 * 내 캐릭터면 여기서 바로 사진 · 프로필을 고쳐요. 누가 무엇을 보는지는 w_char_get이 정해요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useDoor } from "@/lib/data/useDoor";
import { w_char_get } from "@/lib/world/data";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import type { PlayChar } from "@/lib/world/types";
import { CharPanel } from "../char/CharPanel";

export function CharPop({ c, onClose }: { /** 없으면 닫힌 창 */ c: PlayChar | undefined; onClose: () => void }) {
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setDirty(false);
    onClose();
  };
  return (
    <Dialog open={!!c} onClose={close} title={c?.name ?? ""} wide keepOnOutside={dirty} testId="char-pop" footer={<Button onClick={close}>{WT.close}</Button>}>
      {c ? <Inside key={c.id} id={c.id} onDirty={setDirty} /> : null}
    </Dialog>
  );
}

function Inside({ id, onDirty }: { id: string; onDirty: (on: boolean) => void }) {
  const q = useDoor("w_char_get", [id], () => w_char_get(id), true, true);
  if (q.data?.ok) return <CharPanel c={q.data.data} pop onDirty={onDirty} />;
  return <p role="status">{q.isPending ? PT.popWait : PT.popFail}</p>;
}
