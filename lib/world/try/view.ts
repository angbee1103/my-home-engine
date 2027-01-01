/** 시험의 화면이 그리는 것(W9-⑤-나) — 지금 모습에서 셈만 해요(바꾸지 않아요). 카드 · 전투 줄은 플레이 화면의 것을 그대로 써요 */
import { faceOf } from "../bag";
import type { BattleSkill, BattleView } from "../battleCard";
import { actLeft, ACT_SYS } from "../engine/acts";
import type { Entry } from "../engine/blocks";
import { battleMine } from "../engine/battle";
import { check1 } from "../engine/cond";
import { facLv } from "../engine/facLv";
import { myVotes } from "../engine/flow";

import { actOf, condCtx, countOf, entryKey, moveWhy, mpcEntryHere, todOk } from "../engine/run";
import type { Kit, Sheet } from "../engine/types";
import { skillFace } from "../kit/skillFace";
import { MOVE_WHY } from "../kit/why";
import { ENTRY_SYS, type EntryKind } from "../keys";
import { condSay } from "../lists/more";
import type { ListCtx } from "../lists/spec";
import { dayLabel, tzName } from "../day";

import { whyText } from "../text";
import { SYS_NAME } from "../textFlow";
import { UT } from "../textBond";
import { TY } from "../textTry";
import type { PlayChar } from "../types";
import { load, type Loaded } from "./board";
import { fork, roomOf, type TryState } from "./state";
import type { TryWorld } from "./world";

export type EntrySt = "open" | "lock" | "hide" | "end";
export type EntryRow = { id: string; n: string; kind: EntryKind; here: boolean; st: EntrySt; why: string[]; left: number | null; draft: boolean };
export type Dest = { id: string; n: string; kind: string; why: string | null };
export type Shown = {
  /** 지금 방의 판(보기만) */ x: Loaded;
  rooms: { id: string; n: string; place: string; people: string[] }[]; room: string; name: string; place: { id: string; name: string } | null; tz: string; day: string;
  chars: PlayChar[]; sheets: Map<string, Sheet>; kit: Kit;
  rows: EntryRow[]; dests: Dest[]; battle: BattleView | null; votes: { card: string; char: string; pick: number }[];
  /** 흐름이 도는 중인가(진입 이름) · 무엇을 기다리나 */ run: { n: string; wait: string | null } | null;
};
const mid = (n: number, m: number) => Math.max(n, Math.round((n * (m + 1)) / 2));
/** 지금 방의 판(보기만 — 주사위는 가운데 값 · 적지 않아요) */
export const look = (w: TryWorld, s: TryState, room = s.at): Loaded => load({ w, s: fork(s), by: { roll: mid } }, room);

