"use client";
/**
 * 전투의 겉(W8-① · 시안 World-Battle · D11-W8-1) — 대화 속 라운드 카드 · 대화창 위 얇은 막대.
 * - 카드 하나 = 라운드 하나. 앞 라운드의 결과는 다음 카드 맨 위에, 마지막 라운드의 결과는 자기 카드에 나와요(스킬을 쓴 라운드면 스킬 카드들 뒤에 새 카드로). 지난 카드는 결과만 남기고 접어요.
 * - 누가 무엇을 냈는지는 결과가 나기 전에 어디에도 없어요 — "선택 완료"만(GM도 · P4).
 * - 적 칸을 누르면 공격 대상이 돼요(행동 줄과 같은 값 — Talk가 들고 있어요). 구경꾼 · 관전에게는 누르는 것이 없어요.
 * - 막대는 이 방을 보는 모두에게 · [전투 일시정지]는 GM 모드에게만. 시간이 0이 되면 [시간 끝]을 한 번 보내요(볼 때 계산).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import { turnsIn, type BattleCard, type BLine } from "@/lib/world/battleCard";
import type { Act } from "@/lib/world/engine/run";
import { FT } from "@/lib/world/textBattle";
import { BDT } from "@/lib/world/textBody";
import { SPT } from "@/lib/world/textSpar";
import type { MsgLine, PlayRoom } from "@/lib/world/types";
import type { CardWho } from "./RunCards";
import { useLeftMs } from "./playClock";
import { AilMarks } from "./AilMarks";
import css from "./battle.module.css";
import styles from "./lines.module.css";
import play from "./play.module.css";

const T = FT.card;
const secs = (ms: number) => Math.ceil(ms / 1000);
/** 머리글 — 전투면 라운드 · 대련이면 두 사람과 턴(W8-③-나) */
const headOf = (c: BattleCard) => (c.spar ? SPT.title(c.round, c.spar.max, c.party[0]?.n ?? "", c.party[1]?.n ?? "") : FT.head(c.round));
/** 카드의 자리(막대를 누르면 여기로) */
const anchor = (c: BattleCard) => `bt-${c.run}-${c.block}-${c.round}`;

function Lines({ list, title, testId }: { list: BLine[]; title: string; testId: string }) {
  if (!list.length) return null;
  return (
    <div className={css.log} data-k="blog" data-testid={testId}>
      <b>{title}</b>
      <ul>
        {list.map((l, i) => (
          <li key={i} data-c={l.c}>
            {/* 스킬 그림은 2026-12-26부터 스킬 카드에 — 그 앞에 적힌 카드의 줄에만 남아 있어요 */}
            {l.pic ? <CroppedImage img={{ file: l.pic }} ratio={16 / 9} className={css.skillPic} /> : null}
            {l.t}
          </li>
        ))}
      </ul>
    </div>
  );
}
const Bar = ({ v, max, foe }: { v: number; max: number; foe?: boolean }) => (
  <span className={css.bar} data-foe={foe ? "1" : undefined} aria-hidden="true">
    <i style={{ width: `${Math.min(100, Math.max(0, (v / Math.max(1, max)) * 100))}%` }} />
  </span>
);

