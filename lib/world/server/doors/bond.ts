import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { bondStageAt } from "../../bonds";
import { bondOf, isPair } from "../../engine/bond";
import { aimAt, aimFits } from "../../engine/bag";
import { wakeOne } from "../../engine/death";
import { effOf, skillAims, skillKey, skillWhy, useSkill, type SkillWhy } from "../../engine/skill";
import { changeText, dayEnd } from "../../engine/happen";
import { bondLines, type BondChange } from "../../engine/bond";
import { emit } from "../../engine/run";
import { todayOf } from "../../engine/questBlock";
import { stunned } from "../../engine/sheet";
import { turnOver } from "../../engine/lively";
import type { CharBody } from "../../keys";
import { BOND, EFFECT } from "../../limits";
import type { SkillCard } from "../../flowCards";
import { skillHead, skillText } from "../../skillSay";
import { UT } from "../../textBond";
import { RT } from "../../textRun";
import type { BondView, MakeDone } from "../../types";
import { anyFighting, fightingAnywhere, fightingNow } from "../battle";
import { done, isFail, peekWorld, refuse, stop, type Raw } from "../common";
import { peekRoom } from "../rooms";
import { loadSheets } from "../sheet";
import { skillFace } from "../skills";
import { keepsPrefs } from "./prefs";
import { namesIn, sysDoor, type In } from "./sysDoor";

/**
 * 유대 · 스킬창(W7-⑤ · 기획서 2장 · 시안 World-Sys `sxBondV` · D11 5장 · D11-W7-4 5장) — 읽기 w_bond · 고정 w_bond_pin · 스킬 쓰기 w_skill_use. 효과 붙이기와 그림은 doors/skill.ts.
 *
 * - 유대 · 단계 · 열린 협동 스킬 = 세계 안을 읽는 사람 모두. 내 스킬(횟수 · 비용 · 누구에게) = 그 캐릭터의 주인 · GM 쪽만. 고정한 사람 = 그 계정 본인만(Y142).
 * - 화면은 어느 스킬을 누구에게만 보내요. 값 · 횟수 · 비용은 서버가 세요(Y139). 한 번은 캐릭터 잠금 아래의 횟수 기록이 지켜요(R41).
 * - 턴으로 안 세요 · 다른 방의 진행에 묶인 캐릭터는 못 써요.
 */
const pinsOf = (v: unknown, char: string): string[] => {
  const x = (v as Record<string, unknown> | null)?.[char];
  return Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : [];
};

