"use client";
/**
 * 진입의 카드(W4-① · 시안 World-Play · World-Cards `SECS`) — 선택지 카드 · 판정 카드 · 이야기 블록의 글(굵게 · 색).
 * 카드는 고른 · 굴린 뒤에도 그 자리에 결과를 남겨요(서버가 고친 모습이 실시간 "고침"으로 와요). 누를 수 있나는 화면이 짐작만 하고, 마지막 답은 서버예요.
 * GM 덧칸(숫자 · 성공 기준)은 읽는 문으로만 와요 — 실시간으로 막 온 카드에는 없어서 [숫자 보기]로 그 방을 새로 받아요.
 * data-k = 디자인 테마가 모양을 입히는 자리(look-*.module.css).
 */
import type { BattleView } from "@/lib/world/battleCard";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { Rich } from "@/lib/world/engine/blocks";
import type { Act } from "@/lib/world/engine/run";
import type { ChoiceCard, GiveCard, GmNote, JudgeCard, JudgeRoll } from "@/lib/world/runCards";
import { HT } from "@/lib/world/textHappen";
import { RES_NAME, ROLL_KIND_NAME, RT } from "@/lib/world/textRun";
import type { PlayChar } from "@/lib/world/types";
import styles from "./lines.module.css";

/** 글 조각(굵게 · 테마 색 넷) — 태그를 받지 않아서 글자로만 그려요 */
export function RichText({ runs }: { runs: readonly Rich[] }) {
  return (
    <>
      {runs.map((r, i) =>
        r.b || r.c ? (
          <span key={i} className={styles.rich} data-b={r.b ? "1" : undefined} data-c={r.c}>
            {r.t}
          </span>
        ) : (
          <span key={i}>{r.t}</span>
        ),
      )}
    </>
  );
}

/** 카드를 누르는 사람이 될 수 있는 것 — mine = 이 방에 든 살아 있는 내 캐릭터 · gm = GM 쪽인가 · room = 이 방의 살아 있는 캐릭터(방에서 정한 사람 고르기) · at · place = 이 방과 지금 장소의 번호(뽑기 카드 — W7-⑤) · draws = 지금 누르는 뽑기 카드의 번호들(같은 뽑기가 여럿이면 가장 새 것만 — 지난 카드마다 서버에 묻지 않게) */
export type CardWho = { /** 대련에 걸 수 있는 세계인가(W8-③-나) */ dare?: boolean; mine: PlayChar[]; gm: boolean; room: PlayChar[]; at: string; place: string; draws: string;
  /** 전투(W8-①) — 내 행동 줄의 것(그 사람에게만)과 고른 공격 대상 */ bt?: { view: BattleView; block: string; round: number; aim: string | null; onAim: (id: string | null) => void } | null };
type Answer = (block: string, act: Act, char: string | null) => Promise<void>;

/** 남은 초(1초마다) — 0이 되면 한 번 onEnd */
function useLeft(ends: string | null, onEnd: () => void): number | null {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    if (!ends) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ends]);
  const left = ends ? Math.max(0, Math.ceil((Date.parse(ends) - now) / 1000)) : null;
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      onEnd();
    }
  }, [left, onEnd]);
  return left;
}

