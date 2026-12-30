/**
 * 전투의 기다림과, 한 사람 · 적 하나가 **쓰는 것**(W8-①-나 · D11-W8-1b 5장) — 물건 · 스킬 · 적의 효과와 특수 행동. 라운드의 차례와 카드는 battle.ts, 때리고 맞는 셈은 strike.ts예요.
 * 여기 것은 모두 결과가 날 때(battle.ts의 resolve) 불려요 — 그사이 못 쓰게 됐으면 안 쓴 것으로 하고 줄 하나만 남겨요.
 */
import { type BattleAct, type BLine } from "../battleCard";
import { type SkillDef } from "../skills";
import { skillHead } from "../skillSay";
import { FT } from "../textBattle";
import { amountOf, applyEffects, effectLater } from "./apply";
import { aimAt, aimFits, aimsOf, effectsOf, foeAims, useItem as spend } from "./bag";
import type { Block } from "./blocks";
import { onChars } from "./mutBattle";
import type { SparWait } from "./spar";
import { bondLines, type BondChange } from "./bond";
import { isFoe } from "./effects";
import { foeRow, onFoes, type FoeRow } from "./foe";
import { fxWorld } from "./fxWorld";
import { changeText, dayEnd } from "./happen";
import { todayOf } from "./questBlock";
import { bump, countOf, type Board } from "./run";
import { effOf, skillAims, skillKey, useSkill } from "./skill";
import { aliveFoes, petHit, type Round } from "./strike";
import type { Change, Effect, Kit, Sheet } from "./types";
import type { TrackerDef } from "../trackers";
import { validEffect } from "./valid";

/** left = 일시정지한 동안의 남은 시간(밀리초 · 도는 중이면 null) · out = 이 전투에서 빠진 사람(도주 · 사망 · 방을 떠남) */
export type BattleWait = { t: "battle"; block: string; card: string; round: number; foes: FoeRow[]; who: string[]; acts: Record<string, BattleAct>; out: Record<string, "fled" | "dead" | "gone">; ends: number | null; left: number | null; /** 앞 라운드의 결과(이 카드 맨 위에 그대로 — 카드를 고칠 때 다시 실어요) */ prev: BLine[]; /** 이번 전투에서 받은 피해 합 · 쓴 "전투당 1회" 스킬("캐릭터 스킬") — W8-①-나 앞에서 시작한 전투에는 없어요 */ taken?: Record<string, number>; used?: string[]; /** 이 라운드에 행동을 낸 차례(다시 고르면 맨 뒤로 — 협동 스킬의 "먼저 낸 사람" · W8-③-가) */ seq?: string[]; /** 추적자와의 전투면 그 추적자(나타난 때의 사본 — W8-②-가) */ tk?: TrackerDef; /** 변이 전투면 적 자리에 선 캐릭터(W8-②-나 — foes의 첫 줄이 그 거울이에요) · out = 빠진 까닭(free = 변이가 풀림) */ mut?: { id: string; out?: "fled" | "dead" | "gone" | "free" }; /** 변이한 캐릭터 · 대련하는 사람의 쪽에서 본 전투(저장하지 않아요 — mutBattle.ts sideOf · spar.ts sparSide) */ side?: true; /** 대련이면 그 몫(W8-③-나 — 적이 없고 who가 두 사람) */ spar?: SparWait };
export type Blk = Extract<Block, { t: "battle" }>;