/** 싸우는 동안의 까닭 — "언제나 붙는" · "아직 못 쓰는" 스킬과 전투 밖에서만 쓰는 스킬은 그 까닭 그대로 */
const fightWhy = (...[d, s, used, kit]: Parameters<typeof skillWhy>): SkillWhy | "in_battle" => {
  const why = skillWhy(d, s, used, { ...kit, battle: true });
  return why === "skill_out" || why === "skill_later" || why === "skill_always" || why === "skill_none" ? why : "in_battle";
};
export const w_bond = defineDoor<{ char: unknown; room: unknown }, BondView>({
  name: "w_bond",
  mode: "read",
  open: "anyone",
  // 목록 표(단계 · 협동 스킬 · 스킬)는 GM 쪽만 직접 읽는 표라 서버 그대로 읽고, 세계 안을 읽는 사람인지 먼저 봐요(Y142)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx, viewer: v, now } = ctx;
    const [c] = isIdLike(char) ? ((await tx`select id, name, world_id, owner_id, skill_req from app.w_characters where id = ${char} and state = 'ok' and owner_id is not null`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, c?.world_id ?? null);
    if (isFail(w)) return w;
    if (!c || worldCan(v, "world.enter", w.t).result !== "ok") return NOT_FOUND;
    const id = c.id as string;
    const own = v.id !== null && c.owner_id === v.id;
    const see = worldCan(v, "bag.see", { ...w.t, own }).result === "ok";
    const r = see && isIdLike(room) ? await peekRoom(ctx, room, w) : null;
    const at = r && !isFail(r) && r.w.id === w.id ? r : null;
    const here = at?.chars.find((x) => x.id === id);
    const l = await loadSheets(tx, w.id, [id], now, [], here ? { room: at!.id } : {});
    if (!l.w.sys.bond) return stop("bond_off");
    const s = l.now.get(id);
    if (!s) return NOT_FOUND;
    const kit = l.w.kit;
    const K = kit.bond!;
    const [chars, prefs] = (await Promise.all([
      tx`select id, name from app.w_characters where world_id = ${w.id} and state = 'ok' and owner_id is not null and id <> ${id} order by approved_at, id`,
      own && keepsPrefs(v) ? tx`select bond_pins from app.w_prefs where world_id = ${w.id} and member_id = ${v.id}` : Promise.resolve([]),
    ])) as unknown as [Raw[], Raw[]];
    // "페어끼리만"인 세계면 협동 스킬 탭에는 페어만(W8-③-가)
    const only = kit.pair?.on === true && kit.pair.set.coop === "pair" && K.coops.length > 0;
    const others = chars.map((o) => {
      const n = bondOf(s, o.id as string, kit);
      return { id: o.id as string, n: o.name as string, v: n, stage: K.stages[bondStageAt(K.stages, n)]?.n ?? "", ...(isPair(kit, id, o.id as string) ? { pair: true as const } : {}), open: only && !isPair(kit, id, o.id as string) ? [] : K.coops.flatMap((k, i) => (n >= k.bond ? [i] : [])) };
    });
    // 협동 스킬 — 이 캐릭터에게 하나라도 열린 것만 내용을 보내요(아직 안 열린 것은 처음 열리는 유대만)
    const opened = new Set(others.flatMap((o) => o.open));
    const defs = kit.skills?.(id) ?? [];
    const uses = [...K.coops.filter((_, i) => opened.has(i)), ...(see ? defs : [])];
    const gauges = new Map((kit.live?.gauges ?? []).map((g) => [g.id, g.n]));
    const items = await namesIn(ctx, w.id, uses.flatMap((u) => (u.cost === "item" && u.costI ? [u.costI] : [])));
    const names = { item: (x: string) => items.get(x) ?? UT.draw.noItem, gauge: (x: string) => gauges.get(x) ?? "", ail: (x: string) => kit.ails?.get(x)?.n ?? "" };
    const at0 = [...opened].sort((a, b) => a - b);
    const coops = at0.map((i) => {
      const k = K.coops[i]!;
      const f = skillFace(k, kit, l.w.rules, names);
      return { n: k.n, d: k.d, ppl: k.ppl, bond: k.bond, eff: f.eff, cnt: f.cnt, cost: f.cost };
    });
    const can = !!here && own && worldCan(v, "bond.act", { ...w.t, done: at!.done, own, in_room: true, body: here.body as CharBody }).result === "ok";
    let skill: BondView["skill"] = null;
    if (see) {
      // 싸우는 동안에는 여기서 못 써요 — 버튼을 처음부터 막고 까닭을(D11-W8-1b 15장). 막는 것은 쓰기 문이 해요
      const fight = !!here && (await anyFighting(tx, at!.id, [id]));
      const keys = defs.flatMap((d) => skillKey(d, id, kit) ?? []);
      const cnts = new Map((keys.length ? ((await tx`select k, n from app.w_counters where world_id = ${w.id} and k = any(${keys})`) as unknown as Raw[]) : []).map((r) => [r.k as string, Number(r.n)]));
      const list = defs.map((d) => {
        const used = cnts.get(skillKey(d, id, kit) ?? "") ?? 0;
        return { ...skillFace(d, kit, l.w.rules, names, used), why: fight ? fightWhy(d, s, used, kit) : skillWhy(d, s, used, kit), day: d.cnt === "day" };
      }).filter((f) => f.kind !== "none");
      const live = (at && here ? at.chars : []).filter((x) => x.owner !== null && x.body !== "dead");
      const bars = live.length && list.some((f) => f.aims) ? new Map(((await tx`select character_id, hp from app.w_char_state where character_id = any(${live.map((x) => x.id)})`) as unknown as Raw[]).map((x) => [x.character_id as string, Number(x.hp)])) : new Map<string, number>();
      skill = { on: l.w.rules.skill, wait: l.w.rules.skill && !list.length && !!c.skill_req, list, mates: live.map((x) => ({ id: x.id, n: x.name, hp: bars.get(x.id) ?? l.w.rules.bars.hp.start })), downs: (at && here ? at.chars : []).filter((x) => x.owner !== null && x.body === "dead").map((x) => ({ id: x.id, n: x.name })), muts: live.filter((x) => x.body === "mutated").map((x) => ({ id: x.id, n: x.name })), hpName: l.w.rules.bars.hp.on ? l.w.rules.bars.hp.n : "" };
    }
    const known = new Set(others.map((o) => o.id));
    return done({
      char: { id, name: c.name as string }, own, can, set: { name: K.set.name, max: K.set.max, upChk: K.set.upChk, upBat: l.w.sys.battle ? K.set.upBat : 0, upHeal: l.w.sys.heal ? K.set.upHeal : 0 }, stages: K.stages.map((x) => ({ n: x.n, at: x.at, d: x.d })),
      // 열린 협동 스킬의 번호를 위 coops의 차례로 바꿔요
      others: others.map((o) => ({ ...o, open: o.open.map((i) => at0.indexOf(i)) })), pins: pinsOf(prefs[0]?.bond_pins, id).filter((x) => known.has(x)),
      coops, coopFrom: K.coops[0]?.bond ?? null, ...(only ? { coopPair: true as const } : {}), skill,
    });
  },
});

