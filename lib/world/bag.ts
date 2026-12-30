/** 한 벌(Sheet)을 화면으로 나가는 모양으로(W3-①) — 겉(모두) · 안(주인과 GM 쪽). 여기에 없는 칸은 어디로도 안 나가요 */
import { actsView, type ActKind } from "./engine/acts";
import { aimsOf, effectsOf, flagItem, fullLeft, needsTarget, aimAt, usedSlots } from "./engine/bag";
import { AIL_FX, ailsOf, curesNow } from "./engine/ail";
import { MAD_FX, MUT_FX, REACH_FX, madsOf, mutName } from "./engine/body";
import { alivePet, gaugeFaces, isLow, petName } from "./engine/lively";
import { effectText } from "./engine/skillText";
import { AT } from "./textAil";
import { addedFx, condOk, goodFx, scoreOf, type Outer } from "./engine/sheet";
import { lockedBy, moveFree } from "./engine/quest";
import type { BagRow, Effect, Kit, Sheet } from "./engine/types";
import { ammoOf } from "./engine/gun";
import { BARS, GUN_SLOT, type BarKey } from "./keys";
import { FT } from "./textBattle";
import type { Lists } from "./items";
import type { CharRules } from "./rules";
import type { AilView, BagItem, CharBag, CharFace, ClaimItem, FxView, MyTrade, WornFace } from "./types";

/** 총기 칸(W8-① · 확정 2026-12-25) — 규칙의 장비칸에 안 적고, 세계에 총이 있으면 서버가 끝에 붙여요 */
export const GUN_EQ: CharRules["eq"][number] = { id: GUN_SLOT, n: FT.slot, c: 1, k: "txt" };

export const NO_FACE: CharFace = { bars: {}, stats: {}, traits: {}, worn: [], fx: [], end: null };

/** 줄이 없으면(아직 아무 일도 없던 캐릭터) 시작값 */
export const barsOr0 = (raw: Partial<Record<BarKey, number | null>>, rules: CharRules): Sheet["bars"] =>
  Object.fromEntries(BARS.map((k) => [k, raw[k] ?? rules.bars[k].start])) as Sheet["bars"];

/** 스킬로 건 줄의 겹(W7-⑦ · D11-W7-6 7장) — 줄 번호 → [몇 번째 스킬, 몇 번째로 쓴 것]. 한 번 쓴 줄들은 같은 차례 번호(ord)라 그 수가 겹이에요(engine/skill.ts layer). rows는 걸린 차례대로 */
export function castsOf(rows: readonly { id: string; ctx: string; ref: string | null; ord: number }[]): Map<string, [number, number]> {
  const refs: string[] = [];
  const out = new Map<string, [number, number]>();
  for (const f of rows) {
    if (f.ctx !== "skill" || f.ref === null) continue;
    if (!refs.includes(f.ref)) refs.push(f.ref);
    out.set(f.id, [refs.indexOf(f.ref), f.ord]);
  }
  return out;
}

/**
 * 모두가 보는 겉(올라간 스탯 · 걸린 효과의 수치까지 — 확정 2026-12-18). 끈 상태의 막대는 빼요.
 * 화면을 열 때(DB의 app.w_char_faces)와 바뀐 순간(한 벌 Sheet)이 같은 함수로 만들어요 — 시험이 두 답을 견줘요.
 */
