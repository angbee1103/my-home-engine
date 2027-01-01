"use client";
/** 시험 플레이의 세 자리 — 가운데 · 오른쪽 · 아래 줄. GM 도구(한 칸)와 블록 편집기(겹쳐 띄우기)가 같이 써요 */
import { useState, type ReactNode } from "react";
import type { Side } from "../gm/GmFrame";
import { SideTabs } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import set from "../set/set.module.css";
import { TY } from "@/lib/world/textTry";
import { TryHead, TryRun, useShown } from "./TryRun";
import { TrySetup, TrySetupPv, TryStart, TryWait } from "./TrySetup";
import { TrySide } from "./TrySide";
import css from "./try.module.css";
import type { Try } from "./useTry";

/** back = 뒤로 단추(폰의 칸 목록 · 편집기로 돌아가기) */
export function useTryView(t: Try, { boardId, side, setSide, back }: { boardId: string; side: Side; setSide: (s: Side) => void; back: ReactNode }): { main: ReactNode; side: ReactNode; foot: ReactNode } {
  const sh = useShown(t);
  const [n, setN] = useState(0);
  const ready = t.w && t.c && t.set;
  if (sh && t.st)
    return {
      main: (
        <section className={side === "ed" ? `${gm.item} ${css.item}` : gm.item} aria-label={TY.sec}>
          <div className={gm.top}>{back}<TryHead t={{ ...t, restart: () => (setN(n + 1), t.restart()) }} v={sh.v} side={side} setSide={setSide} /></div>
          {t.stale ? <p className={gm.strip} data-testid="try-stale">{TY.stale}</p> : null}
          <TryRun key={n} t={t} v={sh.v} who={sh.who} setWho={sh.setWho} boardId={boardId} />
        </section>
      ),
      side: <TrySide t={t} v={sh.v} who={sh.who} setWho={sh.setWho} boardId={boardId} />,
      foot: null,
    };
  return {
    main: (
      <section className={gm.item} aria-label={TY.sec}>
        <div className={gm.top}>{back}<h2>{TY.sec}</h2>{ready ? <SideTabs side={side} set={setSide} labels={TY.setSides} /> : null}</div>
        <div className={gm.scroll} data-slim="1"><div className={set.form}>{ready ? <TrySetup t={t} s={t.set!} /> : <TryWait t={t} />}</div></div>
      </section>
    ),
    side: ready ? <TrySetupPv t={t} s={t.set!} boardId={boardId} /> : null,
    foot: ready ? <TryStart t={t} s={t.set!} /> : null,
  };
}
