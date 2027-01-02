"use client";
/**
 * 전투의 행동 줄(W8-① · 시안 World-Battle `.bab` · 총과 탄환은 확정 2026-12-25 시안 · D11-W8-1 2장) — 입력 칸 바로 위. 전투 중인 내 캐릭터가 있을 때 진입 버튼 줄 자리에 떠요.
 * - 탭: 공격(무엇으로 · 탄환 · 대상) · 아이템 · 회복 · 스킬(W8-①-나) · 도주. 부활이 든 것은 이 방의 사망한 사람만 골라요.
 * - 고른 행동은 서버에만 있고 나에게만 보여요. 낸 뒤에도 결과가 나기 전까지 [다시 고르기]로 바꿀 수 있어요.
 * - 피해 · 남은 탄환은 서버가 셈해요 — 여기 숫자는 미리 보는 것이에요.
 */
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { RT } from "@/lib/world/textRun";
import { Button } from "@/components/common/Button";
import type { BattleAct, BattleCall, BattleCoop, BattleMine, BattleView } from "@/lib/world/battleCard";
import { linked, pplFits } from "@/lib/world/pairs";
import { PRT } from "@/lib/world/textPair";
import type { BarKey } from "@/lib/world/keys";
import type { Act } from "@/lib/world/engine/run";
import { FT, dmgRange, dmgText } from "@/lib/world/textBattle";
import { whySkill } from "@/lib/world/textBond";
import { BDT } from "@/lib/world/textBody";
import { SPT } from "@/lib/world/textSpar";
import { PickName } from "../PickName";
import css from "./battle.module.css";
import styles from "./play.module.css";

const T = FT.act;
type Tab = "hit" | "item" | "heal" | "skill" | "flee" | "yield";
const tabName = (k: Tab): string => (k === "yield" ? SPT.act.yield : T.tab[k]);
type Props = { bt: BattleView; me: BattleMine; /** 내 캐릭터가 여럿이면 바꿔 고르기 */ mine: BattleMine[]; onMe: (id: string) => void; aim: string | null; onAim: (id: string | null) => void; onAnswer: (block: string, act: Act, char: string | null) => Promise<void> };

export function BattleBar(p: Props) {
  // 라운드 · 캐릭터 · 낸 행동이 바뀌면 고르던 것을 새로
  const [fold, setFold] = useState(false);
  const [last, setLast] = useState<Last>({ way: "gun", ammo: "" });
  return <Bar key={`${p.bt.card}:${p.me.id}:${p.me.act ? "in" : ""}`} {...p} fold={fold} onFold={setFold} last={last} onLast={setLast} />;
}