export function BattleCardView({ c, who }: { c: BattleCard; who: CardWho }) {
  const live = c.st === "wait" || c.st === "pause";
  const bt = who.bt && who.bt.round === c.round && who.bt.block === c.block && live ? who.bt : null;
  const canAim = !c.spar && !!bt?.view.mine.some((m) => !m.out && !m.side); // 변이한 캐릭터는 행동 줄에서 상대를 골라요(W8-②-나)
  const tag = c.st === "wait" ? T.live : c.st === "pause" ? T.paused : c.st === "over" ? c.spar ? `${T.over} · ${SPT.won(c.spar.win ?? "")}` : `${FT.endOf(c.end ? FT.end[c.end] : "")}` : c.st === "void" ? T.void : T.over;
  const { all, done: inN } = turnsIn(c);
  return (
    <div id={live ? anchor(c) : undefined} className={`${styles.rcard} ${css.card}`} data-k="rcard" data-st={live ? "wait" : c.st} data-testid="battle-card">
      <div className={styles.rhead}>
        <Icon name="sword" size={18} />
        <b>{headOf(c)}</b>
        <em data-testid="battle-tag">
          {tag}
          {live ? ` · ${T.inN(inN, all)}` : ""}
        </em>
      </div>
      <Lines list={c.prev} title={c.spar ? SPT.prev(c.round) : T.prev(c.round)} testId="battle-prev" />
      {c.st !== "done" ? (
        <>
          {canAim ? <p className={styles.rmu}>{T.hint}</p> : null}
          {c.spar ? <p className={styles.rmu} data-testid="spar-sub">{SPT.sub(c.spar.real, c.spar.max)}</p> : null}
          {c.foes.length ? <div className={css.grid} role="group" aria-label={T.foe}>
            {c.foes.map((f) => {
              const dead = f.hp <= 0 || f.off === true;
              const on = bt?.aim === f.id;
              const body = (
                <>
                  {f.pic ? <CroppedImage img={{ file: f.pic }} ratio={16 / 9} crop={f.fit?.crop} className={css.pic} /> : null}
                  <b>{f.n}</b>
                  {f.mut ? <small data-testid="battle-mut">{BDT.tag(f.mut)}</small> : null}
                  <AilMarks list={f.ails ?? []} />
                  <Bar v={f.hp} max={f.max} foe />
                  {live && f.ch && !dead ? <em>{f.in ? T.st.in : T.st.think}</em> : null}
                  <small>{f.off ? T.st.gone : dead ? T.foeDown : T.hp(f.hp, f.max)}</small>
                  <small>{T.atk(f.atk, f.atkN)}</small>
                  {f.pet ? <small data-testid="battle-pet">{T.pet(f.pet.n, f.pet.hp, f.pet.max)}</small> : null}
                  {f.fx?.map((t, i) => <small key={i}>{t}</small>)}
                </>
              );
              return canAim && !dead ? (
                <button key={f.id} type="button" className={css.foe} data-k="bfo" aria-pressed={on} aria-label={`${T.aim(f.n, on)} · ${T.hp(f.hp, f.max)}`} onClick={() => bt!.onAim(on ? null : f.id)} data-testid={`battle-foe-${f.id}`}>
                  {body}
                </button>
              ) : (
                <div key={f.id} className={css.foe} data-k="bfo" data-dead={dead ? "1" : undefined} data-me={who.mine.some((m) => m.id === f.ch) ? "1" : undefined} data-testid={`battle-foe-${f.id}`}>
                  {body}
                </div>
              );
            })}
          </div> : null}
          <div className={css.grid} role="group" aria-label={c.spar ? SPT.people : T.ally}>
            {c.party.map((p) => (
              <div key={p.id} className={css.ally} data-k="bpa" data-st={p.st} data-me={who.mine.some((m) => m.id === p.id) ? "1" : undefined} data-testid={`battle-ally-${p.id}`}>
                <b>{p.n}</b>
                {p.mut ? <small>{BDT.tag(p.mut)}</small> : null}
                <AilMarks list={p.ails ?? []} />
                {p.bars.map((b) => (
                  <span key={b.k}>
                    <Bar v={b.v} max={100} />
                    <small>{T.bar(b.n, b.v)}</small>
                  </span>
                ))}
                {p.dealt !== undefined ? <small data-testid={`spar-dealt-${p.id}`}>{SPT.dealt(p.dealt)}</small> : null}
                {p.pet ? (
                  <span data-testid="battle-pet">
                    <Bar v={p.pet.hp} max={p.pet.max} />
                    <small>{T.pet(p.pet.n, p.pet.hp, p.pet.max)}</small>
                  </span>
                ) : null}
                {live || p.st !== "think" ? <em>{T.st[p.st]}</em> : null}
              </div>
            ))}
          </div>
          {c.spar?.bets.some((x) => x.t !== SPT.nothing) ? <p className={styles.rmu} data-testid="spar-bets">{`${SPT.staked} · ${c.spar.bets.map((x) => SPT.bet(x.n, x.t)).join(" / ")}`}</p> : null}
        </>
      ) : null}
      <Lines list={c.res} title={c.spar ? SPT.res(c.round) : T.res(c.round)} testId="battle-res" />
    </div>
  );
}

/** 그 방에서 지금 하는 전투 — 가장 뒤의 라운드 카드가 진행 중일 때만 */
export function liveBattle(list: readonly MsgLine[]): BattleCard | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i]!.flow;
    if (f?.t === "battle") return f.st === "wait" || f.st === "pause" ? f : null;
  }
  return null;
}
export function BattleTop({ room, c, gm, onTick, onAnswer }: { room: PlayRoom; c: BattleCard | null; gm: boolean; onTick: () => void; onAnswer: (block: string, act: Act, char: string | null) => Promise<void> }) {
  return !c || room.done_at ? null : <Top key={`${c.run}:${c.round}:${c.ends}`} c={c} gm={gm} onTick={onTick} onAnswer={onAnswer} />;
}
function Top({ c, gm, onTick, onAnswer }: { c: BattleCard; gm: boolean; onTick: () => void; onAnswer: (block: string, act: Act, char: string | null) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const left = useLeftMs(c.ends, onTick) ?? c.left ?? 0;
  const paused = c.st === "pause";
  const turns = turnsIn(c);
  const turn = async () => {
    setBusy(true);
    await onAnswer(c.block, { t: "pause", on: !paused }, null);
    setBusy(false);
  };
  return (
    <div className={`${play.fr} ${css.top}`} data-k="fr btop" data-testid="battle-top">
      <button type="button" aria-label={T.go} onClick={() => document.getElementById(anchor(c))?.scrollIntoView({ block: "center" })} data-testid="battle-go">
        <Icon name="sword" size={16} />
        <b>{headOf(c)}</b>
        <span role="timer" aria-live="off" data-testid="battle-left">
          {paused ? `${T.paused} · ` : ""}
          {T.left(secs(left))} · {T.inN(turns.done, turns.all)}
        </span>
      </button>
      {gm ? (
        <Button data-k="btn" disabled={busy} onClick={() => void turn()} data-testid="battle-pause">
          {c.spar ? (paused ? SPT.resume : SPT.pause) : paused ? T.resume : T.pause}
        </Button>
      ) : null}
    </div>
  );
}
