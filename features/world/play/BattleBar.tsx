"use client";
/**
 * 전투의 행동 줄(W8-① · 시안 World-Battle `.bab` · 총과 탄환은 확정 2026-12-25 시안 · D11-W8-1 2장) — 입력 칸 바로 위. 전투 중인 내 캐릭터가 있을 때 진입 버튼 줄 자리에 떠요.
 * - 탭: 공격(무엇으로 · 탄환 · 대상) · 아이템 · 회복 · 도주. 전투 스킬은 W8-①-나가 더해요.
 * - 고른 행동은 서버에만 있고 나에게만 보여요. 낸 뒤에도 결과가 나기 전까지 [다시 고르기]로 바꿀 수 있어요.
 * - 피해 · 남은 탄환은 서버가 셈해요 — 여기 숫자는 미리 보는 것이에요.
 */
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { RT } from "@/lib/world/textRun";
import { Button } from "@/components/common/Button";
import type { BattleAct, BattleMine, BattleView } from "@/lib/world/battleCard";
import type { BarKey } from "@/lib/world/keys";
import type { Act } from "@/lib/world/engine/run";
import { FT, dmgRange, dmgText } from "@/lib/world/textBattle";
import { PickName } from "../PickName";
import css from "./battle.module.css";
import styles from "./play.module.css";

const T = FT.act;
type Tab = "hit" | "item" | "heal" | "flee";
type Props = { bt: BattleView; me: BattleMine; /** 내 캐릭터가 여럿이면 바꿔 고르기 */ mine: BattleMine[]; onMe: (id: string) => void; aim: string | null; onAim: (id: string | null) => void; onAnswer: (block: string, act: Act, char: string | null) => Promise<void> };

export function BattleBar(p: Props) {
  // 라운드 · 캐릭터 · 낸 행동이 바뀌면 고르던 것을 새로
  const [fold, setFold] = useState(false);
  const [last, setLast] = useState<Last>({ way: "gun", ammo: "" });
  return <Bar key={`${p.bt.card}:${p.me.id}:${p.me.act ? "in" : ""}`} {...p} fold={fold} onFold={setFold} last={last} onLast={setLast} />;
}

