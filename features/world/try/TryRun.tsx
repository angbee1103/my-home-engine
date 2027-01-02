"use client";
/** 시험 중의 가운데(W9-⑤-나) — 대화 · 카드 · 전투 줄은 **플레이 화면의 부품 그대로**예요. 부르는 곳만 서버 대신 이 브라우저의 엔진(useTry) */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import type { ListKind } from "@/lib/world/keys";
import { dieText } from "@/lib/world/rollRules";
import { PT } from "@/lib/world/textPlay";
import { TY } from "@/lib/world/textTry";
import { drawLook, windowOf } from "@/lib/world/try/panel";
import { roomOf } from "@/lib/world/try/state";
import { shown, type Shown } from "@/lib/world/try/view";
import type { MsgLine, PlayRoom } from "@/lib/world/types";
import gm from "../gm/gm.module.css";
import { BattleBar } from "../play/BattleBar";
import { BattleTop, liveBattle } from "../play/BattleCards";
import { Line, type Acts } from "../play/Line";
import play from "../play/play.module.css";
import { PlayClock } from "../play/playClock";
import type { CardWho } from "../play/RunCards";
import { TimerHead } from "../play/TimerHead";
import { PickName } from "../PickName";
import { SideTabs, type Side } from "../gm/GmFrame";
import { TryActs } from "./TryActs";
import css from "./try.module.css";
import type { Try } from "./useTry";

const no = async () => false;
const nil = async () => undefined;
/** 지금 모습 — 가운데와 옆 칸이 같이 봐요 */
export function useShown(t: Try): { v: Shown; who: string; setWho: (id: string) => void } | null {
  const [who, setWho] = useState("");
  const { se, st } = t;
  const v = useMemo(() => (se && st ? shown(se.w, st, who || null, se.c) : null), [se, st, who]);
  if (!v) return null;
  const now = v.chars.some((c) => c.id === who) ? who : (v.chars.find((c) => c.body !== "dead")?.id ?? v.chars[0]?.id ?? "");
  return { v, who: now, setWho };
}

/** 머리줄 — 어디 · 언제 · 되돌리기 */
export function TryHead({ t, v, side, setSide }: { t: Try; v: Shown; side: Side; setSide: (s: Side) => void }) {
  return (
    <>
      <span className={gm.mark}>{TY.badge}</span>
      <b className={css.at} data-testid="try-at">{[v.place?.name ?? TY.noPlace, v.day, v.tz].filter(Boolean).join(" · ")}</b>
      <SideTabs side={side} set={setSide} labels={TY.runSides} />
      <div className={css.ctl}>
        <Button disabled={!t.canUndo} onClick={t.undo} data-testid="try-undo">{TY.undo}</Button>
        <Button onClick={t.restart} data-testid="try-again">{TY.again}</Button>
        <Button onClick={t.stop} data-testid="try-stop">{TY.stop}</Button>
      </div>
    </>
  );
}

