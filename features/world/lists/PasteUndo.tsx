"use client";
/** 방금 붙여넣은 것 되돌리기 띠(W9-②-다 · D6b 13장) — 넣은 그 GM에게만 · 30분. 그사이 캐릭터가 얻었거나 다른 곳에서 쓰게 된 것은 남기고 이름과 까닭을 알려요 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_paste_undo } from "@/lib/world/data";
import type { ListBase } from "@/lib/world/lists/spec";
import { whyText } from "@/lib/world/text";
import { PA } from "@/lib/world/textPaste";
import { reasonOf } from "../useAct";
import world from "../world.module.css";
import styles from "./lists.module.css";
import css from "./paste.module.css";

const U = PA.undo;
type Kept = { n: string; why: keyof typeof U.why }[];

export function PasteUndo({ worldId, u, busy }: { worldId: string; u: NonNullable<ListBase["undo"]>; /** 저장 안 한 고침이 있어요 */ busy: boolean }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [ask, setAsk] = useState(false);
  const [wait, setWait] = useState(false);
  const [kept, setKept] = useState<{ list: Kept; n: number } | null>(null);
  const [over, setOver] = useState("");
  // 때가 지나면 띠를 접어요(눌러도 서버가 안 해 줘요)
  useEffect(() => {
    const t = setTimeout(() => setOver(u.until), Math.max(0, Date.parse(u.until) - Date.now()));
    return () => clearTimeout(t);
  }, [u.until]);
  const go = async () => {
    setWait(true);
    const r = await w_paste_undo(worldId).catch(() => null);
    setWait(false);
    setAsk(false);
    if (!r?.ok) return toast.show(whyText(r ? reasonOf(r) : undefined, PA.fail));
    toast.show(r.data ? U.did(r.data.n) : U.none);
    if (r.data?.keptN) setKept({ list: r.data.kept, n: r.data.keptN });
    else await refresh();
  };
  if (over === u.until && !kept) return null;
  return (
    <>
      <div className={css.undo} data-testid="paste-undo">
        <p>
          <b>{ask ? U.ask(u.l, u.n) : U.strip(u.l, u.n)}</b>
        </p>
        {ask ? (
          <div className={styles.btns} role="alert">
            <Button tone="danger" disabled={wait} onClick={() => void go()} data-testid="paste-undo-go">
              {U.yes}
            </Button>
            <Button onClick={() => setAsk(false)}>{U.no}</Button>
          </div>
        ) : (
          <>
            <Button disabled={busy} onClick={() => setAsk(true)} data-testid="paste-undo-ask">
              {U.go(u.n)}
            </Button>
            <p className={world.small}>{busy ? PA.busy : U.note}</p>
          </>
        )}
      </div>
      <Dialog open={kept !== null} onClose={() => (setKept(null), void refresh())} title={U.kept(kept?.n ?? 0)} testId="paste-kept">
        <ul className={styles.rows}>
          {kept?.list.map((x, i) => (
            <li key={i}>
              <b>{x.n}</b>
              <small>{U.why[x.why]}</small>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