export function outerOf(s: Outer, worn: WornFace[], end: number | null, rules: CharRules, battle: boolean, casts: ReadonlyMap<string, [number, number]> = new Map()): CharFace {
  const kit = { rules, battle };
  return {
    bars: Object.fromEntries(BARS.filter((k) => rules.bars[k].on).map((k) => [k, s.bars[k]])),
    stats: Object.fromEntries(rules.stats.map((x) => [x.id, scoreOf(s, kit, "stat", x.id)])),
    traits: Object.fromEntries(rules.traits.map((x) => [x.id, scoreOf(s, kit, "trait", x.id)])),
    worn,
    // 상태이상 · 변이 · 광기 증상의 이어지는 효과는 저마다 한 줄로 따로 보여요(ailViews · bodyViews)
    fx: s.fx.filter((f) => ![AIL_FX, MUT_FX, MAD_FX].some((h) => f.id.startsWith(h))).map((f): FxView => ({
      // 수치 도달 문구의 목록 번호는 안 내보내요
      id: f.id.startsWith(REACH_FX) ? `${REACH_FX}${f.k}:${f.pick}` : f.id, k: f.k, pick: f.pick, amt: f.amt, unit: f.unit, from: f.from, ends: f.ends, left: f.left, until: f.until === null ? null : new Date(f.until).toISOString(), ...((f.uses ?? 1) > 1 ? { uses: f.uses! } : {}), ...(casts.has(f.id) ? { cast: casts.get(f.id)! } : {}), good: goodFx(f.k, f.amt), on: condOk(f, s, kit),
    })),
    end: end === null ? null : new Date(end).toISOString(),
  };
}
/** 모두가 보는 상태이상(W8-①-나) — 때는 진짜 시각으로 바꿔요(세계가 쉬는 중이면 그만큼 뒤로) */
export function ailViews(s: Sheet, kit: Kit, rules: CharRules): AilView[] {
  const lag = kit.now - (kit.live?.flow ?? kit.now);
  const gauge = (id: string) => kit.live?.gauges.find((g) => g.id === id)?.n ?? "";
  return ailsOf(s, kit).map(({ r, d }) => ({
    id: d.id, n: d.n, mark: d.mark, d: d.d, lv: r.n, left: r.left, until: r.until === null ? null : new Date(r.until + lag).toISOString(), act: d.cureA,
    eff: [...(d.now.length ? [`${AT.how(d)} ${d.now.map((e) => effectText({ ...e, tg: "pet" }, rules, gauge)).join(" · ")}`] : []), ...d.stay.map((e) => effectText({ ...e, tg: "pet" }, rules, gauge))].join(" · "),
  }));
}
/** 모두가 보는 변이 · 광기 증상(W8-②-나) */
export function bodyViews(s: Sheet, kit: Kit, rules: CharRules): Pick<CharFace, "mut" | "mads"> {
  const lag = kit.now - (kit.live?.flow ?? kit.now);
  const gauge = (id: string) => kit.live?.gauges.find((g) => g.id === id)?.n ?? "";
  const say = (list: readonly Effect[]) => list.map((e) => effectText({ ...e, tg: "pet" }, rules, gauge)).join(" · ");
  const mads = madsOf(s, kit).map(({ r, d }) => ({ id: d.id, n: d.n, t: d.t, left: r.left, until: r.until === null ? null : new Date(r.until + lag).toISOString(), eff: say(d.stay) }));
  return { ...(s.mut ? { mut: { n: mutName(kit, s.mut.bar), until: new Date(s.mut.until + lag).toISOString(), eff: say(kit.mind?.mut[s.mut.bar] ?? []) } } : {}), ...(mads.length ? { mads } : {}) };
}
export function faceOf(s: Sheet, kit: Kit, rules: CharRules): CharFace {
  const worn = s.bag.flatMap((b) => {
    const it = b.slot === null ? undefined : kit.item(b.item);
    return it ? [{ slot: b.slot!, at: b.at, n: it.n, pic: it.pic, ...(it.pic_fit ? { fit: it.pic_fit } : {}) }] : [];
  }).sort((a, b) => (a.slot === b.slot ? a.at - b.at : a.slot < b.slot ? -1 : 1));
  const ends = [...s.bag, ...s.fx].flatMap((x) => (x.until === null ? [] : [x.until]));
  // 저장하지 않는 것(장소 효과 "머무는 동안" · 시설 · 게이지 0 · 펫 버프)도 걸린 효과로 보여요
  const stay = addedFx(s, kit);
  const face = outerOf(stay.length ? { ...s, fx: [...s.fx, ...stay] } : s, worn, ends.length ? Math.min(...ends) : null, rules, kit.battle, castsOf(s.fx));
  const gauges = gaugeFaces(s, kit);
  const ails = ailViews(s, kit, rules);
  return { ...face, ...(gauges.length ? { gauges } : {}), ...(ails.length ? { ails } : {}), ...bodyViews(s, kit, rules) };
}