export const nameOf = (b: Board, id: string) => b.chars.find((c) => c.id === id)?.name ?? b.sheets.get(id)?.name ?? "";
export const set = (kit: Kit) => kit.fight!.set;
/** 아직 싸우는 사람 */
export const fighters = (w: BattleWait): string[] => w.who.filter((c) => !w.out[c]);
export const alive = (w: BattleWait): FoeRow[] => aliveFoes(w.foes);
/** 이 라운드에 행동을 내야 하는 사람 — 변이 전투면 변이한 캐릭터도 */
export const askers = (w: BattleWait): string[] => [...fighters(w), ...(w.mut && !w.mut.out ? [w.mut.id] : [])];
/** 전투 중의 kit — picks = 그 사람이 고른 적(스킬 · 물건을 쓸 때만 · 안 넘기면 적에게 가는 효과는 아무 일도 없어요) */
export const inBattle = (kit: Kit, w?: BattleWait, cast?: { b: Board; me: string; picks: readonly string[]; from: string }): Kit => {
  if (!w) return { ...kit, battle: true };
  const k: Kit = {
    ...kit, battle: true,
    bat: {
      dmg: (c) => w.taken?.[c] ?? 0,
      get foes() { return alive(w).length; },
      foe: (e, me, now) => {
        if (!cast) return { texts: [] };
        const live = alive(w);
        const mine = cast.picks.flatMap((id) => live.find((f) => f.id === id) ?? []);
        const list = e.tg === "foes" ? live : e.tg === "foeN" ? mine.slice(0, e.tgN ?? 1) : mine.slice(0, 1);
        // 적 자리에 선 캐릭터(변이 전투)에게는 그 진짜 한 벌에(W8-②-나)
        if (list.some((f) => f.ch)) return onChars(e, me, list, cast.from, k, now);
        return onFoes(e, me, list, cast.from, k, (f, plus) => petHit({ b: cast.b, kit: k, name: (id) => nameOf(cast.b, id) }, cast.me, f, plus));
      },
    },
  };
  return k;
};

/* ── 적이 우리 편에게 ── */

/** 적이 가진 효과 가운데 지금 걸 수 있는 것 — 상태이상 걸기도(W8-①-나) */
export function foeFx(list: readonly unknown[], kit: Kit): Effect[] {
  const w = fxWorld(kit);
  return list.flatMap((e) => { const got = validEffect(e, { ctx: "enemy" }, w); return got.ok && !effectLater({ ...got.value, tg: "me" }) ? [got.value] : []; });
}
/** 적의 효과를 우리 편에게 — 줄마다 확률. 돌려주는 것 = 바뀐 것의 글 */
export function foeOn(b: Board, kit: Kit, list: readonly Effect[], to: string, all: readonly string[], from: string): string {
  const texts: string[] = [];
  for (const e of list) {
    if ((e.pct ?? 100) < 100 && kit.roll(1, 100) > (e.pct ?? 100)) continue;
    const who = e.tg === "room" ? all : [to];
    for (const id of who) {
      if (!b.sheets.get(id)?.alive) continue;
      const got = applyEffects([{ ...e, tg: "me" }], b.sheets, { me: id, pick: null, room: [id] }, { ctx: "enemy", from, ref: null }, kit, dayEnd(kit.now, kit.dayH));
      if (!got.changes.length) continue;
      put(b, id, got.all.get(id)!);
      const t = changeText(got.changes, kit);
      if (t) texts.push(who.length > 1 ? `${nameOf(b, id)} ${t}` : t);
    }
  }
  return texts.join(" · ");
}
export function put(b: Board, id: string, s: Sheet): void {
  b.sheets.set(id, s);
  b.out.turned.add(id);
}
/* ── 우리 편이 써요 ── */

