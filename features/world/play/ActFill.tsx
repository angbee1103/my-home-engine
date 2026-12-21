"use client";
/**
 * GM 행동 횟수 채우기 창(W5-③-가 · 확정 2026-12-20 · D11-W5-3 14장) — GM 모드(말하는 이 = 시스템)의 대화창 + 메뉴에서 열어요.
 * - 누구를: 이 방의 캐릭터 가운데 하나 · 여럿 또는 [세계의 모든 캐릭터].
 * - 얼마나: 셀 종류마다 0 ~ 하루 끝(0 = 그 종류는 안 채움) 또는 [가득]. 쓴 만큼보다 많이 채워도 하루 끝은 못 넘어요(서버가 막아요).
 * 남은 수는 GM 쪽에게만 내려오는 값이에요(w_act_view · P5).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_act_fill, w_act_view } from "@/lib/world/data";
import type { ActKind } from "@/lib/world/engine/acts";
import { ACT_NAME, TT } from "@/lib/world/textTime";
import { WT, whyText } from "@/lib/world/text";
import type { ActFillPick, ActFillView } from "@/lib/world/types";
import { Step } from "../set/parts";
import world from "../world.module.css";
import styles from "./play.module.css";

type Amount = number | "full";

export function ActFill({ worldId, room, onClose }: { worldId: string; room: string; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [view, setView] = useState<ActFillView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [add, setAdd] = useState<Partial<Record<ActKind, Amount>>>({});
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");

  useEffect(() => {
    let live = true;
    void w_act_view(room)
      .then((r) => {
        if (!live) return;
        if (r.ok) {
          setView(r.data);
          // 처음 값: 종류마다 가득(가장 자주 쓰는 모양)
          setAdd(Object.fromEntries(r.data.kinds.map((x) => [x.k, "full"])));
        } else setFailed(whyText(r.reason, WT.failed));
      })
      .catch(() => live && setFailed(WT.failed));
    return () => {
      live = false;
    };
  }, [room]);

  const toggle = (id: string) => (setBad(""), setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])));
  const go = async () => {
    const chars = all ? "all" : picked;
    if (chars !== "all" && !chars.length) return setBad(TT.fillNoOne);
    const amount = Object.fromEntries(Object.entries(add).filter(([, n]) => n === "full" || (typeof n === "number" && n > 0))) as ActFillPick["add"];
    if (!Object.keys(amount).length) return setBad(TT.fillNoAmount);
    setBusy(true);
    const r = await w_act_fill(worldId, { chars, add: amount }).catch(() => null);
    setBusy(false);
    await refresh();
    if (!r?.ok) return toast.show(whyText(r?.reason, WT.failed));
    toast.show(r.data.n ? TT.fillDone(r.data.n) : TT.fillNone);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={TT.fillMenu}
      testId="act-fill"
      footer={
        <>
          <Button onClick={onClose}>{WT.cancel}</Button>
          {view?.kinds.length ? (
            <Button tone="solid" disabled={busy} onClick={() => void go()} data-testid="act-fill-go">
              {TT.fillGo}
            </Button>
          ) : null}
        </>
      }
    >
      {!view ? (
        <p className={world.small}>{failed ?? "…"}</p>
      ) : !view.kinds.length ? (
        <p className={world.small} data-testid="act-fill-none">
          {TT.fillNoKinds}
        </p>
      ) : (
        <>
          <h3 data-k="sub">{TT.fillWho}</h3>
          <ul className={world.picks}>
            <li>
              <button type="button" aria-pressed={all} onClick={() => (setBad(""), setAll(!all))} data-testid="act-fill-all">
                {TT.fillAll(view.world)}
              </button>
            </li>
          </ul>
          {!all ? (
            view.room.length ? (
              <>
                <ul className={world.picks} data-testid="act-fill-chars">
                  {view.room.map((c) => (
                    <li key={c.id}>
                      <button type="button" aria-pressed={picked.includes(c.id)} onClick={() => toggle(c.id)}>
                        {c.name}
                        {c.acts.length ? <small> · {c.acts.map((a) => TT.stRow(a.k, a.left, a.max)).join(" · ")}</small> : null}
                      </button>
                    </li>
                  ))}
                </ul>
                {view.room.length > 1 ? (
                  <Button onClick={() => (setBad(""), setPicked(view.room.map((c) => c.id)))} data-testid="act-fill-room">
                    {TT.fillPickAll}
                  </Button>
                ) : null}
              </>
            ) : (
              <p className={world.small}>{TT.fillNoChars}</p>
            )
          ) : null}
          <h3 data-k="sub">{TT.fillHow}</h3>
          <p className={world.small}>{TT.fillHowSub}</p>
          {view.kinds.map(({ k, max }) => {
            const n = add[k] ?? 0;
            return (
              <div key={k} data-testid={`act-fill-${k}`}>
                {n === "full" ? (
                  <p>
                    {ACT_NAME[k]} · <b>{TT.fillFull}</b>
                  </p>
                ) : (
                  <Step label={ACT_NAME[k]} value={n} min={0} max={max} unit={TT.set.actUnit} onChange={(x) => (setBad(""), setAdd({ ...add, [k]: x }))} testId={`act-fill-step-${k}`} />
                )}
                <Button aria-pressed={n === "full"} onClick={() => (setBad(""), setAdd({ ...add, [k]: n === "full" ? 1 : "full" }))} data-testid={`act-fill-full-${k}`}>
                  {TT.fillFull}
                </Button>
              </div>
            );
          })}
          {bad ? (
            <p className={styles.bad} role="alert">
              {bad}
            </p>
          ) : null}
        </>
      )}
    </Dialog>
  );
}
