"use client";
/**
 * 대화 한 줄(시안 10-9) — 말풍선(캐릭터) · 지문 칸(시스템 계정 · 직접 쓴 이름) · 주사위 카드 · 가운데 시스템 줄. 글은 늘 글자로만 그려요(서식 · 링크 없음).
 * PC: 마우스를 올리거나 초점이 가면 이름 줄 끝에 버튼 / 폰: 말풍선을 누르면 그 아래에 버튼 줄.
 * data-k = 디자인 테마가 모양을 입히는 자리(look-*.module.css).
 */
import { memo, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { clockOf } from "@/lib/world/play";
import { PT } from "@/lib/world/textPlay";
import type { MsgLine, PlayChar } from "@/lib/world/types";
import { Face, FaceButton } from "../char/parts";
import { FitPic } from "../FitPic";
import { DiceCardView } from "./DiceLine";
import { TradeCardView, type TradeSide } from "./TradeCard";
import { ChoiceCardView, GiveCardView, JudgeCardView, RichText, type CardWho } from "./RunCards";
import { AskCardView, BaseCardView, BoardCardView, EndingCardView, LetterCardView, MpcCardView, RadioCardView, QuestCardView, PuzzleCardView, TimerCardView, VoteCardView, SendCardView } from "./FlowCards";
import { DrawCardView, SkillLineView } from "./DrawCard";
import { BattleCardView } from "./BattleCards";
import { HuntCardView } from "./HuntCard";
import { MutCardView } from "./MutCard";
import { SparCardView } from "./SparCard";
import type { BaseCard, BoardCard, MpcCard } from "@/lib/world/flowCards";
import { DAY_RULES_0, dayLabel, type DayRules } from "@/lib/world/day";
import type { Act } from "@/lib/world/engine/run";
import { RT } from "@/lib/world/textRun";

const NOBODY: CardWho = { mine: [], gm: false, room: [], at: "", place: "", draws: "" };
import { HandCardView, InfoCardView } from "./DexCards";
import { EditBox } from "./EditBox";
import lines from "./lines.module.css";
import { Media, Shown } from "./Media";
import styles from "./play.module.css";
import type { Pending } from "./useFeed";

/** 이 줄로 하는 일 — 답 = 됐나 */
export type Acts = {
  hold: (l: MsgLine) => void; edit: (l: MsgLine, text: string) => Promise<boolean>; del: (l: MsgLine) => Promise<boolean>; open: (l: MsgLine) => void; /** 프로필 창 */ face: (id: string) => void;
  /** 교환 카드의 버튼(W3-②) — ok는 줄 물건을 고르는 창을 먼저 열어요 */
  trade: (l: MsgLine, act: "ok" | "no" | "cancel") => Promise<void>;
  /** 진입 카드(W4-①) — 고르기 · 굴리기 · 모이기 · 시간 끝 · GM 숫자 보기 */
  answer: (block: string, act: Act, char: string | null) => Promise<void>;
  tick: () => void;
  nums: () => void;
  /** MPC 창 카드의 [상점 열기] · [선물하기](W6-①) */
  mpc: (c: MpcCard) => void;
  /** 게시판 카드의 [게시판 열기] · 퀘스트 카드의 [퀘스트창에서 보기](W6-②) */
  board: (c: BoardCard) => void;
  quest: () => void;
  /** 시설 카드의 창 열기 · 승인 부탁에 답하기(W7-②) */
  base: (c: BaseCard) => void;
  ask: (l: MsgLine, act: "ok" | "no" | "cancel") => Promise<void>;
  /** 편지 카드의 [편지함 열기](W7-③) */
  letter: () => void;
  /** 정보 · 핸드아웃 카드의 [도감에서 보기] · [공개하기](W10-①-가) — 도감이 없는 세계면 dex가 없어요 */
  dex?: () => void;
  handOpen: (hand: string, char: string) => Promise<void>;
};
type Props = {
  l: MsgLine; char?: PlayChar; /** 시스템 계정의 그림(고른 세계만 — W9-②-다) */ sysFace?: PlayChar["pic"]; mine: boolean; day: string | null; narrow: boolean; acts: Acts;
  /** [보면서 쓰기]가 있나 — 시험 플레이에는 쓰는 칸이 없어요(W9-⑤-나) */ canHold?: boolean;
  /** 버튼을 그릴까(lib/world/play.ts lineActs) */
  canEdit: boolean; canDel: "self" | "gm" | null; canOpen: boolean;
  /** 받는 사람 꼬리표(없으면 빈 글) · 내 캐릭터가 불린 글인가 */
  only: string; called: boolean;
  /** 교환 카드라면 내가 어느 쪽인가 · 누를 수 있는 방인가(W3-②) */
  side?: TradeSide; canTrade?: boolean;
  /** 진입 카드를 누를 수 있는 사람(W4-①) */
  cardWho?: CardWho;
  /** 일차 띠의 표기(W4-③ — 세계 설정 › 시간) · 익명 투표의 내 표(그 사람에게만 — 진입 버튼 줄의 문) */
  dayRules?: DayRules;
  myVotes?: { card: string; char: string; pick: number }[];
};

export const Line = memo(function Line({ l, char, sysFace, mine, day, narrow, acts, canHold = true, canEdit, canDel, canOpen, only, called, side = null, canTrade = false, cardWho, dayRules, myVotes }: Props) {
  const [sel, setSel] = useState(false);
  const [doing, setDoing] = useState<"" | "edit" | "del">("");
  const [busy, setBusy] = useState(false);
  // 고치는 중에 남이 지웠으면 고치기 칸을 닫아요(지우기가 이겨요)
  const now = l.gone || (doing === "edit" && !canEdit) || (doing === "del" && !canDel) ? "" : doing;
  const tap = () => {
    if (!window.getSelection()?.toString()) setSel((x) => !x);
  };
  const pick = (what: "edit" | "del") => (setDoing(what), setSel(false));
  // 받는 사람을 고른 글은 [보면서 쓰기]가 없어요(D6a 6-3)
  const buttons = (
    <>
      {canHold && l.text && l.kind !== "dice" && l.scope === "room" ? (
        <button type="button" onClick={() => (acts.hold(l), setSel(false))} data-testid="keep">
          {PT.hold}
        </button>
      ) : null}
      {canEdit ? (
        <button type="button" aria-label={PT.edit} title={PT.edit} onClick={() => pick("edit")} data-testid="line-edit">
          <Icon name="pencil" size={15} /> {narrow ? PT.edit : null}
        </button>
      ) : null}
      {canDel ? (
        <button type="button" aria-label={canDel === "gm" ? PT.delGm : PT.del} title={canDel === "gm" ? PT.delGm : PT.del} onClick={() => pick("del")} data-testid="line-del">
          <Icon name="trash" size={15} /> {narrow ? (canDel === "gm" ? PT.delGm : PT.del) : null}
        </button>
      ) : null}
    </>
  );
  const has = !l.gone && !now && ((canHold && l.text && l.kind !== "dice" && l.scope === "room") || canEdit || canDel);
  const top = has && !narrow ? <span className={lines.acts}>{buttons}</span> : null;
  const under = has && narrow && sel ? (
    <div className={lines.row} role="group" aria-label={PT.acts}>
      {buttons}
    </div>
  ) : null;
  // 사진뿐인 글은 누르면 원본이 열려서, 폰에서는 버튼 줄을 여는 단추를 따로 둬요
  const more =
    narrow && has ? (
      <button type="button" className={lines.more} aria-label={PT.acts} aria-expanded={sel} onClick={tap}>
        <Icon name="more" size={18} />
      </button>
    ) : null;
  const ask =
    now === "del" ? (
      <div className={lines.ask} data-testid="del-ask">
        <p>{canDel === "gm" ? PT.delAskGm : PT.delAsk}</p>
        <div>
          <Button
            tone="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await acts.del(l);
              setBusy(false);
              setDoing("");
            }}
            data-testid="del-yes"
          >
            {canDel === "gm" ? PT.delGm : PT.del}
          </Button>
          <Button onClick={() => setDoing("")}>{PT.cancel}</Button>
        </div>
      </div>
    ) : null;
  const edit = now === "edit" ? <EditBox text={l.text} empty={l.media.length > 0} narrow={narrow} onCancel={() => setDoing("")} onSave={async (t) => ((await acts.edit(l, t)) ? (setDoing(""), true) : false)} /> : null;
  const tags = (
    <>
      <time dateTime={l.at}>{clockOf(l.at)}</time>
      {l.edited ? <span>{PT.edited}</span> : null}
      {only ? <em className={lines.only}>{only}</em> : null}
    </>
  );
  const gone = l.gone ? <p className={`${styles.tx} ${lines.gone}`} data-k="tx">{PT.deleted[l.gone]}</p> : null;

  let body: ReactNode;
  if ((l.kind === "choice" || l.kind === "judge") && (l.choice || l.judge || l.gone))
    body = (
      <div className={styles.msg} data-k="msg" data-testid="run-card">
        <div className={`${styles.b} ${lines.wide}`}>
          {gone ??
            (l.choice ? (
              <ChoiceCardView c={l.choice} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} onTick={acts.tick} />
            ) : (
              <JudgeCardView j={l.judge!} gm={l.gm} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} onNums={acts.nums} />
            ))}
          {top}
          {under}
          {ask}
        </div>
      </div>
    );
  else if ((l.kind === "vote" || l.kind === "puzzle" || l.kind === "timer" || l.kind === "ending" || l.kind === "send" || l.kind === "battle" || l.kind === "hunt" || l.kind === "mutask" || l.kind === "sparask") && (l.flow || l.gone)) {
    const f = l.flow;
    body = (
      <div className={styles.msg} data-k="msg" data-testid="run-card">
        <div className={`${styles.b} ${lines.wide}`}>
          {gone ??
            (f?.t === "vote" ? (
              <VoteCardView c={f} who={cardWho ?? NOBODY} can={canTrade} mine={(myVotes ?? []).filter((m) => m.card === l.id)} onAnswer={acts.answer} onTick={acts.tick} />
            ) : f?.t === "puzzle" ? (
              <PuzzleCardView c={f} gm={l.gm} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} />
            ) : f?.t === "timer" ? (
              <TimerCardView c={f} gm={l.gm} />
            ) : f?.t === "battle" ? (
              <BattleCardView c={f} who={cardWho ?? NOBODY} />
            ) : f?.t === "hunt" ? (
              <HuntCardView c={f} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} onTick={acts.tick} />
            ) : f?.t === "mutask" ? (
              <MutCardView c={f} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} onTick={acts.tick} />
            ) : f?.t === "sparask" ? (
              <SparCardView c={f} who={cardWho ?? NOBODY} can={canTrade} dare={cardWho?.dare === true} onAnswer={acts.answer} onTick={acts.tick} />
            ) : f?.t === "ending" ? (
              <EndingCardView c={f} />
            ) : f?.t === "send" ? (
              <SendCardView c={f} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} />
            ) : null)}
          {top}
          {under}
          {ask}
        </div>
      </div>
    );
  } else if ((l.kind === "mpc" || l.kind === "quest" || l.kind === "board" || l.kind === "base" || l.kind === "ask" || l.kind === "letter" || l.kind === "radio" || l.kind === "gacha" || l.kind === "info" || l.kind === "handout") && (l.flow || l.gone)) {
    body = (
      <div className={styles.msg} data-k="msg" data-testid="run-card">
        <div className={`${styles.b} ${lines.wide}`}>
          {gone ??
            (l.flow?.t === "mpc" ? (
              <MpcCardView c={l.flow} who={cardWho ?? NOBODY} onOpen={acts.mpc} />
            ) : l.flow?.t === "quest" ? (
              <QuestCardView c={l.flow} who={cardWho ?? NOBODY} onSee={acts.quest} />
            ) : l.flow?.t === "board" ? (
              <BoardCardView c={l.flow} who={cardWho ?? NOBODY} onOpen={acts.board} />
            ) : l.flow?.t === "base" ? (
              <BaseCardView c={l.flow} who={cardWho ?? NOBODY} onOpen={acts.base} />
            ) : l.flow?.t === "ask" ? (
              <AskCardView c={l.flow} gm={l.gm} who={cardWho ?? NOBODY} can={canTrade} onAnswer={(act) => acts.ask(l, act)} />
            ) : l.flow?.t === "letter" ? (
              <LetterCardView c={l.flow} who={cardWho ?? NOBODY} onOpen={acts.letter} />
            ) : l.flow?.t === "info" ? (
              <InfoCardView c={l.flow} onDex={acts.dex} />
            ) : l.flow?.t === "handout" ? (
              <HandCardView c={l.flow} who={cardWho ?? NOBODY} can={canTrade} onDex={acts.dex} onOpen={acts.handOpen} />
            ) : l.flow?.t === "radio" ? (
              <RadioCardView c={l.flow} gm={l.gm} />
            ) : l.flow?.t === "gacha" ? (
              <DrawCardView c={l.flow} l={l} who={cardWho ?? NOBODY} can={canTrade} onDone={acts.nums} />
            ) : null)}
          {top}
          {under}
          {ask}
        </div>
      </div>
    );
  } else if (l.kind === "day" && l.flow?.t === "day") {
    // 일차 띠 + 줄(모든 대화방에 같이 — 일차 표시를 끈 세계는 띠 없이 줄만)
    const r = dayRules;
    body = (
      <>
        {!r || r.dayOn ? (
          <div className={styles.day} data-k="day" data-testid="day-band">
            {dayLabel(r ?? DAY_RULES_0, l.flow.day)}
          </div>
        ) : null}
        <p className={styles.sys} data-k="sys" data-testid="day-line">
          {l.text}
        </p>
      </>
    );
  } else if (l.kind === "skill" && l.flow?.t === "skill" && !l.gone) body = <SkillLineView c={l.flow} text={l.text} />;
  else if (l.kind === "pause") body = null;
  else if (l.kind === "item" && (l.give || l.gone))
    body = (
      <div className={styles.msg} data-k="msg" data-testid="run-card">
        <div className={`${styles.b} ${lines.wide}`}>
          {gone ?? <GiveCardView g={l.give!} who={cardWho ?? NOBODY} can={canTrade} onAnswer={acts.answer} />}
          {top}
          {under}
          {ask}
        </div>
      </div>
    );
  else if (l.kind === "trade" && (l.trade || l.gone))
    body = (
      <div className={styles.msg} data-k="msg" data-me={mine ? "1" : undefined} data-testid="trade">
        <div className={`${styles.b} ${lines.wide}`}>
          {gone ?? (
            <TradeCardView
              t={l.trade!}
              side={side}
              can={canTrade}
              busy={busy}
              onAnswer={async (act) => {
                setBusy(true);
                await acts.trade(l, act);
                setBusy(false);
              }}
            />
          )}
        </div>
      </div>
    );
  else if (l.kind === "dice" && (l.dice || l.gone))
    body = (
      <div className={styles.msg} data-k="msg" data-me={mine ? "1" : undefined} data-testid="dice">
        <div className={`${styles.b} ${lines.wide}`} onClick={narrow && canDel ? tap : undefined}>
          {gone ?? <DiceCardView d={l.dice!} who={l.name} hidden={l.scope !== "room"} onOpen={canOpen ? () => acts.open(l) : null} />}
          {top}
          {under}
          {ask}
        </div>
      </div>
    );
  else if (l.by === "char")
    body = (
      <div className={styles.msg} data-k="msg" data-me={mine ? "1" : undefined} data-testid="msg">
        {char && !char.gone ? <FaceButton name={l.name} pic={char.pic} small label={PT.profileOf(l.name)} onOpen={() => acts.face(char.id)} /> : <Face name={l.name} pic={char?.pic ?? null} small />}
        <div className={styles.b} data-doing={now || undefined}>
          <div className={styles.nm} data-k="nm">
            <b>{l.name}</b>
            {tags}
            {char?.gone ? <span>{PT.left}</span> : null}
            {top}
          </div>
          {edit}
          {gone}
          {l.media.length && !edit ? <Media list={l.media} who={l.name} /> : null}
          {l.text && !edit ? (
            <p className={styles.tx} data-k="tx" data-called={called ? "1" : undefined} onClick={narrow ? tap : undefined}>
              {l.text}
              {called ? <small className={lines.called}> · {PT.called}</small> : null}
            </p>
          ) : null}
          {!l.text ? more : null}
          {under}
          {ask}
        </div>
      </div>
    );
  else if (l.by)
    body = (
      <div className={styles.acct} data-k="acct" data-only={only ? "1" : undefined} data-testid="acct">
        <div className={styles.by} data-k="by">
          {l.pic && l.by === "mpc" && !l.gone ? <Face name={l.name} pic={{ file: l.pic, crop: l.fit?.crop }} small /> : l.by === "acct" && sysFace && !l.gone ? <Face name={l.name} pic={sysFace} small /> : null}
          <b>{l.name}</b>
          {tags}
          {top}
        </div>
        {gone}
        {l.media.length ? <Media list={l.media} who={l.name} /> : null}
        {/* 들어갈 때 지문의 그림(W9-③) */}
        {l.pic && l.by === "acct" && !l.gone ? <FitPic file={l.pic} fit={l.fit} max={320} className={lines.shot} /> : null}
        {l.gone ? null : <Shown c={l} who={l.name} />}
        {l.notice ? <em className={lines.only}>{RT.notice}</em> : null}
        {l.text ? (
          <p onClick={narrow ? tap : undefined} data-called={called ? "1" : undefined}>
            {l.rich ? <RichText runs={l.rich} /> : l.text}
            {called ? <small className={lines.called}> · {PT.called}</small> : null}
          </p>
        ) : null}
        {!l.text ? more : null}
        {under}
        {ask}
      </div>
    );
  else
    body = (
      <p className={styles.sys} data-k="sys" data-testid="sys">
        {l.gone ? PT.deleted[l.gone] : l.text}
      </p>
    );
  return (
    <>
      {day ? (
        <div className={styles.day} data-k="day">
          {day}
        </div>
      ) : null}
      {body}
    </>
  );
});

/** 보내는 중인 글(흐리게) */
export function PendingLine({ p, char, sysFace }: { p: Pending; char?: PlayChar; sysFace?: PlayChar["pic"] }) {
  const pics = p.media?.length ? <Media list={p.media} who={p.name} /> : null;
  return p.as.t === "char" ? (
    <div className={styles.msg} data-k="msg" data-me="1" data-wait="1">
      <Face name={p.name} pic={char?.pic ?? null} small />
      <div className={styles.b}>
        <div className={styles.nm} data-k="nm">
          <b>{p.name}</b>
          <Waiting />
        </div>
        {pics}
        {p.text ? (
          <p className={styles.tx} data-k="tx">
            {p.text}
          </p>
        ) : null}
      </div>
    </div>
  ) : (
    <div className={styles.acct} data-k="acct" data-wait="1">
      <div className={styles.by} data-k="by">
        {p.as.t === "acct" && sysFace ? <Face name={p.name} pic={sysFace} small /> : null}
        <b>{p.name}</b>
        <Waiting />
      </div>
      {pics}
      <p>{p.text}</p>
    </div>
  );
}
const Waiting = () => (
  <span>
    <Icon name="clock" size={12} /> {PT.sending}
  </span>
);