/** 고정하기 · 풀기 — 내 캐릭터의 창에, 내 계정에만(D11-W7-4 5장). 두 번 눌러도 같은 결과라 번호표가 없어요 */
export const w_bond_pin = defineDoor<{ char: unknown; who: string; on: boolean }, { pins: string[] }>({
  name: "w_bond_pin",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) && typeof args[2] === "boolean" ? { ok: true, value: { char: args[0], who: args[1], on: args[2] } } : { ok: false, fail: invalid("who") }),
  run: async (ctx, { char, who, on }) => {
    const { tx, viewer: v, now } = ctx;
    const [c] = isIdLike(char) ? ((await tx`select id, world_id from app.w_characters where id = ${char} and state = 'ok' and owner_id = ${v.id}`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, c?.world_id ?? null);
    if (isFail(w)) return w;
    if (!c || !keepsPrefs(v)) return NOT_FOUND;
    const go = worldCan(v, "world.enter", w.t);
    if (go.result !== "ok") return refuse(go);
    const id = c.id as string;
    const alive = new Set(((await tx`select id from app.w_characters where world_id = ${w.id} and state = 'ok' and owner_id is not null and id <> ${id}`) as unknown as Raw[]).map((x) => x.id as string));
    if (on && !alive.has(who)) return NOT_FOUND;
    await tx`insert into app.w_prefs (world_id, member_id, since) values (${w.id}, ${v.id}, ${now}::timestamptz) on conflict do nothing`;
    const [p] = (await tx`select bond_pins from app.w_prefs where world_id = ${w.id} and member_id = ${v.id} for update`) as unknown as Raw[];
    const was = pinsOf(p?.bond_pins, id).filter((x) => alive.has(x) && x !== who);
    if (on && was.length >= BOND.pins) return stop("pins_full");
    const pins = on ? [...was, who] : was;
    await tx`update app.w_prefs set bond_pins = bond_pins || ${tx.json({ [id]: pins })}, updated_at = ${now}::timestamptz where world_id = ${w.id} and member_id = ${v.id}`;
    return done({ pins });
  },
});

/**
 * 스킬 쓰기 — what = 스킬 번호 · to = 고른 캐릭터(그럴 스킬일 때만 · 번호 하나나 번호 목록 — "고른 여러 명"은 목록 · 옛 화면이 하나만 보내도 돼요).
 * 고른 사람이 하나라도 안 맞으면(다른 방 · 사망 · 정한 수를 넘음) 통째로 거절 — 횟수와 비용은 그대로예요(Y145). 대화방에는 누가 무엇을 썼는지와 바뀐 것 · 스킬 그림이 떠요
 */
