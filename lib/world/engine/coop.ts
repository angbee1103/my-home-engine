/**
 * 전투의 협동 스킬(W8-③-가 · 기획서 2장 · 시안 World-Battle · D11-W8-3 1-2 · 2장 ② ③ · 3장) — 참여하는 사람이 **모두 같은 라운드에** 같은 스킬을 같은 사람들과 골라야 나가요.
 *
 * - 조건: 인원(2명 / 3명 이상) · 유대(N 이상으로 한 줄로 이어짐) · "페어끼리만"인 세계면 이어지는 둘이 페어.
 * - 결과가 날 때 한 번: 비용과 횟수는 참여한 사람 저마다 · 효과는 한 번. 하나라도 안 골랐거나 · 못 움직이거나 · 비용이 모자라면 불발(아무도 안 써요 · 그 라운드에 공격도 없음).
 * - 적과 대상은 **먼저 낸 사람**이 고른 것. 고른 상대에게만 "같이 쓰기 대기"가 보여요(battleMine의 calls — Y180).
 */
import type { BattleAct, BattleCall, BattleCoop } from "../battleCard";
import { linkOf, linked, pplFits, reachOf } from "../pairs";
import { skillHead } from "../skillSay";
import { staysOn, type CoopDef } from "../skills";
import { FT } from "../textBattle";
import { aimAt, foeAims, revives } from "./bag";
import { aimOk, alive, fighters, inBattle, nameOf, put, usedOf, whatText, withDowns, type BattleWait } from "./battleCast";
import { bondLines, bondOn, coopEdge, type BondChange } from "./bond";
import { dayEnd } from "./happen";
import { todayOf } from "./questBlock";
import { bump, type Board } from "./run";
import { scoreOf, stunned } from "./sheet";
import { effOf, skillAims, skillKey, skillWhy, useCoop } from "./skill";
import type { Round } from "./strike";
import type { Kit, Sheet } from "./types";

export type CoopAct = Extract<BattleAct, { t: "coop" }>;
const defOf = (kit: Kit, id: string): CoopDef | undefined => (bondOn(kit) ? kit.bond!.coops.find((c) => c.id === id) : undefined);
const teamOf = (me: string, a: CoopAct): string[] => [me, ...a.with];
const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((id) => y.includes(id));
/** 이 모둠에서 같은 것을 낸 사람들 — 먼저 낸 차례대로 */
function agreed(w: BattleWait, id: string, team: readonly string[]): string[] {
  const nth = (c: string) => { const i = (w.seq ?? []).indexOf(c); return i < 0 ? w.who.indexOf(c) + 1000 : i; };
  return team.filter((c) => { const a = w.acts[c]; return a?.t === "coop" && a.id === id && same(teamOf(c, a), team); }).sort((x, y) => nth(x) - nth(y));
}

/** 이 협동 스킬을 낼 수 없는 까닭(Y179) — 결과가 날 때 다시 봐요 */
export function coopWhy(b: Board, kit: Kit, w: BattleWait, s: Sheet, a: CoopAct): "bad_pick" | "skill_no" | null {
  const d = defOf(kit, a.id);
  // 변이한 캐릭터는 혼자라 못 써요
  if (!d || w.side || skillWhy(d, s, usedOf(b, kit, w, s.id, d), kit)) return "skill_no";
  const team = teamOf(s.id, a);
  const here = fighters(w);
  if (new Set(team).size !== team.length || !team.every((id) => here.includes(id)) || !pplFits(d.ppl, team.length)) return "bad_pick";
  if (linkOf(team, coopEdge(b.sheets, kit, d.bond)) === null) return "bad_pick";
  const eff = effOf(d, kit);
  const [aims, foes] = [skillAims(eff), foeAims(eff)];
  if (a.foes.length > foes || !a.foes.every((id) => alive(w).some((f) => f.id === id))) return "bad_pick";
  if (a.to.length > aims || !a.to.every((id) => aimOk(b, w, eff, id))) return "bad_pick";
  // 먼저 낸 사람이 있으면 대상은 그 사람의 것이라 안 골라도 돼요
  if (agreed(w, a.id, team).some((id) => id !== s.id)) return null;
  return (aims > 0 && !a.to.length) || (foes > 1 && !a.foes.length) ? "bad_pick" : null;
}