/** 앞 라운드에 고른 무기 · 탄환(다음 라운드에도 그대로 골라 둬요) */
type Last = { way: "gun" | "hit"; ammo: string };
function Bar({ bt: all, me, mine, onMe, aim, onAim, onAnswer, fold, onFold, last, onLast }: Props & { fold: boolean; onFold: (on: boolean) => void; last: Last; onLast: (l: Last) => void }) {
  // 변이한 캐릭터는 상대편 캐릭터들이 적이고, 물건은 자기에게만 써요(W8-②-나)
  const bt = me.side ? { ...all, foes: me.side.foes, who: me.side.who, downs: [] } : all;
  const muts = bt.muts ?? [];
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("hit");
  const gun = me.gun;
  const [way, setWay] = useState<"gun" | "hit">(gun ? last.way : "hit");
  const [ammo, setAmmo] = useState(gun?.ammo.some((a) => a.id === last.ammo) ? last.ammo : (gun?.ammo[0]?.id ?? ""));
  const [row, setRow] = useState("");
  const [to, setTo] = useState(me.id);
  const [sid, setSid] = useState("");
  const [down, setDown] = useState("");
  const [mut, setMut] = useState("");
  const [tos, setTos] = useState<string[]>([]);
  const [hits, setHits] = useState<string[]>([]);
  const [mates, setMates] = useState<string[]>([]);
  const [hk, setHk] = useState<BarKey | "">(me.heals[0]?.k ?? "");
  const [lv, setLv] = useState(0);
  const shot = gun?.ammo.find((a) => a.id === ammo) ?? gun?.ammo[0];
  const item = me.items?.find((i) => i.row === row);
  const h = me.heals.find((x) => x.k === hk) ?? me.heals[0];
  // 대련(W8-③-나) — 상대가 한 사람이라 고를 것이 없고, 회복과 물건은 나에게만
  const sp = all.spar;
  const foe = sp ? (bt.foes[0]?.id ?? null) : bt.foes.some((f) => f.id === aim) ? aim : null;
  // 스킬 탭에는 내 스킬과 협동 스킬(W8-③-가)이 같이 — 하나만 골라져요
  const co = me.coops.find((k) => k.id === sid);
  const sk = me.skills.find((k) => k.id === sid) ?? co;
  const nm = new Map(bt.who.map((w) => [w.id, w.n]));
  // 같이 쓸 사람 — 한 명뿐이면 저절로
  const near = co?.near ?? [];
  const team = co ? (near.length === Number(co.ppl) - 1 ? near : mates.filter((id) => near.includes(id)).slice(0, co.ppl === "2" ? 1 : near.length)) : [];
  const teamOk = !co || (pplFits(co.ppl, team.length + 1) && linked([me.id, ...team], co.links));
  // 부활의 대상 — 고른 사람이 그사이 살아났으면 첫 사람으로
  const back = bt.downs.some((d) => d.id === down) ? down : (bt.downs[0]?.id ?? "");
  const cured = muts.some((d) => d.id === mut) ? mut : (muts[0]?.id ?? "");
  const pool = sk?.back ? bt.downs : sk?.mut ? muts : bt.who;
  const picks = (sp ? [me.id] : tos).filter((id) => pool.some((x) => x.id === id)).slice(0, sk?.aims ?? 0);
  const many = (max: number) => (sp ? bt.foes.map((f) => f.id) : hits).filter((id) => bt.foes.some((f) => f.id === id)).slice(0, max);
  /** 고를 적 — 1마리면 공격 대상과 같은 값(안 고르면 무작위) · 여러 마리면 따로 고른 것 */
  const foesOf = (n: number) => (n > 1 ? many(n) : n === 1 && foe ? [foe] : []);
  const itemFoes = foesOf(item?.foes ?? 0);
  // 고른 여러 명에게 쓰는 물건(W9-②-다) — 스킬과 같은 고르기
  const itemMany = (item?.aims ?? 1) > 1;
  const itemPool = item?.back ? bt.downs : item?.mut ? muts : bt.who;
  const itemTos = itemMany ? (sp ? [me.id] : tos).filter((id) => itemPool.some((x) => x.id === id)).slice(0, item!.aims) : [];
  const itemOk = !!item && !(itemMany && !itemTos.length) && !(item.back && !itemMany && !back) && !(item.mut && !itemMany && !cured) && !((item.foes ?? 0) > 1 && !itemFoes.length);
  const skTo = !sk?.aims ? [] : sk.aims > 1 ? picks : sk.back ? (back ? [back] : []) : sk.mut ? (cured ? [cured] : []) : [to];
  const skOk = !!sk && !sk.why && teamOk && !(sk.aims && !skTo.length) && !(sk.foes > 1 && !many(sk.foes).length);
  const tabs = ([["hit", true], ["item", me.items !== null], ["heal", me.heals.length > 0], ["skill", me.skills.length + me.coops.length > 0], ["flee", !sp], ["yield", !!sp]] as const).filter(([, on]) => on).map(([k]) => k);
  // "페어만"인 회복이면 이 전투의 내 페어만(W8-③-가)
  const healTo = h?.to ? (h.to.includes(to) ? to : (h.to[0] ?? "")) : to;
  const act: BattleAct | null =
    tab === "hit" ? (way === "gun" && gun ? { t: "gun", foe, ammo: shot?.id ?? null } : { t: "hit", foe })
    : tab === "item" ? (item && itemOk ? { t: "item", row: item.row, ...(itemMany ? { tos: itemTos } : {}), to: item.aim && !itemMany ? (item.back ? back : item.mut ? cured : to) : null, ...(itemFoes.length ? { foes: itemFoes } : {}) } : null)
    : tab === "skill" ? (co ? (skOk ? { t: "coop", id: co.id, with: team, to: skTo, foes: foesOf(co.foes) } : null) : sk && skOk ? { t: "skill", id: sk.id, to: skTo, foes: foesOf(sk.foes) } : null)
    : tab === "heal" ? (h && healTo && me.healCnt?.left !== 0 ? { t: "heal", k: h.k, to: healTo, lv: Math.min(lv, h.dice.length - 1) } : null)
    : { t: tab };
  const send = async (a = act) => {
    if (!a || busy) return;
    setBusy(true);
    if (tab === "hit" && gun) onLast({ way, ammo: shot?.id ?? "" });
    await onAnswer(bt.block, { t: "battle", round: bt.round, a }, me.id);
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
  /** 여러 개 고르기 — 다 찼으면 안 고른 것은 못 눌러요 */
  const multi = (label: string, list: readonly { id: string; n: string }[], cur: readonly string[], max: number, set: (l: string[]) => void, testId: string) => (
    <div className={css.row}>
      <span>{label}</span>
      <div className={styles.people} data-k="seg" role="group" aria-label={label} data-testid={testId}>
        {list.map((x) => {
          const on = cur.includes(x.id);
          return (
            <button key={x.id} type="button" aria-pressed={on} disabled={!on && cur.length >= max} onClick={() => set(on ? cur.filter((y) => y !== x.id) : [...cur, x.id])}>
              {x.n}
            </button>
          );
        })}
      </div>
    </div>
  );
  const foePick = bt.foes.length > 1 ? segs(T.target, [{ id: "", n: T.any }, ...bt.foes.map((f) => ({ id: f.id, n: f.n }))], foe ?? "", (id) => onAim(id || null), "battle-aim") : null;
  const foeRow = (n: number) => (sp ? null : n > 1 ? multi(T.foesMany(n, many(n).length), bt.foes, many(n), n, setHits, "battle-foes") : n === 1 ? foePick : null);
  const downRow = bt.downs.length ? segs(T.down, bt.downs, back, setDown, "battle-down") : <p className={css.say}>{T.noDown}</p>;
  const mutRow = muts.length ? segs(BDT.whom, muts, cured, setMut, "battle-mut-to") : <p className={css.say}>{BDT.noMut}</p>;
  const people = sp ? null : segs(T.toWho, bt.who.map((w) => ({ id: w.id, n: w.id === me.id ? FT.heal.me(w.n) : w.n })), to, setTo, "battle-to");
  const picked = me.act ? sayOf(me.act, me, bt) : "";
  return (
    <div className={css.act} data-k="fr bab" role="group" aria-label={sp ? SPT.act.label(me.n) : T.label(me.n)} data-testid="battle-bar">
      {mine.length > 1 ? segs(T.who, mine.map((m) => ({ id: m.id, n: m.n, sub: m.act ? FT.card.st.in : undefined })), me.id, onMe, "battle-me") : null}
      {bt.paused ? (
        <p className={css.say}>{T.paused}</p>
      ) : null}
      {!bt.paused ? me.calls.map((c) => <Call key={`${c.id}:${c.from}`} c={c} k={me.coops.find((x) => x.id === c.id)} busy={busy} onJoin={() => void send({ t: "coop", id: c.id, with: c.with, to: [], foes: [] })} />) : null}
      {bt.paused ? null : me.act && !again ? (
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
                {tabName(k)}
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
                {foePick}
                <p className={css.say} data-testid="battle-say">
                  {way === "gun" && gun ? (shot ? T.shotSay(dmgRange(shot.dmg), shot.n, shot.c) : T.strikeSay(dmgRange(gun.hit))) : `${T.weapon(me.weapon)} · ${me.atk} · ${me.crit}`}
                </p>
                {sp && !sp.real ? <p className={css.say} data-testid="spar-virt-note">{way === "gun" && shot ? `${SPT.act.noItem}. ${SPT.act.ammoNote}` : SPT.act.noItem}</p> : null}
              </>
            ) : null}
            {tab === "item" ? (
              me.items?.length ? (
                <>
                  <PickName label={T.pickItem} value={row} options={me.items.map((i) => ({ id: i.row, n: T.itemOf(i.n, i.c) }))} onPick={setRow} testId="battle-item" />
                  {item && itemMany ? (sp ? null : multi(T.toMany(item.aims!, itemTos.length), itemPool, itemTos, item.aims!, setTos, "battle-item-many")) : item?.aim ? (item.back ? downRow : item.mut ? mutRow : people) : null}
                  {item?.foes ? foeRow(item.foes) : null}
                  <p className={css.say}>{sp ? SPT.act.itemNote : T.itemNote}</p>
                </>
              ) : (
                <p className={css.say}>{T.noItems}</p>
              )
            ) : null}
            {tab === "heal" && h ? (
              <>
                {me.heals.length > 1 ? segs(FT.heal.what, me.heals.map((x) => ({ id: x.k, n: x.n })), h.k, setHk, "battle-heal-what") : null}
                {segs(FT.heal.lv, h.dice.map((d, i) => ({ id: String(i), n: FT.heal.lvOf(i + 1, d) })), String(Math.min(lv, h.dice.length - 1)), (id) => setLv(Number(id)), "battle-heal-lv")}
                {h.to ? (h.to.length ? segs(T.toWho, h.to.map((id) => ({ id, n: nm.get(id) ?? "" })), healTo, setTo, "battle-to") : <p className={css.say}>{PRT.healNoneBat}</p>) : people}
                <p className={css.say}>{`${h.n} · ${FT.heal.calc(h.statN, h.sv, h.dice[Math.min(lv, h.dice.length - 1)]!, h.k === "pol")}`}</p>
                {me.healCnt ? <p className={css.say} data-testid="battle-heal-left">{`${FT.heal.left(me.healCnt.left, me.healCnt.max)}${me.healCnt.left ? "" : ` — ${FT.heal.out}`}`}</p> : null}
              </>
            ) : null}
            {tab === "skill" ? (
              <>
                {me.skills.length ? segs(T.pickSkill, me.skills.map((k) => ({ id: k.id, n: k.n, sub: k.why ? whySkill(k.why) : k.cnt })), co ? "" : sid, setSid, "battle-skill") : null}
                {me.coops.length ? segs(PRT.coop, me.coops.map((k) => ({ id: k.id, n: k.n, sub: k.why ? whySkill(k.why) : k.cnt })), co ? sid : "", (id) => (setSid(id), setMates([])), "battle-coop") : null}
                {co && !co.why ? (near.length === Number(co.ppl) - 1 ? <p className={css.say} data-testid="battle-coop-with">{`${PRT.with(co.ppl === "2" ? PRT.with2 : PRT.with3)} · ${near.map((id) => nm.get(id) ?? "").join(" · ")}`}</p> : multi(PRT.with(co.ppl === "2" ? PRT.with2 : PRT.with3), near.map((id) => ({ id, n: nm.get(id) ?? "" })), team, co.ppl === "2" ? 1 : near.length, setMates, "battle-coop-pick")) : null}
                {sk && !sk.why ? (
                  <>
                    {sk.aims > 1 && !sp ? multi(T.toMany(sk.aims, picks.length), pool, picks, sk.aims, setTos, "battle-to-many") : sk.aims ? (sk.back ? downRow : sk.mut ? mutRow : people) : null}
                    {foeRow(sk.foes)}
                  </>
                ) : null}
                <p className={css.say} data-testid="battle-skill-say">
                  {sk ? (sk.why ? `${whySkill(sk.why)} · ${sk.eff ?? ""}` : T.skillSay(sk.eff ?? "", sk.cnt ?? "", sk.cost ?? "")) : T.skillNote}
                </p>
                {sp && !sp.real ? <p className={css.say} data-testid="spar-skill-note">{SPT.act.skillNote}</p> : null}
                {co && !co.why ? <p className={css.say}>{pplFits(co.ppl, team.length + 1) && !teamOk ? PRT.notLinked : PRT.note}</p> : null}
              </>
            ) : null}
            {tab === "yield" ? <p className={css.say} data-testid="spar-yield-say">{SPT.act.yieldSay}</p> : null}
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
/** 나와 같이 쓰려고 이미 낸 사람이 있어요 — 고른 상대에게만 보여요(Y180). [함께 쓰기] 한 번이면 같은 것을 내요 */
function Call({ c, k, busy, onJoin }: { c: BattleCall; k: BattleCoop | undefined; busy: boolean; onJoin: () => void }) {
  return (
    <div className={css.sent} data-testid="battle-call">
      <p>
        <b>{PRT.call(c.from, c.n)}</b>
        <small>{k?.why ? whySkill(k.why) : k ? T.skillSay(k.eff ?? "", k.cnt ?? "", k.cost ?? "") : ""}</small>
      </p>
      <Button data-k="btn pri" tone="solid" disabled={busy || !k || !!k.why} onClick={onJoin} data-testid="battle-join">
        {PRT.join}
      </Button>
    </div>
  );
}
/** 낸 행동을 한 줄로(나에게만) */
function sayOf(a: BattleAct, me: BattleMine, bt: BattleView): string {
  const who = (id: string | null) => [...bt.who, ...bt.downs, ...(bt.muts ?? [])].find((w) => w.id === id)?.n ?? "";
  const foes = (ids: readonly string[]) => ids.map((id) => bt.foes.find((f) => f.id === id)?.n ?? "");
  if (a.t === "hit" || a.t === "gun") {
    const how = a.t === "hit" ? T.weapon(me.weapon) : a.ammo ? `${T.shoot(me.gun?.n ?? "")} · ${me.gun?.ammo.find((x) => x.id === a.ammo)?.n ?? ""}` : T.strike(me.gun?.n ?? "");
    const f = bt.foes.find((x) => x.id === a.foe);
    return `${how} · ${f ? (bt.spar ? SPT.act.foe(f.n) : T.aimed(f.n)) : T.random}`;
  }
  if (a.t === "item") return [T.tab.item, me.items?.find((i) => i.row === a.row)?.n ?? "", ...(a.tos ? a.tos.map(who) : [who(a.to)]), ...foes(a.foes ?? [])].filter(Boolean).join(" · ");
  if (a.t === "skill") return [T.tab.skill, me.skills.find((k) => k.id === a.id)?.n ?? "", ...a.to.map(who), ...foes(a.foes)].filter(Boolean).join(" · ");
  if (a.t === "coop") return [PRT.coop, me.coops.find((k) => k.id === a.id)?.n ?? "", ...a.with.map(who)].filter(Boolean).join(" · ");
  if (a.t === "heal") return [T.tab.heal, me.heals.find((h) => h.k === a.k)?.n ?? "", who(a.to), FT.heal.lvN(a.lv + 1)].filter(Boolean).join(" · ");
  return a.t === "yield" ? SPT.act.yield : T.tab.flee;
}