export const w_skill_use = defineDoor<In & { what: string; to: string | string[] | null }, MakeDone>({
  name: "w_skill_use",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const to = Array.isArray(args[3]) && !args[3].length ? null : (args[3] ?? null);
    const list = (x: unknown): x is string[] => Array.isArray(x) && x.length <= EFFECT.picks.max && x.every(isIdLike) && new Set(x).size === x.length;
    return isIdLike(args[2]) && (to === null || isIdLike(to) || list(to)) ? { ok: true, value: { room: args[0], char: args[1], what: args[2], to, key: args[4] } } : { ok: false, fail: invalid("id") };
  },
  run: (ctx, input) =>
    sysDoor(
      ctx, "w_skill_use", "bond", input, [],
      async ({ x, me, s }) => {
        const kit = x.l.w.kit;
        const d = kit.skills?.(me).find((k) => k.id === input.what);
        // 남의 스킬 · 없는 스킬 · 효과를 안 붙인 스킬 = 모두 같은 답(Y139)
        if (!d) return stop("skill_none");
        // "행동 못 함"(모든 행동)이면 못 쓰고, 그렇게 누른 것도 한 턴이에요(가방과 같게 — D6b 9장)
        if (stunned(s, "all", kit)) {
          x.b.sheets.set(me, turnOver(s, kit));
          return { res: { win: false, text: RT.stuck } };
        }
        const room = x.b.chars.filter((c) => c.alive && c.owner !== null).map((c) => c.id);
        const eff = effOf(d, kit);
        const aims = skillAims(eff);
        const to = input.to === null ? [] : Array.isArray(input.to) ? input.to : [input.to];
        if (to.length > Math.max(1, aims) || (Array.isArray(input.to) && aims < 2)) return stop("target_many");
        // 부활 스킬은 같은 방의 사망한 사람만 · 변이를 푸는 스킬은 같은 방의 변이한 사람만 · 나머지는 살아 있는 사람만(Y10)
        const at = aimAt(eff);
        const can = at === "live" ? room : x.b.chars.filter((c) => c.owner !== null && aimFits(x.b.sheets.get(c.id), at)).map((c) => c.id);
        if (to.some((id) => !can.includes(id))) return stop("target_gone");
        // 싸우는 사람에게는 행동 줄로만 — 다른 방에서 싸우는 중이어도(D11-review-8 3장 ① · Y186)
        if (fightingNow(x.b, to) || (await fightingAnywhere(ctx.tx, x.r.w.id, to))) return stop("in_battle");
        const key = skillKey(d, me, { ...kit, today: todayOf(x.b, kit) });
        const used = key ? (x.b.counts.get(key) ?? 0) : 0;
        const got = useSkill(x.b.sheets, { me, pick: to[0] ?? null, picks: to, room }, d, used, kit, dayEnd(kit.now, kit.dayH));
        if (!got.ok) return stop(got.why);
        for (const [id, t] of got.all) x.b.sheets.set(id, t);
        for (const c of got.changes) if (c.t === "revive") wakeOne(x.b, c.who);
        if (key) {
          x.b.bump.set(key, x.b.bump.get(key) ?? used);
          x.b.counts.set(key, used + 1);
        }
        const name = (id: string) => got.all.get(id)?.name ?? "";
        const bonds = got.changes.filter((c): c is BondChange => c.t === "bond");
        const whos = [...new Set(got.changes.filter((c) => c.t !== "bond").map((c) => c.who))];
        const fx = whos.flatMap((id) => { const t = changeText(got.changes.filter((c) => c.who === id && c.t !== "bond"), kit); return t ? [whos.length === 1 && id === me ? t : `${name(id)} ${t}`] : []; });
        // 나오는 차례(확정 2026-12-24): 세계의 대사 → "대사" → 설명 → 바뀐 것
        const card: SkillCard = { v: 1, t: "skill", who: { id: me, n: s.name }, name: d.n, pic: d.pic, ...(d.fit ? { fit: d.fit } : {}), head: skillHead(x.l.w.rules.skillSay, s.name, d.n), say: d.say, desc: d.desc, fx };
        emit(x.b, kit, { room: x.b.room, kind: "skill", scope: "room", to: [], by: null, name: "", text: skillText(card), card });
        for (const t of bondLines(bonds, name, kit)) emit(x.b, kit, { room: x.b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: t });
        return { res: { win: true, text: UT.used(d.n) } };
      },
      (l) => (l.w.kit.skills?.(String(input.char)) ?? []).filter((k) => k.id === input.what).flatMap((k) => skillKey(k, String(input.char), l.w.kit) ?? []),
    ),
});