/** 앞 라운드에 고른 무기 · 탄환(다음 라운드에도 그대로 골라 둬요) */
type Last = { way: "gun" | "hit"; ammo: string };
function Bar({ bt, me, mine, onMe, aim, onAim, onAnswer, fold, onFold, last, onLast }: Props & { fold: boolean; onFold: (on: boolean) => void; last: Last; onLast: (l: Last) => void }) {
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("hit");
  const gun = me.gun;
  const [way, setWay] = useState<"gun" | "hit">(gun ? last.way : "hit");
  const [ammo, setAmmo] = useState(gun?.ammo.some((a) => a.id === last.ammo) ? last.ammo : (gun?.ammo[0]?.id ?? ""));
  const [row, setRow] = useState("");
  const [to, setTo] = useState(me.id);
  const [hk, setHk] = useState<BarKey | "">(me.heals[0]?.k ?? "");
  const [lv, setLv] = useState(0);
  const shot = gun?.ammo.find((a) => a.id === ammo) ?? gun?.ammo[0];
  const item = me.items?.find((i) => i.row === row);
  const h = me.heals.find((x) => x.k === hk) ?? me.heals[0];
  const foe = bt.foes.some((f) => f.id === aim) ? aim : null;
  const tabs = ([["hit", true], ["item", me.items !== null], ["heal", me.heals.length > 0], ["flee", true]] as const).filter(([, on]) => on).map(([k]) => k);
  const act: BattleAct | null =
    tab === "hit" ? (way === "gun" && gun ? { t: "gun", foe, ammo: shot?.id ?? null } : { t: "hit", foe })
    : tab === "item" ? (item ? { t: "item", row: item.row, to: item.aim ? to : null } : null)
    : tab === "heal" ? (h ? { t: "heal", k: h.k, to, lv: Math.min(lv, h.dice.length - 1) } : null)
    : { t: "flee" };
  const send = async () => {
    if (!act || busy) return;
    setBusy(true);
    if (tab === "hit" && gun) onLast({ way, ammo: shot?.id ?? "" });
    await onAnswer(bt.block, { t: "battle", round: bt.round, a: act }, me.id);
    setBusy(false);
    setAgain(false);
  };
  const segs = <K extends string>(label: string, list: readonly { id: K; n: string; sub?: string }[], cur: K | null, pick: (id: K) => void, testId: string) => (
    <div className={css.row}>
      <span>{label}</span>
      <div className={styles.people} data-k="seg" role="group" aria-label={label} data-testid={testId}>
        {list.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === cur} onClick={() => pick(x.id)}>
            {x.n}
            {x.sub ? <small>{x.sub}</small> : null}
          </button>
        ))}
      </div>
    </div>
  );
  const people = segs(T.toWho, bt.who.map((w) => ({ id: w.id, n: w.id === me.id ? FT.heal.me(w.n) : w.n })), to, setTo, "battle-to");
  const picked = me.act ? sayOf(me.act, me, bt) : "";
  return (
    <div className={css.act} data-k="fr bab" role="group" aria-label={T.label(me.n)} data-testid="battle-bar">
      {mine.length > 1 ? segs(T.who, mine.map((m) => ({ id: m.id, n: m.n, sub: m.act ? FT.card.st.in : undefined })), me.id, onMe, "battle-me") : null}
      {bt.paused ? (
        <p className={css.say}>{T.paused}</p>
      ) : me.act && !again ? (
        <div className={css.sent}>
          <p data-testid="battle-sent">
            <b>{T.sent}</b>
            <small>{picked}</small>
          </p>
          <Button data-k="btn" onClick={() => setAgain(true)} data-testid="battle-again">
            {T.again}
          </Button>
        </div>
      ) : (
        <>
          <div className={css.tabs} role="tablist" aria-label={T.tabs}>
            {tabs.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => (setTab(k), onFold(false))} data-testid={`battle-tab-${k}`}>
                {T.tab[k]}
              </button>
            ))}
            <button type="button" className={css.fold} aria-expanded={!fold} aria-label={fold ? RT.unfold : RT.fold} onClick={() => onFold(!fold)} data-testid="battle-fold">
              <Icon name={fold ? "chevronUp" : "chevronDown"} size={16} />
            </button>
          </div>
          {fold ? null : (
          <div className={css.body}>
            {tab === "hit" ? (
              <>
                {gun
                  ? segs(
                      T.how,
                      [
                        { id: "gun" as const, n: gun.ammo.length ? T.shoot(gun.n) : T.strike(gun.n), sub: gun.ammo.length ? T.has(gun.ammo.reduce((n, a) => n + a.c, 0)) : T.noAmmo(dmgText(gun.hit)) },
                        { id: "hit" as const, n: T.weapon(me.weapon), sub: me.atk },
                      ],
                      way,
                      setWay,
                      "battle-how",
                    )
                  : null}
                {way === "gun" && gun?.ammo.length ? segs(T.ammo, gun.ammo.map((a) => ({ id: a.id, n: T.rounds(a.n, a.c), sub: T.dmg(dmgText(a.dmg)) })), shot?.id ?? "", setAmmo, "battle-ammo") : null}
                {bt.foes.length > 1 ? segs(T.target, [{ id: "", n: T.any }, ...bt.foes.map((f) => ({ id: f.id, n: f.n }))], foe ?? "", (id) => onAim(id || null), "battle-aim") : null}
                <p className={css.say} data-testid="battle-say">
                  {way === "gun" && gun ? (shot ? T.shotSay(dmgRange(shot.dmg), shot.n, shot.c) : T.strikeSay(dmgRange(gun.hit))) : `${T.weapon(me.weapon)} · ${me.atk} · ${me.crit}`}
                </p>
              </>
            ) : null}
            {tab === "item" ? (
              me.items?.length ? (
                <>
                  <PickName label={T.pickItem} value={row} options={me.items.map((i) => ({ id: i.row, n: T.itemOf(i.n, i.c) }))} onPick={setRow} testId="battle-item" />
                  {item?.aim ? people : null}
                  <p className={css.say}>{T.itemNote}</p>
                </>
              ) : (
                <p className={css.say}>{T.noItems}</p>
              )
            ) : null}
            {tab === "heal" && h ? (
              <>
                {me.heals.length > 1 ? segs(FT.heal.what, me.heals.map((x) => ({ id: x.k, n: x.n })), h.k, setHk, "battle-heal-what") : null}
                {segs(FT.heal.lv, h.dice.map((d, i) => ({ id: String(i), n: FT.heal.lvOf(i + 1, d) })), String(Math.min(lv, h.dice.length - 1)), (id) => setLv(Number(id)), "battle-heal-lv")}
                {people}
                <p className={css.say}>{`${h.n} · ${FT.heal.calc(h.statN, h.sv, h.dice[Math.min(lv, h.dice.length - 1)]!, h.k === "pol")}`}</p>
              </>
            ) : null}
            {tab === "flee" ? <p className={css.say}>{T.fleeSay(me.flee.stat, me.flee.sv, me.flee.die, me.flee.dc)}</p> : null}
          </div>
          )}
          <Button data-k="btn pri" tone="solid" className={css.go} disabled={busy || !act} onClick={() => void send()} data-testid="battle-send">
            {T.submit}
          </Button>
        </>
      )}
    </div>
  );
}
/** 낸 행동을 한 줄로(나에게만) */
function sayOf(a: BattleAct, me: BattleMine, bt: BattleView): string {
  const who = (id: string | null) => bt.who.find((w) => w.id === id)?.n ?? "";
  if (a.t === "hit" || a.t === "gun") {
    const how = a.t === "hit" ? T.weapon(me.weapon) : a.ammo ? `${T.shoot(me.gun?.n ?? "")} · ${me.gun?.ammo.find((x) => x.id === a.ammo)?.n ?? ""}` : T.strike(me.gun?.n ?? "");
    const f = bt.foes.find((x) => x.id === a.foe);
    return `${how} · ${f ? T.aimed(f.n) : T.random}`;
  }
  if (a.t === "item") return [T.tab.item, me.items?.find((i) => i.row === a.row)?.n ?? "", who(a.to)].filter(Boolean).join(" · ");
  if (a.t === "heal") return [T.tab.heal, me.heals.find((h) => h.k === a.k)?.n ?? "", who(a.to), FT.heal.lvN(a.lv + 1)].filter(Boolean).join(" · ");
  return T.tab.flee;
}
