"use client";
/**
 * 입력 칸(시안 10-9/10) — 말할 이(내 캐릭터 · GM이면 시스템 계정도) · 더 보기(GM 글 · 사진과 영상) · 주사위 · 글 칸 · 보내기. 쓰던 글은 방마다 이 탭에 남아요.
 * 글 전체가 주사위 명령(2d6+1 · choice[가,나] · yn · 앞에 s = 비밀)이면 보내는 대신 굴려요.
 * PC: Enter 보내기 · Shift+Enter 줄바꿈 / 폰(손가락으로 쓰는 기기): Enter = 줄바꿈, 보내기는 버튼. 한글을 조합하는 중의 Enter로는 안 보내요.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { useNarrow } from "@/lib/shell/useNarrow";
import { parseDice, type DiceAsk } from "@/lib/world/dice";
import { nearMax, tooLong } from "@/lib/world/play";
import { len } from "@/lib/world/text-clean";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import { TT as TimeT } from "@/lib/world/textTime";
import { HT } from "@/lib/world/textHunt";
import { TL } from "@/lib/world/textTool";
import { FT } from "@/lib/world/textBattle";
import { BDT } from "@/lib/world/textBody";
import { SPT } from "@/lib/world/textSpar";
import { CMT } from "@/lib/world/textLetter";
import { TT } from "@/lib/world/textTrade";
import type { PlayChar, SpeakAs } from "@/lib/world/types";
import { Face } from "../char/parts";
import world from "../world.module.css";
import { DicePanel } from "./DicePanel";
import { readDraft, saveDraft } from "./draft";
import lines from "./lines.module.css";
import styles from "./play.module.css";

/** 글 칸이 늘어나는 끝(줄 수) — PC 6 · 폰 5(시안) */
const LINES = { pc: 6, mobile: 5 };
const LINE_PX = 22;
const PAD_PX = 22;

/** 말할 이 한 명 — key = 쓰던 글에 같이 남는 값(캐릭터 번호 · 시스템 계정은 "acct") */
export type Voice = { key: string; as: SpeakAs; name: string; pic: PlayChar["pic"] };
type Props = {
  room: string;
  speakers: Voice[];
  onTyping: (char: string, text: string) => void;
  onSend: (as: SpeakAs, name: string, text: string) => void;
  onRoll: (as: SpeakAs, ask: DiceAsk, secret: boolean) => Promise<boolean>;
  onPhoto: (v: Voice) => void;
  /** 주기 · 교환(W3-②) — 말하는 이가 내 캐릭터일 때만 */
  onGive: (v: Voice) => void;
  /** 무전(W7-③) — 통신을 켠 세계에서 말하는 이가 내 캐릭터일 때만 */
  onRadio?: ((v: Voice) => void) | null;
  /** 회복(W8-①) — 회복을 켠 세계에서 말하는 이가 내 캐릭터일 때만 */
  onHeal?: ((v: Voice) => void) | null;
  onGm: (() => void) | null;
  /** (GM 모드) 행동 횟수 채우기(D11-W5-3 14장) — 셀 행동 횟수가 있는 세계의 GM 모드에서만 */
  onFill?: (() => void) | null;
  /** 변이 전투(W8-②-나) — 말하는 이가 변이한 내 캐릭터거나, GM 모드에서 이 방에 변이한 캐릭터가 있을 때만 */
  onMut?: (() => void) | null;
  /** 대련 신청(W8-③-나) — 대련을 켠 세계에서 말하는 이가 내 캐릭터일 때만 */
  onSpar?: ((v: Voice) => void) | null;
  /** (GM 모드) 추적자 창(W8-②-가) — 전투를 켠 세계의 GM 모드에서만 */
  onTrack?: (() => void) | null;
  /** (GM 모드) GM 도구로(W9-⑤) — 진행 중인 세계에서만 */
  onTool?: (() => void) | null;
  /** 지금 말하는 이가 바뀌면(진입 버튼은 말하는 이로 눌러요 — W4-① 고침 2026-12-18) */
  onWho?: (key: string) => void;
};

