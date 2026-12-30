"use client";
/** 가방에서 고른 물건의 칸(시안 10-9 · W3-①) — 설명 · 사용(여러 개 · 여러 명 — W9-②-다) · 장착 · 주기 · 교환 · 버리기 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { canAct, doingOf, leftText } from "@/lib/world/bagView";
import { w_item_drop, w_item_equip, w_item_use, w_trade_answer } from "@/lib/world/data";
import { AT } from "@/lib/world/textAil";
import { BT } from "@/lib/world/textBag";
import { BDT } from "@/lib/world/textBody";
import { FT, dmgRange, dmgText } from "@/lib/world/textBattle";
import { QT } from "@/lib/world/textQuest";
import { TT } from "@/lib/world/textTrade";
import { UT } from "@/lib/world/textBond";
import type { BagItem, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { FitPic } from "../FitPic";
import bagCss from "./bag.module.css";
import { freeCount, spendCount, type GiveMode } from "./GiveBox";
import styles from "./play.module.css";
import type { useBag } from "./useBag";

export type P = { v: PlayView; c: PlayChar; room: PlayRoom | null; api: ReturnType<typeof useBag>; now: number };

/** 개수 고르기 — − 3개 + [전부] */
export function Count({ n, max, onSet, testId }: { n: number; max: number; onSet: (n: number) => void; testId: string }) {
  return (
    <div className={bagCss.step} data-testid={testId}>
      <Button data-k="btn" aria-label={BT.less} disabled={n <= 1} onClick={() => onSet(n - 1)}>
        −
      </Button>
      <b>{BT.count(n)}</b>
      <Button data-k="btn" aria-label={BT.more} disabled={n >= max} onClick={() => onSet(n + 1)}>
        +
      </Button>
      <Button data-k="btn" disabled={n >= max} onClick={() => onSet(max)}>
        {BT.all}
      </Button>
    </div>
  );
}