/** 모둠의 첫 차례에 한 번 — done에 이 일을 끝낸 사람들을 넣어요(그 사람들의 차례는 이걸로 끝) */
export function coop(r: Round, kit0: Kit, w: BattleWait, id: string, a: CoopAct, done: Set<string>): void {
  const { b, add, kit } = r;
  const d = defOf(kit, a.id);
  const team = teamOf(id, a);
  const order = agreed(w, a.id, team);
  for (const c of order) done.add(c);
  const names = (list: readonly string[]) => list.map((c) => nameOf(b, c)).join(" · ");
  const no = (why: string) => add(FT.line.coopNo(names(order), d?.n ?? "", why));
  if (!d) return no("");
  const absent = team.filter((c) => !order.includes(c));
  if (absent.length) return no(FT.line.coopWhy.pick(names(absent)));
  const stuck = team.filter((c) => w.out[c] || r.back.has(c) || !b.sheets.get(c)?.alive || stunned(b.sheets.get(c)!, "battle", kit));
  if (stuck.length) return no(FT.line.coopWhy.stun(names(stuck)));
  const link = linkOf(team, coopEdge(b.sheets, kit, d.bond));
  if (link === null) return no(FT.line.coopWhy.link);
  const eff = effOf(d, kit);
  const lead = order[0]!;
  const acts = order.map((c) => w.acts[c] as CoopAct);
  const to = (acts.find((x) => x.to.length)?.to ?? []).filter((x) => aimOk(b, w, eff, x));
  const live = alive(w).map((f) => f.id);
  let foes = (acts.find((x) => x.foes.length)?.foes ?? []).filter((f) => live.includes(f));
  // 아무도 안 골랐거나 고른 적이 모두 쓰러졌으면 무작위로(고를 수 있는 수만큼 · 겹치지 않게)
  if (!foes.length) for (const pool = [...live]; pool.length && foes.length < foeAims(eff); ) foes = [...foes, ...pool.splice(kit.roll(1, pool.length) - 1, 1)];
  const at = new Map(team.map((c) => [c, b.sheets.get(c)!]));
  withDowns(r, () => {
    const all = (k: "stat" | "trait", x: string) => team.map((c) => scoreOf(at.get(c)!, kit0, k, x));
    const k: Kit = inBattle({ ...kit0, team: { sum: (t, x) => all(t, x).reduce((p, q) => p + q, 0), hi: (t, x) => Math.max(...all(t, x)), link } }, w, { b, me: lead, picks: foes, from: d.n });
    const got = useCoop(b.sheets, { me: lead, pick: to[0] ?? null, picks: to, room: fighters(w), team }, d, (c) => usedOf(b, k, w, c, d), k, dayEnd(k.now, k.dayH));
    if (!got.ok) return no(got.why === "skill_cost" && got.who ? FT.line.coopWhy.cost(nameOf(b, got.who)) : got.why === "skill_cnt" && got.who ? FT.line.coopWhy.cnt(nameOf(b, got.who)) : FT.line.coopWhy.none);
    for (const [c, t] of got.all) if (b.sheets.get(c) !== t) put(b, c, t);
    for (const c of team) {
      if (d.cnt === "bat") w.used = [...(w.used ?? []), `${c} ${d.id}`];
      const key = skillKey(d, c, { ...k, today: todayOf(b, k) });
      if (key) bump(b, key);
    }
    r.casts.push({ v: 1, t: "skill", who: { id: lead, n: names(order) }, name: d.n, pic: null, head: skillHead(k.rules.skillSay ?? "", names(order), d.n), say: "", desc: d.d, fx: [] });
    // 사람 이름을 늘 붙여요(누구에게 걸렸는지 — 여럿이 쓴 것이라 "나"가 없어요)
    add(FT.line.coop(names(order), d.n, whatText(b, k, "", got.changes)), "ok");
    for (const t of bondLines(got.changes.filter((c): c is BondChange => c.t === "bond"), (x) => nameOf(b, x), k)) add(t, "ok");
  });
}

/** 이 사람의 행동 줄에 — 이 전투에 같이 쓸 사람이 있는 협동 스킬(글은 문이 채워요) */
export function coopsFor(b: Board, kit: Kit, w: BattleWait, s: Sheet): BattleCoop[] {
  if (!bondOn(kit) || w.side || !fighters(w).includes(s.id)) return [];
  const here = fighters(w);
  return kit.bond!.coops.flatMap((d): BattleCoop[] => {
    const eff = effOf(d, kit);
    if (!eff.length || staysOn(eff)) return [];
    const edge = coopEdge(b.sheets, kit, d.bond);
    const links = here.flatMap((x, i) => here.slice(i + 1).flatMap((y): [string, string][] => (edge(x, y) === null ? [] : [[x, y]])));
    const near = d.ppl === "2" ? here.filter((c) => c !== s.id && linked([s.id, c], links)) : reachOf(s.id, here, links);
    if (near.length < Number(d.ppl) - 1) return [];
    const used = usedOf(b, kit, w, s.id, d);
    return [{ id: d.id, n: d.n, ppl: d.ppl, near, links: links.filter((l) => l.every((c) => c === s.id || near.includes(c))), aims: skillAims(eff), back: revives(eff), ...(aimAt(eff) === "mut" ? { mut: true as const } : {}), foes: foeAims(eff), why: skillWhy(d, s, used, kit), used }];
  });
}
/** 나와 같이 쓰려고 이미 낸 것 — **고른 상대에게만**(P4의 예외 · Y180). 나도 같은 것을 냈으면 없어요 */
export function callsFor(b: Board, kit: Kit, w: BattleWait, me: string): BattleCall[] {
  if (w.side || !fighters(w).includes(me)) return [];
  const out: BattleCall[] = [];
  for (const from of [...fighters(w)]) {
    const a = w.acts[from];
    const d = a?.t === "coop" && a.with.includes(me) ? defOf(kit, a.id) : undefined;
    if (!d || a?.t !== "coop") continue;
    const team = teamOf(from, a);
    if (agreed(w, d.id, team).includes(me) || out.some((o) => o.id === d.id && same([me, ...o.with], team))) continue;
    out.push({ id: d.id, n: d.n, from: agreed(w, d.id, team).map((c) => nameOf(b, c)).join(" · "), with: team.filter((c) => c !== me) });
  }
  return out;
}
