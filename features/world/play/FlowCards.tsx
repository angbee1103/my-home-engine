"use client";
/**
 * 흐름 블록의 카드(W4-③ · 시안 World-Cards `sVote` `sPuzzle` `sTimer` · 엔딩 · 일차 띠) — 대화 속에 남는 카드.
 * - 투표: 익명이면 카드에 "누가 무엇을"이 없어요(GM도 개수만 — P4). 내 표는 진입 버튼 줄의 문이 나에게만 줘요(mine).
 * - 퍼즐: 정답은 GM 덧칸으로만 와요(GM 쪽 화면에만 한 줄). 틀린 답 · 맞힘은 방의 시스템 줄로 남아요.
 * - 제한시간: 남은 시간은 화면이 끝나는 때로 셈(서버를 안 불러요). 0이 되면 [시간 끝]을 한 번 보내요(볼 때 계산).
 * 누를 수 있나는 화면이 짐작만 하고, 마지막 답은 서버예요. data-k = 디자인 테마가 모양을 입히는 자리.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { Act } from "@/lib/world/engine/run";
import type { AskCard, BaseCard, BoardCard, LetterCard, QuestCard, RadioCard, EndingCard, MpcCard, PuzzleCard, SendCard, TimerCard, VoteCard } from "@/lib/world/flowCards";
import { ET } from "@/lib/world/textBase";
import { CMT, LT } from "@/lib/world/textLetter";
import { MT } from "@/lib/world/textMpc";
import { QT } from "@/lib/world/textQuest";
import { PLT } from "@/lib/world/textPlace";
import { FLOW } from "@/lib/world/limits";
import type { GmNote } from "@/lib/world/runCards";
import { FT, clock } from "@/lib/world/textFlow";
import { RT } from "@/lib/world/textRun";
import type { CardWho } from "./RunCards";
import { FitPic } from "../FitPic";
import { Shown } from "./Media";
import styles from "./lines.module.css";

type Answer = (block: string, act: Act, char: string | null) => Promise<void>;

/** 끝나는 때까지 남은 ms(1초마다) — 0이 되면 한 번 onEnd */
export function useLeftMs(ends: string | null, onEnd?: () => void): number | null {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    if (!ends) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ends]);
  const left = ends ? Math.max(0, Date.parse(ends) - now) : null;
  useEffect(() => {
    if (left === 0 && !fired.current && onEnd) {
      fired.current = true;
      onEnd();
    }
  }, [left, onEnd]);
  return left;
}

/* ── 투표 ── */