/** 총 · 탄환의 설명(W8-① · 확정 2026-12-25 시안) */
function Arms({ i }: { i: BagItem }) {
  const rows: [string, string][] = i.gun
    ? [[FT.bag.fits, FT.bag.fitsNow(i.gun.ammo.join(" · "), i.gun.have)], [FT.bag.hit, FT.bag.hitNote(dmgText(i.gun.hit))]]
    : [[FT.bag.dmg, dmgRange(i.ammo!.dmg)], [FT.bag.guns, i.ammo!.guns.join(" · ") || FT.bag.none]];
  return (
    <dl className={bagCss.arms} data-testid="arms">
      {rows.map(([k, x]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{x}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Picked({ v, c, room, api, now, i, onClose, onGive }: P & { i: BagItem; onClose: () => void; onGive: (mode: GiveMode) => void }) {
  const [ask, setAsk] = useState<"" | "drop" | "who">("");
  const [n, setN] = useState(1);
  const [uses, setUses] = useState(1);
  const [who, setWho] = useState<string[]>([]);
  const todo = doingOf(v, room, c, i);
  const at = room?.id ?? "";
  const eq = v.rules.eq.find((e) => e.id === i.slot);
  const worn = api.bag?.worn.filter((x) => x.slot === i.slot) ?? [];
  const old = eq && worn.length >= eq.c ? worn.find((x) => x.at === 0) : undefined;
  const here = (room?.chars ?? []).flatMap((id) => v.chars.filter((x) => x.id === id && !x.gone && (i.mut ? x.body === "mutated" : (x.body === "dead") === !!i.back)));
  // 여러 개 쓰기 — 살리는 약 · 플래그를 켜는 물건은 하나씩. 남이 고른 사이 줄었으면 남은 만큼
  const top = i.back || i.one ? 1 : spendCount(i);
  const many = Math.max(1, Math.min(uses, top));
  const spend = (to: string | string[] | null) => {
    setAsk("");
    setUses(1);
    setWho([]);
    void api.run(() => w_item_use(at, c.id, i.id, to, many), (d) => (many > 1 ? BT.usedN(i.n, d.used ?? many, many) : undefined));
  };
  const aims = i.aims ?? 1;
  const picks = who.filter((id) => here.some((x) => x.id === id)).slice(0, aims);
  const go = () => {
    if (todo.kind === "wear") void api.run(() => w_item_equip(at, c.id, i.id, null));
    else if (i.aim) setAsk("who");
    else spend(null);
  };
  const free = freeCount(i);
  const cnt = Math.min(n, free);
  // 주기 · 교환은 쓰기와 같은 자리(그 방에 든 살아 있는 내 캐릭터)에서 · 주고받을 수 없는 물건이면 버튼 대신 까닭만
  const canMove = canAct(v, room, c);
  const mine = api.bag?.trades.filter((t) => t.row === i.id) ?? [];
  return (
    <section className={bagCss.pick} data-k="pick" role="region" aria-label={BT.picked} data-testid="picked">
      {/* 이름 오른쪽에 [✕]를 묶어 두고, 분류 · 희귀도 · 개수는 이름 아래 줄로(이름이 길어도 [✕]가 안 밀려요 — 고침 2026-12-18) */}
      <header>
        <b>{i.n}</b>
        <button type="button" className={styles.ib} aria-label={BT.close} onClick={onClose}>
          ✕
        </button>
        <span className={bagCss.tags}>
          {[i.cat, i.rar.n, i.m === "equip" ? leftText(i, now) : BT.count(i.c)].filter(Boolean).map((t) => (
            <span key={t} className={styles.chip}>
              {t}
            </span>
          ))}
        </span>
      </header>
      {i.pic ? <FitPic file={i.pic} max={200} alt={i.n} /> : null}
      {i.d ? <p>{i.d}</p> : null}
      {i.gun || i.ammo ? <Arms i={i} /> : null}
      {ask === "who" ? (
        <div className={bagCss.ask}>
          <p>{i.back ? (here.length ? AT.revive.whom : FT.act.noDown) : i.mut ? (here.length ? BDT.whom : BDT.noMut) : aims > 1 ? BT.whoN(aims, picks.length) : BT.who}</p>
          <div className={styles.people} data-k="seg">
            {here.map((x) => {
              const on = picks.includes(x.id);
              return (
                <button key={x.id} type="button" aria-pressed={aims > 1 ? on : undefined} disabled={api.busy || (aims > 1 && !on && picks.length >= aims)} onClick={() => (aims > 1 ? setWho(on ? picks.filter((y) => y !== x.id) : [...picks, x.id]) : spend(x.id))}>
                  {x.id === c.id ? BT.whoMe(x.name) : x.name}
                </button>
              );
            })}
          </div>
          {aims > 1 ? <p className={bagCss.hint}>{UT.toHint}</p> : null}
          <div className={bagCss.acts}>
            {aims > 1 ? (
              <Button data-k="btn pri" tone="solid" disabled={api.busy || !picks.length} onClick={() => spend(picks)} data-testid="item-go-many">
                {many > 1 ? BT.spendN(many) : BT.use}
              </Button>
            ) : null}
            <Button data-k="btn" onClick={() => setAsk("")}>
              {BT.cancel}
            </Button>
          </div>
        </div>
      ) : ask === "drop" ? (
        <div className={bagCss.ask}>
          <p>{BT.dropAsk(i.n)}</p>
          {free > 1 ? <Count n={cnt} max={free} onSet={setN} testId="drop-n" /> : null}
          <div className={bagCss.acts}>
            <Button
              data-k="btn"
              disabled={api.busy}
              data-testid="drop-go"
              onClick={() => {
                setAsk("");
                void api.run(() => w_item_drop(at, c.id, i.id, cnt), BT.dropped(i.n, cnt));
              }}
            >
              {BT.drop}
            </Button>
            <Button data-k="btn" onClick={() => setAsk("")}>
              {BT.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {todo.kind === "use" && todo.why === null && top > 1 ? <Count n={many} max={top} onSet={setUses} testId="use-n" /> : null}
          {todo.kind ? (
            <Button data-k="btn pri" className={bagCss.main} tone="solid" disabled={api.busy || todo.why !== null || spendCount(i) < 1} onClick={go} data-testid="item-go">
              {todo.kind === "use" ? (many > 1 ? BT.spendN(many) : BT.use) : old ? BT.swap(old.n) : i.m === "gun" ? FT.bag.wear : BT.wear}
            </Button>
          ) : null}
          {(canMove && i.give) || todo.drop ? (
            <div className={bagCss.acts}>
              {canMove && i.give ? (
                <>
                  <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => onGive("give")} data-testid="item-give">
                    {TT.give}
                  </Button>
                  <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => onGive("trade")} data-testid="item-trade">
                    {TT.trade}
                  </Button>
                </>
              ) : null}
              {todo.drop ? (
                <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => setAsk("drop")} data-testid="item-drop">
                  {BT.drop}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      {todo.why ? <p className={bagCss.hint}>{todo.why}</p> : null}
      {c.mine && !i.give ? <p className={bagCss.hint}>{TT.noGive}</p> : null}
      {i.quest ? <p className={bagCss.hint} data-testid="quest-lock">{QT.bag.lock(i.quest, i.questBy)}</p> : null}
      {i.held ? (
        <div className={bagCss.held} data-testid="held">
          <p className={bagCss.hint}>{TT.heldNote(i.held, mine.reduce((n, t) => n + t.c, 0))}</p>
          {c.mine
            ? mine.map((t) => (
                <Button key={t.id} data-k="btn" disabled={api.busy} onClick={() => void api.run(() => w_trade_answer(t.line, "cancel", null), TT.canceled)} data-testid="held-cancel">
                  {TT.heldCancel(t.to)}
                </Button>
              ))
            : null}
        </div>
      ) : null}
    </section>
  );
}