export function ChoiceCardView({ c, who, can, onAnswer, onTick }: { c: ChoiceCard; who: CardWho; can: boolean; onAnswer: Answer; onTick: () => void }) {
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const left = useLeft(wait ? c.ends : null, onTick);
  // 고를 사람: 누른 사람(내 캐릭터면 그 캐릭터 · GM이 누른 것이면 GM 쪽) / 다수결(아직 안 고른 내 캐릭터 하나씩)
  const voter = c.who === "major" ? who.mine.find((m) => c.voters.some((x) => x.id === m.id) && !c.votes.some((x) => x.id === m.id)) ?? who.mine.find((m) => c.voters.some((x) => x.id === m.id)) : undefined;
  const as: { char: string | null } | null = !wait || !can ? null : c.who === "presser" ? (c.by ? (who.mine.some((m) => m.id === c.by!.id) ? { char: c.by.id } : null) : who.gm ? { char: null } : null) : voter ? { char: voter.id } : null;
  const pick = async (n: number) => {
    if (!as) return;
    setBusy(true);
    await onAnswer(c.block, { t: "pick", n }, as.char);
    setBusy(false);
  };
  const mineVote = voter ? c.votes.find((x) => x.id === voter.id)?.pick : undefined;
  return (
    <div className={styles.rcard} data-k="rcard" data-st={c.st} data-testid="choice-card">
      <div className={styles.rhead}>
        <Icon name="rule" size={18} />
        <b>{c.q || RT.choice}</b>
        <em data-testid="choice-who">{c.who === "major" ? RT.byMajor : c.by ? RT.byPresser(c.by.n) : RT.byGm}</em>
      </div>
      <div className={styles.ropts} role="group" aria-label={c.q || RT.choice}>
        {c.opts.map((o) => {
          const chosen = c.pick === o.n;
          return (
            <button
              key={o.n}
              type="button"
              data-k="btn"
              aria-pressed={chosen || mineVote === o.n}
              disabled={busy || !as || !!o.lock}
              onClick={() => void pick(o.n)}
              data-testid={`choice-opt-${o.n}`}
              data-lock={o.lock !== undefined ? "1" : undefined}
            >
              <span>{o.t}</span>
              {o.lock !== undefined ? (
                <small>
                  <Icon name="lock" size={12} /> {o.lock || RT.lockedOpt}
                </small>
              ) : null}
              {c.who === "major" && c.votes.some((v) => v.pick === o.n) ? <small>{c.votes.filter((v) => v.pick === o.n).map((v) => v.n).join(" · ")}</small> : null}
            </button>
          );
        })}
      </div>
      {c.who === "major" && wait ? <p className={styles.rmu}>{RT.votes(c.votes.length, c.voters.length)}</p> : null}
      {c.tie && wait ? <p className={styles.rmu} data-testid="choice-tie">{RT.tie}</p> : null}
      {left !== null && wait ? <p className={styles.rmu} data-testid="choice-left">{RT.timeLeft(left)}</p> : null}
      {!wait ? <p className={styles.rmu} data-testid="choice-st">{c.st === "void" ? RT.void : c.st === "time" ? RT.timeUp : RT.done}</p> : null}
    </div>
  );
}

/** 한 사람의 굴림 — 숫자가 있으면(계산까지 · 숨기지 않은 판정) 계산 · 결과 */
function RollRow({ r }: { r: JudgeRoll }) {
  return (
    <li data-testid="judge-roll">
      <b>{r.n}</b>
      {r.dice && r.total !== null ? <span>{RT.calc(r.dice, r.stat ?? 0, r.bonus ?? 0, r.total)}</span> : null}
      {r.res ? <em data-res={r.res}>{RES_NAME[r.res]}</em> : null}
    </li>
  );
}

