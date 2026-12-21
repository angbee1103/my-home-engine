"use client";

/**
 * 묻기 → 지우기 → 알림 + 되돌리기(D4 3-1 · R9 ①) — 지우는 것은 전부 이 하나를 거쳐요.
 * 화면은 `useDelete().ask({...})`만 불러요. 창과 알림은 여기서 그려요.
 */

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { TRASH_DAYS } from "@/lib/config/limits";
import { withJosa } from "@/lib/text/josa";
import type { Fail, Result } from "@/lib/data/types";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { toastAfterNav } from "../toast/afterNav";
import { useToast } from "../toast/ToastProvider";
import type { DeleteAsk, HardAsk, SoftAsk, TrashAsk } from "./types";
import styles from "./delete.module.css";

type DeleteApi = { ask: (a: DeleteAsk) => void };

const DeleteContext = createContext<DeleteApi | null>(null);

export function useDelete(): DeleteApi {
  const api = useContext(DeleteContext);
  if (!api) throw new Error("useDelete는 DeleteProvider 안에서만 써요");
  return api;
}

/** 실패했을 때의 알림 — 무엇이 왜 안 됐는지 짧게(D8 7-4) */
export function failText(f: Fail): string {
  if (f.error === "notfound") return "이미 지워졌거나 찾을 수 없어요";
  if (f.error === "forbidden" || f.error === "blocked") return "지울 수 없어요";
  return "저장하지 못했어요 · 다시 해 주세요";
}

/** 누른 버튼의 아래 가운데(알림을 그 근처에 띄울 때) */
function pointOf(el?: HTMLElement | null): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.bottom + 8 };
}

export const TRASH_KEEP_LINE = `휴지통에서 ${TRASH_DAYS}일 동안 되살릴 수 있어요.`;

export function DeleteProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [cur, setCur] = useState<DeleteAsk | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");

  const ask = useCallback((a: DeleteAsk) => {
    setTyped("");
    setBusy(false);
    setCur(a);
  }, []);
  const close = useCallback(() => {
    if (!busy) setCur(null);
  }, [busy]);

  async function runTrash(a: TrashAsk) {
    setBusy(true);
    let res: Result<unknown>;
    try {
      res = await a.run();
    } catch {
      res = { ok: false, error: "invalid" };
    }
    setBusy(false);
    setCur(null);
    if (!res.ok) {
      a.after?.();
      return toast.show(failText(res));
    }
    const done = {
      text: a.doneText ?? `${withJosa(`${a.count}${a.unit}`, "을/를")} 휴지통으로 옮겼어요`,
      anchor: a.leave ? null : a.anchor ? pointOf(a.anchor) : null,
      onUndo: async () => {
        const back = await a.restore().catch((): Result<unknown> => ({ ok: false, error: "invalid" }));
        a.after?.();
        if (!back.ok) toast.show("되돌리지 못했어요 · 휴지통에서 되살려 주세요");
      },
    };
    if (a.leave) {
      // 다른 화면으로 옮긴 다음에 알림 + [되돌리기](옮기면 알림이 끝나서) — 옮기기를 먼저 해서 지운 글이 잠깐 "없음"으로 보이지 않게
      toastAfterNav(done);
      a.leave();
      a.after?.();
      return;
    }
    a.after?.();
    toast.show(done);
  }

  function runSoft(a: SoftAsk) {
    setCur(null);
    a.hide();
    toast.show({
      text: a.doneText,
      anchor: pointOf(a.anchor),
      onUndo: () => {
        a.unhide();
        a.after?.();
      },
      onExpire: () => {
        // 알림이 사라질 때 진짜로 지워요(D4 11장 1번). 실패하면 다시 보이게 해요(잃는 쪽이 아니라 남는 쪽으로)
        Promise.resolve()
          .then(() => a.commit())
          .catch((): Result<unknown> => ({ ok: false, error: "invalid" }))
          .then((res) => {
            if (!res.ok) {
              a.unhide();
              toast.show("저장하지 못했어요 · 다시 해 주세요");
            }
            a.after?.();
          });
      },
    });
  }

  async function runHard(a: HardAsk) {
    setBusy(true);
    let res: Result<unknown>;
    try {
      res = await a.run();
    } catch {
      res = { ok: false, error: "invalid" };
    }
    setBusy(false);
    setCur(null);
    a.after?.();
    toast.show(res.ok ? a.doneText : failText(res));
  }

  const confirm = () => {
    if (!cur || busy) return;
    if (cur.kind === "trash") void runTrash(cur);
    else if (cur.kind === "soft") runSoft(cur);
    else if (!cur.typed || typed === cur.typed) void runHard(cur);
  };

  return (
    <DeleteContext.Provider value={{ ask }}>
      {children}
      {cur && <AskDialog a={cur} busy={busy} typed={typed} onTyped={setTyped} onClose={close} onConfirm={confirm} />}
    </DeleteContext.Provider>
  );
}

function AskDialog({
  a,
  busy,
  typed,
  onTyped,
  onClose,
  onConfirm,
}: {
  a: DeleteAsk;
  busy: boolean;
  typed: string;
  onTyped: (s: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const title = a.kind === "trash" ? (a.question ?? "정말 삭제할까요?") : a.question;
  const typedOk = a.kind !== "hard" || !a.typed || typed === a.typed;
  const label = a.kind === "hard" ? (a.confirmLabel ?? a.verb) : a.verb;
  const tone = a.kind === "hard" ? "dangerSolid" : "solid";

  return (
    <Dialog
      open
      alert
      onClose={onClose}
      anchor={a.anchor}
      title={title}
      testId="ask-delete"
      initialFocus={() => (a.kind === "hard" && a.typed ? document.getElementById("ask-typed") : document.getElementById("ask-cancel"))}
      footer={
        <>
          <Button id="ask-cancel" onClick={onClose} disabled={busy}>
            {a.kind === "hard" ? (a.cancelLabel ?? "취소") : "취소"}
          </Button>
          <Button tone={tone} onClick={onConfirm} disabled={busy || !typedOk} aria-busy={busy || undefined}>
            {label}
          </Button>
        </>
      }
    >
      {a.kind === "trash" && (
        <>
          {(a.lines ?? []).map((l) => (
            <p key={l}>{l}</p>
          ))}
          <p>{TRASH_KEEP_LINE}</p>
        </>
      )}
      {a.kind === "hard" && (
        <>
          {(a.lines ?? []).map((l) => (
            <p key={l}>{l}</p>
          ))}
          {(a.irreversibleText ?? "되돌릴 수 없어요.") && <p className={styles.warn}>{a.irreversibleText ?? "되돌릴 수 없어요."}</p>}
          {a.typed && (
            <label className={styles.typed}>
              <span>
                확인하려면 <b>{a.typed}</b> 그대로 써 주세요
              </span>
              <input
                id="ask-typed"
                className={styles.field}
                value={typed}
                autoComplete="off"
                onChange={(e) => onTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) onConfirm();
                }}
              />
            </label>
          )}
        </>
      )}
    </Dialog>
  );
}