export function TryRun({ t, v, who, setWho, boardId }: { t: Try; v: Shown; who: string; setWho: (id: string) => void; boardId: string }) {
  const toast = useToast();
  const narrow = useNarrow();
  const st = t.st!;
  const { x } = v;
  const lines = useMemo(() => st.lines.filter((l) => l.room === st.at).map((l) => l.l), [st]);
  const { answer, act } = t;
  const acts = useMemo<Acts>(() => {
    const win = (n: string | null) => void (n && toast.show(TY.opens(n)));
    return { hold: () => undefined, edit: no, del: no, open: () => undefined, face: () => undefined, trade: nil, ask: nil, answer, tick: () => undefined, nums: () => undefined, mpc: (c) => win(windowOf(c)), board: (c) => win(windowOf(c)), base: (c) => win(windowOf(c)), quest: () => win(TY.win.quests), letter: () => win(TY.win.letter), dex: () => win(TY.win.dex), handOpen: async () => win(TY.win.dex) };
  }, [answer, toast]);

  /* 전투 */
  const [aimAt, setAimAt] = useState<{ of: string; id: string | null }>({ of: "", id: null });
  const [fighter, setFighter] = useState<string | null>(null);
  const battle = useMemo(() => liveBattle(lines), [lines]);
  const of = battle ? `${battle.run}:${battle.block}` : "";
  const aim = aimAt.of === of ? aimAt.id : null;
  const setAim = useCallback((id: string | null) => setAimAt({ of, id }), [of]);
  const bt = battle && v.battle && v.battle.round === battle.round && v.battle.block === battle.block ? { view: v.battle, block: v.battle.block, round: v.battle.round, aim, onAim: setAim } : null;
  const fighters = bt?.view.mine.filter((m) => !m.out) ?? [];
  const me = fighters.find((m) => m.id === fighter && !m.act) ?? fighters.find((m) => !m.act) ?? fighters.find((m) => m.id === fighter) ?? fighters[0];

  const draws = [...new Map(lines.flatMap((l) => (l.flow?.t === "gacha" && l.flow.st === "open" ? [[`${l.flow.table}:${l.flow.n}:${l.flow.place}`, l.id] as const] : []))).values()].join(",");
  const alive = v.chars.filter((c) => c.body !== "dead");
  const cardWho: CardWho = { mine: alive, gm: true, room: alive, at: st.at, place: v.place?.id ?? "", draws, bt, draw: { look: (line) => drawLook(st, x, line), go: (line, char) => void act({ t: "draw", line, char }) } };
  const room: PlayRoom = { id: st.at, name: v.name, mode: "all", hidden: false, done_at: null, last_at: "", chars: roomOf(st, st.at).chars, by: null, by_gm: true, mine: true, manage: true, unread: 0, place: v.place, move: true, tz: v.tz };

  const box = useRef<HTMLDivElement>(null);
  const last = lines.at(-1)?.id ?? "";
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = 0; }, [last, st.at]);
  const nameOf = (id: string) => st.sheets.get(id)?.name ?? "";
  return (
    <PlayClock value={st.now}>
      <div className={css.run} data-testid="try-run">
        {v.rooms.length > 1 ? <div className={css.rooms}><small>{TY.rooms}</small><PickName label={TY.rooms} value={st.at} options={v.rooms.map((r) => ({ id: r.id, n: r.n, sub: TY.roomOf(r.place, r.people.join(", ")) }))} onPick={t.see} testId="try-room" /></div> : null}
        <TimerHead room={room} lines={lines} gm onTick={acts.tick} onDone={acts.tick} stopBy={() => act({ t: "timer" })} />
        <BattleTop room={room} c={battle} gm onTick={acts.tick} onAnswer={answer} />
        <div className={`${play.fr} ${play.logBox}`} data-k="fr">
          <div ref={box} className={play.log} data-play="1" tabIndex={0} role="log" aria-label={TY.log} data-testid="try-log">
            <div className={play.lines}>
              {lines.map((l) =>
                l.gm?.entry === TY.mark ? <Mark key={l.id} l={l} boardId={boardId} worldId={t.worldId} /> : l.kind === "sys" && l.scope === "gm" ? <p key={l.id} className={css.note}>{l.text}</p> : (
                  <Line key={l.id} l={l} mine={false} day={null} narrow={narrow} acts={acts} canHold={false} canEdit={false} canDel={null} canOpen={false} only={l.scope === "chars" ? PT.onlyTo(l.to.map(nameOf).join(" · ")) : ""} called={false} canTrade cardWho={cardWho} dayRules={x.wk.dayRules} myVotes={v.votes} />
                ),
              )}
              {lines.length < 2 && !t.ask ? <p className={play.mid}>{TY.empty}</p> : null}
            </div>
          </div>
        </div>
        <div className={css.dock}>
          {t.ask ? <AskBox t={t} /> : null}
          {bt && me && !t.ask ? <div data-play="1"><BattleBar bt={bt.view} me={me} mine={fighters} onMe={setFighter} aim={aim} onAim={setAim} onAnswer={answer} /></div> : null}
          <TryActs key={battle ? "b" : "f"} t={t} v={v} who={who} setWho={setWho} fold={!!battle} />
        </div>
      </div>
    </PlayClock>
  );
}

/** 시험에서만 나오는 GM 한 줄 — 덜 채운 항목이면 그 항목으로(새 탭 — 시험은 그대로 둬요) */
function Mark({ l, boardId, worldId }: { l: MsgLine; boardId: string; worldId: string }) {
  const [kind, id] = (l.gm?.block ?? "").split(":") as [ListKind | "place" | "", string | undefined];
  const href = !kind || !id ? "" : kind === "place" ? `${ROUTES.worldPlaces(boardId, worldId)}?it=${encodeURIComponent(id)}` : `${ROUTES.worldLists(boardId, worldId)}?kind=${kind}&it=${encodeURIComponent(id)}`;
  return (
    <p className={css.note} data-testid="try-note">
      {l.text}
      {href ? <> <a href={href} target="_blank" rel="noopener">{TY.stubSee}</a></> : null}
    </p>
  );
}
/** "매번 고르기" — 정하면 이어서 돌아요 */
function AskBox({ t }: { t: Try }) {
  const { ask } = t.ask!;
  const A = TY.ask;
  return (
    <div className={css.ask} role="group" aria-label={TY.lucks.ask} data-testid="try-ask">
      {ask.t === "judge" ? (
        <>
          <b>{A.judge(ask.x.who, ask.x.label)}</b>
          <small>{A.dc(ask.x.dc, ask.x.plus, ask.x.need, dieText(ask.x.die))}</small>
          {!ask.x.can.ok || !ask.x.can.fail ? <small>{A.never(!ask.x.can.ok)}</small> : null}
          <div>
            <Button tone="solid" onClick={() => t.reply({ j: "ok" })} data-testid="ask-ok">{A.ok}</Button>
            <Button onClick={() => t.reply({ j: "fail" })} data-testid="ask-fail">{A.fail}</Button>
            <Button onClick={() => t.reply({ j: "roll" })} data-testid="ask-roll">{A.roll}</Button>
            <Button onClick={t.cancel}>{A.back}</Button>
          </div>
        </>
      ) : (
        <>
          <b>{ask.x.head}</b>
          <small>{A.pick}</small>
          <div>
            {ask.x.opts.map((o, i) => <Button key={i} onClick={() => t.reply({ p: i })} data-testid="ask-opt">{o.t} · {A.pct(o.p)}</Button>)}
            <Button onClick={() => t.reply({ p: null })} data-testid="ask-roll">{A.roll}</Button>
            <Button onClick={t.cancel}>{A.back}</Button>
          </div>
        </>
      )}
    </div>
  );
}