/** 이 방의 사망한 캐릭터(부활의 대상 — 주인이 있는 것만) */
export const downs = (b: Board) => b.chars.filter((c) => c.owner !== null && b.sheets.get(c.id)?.alive === false);
/** 전투에서 그 효과를 고른 사람에게 쓸 수 있나 — 부활은 이 방의 사망한 사람 · 변이 풀기는 이 방의 변이한 사람(적 자리에 선 사람도) · 나머지는 아직 싸우는 사람 */
export function aimOk(b: Board, w: BattleWait, eff: readonly Effect[], id: string): boolean {
  const at = aimAt(eff);
  if (at === "live") return fighters(w).includes(id);
  // 대련에서는 나에게만 — 남을 되살리거나 변이를 풀지 못해요(W8-③-나)
  if (w.spar) return false;
  // 변이한 캐릭터는 남을 부활시키지 못해요(적 쪽이라 — W8-②-나)
  if (at === "down" && w.side) return false;
  return b.chars.some((c) => c.id === id && c.owner !== null) && aimFits(b.sheets.get(id), at);
}
/** 그 스킬을 쓴 수 — 전투당 1회는 이 전투의 기다림이 · 나머지는 횟수 기록이 */
export function usedOf(b: Board, kit: Kit, w: BattleWait, char: string, d: Pick<SkillDef, "id" | "cnt">): number {
  if (d.cnt === "bat") return w.used?.includes(`${char} ${d.id}`) ? 1 : 0;
  const key = skillKey(d, char, { ...kit, today: todayOf(b, kit) });
  return key ? countOf(b, key) : 0;
}
/** 쓴 것의 결과 — 사람마다 묶어 한 줄로(적에게 한 일은 그대로 이어서) */
export function whatText(b: Board, kit: Kit, id: string, changes: readonly Change[]): string {
  const ours = changes.filter((c) => c.t !== "foe" && c.t !== "bond");
  const whos = [...new Set(ours.map((c) => c.who))];
  return [...whos.map((c) => { const t = changeText(ours.filter((x) => x.who === c), kit); return t && (whos.length > 1 || c !== id) ? `${nameOf(b, c)} ${t}` : t; }), ...changes.flatMap((c) => (c.t === "foe" ? [c.text] : []))].filter((t) => t).join(" · ");
}
/** 스킬 · 물건이 적에게 — 안 고른 "적 1마리"는 여기서 한 번만 무작위로(한 스킬의 줄마다 다른 적이 되지 않게) */
function aimFoes(w: BattleWait, kit: Kit, eff: readonly Effect[], sent: readonly string[]): string[] {
  const live = alive(w);
  const mine = sent.filter((id) => live.some((f) => f.id === id));
  return !mine.length && live.length && foeAims(eff) === 1 ? [live[kit.roll(1, live.length) - 1]!.id] : mine;
}
/** 쓰는 동안 쓰러진 적의 줄 */
export function withDowns(r: Round, work: () => void): void {
  const was = new Set(aliveFoes(r.foes).map((f) => f.id));
  work();
  for (const f of r.foes) if (f.hp === 0 && !f.ch && was.has(f.id)) r.add(FT.line.foeDead(f.n, f.d.dieT), "ok");
}
export function item(r: Round, kit0: Kit, w: BattleWait, id: string, a: Extract<BattleAct, { t: "item" }>): void {
  const { b, add } = r;
  const s = b.sheets.get(id)!;
  const row = s.bag.find((x) => x.id === a.row);
  const it = row && r.kit.item(row.item);
  const eff = it ? effectsOf(it, row.grade) : [];
  const aims = aimsOf(eff);
  const pick = it && aims === 1 ? a.to : null;
  // 고른 여러 명 — 그사이 빠진 사람만 빼고 써요(한 명도 안 남으면 못 써요 · 스킬과 같게)
  const picks = aims > 1 ? (a.tos ?? []).filter((x) => aimOk(b, w, eff, x)) : [];
  // 부활은 지금 사망해 있는 사람에게만 · 나머지는 아직 싸우는 사람에게만(그사이 달라졌으면 못 써요 — 물건은 그대로)
  if (!it || (pick !== null && !aimOk(b, w, eff, pick)) || (aims > 1 && !picks.length)) return add(FT.line.itemNo(nameOf(b, id), it?.n ?? ""));
  withDowns(r, () => {
    const kit = inBattle(kit0, w, { b, me: id, picks: aimFoes(w, r.kit, eff, a.foes ?? []), from: it.n });
    const got = spend(b.sheets, { me: id, pick, picks, room: fighters(w) }, a.row, kit, dayEnd(kit.now, kit.dayH));
    if (!got.ok) return add(FT.line.itemNo(nameOf(b, id), it.n));
    for (const [k, t] of got.all) if (b.sheets.get(k) !== t) put(b, k, t);
    add(FT.line.item(nameOf(b, id), it.n, pick !== null && pick !== id ? nameOf(b, pick) : picks.length ? picks.map((x) => nameOf(b, x)).join(" · ") : null, whatText(b, kit, id, got.changes)), "ok");
    for (const t of bondLines(got.changes.filter((c): c is BondChange => c.t === "bond"), (x) => nameOf(b, x), kit)) add(t, "ok");
  });
}
/** 스킬(W8-①-나) — 횟수와 비용은 결과가 날 때. 그사이 모자라졌거나 바뀔 것이 없으면 안 쓴 것으로(D11-W8-1b 5장) */
export function skill(r: Round, kit0: Kit, w: BattleWait, id: string, a: Extract<BattleAct, { t: "skill" }>): void {
  const { b, add } = r;
  const d = r.kit.skills?.(id).find((k) => k.id === a.id);
  const no = () => add(FT.line.skillNo(nameOf(b, id), d?.n ?? ""));
  if (!d) return no();
  const eff = effOf(d, r.kit);
  const to = a.to.filter((x) => aimOk(b, w, eff, x));
  if (skillAims(eff) && !to.length) return no();
  withDowns(r, () => {
    const kit = inBattle(kit0, w, { b, me: id, picks: aimFoes(w, r.kit, eff, a.foes), from: d.n });
    const used = usedOf(b, kit, w, id, d);
    const got = useSkill(b.sheets, { me: id, pick: to[0] ?? null, picks: to, room: fighters(w) }, d, used, kit, dayEnd(kit.now, kit.dayH));
    if (!got.ok) return no();
    for (const [k, t] of got.all) if (b.sheets.get(k) !== t) put(b, k, t);
    if (d.cnt === "bat") w.used = [...(w.used ?? []), `${id} ${d.id}`];
    const key = skillKey(d, id, { ...kit, today: todayOf(b, kit) });
    if (key) bump(b, key);
    // 연출은 전투 밖에서 쓸 때와 같은 스킬 카드로(결과 카드보다 먼저) · 여기에는 결과만(D11-W8-1b 15장)
    r.casts.push({ v: 1, t: "skill", who: { id, n: nameOf(b, id) }, name: d.n, pic: d.pic, ...(d.fit ? { fit: d.fit } : {}), head: skillHead(kit.rules.skillSay ?? "", nameOf(b, id), d.n), say: d.say, desc: d.desc, fx: [] });
    add(FT.line.skill(nameOf(b, id), d.n, whatText(b, kit, id, got.changes)), "ok");
    for (const t of bondLines(got.changes.filter((c): c is BondChange => c.t === "bond"), (x) => nameOf(b, x), kit)) add(t, "ok");
  });
}
/** 특수 행동 — 라운드마다 확률. 적에게 가는 것은 체력 회복만, 나머지는 우리 편에게 */
export function special(r: Round, w: BattleWait, f: FoeRow): void {
  const { b, kit, add } = r;
  for (const e of foeFx(f.d.spE, kit)) {
    if (kit.roll(1, 100) > (e.pct ?? 100)) continue;
    if (e.tg === "me" || isFoe(e.tg)) {
      const me = b.sheets.get(w.who[0]!)!;
      for (const x of e.tg === "foes" ? alive(w) : [f]) {
        if (e.k !== "hp") {
          // 자신을 세게(공격값 · 방어값 · 회피 …) — W8-①-나
          const t = foeRow(x, e, me, f.d.n, kit);
          if (t) add(FT.line.foeDo(f.n, t));
          continue;
        }
        const was = x.hp;
        x.hp = Math.min(x.d.hp, Math.max(0, x.hp + Math.round(amountOf(e, me, me, kit))));
        if (x.hp > was) add(FT.line.foeDo(x.n, FT.line.foeHeal(x.hp - was, x.hp, x.d.hp)));
      }
      continue;
    }
    const pool = fighters(w).filter((c) => !r.back.has(c));
    if (!pool.length) return;
    const to = pool[kit.roll(1, pool.length) - 1]!;
    const t = foeOn(b, kit, [{ ...e, pct: 100 }], to, pool, f.d.n);
    if (t) add(FT.line.foeDo(f.n, e.tg === "room" ? t : `${nameOf(b, to)} ${t}`), "wn");
  }
}