export function Composer({ room, speakers, onTyping, onSend, onRoll, onPhoto, onGive, onRadio = null, onHeal = null, onMut = null, onSpar = null, onGm, onFill = null, onTrack = null, onTool = null, onWho }: Props) {
  const toast = useToast();
  const narrow = useNarrow();
  const [d, setD] = useState(() => readDraft(room));
  const [who, setWho] = useState(false);
  const [pop, setPop] = useState<"" | "dice" | "more">("");
  const me = speakers.find((c) => c.key === d.c) ?? speakers[0]!;
  useEffect(() => onWho?.(me.key), [me.key, onWho]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const over = tooLong(d.t);
  const can = !!d.t.trim() && !over;

  const set = (next: typeof d) => {
    setD(next);
    saveDraft(room, next);
  };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, (narrow ? LINES.mobile : LINES.pc) * LINE_PX + PAD_PX)}px`;
  }, [d.t, narrow]);

  const send = () => {
    if (over) return toast.show(PT.tooLong);
    if (!can) return;
    const cmd = parseDice(d.t);
    if (cmd) {
      const was = d;
      void onRoll(me.as, cmd.ask, cmd.secret).then((ok) => !ok && set(was));
    } else onSend(me.as, me.name, d.t.replace(/\s+$/, ""));
    set({ t: "", c: d.c });
    ref.current?.focus();
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (narrow || window.matchMedia("(pointer: coarse)").matches) return;
    e.preventDefault();
    send();
  };
  // 버튼을 눌러도 글 칸의 초점이 안 떠나게(폰 자판이 내려갔다 올라오지 않게)
  const stay = { onPointerDown: (e: { preventDefault: () => void }) => e.preventDefault() };

  return (
    <div className={`${styles.fr} ${styles.composer}`} data-k="fr comp" data-testid="composer">
      <button type="button" className={styles.face} disabled={speakers.length < 2} aria-label={`${PT.who(me.name)}${speakers.length > 1 ? ` (${PT.whoChange})` : ""}`} onClick={() => setWho(true)} data-testid="speaker">
        <Face name={me.name} pic={me.pic} small />
        <span>{me.name}</span>
        {speakers.length > 1 ? <Icon name="chevronDown" size={14} /> : null}
      </button>
      <span className={lines.tools}>
        <button type="button" className={styles.ib} aria-label={PT.more} title={PT.more} aria-expanded={pop === "more"} onClick={() => setPop(pop === "more" ? "" : "more")} data-testid="more">
          <Icon name="plus" size={20} />
        </button>
        <button type="button" className={styles.ib} aria-label={PT.dice} title={PT.dice} aria-expanded={pop === "dice"} onClick={() => setPop(pop === "dice" ? "" : "dice")} data-testid="dice-open-panel">
          <Icon name="dice" size={20} />
        </button>
      </span>
      {pop ? <div className={styles.away} onClick={() => setPop("")} aria-hidden="true" /> : null}
      {pop === "dice" ? <DicePanel onClose={() => setPop("")} onRoll={(ask, secret) => onRoll(me.as, ask, secret)} /> : null}
      {pop === "more" ? (
        <div className={`${lines.pop} ${lines.popMenu}`} data-k="pop" role="group" aria-label={PT.more} onKeyDown={(e) => e.key === "Escape" && setPop("")}>
          {onGm ? (
            <button type="button" autoFocus onClick={() => (setPop(""), onGm())} data-testid="gm-say">
              <b>{PT.gmSay}</b>
              <small>{PT.gmSaySub}</small>
            </button>
          ) : null}
          {onFill ? (
            <button type="button" onClick={() => (setPop(""), onFill())} data-testid="act-fill-open">
              <b>{TimeT.fillMenu}</b>
              <small>{TimeT.fillMenuSub}</small>
            </button>
          ) : null}
          {onTrack ? (
            <button type="button" onClick={() => (setPop(""), onTrack())} data-testid="track-open">
              <b>{HT.stop.menu}</b>
              <small>{HT.stop.sub}</small>
            </button>
          ) : null}
          {onTool ? (
            <button type="button" onClick={() => (setPop(""), onTool())} data-testid="tool-open">
              <b>{TL.title}</b>
              <small>{TL.menuSub}</small>
            </button>
          ) : null}
          <button type="button" autoFocus={!onGm} onClick={() => (setPop(""), onPhoto(me))} data-testid="photo-open">
            <b>{PT.photo}</b>
            <small>{PT.photoSub}</small>
          </button>
          {me.as.t === "char" ? (
            <button type="button" onClick={() => (setPop(""), onGive(me))} data-testid="give-open">
              <b>{TT.menu}</b>
              <small>{TT.menuSub}</small>
            </button>
          ) : null}
          {onHeal && me.as.t === "char" ? (
            <button type="button" onClick={() => (setPop(""), onHeal(me))} data-testid="heal-open">
              <b>{FT.heal.menu}</b>
              <small>{FT.heal.menuSub}</small>
            </button>
          ) : null}
          {onMut ? (
            <button type="button" onClick={() => (setPop(""), onMut())} data-testid="mut-open">
              <b>{BDT.fight.menu}</b>
              <small>{me.as.t === "char" ? BDT.fight.sub : BDT.fight.gmSub}</small>
            </button>
          ) : null}
          {onSpar && me.as.t === "char" ? (
            <button type="button" onClick={() => (setPop(""), onSpar(me))} data-testid="spar-open">
              <b>{SPT.menu}</b>
              <small>{SPT.menuSub}</small>
            </button>
          ) : null}
          {onRadio && me.as.t === "char" ? (
            <button type="button" onClick={() => (setPop(""), onRadio(me))} data-testid="radio-open">
              <b>{CMT.menu}</b>
              <small>{CMT.menuSub}</small>
            </button>
          ) : null}
        </div>
      ) : null}
      <textarea
        ref={ref}
        rows={1}
        value={d.t}
        aria-label={PT.input}
        aria-invalid={over || undefined}
        placeholder={narrow ? PT.ph : PT.phPc}
        onChange={(e) => {
          set({ t: e.target.value, c: d.c });
          if (me.as.t === "char") onTyping(me.as.id, e.target.value);
        }}
        onKeyDown={key}
        data-testid="say"
      />
      <Button tone="solid" className={styles.send} data-k="btn pri" disabled={!can && !over} onClick={send} {...stay} data-testid="send">
        {PT.send}
      </Button>
      {nearMax(d.t) ? (
        <p className={styles.count} data-over={over ? "1" : undefined}>
          {PT.count(len(d.t))}
        </p>
      ) : null}
      <Dialog open={who} onClose={() => setWho(false)} title={PT.whoTitle} testId="speaker-pick" footer={<Button onClick={() => setWho(false)}>{WT.close}</Button>}>
        <ul className={world.picks}>
          {speakers.map((c) => (
            <li key={c.key}>
              <button type="button" aria-pressed={c.key === me.key} onClick={() => (set({ t: d.t, c: c.key }), setWho(false))}>
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}