function itemView(b: BagRow, kit: Kit, lists: Lists, held: number, s: Sheet): BagItem | null {
  const it = kit.item(b.item);
  if (!it) return null;
  const cat = lists.cats.find((c) => c.id === it.cat);
  const rar = lists.rars.find((r) => r.id === it.rar);
  const q = b.slot === null ? Math.max(0, b.n - held - moveFree(s, b.id, kit)) : 0;
  return {
    id: b.id, item: it.id, n: it.n, c: b.n, cat: cat?.n ?? "", m: cat?.m ?? "mat", rar: { n: rar?.n ?? "", c: rar?.c ?? "gray" }, pic: it.pic, ...(it.pic_fit ? { fit: it.pic_fit } : {}), d: it.d, when: it.when,
    aim: needsTarget(it, b.grade), ...(aimsOf(effectsOf(it, b.grade)) > 1 ? { aims: aimsOf(effectsOf(it, b.grade)) } : {}), ...(flagItem(it, b.grade) ? { one: true as const } : {}), ...(aimAt(effectsOf(it, b.grade)) === "down" ? { back: true as const } : aimAt(effectsOf(it, b.grade)) === "mut" ? { mut: true as const } : {}), slot: b.slot ?? (it.gun ? GUN_SLOT : it.slot), at: b.at, unit: it.unit, left: b.left, until: b.until === null ? null : new Date(b.until).toISOString(), full: fullLeft(it), grade: b.grade,
    held, give: it.give, ...(q > 0 ? { quest: q, questBy: lockedBy(s, b.item, kit) } : { quest: 0, questBy: [] }),
    ...(it.gun ? { gun: { ammo: it.gun.am.flatMap((x) => kit.item(x)?.n ?? []), have: ammoOf(s, it, kit).reduce((n, x) => n + x.c, 0), hit: it.gun.hit } } : {}),
    ...(it.ammo ? { ammo: { dmg: it.ammo.dmg, guns: (kit.guns ?? []).filter((g) => g.gun!.am.includes(it.id) && !kit.hides?.(g.id)).map((g) => g.n) } } : {}),
  };
}

/** 걸린 상태이상을 푸는, 지금 가방에 든 아이템의 이름 */
function curesOf(s: Sheet, kit: Kit): Pick<CharBag, "cures"> {
  if (!s.ails?.length) return {};
  const out: Record<string, string[]> = {};
  for (const id of new Set(s.bag.filter((b) => b.slot === null).map((b) => b.item))) {
    const it = kit.item(id);
    for (const d of it ? curesNow(s, kit, it) : []) out[d.id] = [...(out[d.id] ?? []), it!.n];
  }
  return Object.keys(out).length ? { cures: out } : {};
}
/** 그 번호들의 분류 이름 — 세계 설정의 차례 · 든 것이 있는 분류만(없는 분류의 이름은 안 보내요) */
export const catsIn = (lists: Lists, ids: readonly string[]): string[] => lists.cats.filter((c) => ids.includes(c.id)).map((c) => c.n);
/** 캐릭터의 안 — 주인 · GM 쪽에게만(부르는 쪽이 먼저 봐요). trades = 이 캐릭터가 걸어 둔 교환(서버가 교환 표에서 읽어 줘요) */
export function bagOf(s: Sheet, kit: Kit, lists: Lists, rules: CharRules, mine: boolean, trades: readonly MyTrade[] = [], actOn: (k: ActKind) => boolean = () => false): CharBag {
  const view = (rows: BagRow[]) => rows.flatMap((b) => itemView(b, kit, lists, s.held[b.id] ?? 0, s) ?? []);
  const pet = alivePet(s, kit);
  const kind = pet && kit.live!.pet(pet.pet);
  const claims = [...s.claims].sort((a, b) => a.ord - b.ord).flatMap((c): ClaimItem[] => {
    if (c.pet) {
      const def = kit.live?.petOn ? kit.live.pet(c.item) : undefined;
      return def ? [{ id: c.id, item: c.item, n: def.n, c: 1, cat: "", rar: { n: "", c: "gray" }, pic: def.pic, d: "", pet: { free: !pet } }] : [];
    }
    const it = kit.item(c.item);
    if (!it) return [];
    const cat = lists.cats.find((x) => x.id === it.cat);
    const rar = lists.rars.find((r) => r.id === it.rar);
    return [{ id: c.id, item: it.id, n: it.n, c: c.n, cat: cat?.n ?? "", rar: { n: rar?.n ?? "", c: rar?.c ?? "gray" }, pic: it.pic, d: it.d }];
  });
  return {
    char: s.id, mine,
    money: s.money, ...(s.dareC ? { dare: s.dareC } : {}), coin: lists.coin, used: usedSlots(s), max: rules.bag,
    bag: view(s.bag.filter((b) => b.slot === null).sort((a, b) => a.ord - b.ord)),
    cats: catsIn(lists, s.bag.flatMap((b) => (b.slot === null ? (kit.item(b.item)?.cat ?? []) : []))),
    worn: view(s.bag.filter((b) => b.slot !== null)),
    claims, trades: [...trades],
    ...curesOf(s, kit),
    acts: actsView(s, kit, actOn),
    pet: pet && kind ? { n: petName(pet, kind), hp: pet.hp, max: kind.hp, low: isLow(pet.hp, kind.hp) } : null,
  };
}