/** 이 진입을 그 캐릭터가 누를 수 있나 + 까닭(GM에게만 보이는 화면이라 조건의 내용까지) */
export function entryRow(w: TryWorld, x: Loaded, e: Entry, char: string | null, c: ListCtx): EntryRow {
  const { b, kit } = x;
  const o = w.open.get(e.id);
  const draft = e.draft;
  const hide: string[] = [];
  const shut: string[] = [];
  const sys = ENTRY_SYS[e.kind];
  if (draft) hide.push(TY.why.draft);
  if (sys && !b.sys[sys]) hide.push(TY.why.sys(SYS_NAME[sys][0]));
  if (!todOk(b, e)) hide.push(TY.why.tod(tzName(b.dayRules, Number(e.tod)) || "?"));
  if (!mpcEntryHere(b, kit, e)) hide.push(TY.why.mpc);
  if (e.kind === "facility" && e.open && facLv(kit, e.open, b.place) < 1) shut.push(TY.why.fac(c.names.facility.get(e.open)?.n ?? "?"));
  const at = condCtx(b, kit, char);
  for (const k of e.conds) if (!check1(k, at)) shut.push(TY.why.need(condSay(k, c)));
  const key = char ? entryKey(e, char, b.room, kit.now, b.day, kit.dayH) : null;
  const left = key ? Math.max(0, e.cntN - countOf(b, key)) : null;
  const act = actOf(b, e);
  const me = char ? b.sheets.get(char) : undefined;
  const acts = act && me && b.sys[ACT_SYS[act.k]] ? actLeft(me, kit, act.k) : null;
  const short = act && acts !== null && acts < act.n ? [TY.why.act] : [];
  const st: EntrySt = hide.length || (shut.length && e.hide === "hide") ? "hide" : shut.length || short.length ? "lock" : left === 0 ? "end" : "open";
  return { id: e.id, n: o?.n || e.name, kind: e.kind, here: e.place !== null, st, why: [...hide, ...shut, ...short, ...(left === 0 ? [TY.why.end] : [])], left, draft };
}
/** 행동 줄의 스킬에 글을 채워요(server/doors/run.ts withSkillText와 같은 글) */
function withText({ wk, kit }: Loaded, bt: BattleView | null): BattleView | null {
  if (!bt?.mine.some((m) => m.skills.length || m.coops.length)) return bt;
  const defs = new Map([...bt.mine.flatMap((m) => kit.skills?.(m.id) ?? []), ...(kit.bond?.coops ?? [])].map((d) => [d.id, d] as const));
  const names = { item: (id: string) => kit.item(id)?.n ?? UT.draw.noItem, gauge: (id: string) => kit.live?.gauges.find((g) => g.id === id)?.n ?? "", ail: (id: string) => kit.ails?.get(id)?.n ?? "" };
  const say = <K extends BattleSkill>(k: K): K => { const f = skillFace(defs.get(k.id)!, kit, wk.rules, names, k.used); return { ...k, eff: f.eff, cnt: f.cnt, cost: f.cost }; };
  return { ...bt, mine: bt.mine.map((m) => ({ ...m, skills: m.skills.map(say), coops: m.coops.map(say) })) };
}
export const playChar = (s: Sheet, { kit, wk }: Loaded): PlayChar => ({ id: s.id, name: s.name, pic: null, mine: true, body: !s.alive ? "dead" : s.mut ? "mutated" : "ok", gone: false, stats: s.stats, traits: s.traits, face: faceOf(s, kit, wk.rules) });

/** presser = 누를 사람 */
export function shown(w: TryWorld, s: TryState, presser: string | null, c: ListCtx): Shown {
  const x = look(w, s);
  const { b, kit } = x;
  const r = roomOf(s, s.at);
  const placeN = (id: string | null) => (id ? (w.allPlaces.get(id)?.name ?? "") : TY.noPlace);
  const ids = b.chars.map((y) => y.id);
  const who = presser && ids.includes(presser) ? presser : (b.chars.find((y) => y.alive)?.id ?? ids[0] ?? null);
  const rows = w.order.flatMap((id) => {
    const o = w.open.get(id)!;
    if (o.place !== null && o.place !== b.place) return [];
    const e = w.entry(id);
    return e ? [entryRow(w, x, e, who, c)] : [];
  });
  const linkOnly = !w.defs.sys.map || w.set.map.linkOnly;
  const dests = w.set.list.filter((p) => p.id !== b.place && !p.isArea).map((p): Dest => {
    const got = moveWhy(b, kit, p, w.set.links, linkOnly);
    return { id: p.id, n: p.name, kind: p.kind, why: got.ok ? null : got.why === "place_gone" ? TY.why.unseen : got.why === "place_locked" ? [TY.why.locked, ...p.conds.filter((k) => !b.chars.some((y) => check1(k, condCtx(b, kit, y.id)))).map((k) => TY.why.need(condSay(k, c)))].join(" · ") : got.why === "place_q" ? TY.why.flag(c.flags.find((f) => f.id === p.unlockFlag)?.n ?? "?") : whyText(MOVE_WHY[got.why], "") };
  });
  return {
    x, rooms: s.rooms.map((y) => ({ id: y.id, n: y.name, place: placeN(y.place), people: y.chars.map((id) => s.sheets.get(id)?.name ?? "") })), room: r.id, name: r.name, place: r.place ? { id: r.place, name: placeN(r.place) } : null,
    tz: tzName(b.dayRules, b.tz), day: dayLabel(b.dayRules, s.day), chars: b.chars.map((y) => playChar(b.sheets.get(y.id)!, x)), sheets: b.sheets, kit, rows, dests, battle: withText(x, battleMine(b, kit, ids)), votes: myVotes(b, ids),
    run: b.run ? { n: b.run.name, wait: b.run.wait?.t ?? null } : null,
  };
}