export function VoteCardView({ c, who, can, mine, onAnswer, onTick }: { c: VoteCard; who: CardWho; can: boolean; mine: { char: string; pick: number }[]; onAnswer: Answer; onTick: () => void }) {
  const T = FT.vote;
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const left = useLeftMs(wait && c.ends ? c.ends : null, onTick);
  // 내 표 — 공개면 카드의 줄에서, 익명이면 문이 나에게만 준 것에서
  const myPick = (id: string): number | undefined => (c.open ? c.picks.find((p) => p.id === id)?.pick : mine.find((m) => m.char === id)?.pick);
  const voters = who.mine.filter((m) => c.voters.some((v) => v.id === m.id));
  const actor = wait && can ? (voters.find((m) => myPick(m.id) === undefined) ?? voters[0]) : undefined;
  const send = async (act: Act, char: string | null) => {
    setBusy(true);
    await onAnswer(c.block, act, char);
    setBusy(false);
  };
  const total = Math.max(1, c.tally.reduce((a, b) => a + b, 0));
  const winNames = c.win.map((i) => c.opts.find((o) => o.n === i)?.t ?? "").filter(Boolean);
  const tags = [c.open ? T.open : T.anon, c.cand === "chars" ? T.chars : null, c.closeBy === "all" ? T.byAll : null, c.abst ? T.abst : null].filter((x): x is string => !!x);
  return (
    <div className={styles.rcard} data-k="rcard" data-st={c.st === "gm" ? "wait" : c.st} data-testid="vote-card">
      <div className={styles.rhead}>
        <Icon name="check" size={18} />
        <b>
          [{T.tag}] {c.q}
          {c.round > 1 ? ` ${T.again}` : ""}
        </b>
        {tags.map((t) => (
          <em key={t}>{t}</em>
        ))}
      </div>
      <div className={styles.ropts} role="group" aria-label={c.q || T.tag}>
        {c.opts.map((o) => {
          const n = c.tally[o.n] ?? 0;
          const names = c.open ? c.picks.filter((p) => p.pick === o.n).map((p) => p.n) : [];
          const won = !wait && c.win.includes(o.n);
          return (
            <button key={o.n} type="button" data-k="btn" aria-pressed={won || (actor !== undefined && myPick(actor.id) === o.n)} disabled={busy || !actor} onClick={() => actor && void send({ t: "vote", n: o.n }, actor.id)} data-testid={`vote-opt-${o.n}`}>
              <span>{o.t}</span>
              <span className={styles.vbar} aria-hidden="true">
                <i style={{ width: `${Math.round((n / total) * 100)}%` }} />
              </span>
              <small>
                {T.n(n)}
                {names.length ? ` · ${names.join(" · ")}` : ""}
              </small>
            </button>
          );
        })}
      </div>
      {c.abst && actor ? (
        <Button data-k="btn" disabled={busy} onClick={() => void send({ t: "vote", n: -1 }, actor.id)} data-testid="vote-skip">
          {T.skip}
        </Button>
      ) : null}
      {wait ? (
        <p className={styles.rmu} data-testid="vote-count">
          {T.voted(c.voted, c.voters.length)}
          {c.abstN ? ` · ${T.abstN(c.abstN)}` : ""}
          {left !== null ? ` · ${T.ends(clock(left))}` : ""}
        </p>
      ) : null}
      {wait && actor ? <p className={styles.rmu}>{T.mine(actor.name)}</p> : null}
      {wait && can && !voters.length && !who.gm ? <p className={styles.rmu}>{T.noChar}</p> : null}
      {c.st === "gm" ? (
        who.gm && can ? (
          <div className={styles.ropts} role="group" aria-label={T.gmPick} data-testid="vote-gm">
            <p className={styles.rmu}>{T.gmPick}</p>
            {c.win.map((i) => (
              <button key={i} type="button" data-k="btn" disabled={busy} onClick={() => void send({ t: "tie", n: i }, null)} data-testid={`vote-tie-${i}`}>
                {c.opts.find((o) => o.n === i)?.t}
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.rmu} data-testid="vote-gmwait">{T.gmWait}</p>
        )
      ) : null}
      {c.st === "done" ? (
        <p className={styles.rmu} data-testid="vote-result">
          {c.cand === "chars" ? T.picked(winNames.join(" · "), winNames.length > 1) : c.how === "rand" ? T.rand(winNames.join(" · ")) : T.result(winNames.join(" · "), c.tally[c.win[0] ?? 0] ?? 0)}
        </p>
      ) : null}
      {c.st === "void" ? <p className={styles.rmu}>{T.void}</p> : null}
    </div>
  );
}

/* ── 퍼즐 ── */

export function PuzzleCardView({ c, gm, who, can, onAnswer }: { c: PuzzleCard; gm: GmNote | null | undefined; who: CardWho; can: boolean; onAnswer: Answer }) {
  const T = FT.puzzle;
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  const wait = c.st === "wait";
  const actor = wait && can ? who.mine[0] : undefined;
  const send = async () => {
    if (!actor || !a.trim()) return;
    setBusy(true);
    await onAnswer(c.block, { t: "guess", a: a.trim() }, actor.id);
    setBusy(false);
    setA("");
  };
  const tag = c.st === "ok" ? T.ok : c.st === "fail" ? T.fail : c.st === "void" ? null : c.left === null ? T.free : T.left(c.left);
  return (
    <div className={styles.rcard} data-k="rcard" data-st={c.st === "ok" ? "done" : c.st} data-testid="puzzle-card">
      <div className={styles.rhead}>
        <Icon name="lock" size={18} />
        <b>
          [{T.tag}] {c.q}
        </b>
        {tag ? <em data-testid="puzzle-tag">{tag}</em> : null}
      </div>
      {/* GM에게만 — 정답(GM 덧칸) */}
      {gm && gm.t === "note" ? (
        <p className={styles.rmu} data-testid="puzzle-gm">
          {gm.text} · {RT.gmOnly}
        </p>
      ) : null}
      {c.hint ? (
        <>
          <Button data-k="btn" aria-expanded={hint} onClick={() => setHint((x) => !x)} data-testid="puzzle-hint-btn">
            {hint ? T.hintHide : T.hint}
          </Button>
          {hint ? <p className={styles.rmu} data-testid="puzzle-hint">{c.hint}</p> : null}
        </>
      ) : c.hintIn > 0 && wait ? (
        <p className={styles.rmu}>{T.hintAfter(c.hintIn)}</p>
      ) : null}
      {actor ? (
        <form
          className={styles.pin}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input value={a} maxLength={FLOW.puzzle.guess} onChange={(e) => setA(e.target.value)} placeholder={T.input} aria-label={T.input} data-testid="puzzle-input" />
          <Button type="submit" data-k="btn" disabled={busy || !a.trim()} data-testid="puzzle-send">
            {T.send}
          </Button>
        </form>
      ) : wait && can && !who.gm ? (
        <p className={styles.rmu}>{T.noChar}</p>
      ) : null}
      {c.st === "ok" && c.by ? <p className={styles.rmu} data-testid="puzzle-by">{T.by(c.by.n)}</p> : null}
      {c.st === "void" ? <p className={styles.rmu}>{T.void}</p> : null}
    </div>
  );
}

/* ── 제한시간 ── */

export function TimerCardView({ c, gm }: { c: TimerCard; gm: GmNote | null | undefined }) {
  const T = FT.timer;
  const left = useLeftMs(c.st === "run" ? c.ends : null);
  const tag = c.st === "run" ? T.run : c.st === "stop" ? T.stop : c.st === "end" ? T.end : T.void;
  return (
    <div className={styles.rcard} data-k="rcard" data-st={c.st === "run" ? "wait" : c.st === "void" ? "void" : "done"} data-testid="timer-card">
      <div className={styles.rhead}>
        <Icon name="clock" size={18} />
        <b>
          [{T.tag}] {c.label} · {T.secs(c.secs)}
        </b>
        <em data-testid="timer-tag">{tag}</em>
      </div>
      {gm && gm.t === "note" ? (
        <p className={styles.rmu} data-testid="timer-gm">
          {gm.text} · {RT.gmOnly}
        </p>
      ) : null}
      {c.st === "run" && c.show && left !== null ? (
        <div className={styles.tbar} role="timer" aria-label={T.left(clock(left))}>
          <i style={{ width: `${Math.min(100, Math.round((left / Math.max(1, c.secs * 1000)) * 100))}%` }} />
          <span>{T.left(clock(left))}</span>
        </div>
      ) : null}
      {c.st === "run" ? <p className={styles.rmu}>{c.lock ? T.lock : T.bound}</p> : null}
      {c.st === "stop" ? <p className={styles.rmu}>{T.stopped}</p> : null}
      {c.st === "end" ? <p className={styles.rmu}>{T.ended}</p> : null}
    </div>
  );
}

/* ── 엔딩 ── */

export function EndingCardView({ c }: { c: EndingCard }) {
  const T = FT.ending;
  return (
    <div className={`${styles.rcard} ${styles.ecard}`} data-k="rcard" data-st="done" data-testid="ending-card">
      <div className={styles.rhead}>
        <Icon name="sparkle" size={18} />
        <b>
          [{T.tag}] {c.name}
        </b>
      </div>
      {c.pic ? <FitPic file={c.pic} fit={c.fit} max={320} className={styles.epic} /> : null}
      {c.card ? <p className={styles.etx}>{c.card}</p> : null}
      <Shown c={c} who={c.name} />
      {c.extra ? <p className={styles.etx}>{c.extra}</p> : null}
      <p className={styles.rmu} data-testid="ending-to">
        {c.to === "presser" ? `${T.to.presser}${c.who.map((w) => w.n).join(" · ")}` : T.to[c.to]}
      </p>
    </div>
  );
}

/**
 * 떼어 보낼 사람 정하기(W5-① · [이동 · 방에서 정한 사람들] — "받을 사람 정하기"와 같은 틀 · D11-W5-1 6장 6번).
 * 방에 든 누구든(GM도) 여러 명을 골라 [보내기] — 한 명도 안 고르면 [보내기]가 막혀요. 다 고르면 방째 옮겨요(서버가 정해요).
 */
export function SendCardView({ c, who, can, onAnswer }: { c: SendCard; who: CardWho; can: boolean; onAnswer: Answer }) {
  const T = PLT.send;
  const [on, setOn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const chooser = wait && can && (who.mine.length > 0 || who.gm) ? (who.mine[0]?.id ?? null) : undefined;
  const go = async () => {
    if (chooser === undefined || !on.length) return;
    setBusy(true);
    await onAnswer(c.block, { t: "send", chars: on }, chooser);
    setBusy(false);
  };
  return (
    <div className={styles.rcard} data-k="rcard" data-st={c.st} data-testid="send-card">
      <div className={styles.rhead}>
        <Icon name="pin" size={18} />
        <b>{T.head(c.place)}</b>
        {wait ? <em>{T.wait}</em> : null}
      </div>
      {wait ? <p className={styles.rmu}>{T.hint}</p> : null}
      {c.st === "done" && c.sent.length ? <p className={styles.rmu}>{T.sent(c.sent.map((x) => x.n))}</p> : null}
      {c.st === "void" ? <p className={styles.rmu}>{T.voided}</p> : null}
      {wait && chooser !== undefined ? (
        <>
          <div className={styles.racts} role="group" aria-label={T.head(c.place)}>
            {c.cands.map((x) => {
              const is = on.includes(x.id);
              return (
                <Button key={x.id} data-k={is ? "btn pri" : "btn"} tone={is ? "solid" : "plain"} aria-pressed={is} disabled={busy} onClick={() => setOn((a) => (is ? a.filter((y) => y !== x.id) : [...a, x.id]))} data-testid="send-pick">
                  {x.n}
                </Button>
              );
            })}
          </div>
          <div className={styles.racts}>
            <Button data-k="btn pri" tone="solid" disabled={busy || !on.length} title={on.length ? undefined : T.pick} onClick={() => void go()} data-testid="send-go">
              {T.go}
            </Button>
          </div>
        </>
      ) : wait ? (
        <p className={styles.rmu}>{T.noAct}</p>
      ) : null}
    </div>
  );
}

/**
 * MPC 창 카드(W6-① · 시안 World-Cards sMpc) — 〈[상점] ○○의 상점〉 + [상점 열기]. 창을 닫아도 대화는 계속돼요 · 다시 누르면 다시 열려요.
 * 이 방에 든 내 캐릭터가 있거나 GM 쪽이면 열려요(GM 모드는 보기만). 구경꾼은 글만
 */
export function MpcCardView({ c, who, onOpen }: { c: MpcCard; who: CardWho; onOpen: (c: MpcCard) => void }) {
  const can = who.mine.length > 0 || who.gm;
  return (
    <div className={styles.rcard} data-k="rcard" data-testid="mpc-card">
      <div className={styles.rhead}>
        <Icon name={c.what === "shop" ? "tag" : c.what === "edu" ? "pencil" : c.what === "quest" ? "wTodo" : "sparkle"} size={18} />
        <b>{MT.card.head(c.what, c.name)}</b>
      </div>
      <p className={styles.rmu}>{MT.card.sub(c.tab)}</p>
      {can ? (
        <div className={styles.racts}>
          <Button data-k="btn pri" tone="solid" onClick={() => onOpen(c)} data-testid="mpc-open">
            {MT.card.open(c.what)}
          </Button>
        </div>
      ) : (
        <p className={styles.rmu}>{MT.card.watch}</p>
      )}
    </div>
  );
}

/**
 * 퀘스트를 받음 · 완료(W6-② · 시안 World-Cards sQuest) — 방 모두가 보는 것만(이름 · 받은 캐릭터 · 완수 조건의 글 · 보상).
 * [퀘스트창에서 보기]는 이 방에 내 캐릭터가 있는 사람 · GM 쪽에게만
 */
export function QuestCardView({ c, who, onSee }: { c: QuestCard; who: CardWho; onSee: () => void }) {
  const T = QT.card;
  const rows = [
    { l: c.st === "done" ? T.whoDone : T.who, v: c.who.map((w) => w.n) },
    ...(c.goals.length ? [{ l: T.goals, v: c.goals }] : []),
    ...(c.rew.length ? [{ l: T.rew, v: c.rew }] : []),
  ];
  return (
    <div className={styles.rcard} data-k="rcard" data-st="done" data-testid="quest-card" data-quest={c.st}>
      <div className={styles.rhead}>
        <Icon name={c.st === "done" ? "check" : "wTodo"} size={18} />
        <b>{c.st === "done" ? T.done(c.name) : T.got(c.name)}</b>
      </div>
      <ul className={styles.rrolls}>
        {rows.map((r) => (
          <li key={r.l}>
            <b>{r.l}</b>
            <span>{r.v.join(" · ")}</span>
          </li>
        ))}
      </ul>
      {who.mine.length > 0 || who.gm ? (
        <div className={styles.racts}>
          <Button data-k="btn" onClick={onSee} data-testid="quest-see">
            {T.see}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** 게시판 카드(W6-② · 시안 World-Cards sMpc) — 〈[게시판] ○○〉 + [게시판 열기] */
export function BoardCardView({ c, who, onOpen }: { c: BoardCard; who: CardWho; onOpen: (c: BoardCard) => void }) {
  return (
    <div className={styles.rcard} data-k="rcard" data-testid="board-card">
      <div className={styles.rhead}>
        <Icon name="stack" size={18} />
        <b>{QT.card.board(c.name)}</b>
      </div>
      <p className={styles.rmu}>{QT.card.boardSub}</p>
      {who.mine.length > 0 || who.gm ? (
        <div className={styles.racts}>
          <Button data-k="btn pri" tone="solid" onClick={() => onOpen(c)} data-testid="board-open">
            {QT.card.boardOpen}
          </Button>
        </div>
      ) : (
        <p className={styles.rmu}>{QT.card.boardWatch}</p>
      )}
    </div>
  );
}

/** 시설 카드(W7-② · 진입 종류 "시설") — 〈[시설] 부엌 · 2레벨〉 + 그 시설의 창 열기(제작 / 키우기 / 거점). 구경꾼은 글만 */
export function BaseCardView({ c, who, onOpen }: { c: BaseCard; who: CardWho; onOpen: (c: BaseCard) => void }) {
  const T = ET.card;
  return (
    <div className={styles.rcard} data-k="rcard" data-testid="base-card">
      <div className={styles.rhead} data-long="1">
        <Icon name="home" size={18} />
        <b>{T.head(c.name, c.lv)}</b>
      </div>
      <p className={styles.rmu}>{T.sub[c.what]}</p>
      {who.mine.length > 0 || who.gm ? (
        <div className={styles.racts}>
          <Button data-k="btn pri" tone="solid" onClick={() => onOpen(c)} data-testid="base-open">
            {T.open[c.what]}
          </Button>
        </div>
      ) : (
        <p className={styles.rmu}>{T.watch}</p>
      )}
    </div>
  );
}

/**
 * GM의 승인을 기다리는 부탁(W7-② · D11-W7-2 2장 ②) — GM 쪽에는 [승인] · [거절], 부탁한 사람에게는 [부탁 취소]. 비용은 GM 덧칸으로 GM 쪽에게만 와요.
 * 비용 · 물건은 승인하는 순간 나가요(모자라면 까닭이 뜨고 부탁은 그대로)
 */
export function AskCardView({ c, gm, who, can, onAnswer }: { c: AskCard; gm: GmNote | null | undefined; who: CardWho; can: boolean; onAnswer: (act: "ok" | "no" | "cancel") => Promise<void> }) {
  const T = ET.ask;
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const mine = who.mine.some((m) => m.id === c.who.id);
  const go = async (act: "ok" | "no" | "cancel") => {
    setBusy(true);
    await onAnswer(act);
    setBusy(false);
  };
  return (
    <div className={styles.rcard} data-k="rcard" data-st={wait ? "wait" : c.st === "ok" ? "done" : "void"} data-testid="ask-card" data-ask={c.st}>
      <div className={styles.rhead} data-long="1">
        <Icon name="lock" size={18} />
        <b>{T.head(c.what, c.who.n, c.name, c.n)}</b>
        <em data-testid="ask-st">{T.st[c.st]}</em>
      </div>
      {gm && gm.t === "note" && gm.text ? (
        <p className={styles.rmu} data-testid="ask-gm">
          {gm.text} · {RT.gmOnly}
        </p>
      ) : null}
      {wait ? <p className={styles.rmu}>{who.gm ? T.note : T.wait}</p> : null}
      {wait && can && (who.gm || mine) ? (
        <div className={styles.racts}>
          {who.gm ? (
            <>
              <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go("ok")} data-testid="ask-ok">
                {T.ok}
              </Button>
              <Button data-k="btn" disabled={busy} onClick={() => void go("no")} data-testid="ask-no">
                {T.no}
              </Button>
            </>
          ) : (
            <Button data-k="btn" disabled={busy} onClick={() => void go("cancel")} data-testid="ask-cancel">
              {T.cancel}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * 편지 카드(W7-③ · [편지] 블록이 바로 보낸 것) — 받은 캐릭터의 주인과 GM 쪽에게만 오는 줄. 앞부분만 보이고 나머지 · 같이 온 물건은 편지함에서.
 */
export function LetterCardView({ c, who, onOpen }: { c: LetterCard; who: CardWho; onOpen: () => void }) {
  const T = LT.card;
  const mine = who.mine.some((m) => m.id === c.to.id);
  return (
    <div className={styles.rcard} data-k="rcard" data-testid="letter-card">
      <div className={styles.rhead} data-long="1">
        <Icon name="mail" size={18} />
        <b>{T.head(c.from, c.to.n)}</b>
      </div>
      <p className={styles.rmu}>{mine ? T.mine : T.gm(c.to.n)}</p>
      <p className={styles.etx}>
        {c.body}
        {c.more ? "…" : ""}
      </p>
      {c.att ? <p className={styles.rmu}>{T.att(c.att)}</p> : null}
      <div className={styles.racts}>
        <Button data-k="btn pri" tone="solid" onClick={onOpen} data-testid="letter-open">
          {T.open}
        </Button>
      </div>
    </div>
  );
}

/** 무전 줄(W7-③ · 시안 World-Cards rdo) — 보낸 방과 받은 방에 하나씩. 지지직이면 가려진 글로만 와요(원래 글은 GM 덧칸 — GM 쪽에게만) */
export function RadioCardView({ c, gm }: { c: RadioCard; gm: GmNote | null | undefined }) {
  const T = CMT.line;
  const room = c.kind === "open" ? (c.dir === "out" ? T.room(c.room) : c.room) : c.kind === "closed" ? T.closed : T.hidden;
  return (
    <div className={styles.radio} data-k="radio" data-fx={c.fx ? "1" : undefined} data-testid="radio-line" data-dir={c.dir}>
      <small>
        <Icon name="radio" size={14} />
        {c.dir === "out" ? T.out(c.who.n, room) : T.in(c.who.n, room)}
        {c.fx ? ` · ${T.static}` : ""}
      </small>
      <p>{c.text}</p>
      {gm && gm.t === "note" ? (
        <p className={styles.rmu} data-testid="radio-gm">
          {gm.text} · {RT.gmOnly}
        </p>
      ) : null}
    </div>
  );
}