export function JudgeCardView({ j, gm, who, can, onAnswer, onNums }: { j: JudgeCard; gm: GmNote | null | undefined; who: CardWho; can: boolean; onAnswer: Answer; onNums: () => void }) {
  const [busy, setBusy] = useState(false);
  const wait = j.st === "wait";
  const go = async (act: Act, char: string | null) => {
    setBusy(true);
    await onAnswer(j.block, act, char);
    setBusy(false);
  };
  const label = j.label || ROLL_KIND_NAME[j.kind];
  const needMine = wait && can && j.mode === "each" ? who.mine.filter((m) => j.need.some((x) => x.id === m.id)) : [];
  const joinMine = wait && can && j.mode === "coop" ? who.mine.find((m) => !j.joined.some((x) => x.id === m.id)) : undefined;
  // 방에서 정한 사람: 그 방의 행동하는 사람 · GM 쪽이 골라요
  const chooser = wait && can && j.mode === "picked" && (who.gm || who.mine.length > 0) ? (who.mine[0]?.id ?? null) : undefined;
  const who1 = j.rolls.map((r) => r.n).join(" · ");
  return (
    <div className={styles.rcard} data-k="rcard" data-st={j.st} data-res={j.res ?? undefined} data-testid="judge-card">
      <div className={styles.rhead}>
        <Icon name="dice" size={18} />
        <b>{RT.judge(label)}</b>
        {j.dc !== null ? <em>{RT.goal(j.dc)}</em> : null}
        {j.die ? <em>{j.die}</em> : null}
      </div>
      {j.mode === "each" ? <p className={styles.rmu}>{RT.rule[j.rule]}</p> : null}
      {j.rolls.length && !j.hidden ? <ul className={styles.rrolls}>{j.rolls.map((r, i) => <RollRow key={`${r.id}-${i}`} r={r} />)}</ul> : null}
      {j.hidden && !wait ? <p className={styles.rmu} data-testid="judge-hidden">{who1 ? RT.hidden(who1) : RT.hiddenShort}</p> : null}
      {j.res && !wait ? (
        <p className={styles.rres} data-res={j.res} data-testid="judge-res">
          {RES_NAME[j.res]}
        </p>
      ) : null}
      {wait && j.mode === "each" && j.need.length ? <p className={styles.rmu}>{RT.waitEach(j.need.map((x) => x.n).join(" · "))}</p> : null}
      {wait && j.mode === "coop" ? <p className={styles.rmu}>{RT.coopNeed(j.joined.length, j.coop)}</p> : null}
      {needMine.length || joinMine || chooser !== undefined ? (
        <div className={styles.racts}>
          {needMine.map((m) => (
            <Button key={m.id} data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go({ t: "roll" }, m.id)} data-testid="judge-roll-btn">
              {who.mine.length > 1 ? `${m.name} · ${RT.roll}` : RT.roll}
            </Button>
          ))}
          {joinMine ? (
            <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go({ t: "join" }, joinMine.id)} data-testid="judge-join">
              {RT.joinCoop}
            </Button>
          ) : null}
          {chooser !== undefined ? (
            <>
              <span className={styles.rmu}>{RT.pickWho}</span>
              {who.room.map((c) => (
                <Button key={c.id} data-k="btn" disabled={busy} onClick={() => void go({ t: "choose", char: c.id }, who.mine.length ? chooser : null)} data-testid="judge-pick">
                  {c.name}
                </Button>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
      {j.st === "void" ? <p className={styles.rmu}>{RT.void}</p> : null}
      {who.gm && j.st === "done" && (j.hidden || j.dc === null) ? (
        gm && gm.t === "judge" ? (
          <div className={styles.rgm} data-testid="judge-gm">
            <small>{RT.gmNums}</small>
            <span>
              {RT.goal(gm.judge.dc)} · {gm.judge.die}
            </span>
            <ul className={styles.rrolls}>
              {gm.judge.rolls.map((r, i) => (
                <li key={`${r.id}-${i}`}>
                  <b>{r.n}</b>
                  <span>{RT.calc(r.dice, r.stat, r.bonus, r.total)}</span>
                  <em data-res={r.res}>{RES_NAME[r.res]}</em>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Button data-k="btn" onClick={onNums} data-testid="judge-gm-show">
            {RT.gmShow}
          </Button>
        )
      ) : null}
    </div>
  );
}

/**
 * 얻기 · 잃기 · 효과 카드(W4-② · 시안 World-Cards "얻기 · 잃기 · 효과") — 받을 사람 정하기(이름 단추 · 방에 든 누구든 · GM도) → 그 자리에 결과.
 * 화폐 잔액 · 가방 칸 수는 카드에 없어요(Y53 — 주인은 상태 칸의 돈에서 봐요)
 */
export function GiveCardView({ g, who, can, onAnswer }: { g: GiveCard; who: CardWho; can: boolean; onAnswer: Answer }) {
  const [busy, setBusy] = useState(false);
  const wait = g.st === "wait";
  // 고르는 사람: 이 방에 든 살아 있는 내 캐릭터(첫 캐릭터로) · 없으면 GM 쪽
  const chooser = wait && can && (who.mine.length > 0 || who.gm) ? (who.mine[0]?.id ?? null) : undefined;
  const pick = async (char: string) => {
    if (chooser === undefined) return;
    setBusy(true);
    await onAnswer(g.block, { t: "choose", char }, chooser);
    setBusy(false);
  };
  const waitText = g.act === "lose" ? HT.card.waitLose : g.act === "fx" ? HT.card.waitFx : HT.card.wait;
  return (
    <div className={styles.rcard} data-k="rcard" data-st={g.st} data-testid="give-card" data-act={g.act}>
      <div className={styles.rhead}>
        <Icon name={g.act === "fx" ? "sparkle" : g.act === "quest" ? "wTodo" : g.act === "letter" ? "mail" : "inbox"} size={18} />
        <b data-testid="give-head">{g.head || HT.card.head[g.act]}</b>
        {wait ? <em>{HT.card.waitTag}</em> : null}
      </div>
      {wait ? <p className={styles.rmu}>{`${waitText} · ${HT.card.pickHint}`}</p> : null}
      {g.rows.length ? (
        <ul className={styles.rrolls}>
          {g.rows.map((r) => (
            <li key={r.id} data-testid="give-row">
              <b>{r.n}</b>
              <span>{r.t}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {g.st === "done" && !g.rows.length ? <p className={styles.rmu}>{HT.card.none}</p> : null}
      {g.st === "void" ? <p className={styles.rmu}>{HT.card.voided}</p> : null}
      {wait && chooser !== undefined ? (
        <div className={styles.racts}>
          {g.cands.map((c) => (
            <Button key={c.id} data-k="btn" disabled={busy} onClick={() => void pick(c.id)} data-testid="give-pick">
              {c.n}
            </Button>
          ))}
        </div>
      ) : wait ? (
        <p className={styles.rmu}>{HT.card.noAct}</p>
      ) : null}
    </div>
  );
}
