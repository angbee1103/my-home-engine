"use client";
/**
 * 페어(W8-③-가 · 시안 World-Battle "페어" · D11-W8-3 1-1) — 단추의 자리는 둘이에요(확정 2026-12-28 · D11-W8-3 15장):
 * - 프로필 창(at="pop"): [페어 신청] · [신청 취소] · [페어 해제](한 번 물어요)
 * - 멤버 목록(at="list"): 위에 "○○의 페어 1 / 2", 신청이 온 줄에 [수락] [거절]
 * 누르는 것은 내 캐릭터로만(GM 모드 · 구경꾼은 표시만). 칸이 찼나 · 전투 중인가는 서버가 다시 봐요(Y176).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { w_pair } from "@/lib/world/data";
import type { PairAct } from "@/lib/world/pairs";
import { WT, whyText } from "@/lib/world/text";
import { PRT as T } from "@/lib/world/textPair";
import type { PlayChar, PlayView } from "@/lib/world/types";
import bagCss from "./bag.module.css";
import css from "./members.module.css";

type Pair = NonNullable<PlayView["pair"]>;
/** 누구의 페어로 하나 — 마지막에 보던 내 캐릭터(at · 없으면 첫 캐릭터). 멤버 목록과 프로필 창이 같은 사람으로 봐요 */
export function pairMeOf(v: PlayView, gmOn: boolean, at: string): PlayChar | null {
  if (!v.pair || gmOn || v.world.status === "done") return null;
  const mine = v.chars.filter((c) => c.mine && !c.gone && c.body !== "dead");
  return mine.find((c) => c.id === at) ?? mine[0] ?? null;
}
/** 이 캐릭터의 페어들 */
export const matesOf = (p: Pair, id: string): string[] => p.all.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
/** 쓴 칸 = 맺은 페어 + 보낸 신청 */
const usedOf = (p: Pair, id: string) => matesOf(p, id).length + p.asks.filter((x) => x.from === id).length;

/** 이 줄의 캐릭터가 누구의 페어인지(모두가 봐요) */
export function pairTag(v: PlayView, c: PlayChar): string {
  if (!v.pair) return "";
  const names = matesOf(v.pair, c.id).flatMap((id) => v.chars.filter((x) => x.id === id).map((x) => x.name));
  return names.length ? T.tag(names.join(" · ")) : "";
}
export function PairHead({ v, me }: { v: PlayView; me: PlayChar }) {
  const p = v.pair!;
  const sent = p.asks.filter((x) => x.from === me.id).length;
  const n = matesOf(p, me.id).length;
  return (
    <p className={css.pairHead} data-testid="pair-head">
      <b>{T.head(me.name, n, p.n)}</b>
      {sent ? <small>{T.sentN(sent)}</small> : null}
      {n + sent >= p.n ? <small>{T.full}</small> : null}
    </p>
  );
}
export function PairButtons({ v, me, c, at, onDone }: { at: "list" | "pop"; v: PlayView; me: PlayChar; c: PlayChar; onDone: () => Promise<void> }) {
  const p = v.pair!;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const st = matesOf(p, me.id).includes(c.id) ? "pair" : p.asks.some((x) => x.from === me.id && x.to === c.id) ? "sent" : p.asks.some((x) => x.from === c.id && x.to === me.id) ? "got" : "none";
  const go = async (act: PairAct) => {
    setBusy(true);
    const r = await w_pair(me.id, c.id, act).catch(() => null);
    setAsk(false);
    toast.show(r?.ok ? (act === "ask" && r.data.st === "pair" ? T.did.pair : T.did[act]) : whyText(r ? r.reason : undefined, T.fail));
    await onDone();
    setBusy(false);
  };
  const btn = (act: PairAct, label: string, o: { pri?: boolean; off?: boolean; on?: () => void } = {}) => (
    <Button key={act} data-k={o.pri ? "btn pri" : "btn"} tone={o.pri ? "solid" : undefined} disabled={busy || o.off} aria-label={T.aria(label, c.name)} onClick={o.on ?? (() => void go(act))} data-testid={`pair-${act}`}>
      {label}
    </Button>
  );
  const full = usedOf(p, me.id) >= p.n;
  if (at === "list") {
    if (st !== "sent" && st !== "got") return null;
    return (
      <div className={css.pair}>
        <small>{T[st]}</small>
        {st === "got" ? [btn("yes", T.yes, { pri: true, off: full }), btn("no", T.no)] : null}
      </div>
    );
  }
  if (st === "none" && c.body === "dead") return null;
  const note = st === "got" ? T.gotPop : st === "sent" ? T.sent : st === "none" && full ? T.full : "";
  return (
    <div className={css.pairPop} data-testid="pair-pop">
      <small>{note || T.head(me.name, matesOf(p, me.id).length, p.n)}</small>
      {st === "none" ? btn("ask", c.mine ? T.own : T.ask, { off: full }) : st === "sent" ? btn("cancel", T.cancel) : st === "pair" ? btn("end", T.end, { on: () => setAsk(true) }) : null}
      {ask ? (
        <Dialog open onClose={() => setAsk(false)} title={T.endAsk(me.name, c.name)} testId="pair-end-box">
          <p>{T.endBody}</p>
          <div className={bagCss.acts}>
            <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go("end")} data-testid="pair-end-yes">
              {T.end}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(false)}>
              {WT.cancel}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
