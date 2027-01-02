import "server-only";
import { voidTimers } from "../board";
import type { Tx } from "@/lib/server/db";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { faceOf } from "../../bag";
import { gmSide, worldCan } from "../../can";
import { begin, giveItem } from "../../engine/bag";
import { tidy } from "../../engine/sheet";
import { readSys } from "../../rollRules";
import { turnOver } from "../../engine/lively";
import { LAB_COOP_STAT, LAB_COOPS, LAB_SKILL, LAB_STAGES, labExplores, labManySkill, labStackSkill, labTables } from "../../labBond";
import { LAB_GAUGE_NAME, LAB_PET_NAME, labGauges, labLiveEff, labPets, type LabLiveItemKey } from "../../labLive";
import { restartClock, tickWorld } from "../lively";
import type { Sheet } from "../../engine/types";
import { worldNameKey } from "../../input";
import { checkItem, readLists } from "../../items";
import { LAB_BAG, LAB_BOOK, LAB_CLAIM, LAB_FILL, LAB_MONEY, LAB_OPS, LAB_SLOT, labItems } from "../../lab";
import { grant } from "../../engine/trade";
import { TT } from "../../textTrade";
import { addLine } from "../lines";
import { BAG, BOARDS, HAPPEN, ITEM_LIMITS } from "../../limits";
import { readRules, ruleId, type CharRules } from "../../rules";
import { bgmSource } from "@/lib/media/youtube";
import type { LabOp } from "../../types";
import { done, isFail, onceDoor, type Raw } from "../common";
import { labOn } from "../lab";
import { sendFaces, sendRoomNews } from "../live";
import { lockInOrder } from "../once";
import { lockRoom } from "../rooms";
import { LAB_BANDAGE, LAB_ENDING, LAB_FLAGS, LAB_SYS, labEntries } from "../../labBlocks";
import { labBody } from "../labBody";
import { labMadPick, labMut } from "../labMut";
import { isMadPick, madReady } from "../../labMut";
import { labDex } from "../labDex";
import { labHunt, tieHunt } from "../labHunt";
import { LAB_CATS, labArms, labBattleEntries, labFoes, type LabArmKey, type LabFoeKey } from "../../labBattle";
import { CRAFT_SET_0, checkCraftSet, checkFarmSet, FARM_SET_0 } from "../../crafts";
import { labFarms, labRecipes, type LabCraftItemKey } from "../../labCraft";
import { LAB_FAC_KEYS, LAB_FAC_NAME, labFacs, type LabFacKey } from "../../labBase";
import { LAB_EXPLORE, LAB_PLACE_FLAGS, LAB_PLACE_ITEMS, LAB_PLACE_KEYS, LAB_START, LAB_TZ, LAB_BOARDS, LAB_TRAIN_DAY, labMpcs, labPlaceEntries, labPlaces, labQuests, labTrains, type LabIds, type LabPlaceKey } from "../../labPlaces";
import { placeData, readPlace } from "../../engine/places";
import { LAB_BIG, LAB_BIG_300, LAB_BIG_300_ARG, LAB_BIG_ENTRY, LAB_BIG_FLAG, LAB_BIG_KEY, LAB_BIG_LAB, bigWorld } from "../../labBig";
import { dropStates, loadSheets, saveSheets } from "../sheet";

/**
 * 시스템 연습실의 버튼(W3-① · 28 문서 8-2) — **시험용 홈의 GM 쪽만**. 진짜 홈에서는 이 문이 없는 것과 같은 답이에요(labOn).
 * give = 연습 물건을 세계에 넣고(한 번) 이 방의 캐릭터 모두에게 한 벌씩 / turn · hour = 한 턴 · 한 시간 보내기 / reset = 처음 상태로
 * mad = 광기 고르기(W8-②-나 확인): 셋째 칸의 증상만 뽑히게 하고, 이 방 모두의 증상을 비우고 정신력을 뽑는 수치 바로 위로
 * claim = 그 캐릭터의 가방 빈칸을 돌멩이로 채우고 보상을 엔진처럼 줘요(못 들어간 것은 〈받을 것〉 · 그 캐릭터에게만 한 줄 — W3-②)
 * blocks = 블록 연습실 열기(W4-①): 연습 플래그 둘 · 연습 진입을 그 세계에 놓아요(다시 누르면 연습 진입만 새로) / flag = 연습 플래그 켜기 · 끄기(세계 것 + 그 캐릭터 것)
 */
const OPS: readonly LabOp[] = LAB_OPS;
const HOUR = 3_600_000;

/** 연습 물건을 목록에 넣어요(이름이 같은 것이 있으면 그것을 써요) · 오염도와 정신력을 켜고 · 그림형 장비칸 하나를 더하고 · 가방을 넓혀요 */
async function fill(ctx: DoorCtx, world: string): Promise<{ id: string; give: number }[]> {
  const { tx, now } = ctx;
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const was = readRules(raw);
  const eq = [...was.eq];
  if (!eq.some((e) => e.k === "img") && eq.length < BAG.eq.max) eq.push({ id: ruleId("e", eq), n: LAB_SLOT, c: 2, k: "img" });
  const rules: CharRules = { ...was, bars: { hp: { ...was.bars.hp, on: true }, pol: { ...was.bars.pol, on: true }, men: { ...was.bars.men, on: true } }, eq, bag: was.bag ? Math.max(was.bag, LAB_BAG) : 0 };
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, bars: rules.bars, eq: rules.eq, bag: rules.bag } as never)} where world_id = ${world}`;
  const [arm, body] = [eq[0]?.id ?? "", (eq[1] ?? eq[0])?.id ?? ""];
  const out: { id: string; give: number }[] = [];
  for (const [i, x] of labItems(rules, { arm, body, ring: eq.find((e) => e.k === "img")?.id ?? arm }).entries()) {
    const id = newId();
    const good = checkItem(id, { ...x.data, n: x.n }, readLists(raw.lists), { stats: rules.stats, traits: rules.traits, bars: rules.bars }, eq);
    if (!good.ok) continue; // 세계가 장비칸 · 분류를 바꿔서 안 맞는 것은 건너뛰어요
    const n = good.value.n;
    const data = Object.fromEntries(Object.entries(good.value).filter(([k]) => k !== "id" && k !== "n"));
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${id}, ${world}, 'item', ${n}, ${worldNameKey(n)}, ${tx.json(data as never)}, ${i}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do nothing`;
    const [row] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'item' and name_key = ${worldNameKey(n)}`) as unknown as Raw[];
    if (row) out.push({ id: row.id as string, give: x.give });
  }
  await tieBook(tx, world);
  return out;
}

export const w_lab = defineDoor<{ room: unknown; op: LabOp; char: string | null; key: unknown }, { n: number }>({
  name: "w_lab",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    // 큰 세계 재기의 300곳 판은 셋째 칸에 LAB_BIG_300_ARG(W5-③-나)
    const char = args[2] ?? null;
    return (OPS as readonly unknown[]).includes(args[1]) && (char === null || isIdLike(char) || (args[1] === "bigworld" && char === LAB_BIG_300_ARG)) && (args[1] !== "mad" || isMadPick(char)) ? { ok: true, value: { room: args[0], op: args[1] as LabOp, char, key: args[3] } } : { ok: false, fail: invalid("op") };
  },
  run: async (ctx, { room, op, char, key }) => {
    if (!labOn()) return NOT_FOUND;
    return onceDoor<{ n: number }>(ctx, "w_lab", key, async () => {
      const { tx, now } = ctx;
      const r = await lockRoom(ctx, room);
      if (isFail(r)) return r;
      if (!gmSide(r.w.t.seat) || worldCan(ctx.viewer, "world.config", r.w.t).result !== "ok") return NOT_FOUND;
      if (op === "blocks" || op === "flag") return done({ n: await labBlocks(ctx, r.w.id, op, char, r.id) });
      if (op === "places") return done({ n: await labPlacesOp(ctx, r.w.id, r.id, r.place) });
      if (op === "ripe") {
        const n = await labRipe(tx, r.id, now);
        await tickWorld(tx, r.w.id, now);
        return done({ n });
      }
      if (op === "bigworld") return done({ n: await labBigOp(ctx, r.w.id, r.id, char === LAB_BIG_300_ARG) });
      const ids = r.chars.filter((c) => c.owner !== null && (op === "give" || op === "mad" ? c.body !== "dead" : c.id === char)).map((c) => c.id);
      if (!ids.length) return done({ n: 0 });
      await lockInOrder(tx, { chars: ids });
      const items = op === "give" || op === "claim" ? await fill(ctx, r.w.id) : [];
      if (op === "mad" && !(await labMadPick(tx, now, r.w.id, isMadPick(char) ? char : "any"))) return done({ n: 0 });
      const l = await loadSheets(tx, r.w.id, ids, now);
      const after = new Map<string, Sheet>(l.now);
      if (op === "mad" && !l.w.kit.mind?.on) return done({ n: 0 });
      if (op === "give") {
        // 방금 넣은 물건은 아직 아무도 안 가져서 따로 읽어요
        const rows = (await tx`select id, name, data from app.w_list_items where id = any(${items.map((x) => x.id)})`) as unknown as Raw[];
        const world = { stats: l.w.rules.stats, traits: l.w.rules.traits, bars: l.w.rules.bars };
        for (const [id, s0] of l.now) {
          let s: Sheet = { ...s0, money: Math.min(BAG.moneyMax, s0.money + LAB_MONEY) };
          for (const x of items) {
            const row = rows.find((y) => y.id === x.id)!;
            const it = checkItem(x.id, { ...(row.data as Raw), n: row.name }, l.w.lists, world, l.w.rules.eq);
            // 가방이 차면 못 들어간 것은 〈받을 것〉으로(진짜 블록 [얻기]와 같은 길 — 예전에는 가방 칸 수를 넘겨 넣었어요 · 12-20 확인에서 찾음)
            if (it.ok && x.give > 0) s = grant(s, it.value, x.give, l.w.kit, "lab").s;
          }
          after.set(id, s);
        }
        await saveSheets(tx, r.w.id, l.before, after, now);
        await sendRoomNews(tx, { world: r.w.id }); // 켠 상태 · 장비칸이 바뀌어서 화면을 새로 받아요
        return done({ n: ids.length });
      }
      if (op === "claim") {
        const rows = (await tx`select id, name, data from app.w_list_items where id = any(${items.map((x) => x.id)})`) as unknown as Raw[];
        const world = { stats: l.w.rules.stats, traits: l.w.rules.traits, bars: l.w.rules.bars };
        const def = (name: string) => {
          const row = rows.find((y) => y.name === name);
          const it = row && checkItem(row.id as string, { ...(row.data as Raw), n: row.name }, l.w.lists, world, l.w.rules.eq);
          return it && it.ok ? it.value : null;
        };
        const stone = def(LAB_FILL);
        for (const [id, s0] of l.now) {
          // 제한 없는 가방은 채울 수 없어서 그대로 받아요
          let s = stone && l.w.rules.bag ? giveItem(s0, stone, l.w.rules.bag, l.w.kit, "engine").s : s0;
          for (const x of LAB_CLAIM) {
            const it = def(x.n);
            if (!it) continue;
            const got = grant(s, it, x.c, l.w.kit, "lab");
            s = got.s;
            if (got.kept) await addLine(tx, r.id, now, { kind: "sys", by: null, text: TT.line.kept(s.name, it.n, got.kept), scope: "chars", to: [id] });
          }
          after.set(id, s);
        }
        await saveSheets(tx, r.w.id, l.before, after, now);
        await sendFaces(tx, [...after].map(([id, s]) => ({ id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive })));
        return done({ n: ids.length });
      }
      for (const [id, s] of l.now) {
        if (op === "turn") after.set(id, turnOver(s, l.w.kit));
        else if (op === "mad") {
          const bars = { ...s.bars, men: madReady(l.w.kit.mind!.set) };
          after.set(id, { ...s, bars, chk: bars, mads: [] });
        }
        else if (op === "hour")
          after.set(id, tidy({ ...s, bag: s.bag.map((b) => ({ ...b, until: b.until === null ? null : b.until - HOUR })), fx: s.fx.map((f) => ({ ...f, until: f.until === null ? null : f.until - HOUR })), ...(s.ails ? { ails: s.ails.map((a) => ({ ...a, until: a.until === null ? null : a.until - HOUR, t: a.t - HOUR, a: a.a - HOUR })) } : {}),
            // 변이의 유예 · 실제 N시간인 광기 증상(W8-②-나)
            ...(s.mut ? { mut: { ...s.mut, from: s.mut.from - HOUR, until: s.mut.until - HOUR } } : {}), ...(s.mads ? { mads: s.mads.map((m) => ({ ...m, from: m.from - HOUR, until: m.until === null ? null : m.until - HOUR })) } : {}) }, now.getTime()));
        else after.set(id, begin(s, l.w.kit));
      }
      if (op === "reset") {
        await dropStates(tx, ids, now);
        // 사망한 캐릭터도 처음 상태로
        await tx`update app.w_characters set body = 'ok' where id = any(${ids}) and body in ('dead', 'mutated')`;
        // 이 방의 제한시간도(W4-③ — 시계는 방마다 하나) · 시작 카드는 "끝난 진행"으로(카드만 "도는 중"으로 남지 않게 — D11-review-4 3장 ⑥)
        await voidTimers(tx, { room: r.id }, now);
      }
      await saveSheets(tx, r.w.id, op === "reset" ? new Map() : l.before, after, now);
      if (op === "hour") await tickWorld(tx, r.w.id, now); // 한 시간이 지난 몫(상태이상 · 게이지)을 바로
      await sendFaces(tx, [...after].map(([id, s]) => ({ id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive })));
      return done({ n: ids.length });
    });
  },
});

/** [제작 · 키우기 시간 당기기](W7-①) — 이 방 캐릭터의 만드는 중 · 심은 것을 지금 다 된 것으로(자란 만큼 · 돌본 때도 같이 앞으로) */
async function labRipe(tx: Tx, room: string, now: Date): Promise<number> {
  const chars = ((await tx`select character_id as id from app.w_room_chars where room_id = ${room}`) as unknown as Raw[]).map((c) => c.id as string);
  await lockInOrder(tx, { chars });
  const a = await tx`update app.w_crafting set at = at - (ends_at - ${now}::timestamptz), ends_at = ${now}::timestamptz where character_id = any(${chars}) and ends_at > ${now}::timestamptz returning id`;
  const b = await tx`
    update app.w_farm_slots set from_at = from_at - (ends_at - ${now}::timestamptz), care_at = care_at - (ends_at - ${now}::timestamptz), ends_at = ${now}::timestamptz
     where character_id = any(${chars}) and ends_at > ${now}::timestamptz returning id`;
  // 생존 게이지 · 펫의 배고픔(W7-④)은 한 시간만큼 — 다음에 볼 때 셈해요
  await tx`
    update app.w_char_state set gauges = (select coalesce(jsonb_object_agg(k, jsonb_set(v, '{t}', to_jsonb((v ->> 't')::numeric - 3600000))), '{}'::jsonb) from jsonb_each(gauges) g(k, v))
     where character_id = any(${chars}) and gauges <> '{}'::jsonb`;
  await tx`update app.w_pets set hung_at = hung_at - interval '1 hour', alert_at = alert_at - interval '1 hour' where character_id = any(${chars}) and hp > 0`;
  return a.length + b.length;
}
/** 연습 책(효과 "레시피 배우기")이 장소 연습실의 "붕대 감기"를 가리키게 — 둘 가운데 뒤에 놓는 쪽이 이어요 */
async function tieBook(tx: Tx, world: string): Promise<void> {
  const [r] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'recipe' and data ->> 'lab_key' = 'wrap'`) as unknown as Raw[];
  if (r) await tx`update app.w_list_items set data = jsonb_set(data, '{eff,0,pick}', to_jsonb(${r.id as string}::text)) where world_id = ${world} and kind = 'item' and name = ${LAB_BOOK} and data -> 'eff' -> 0 ->> 'k' = 'learn_recipe'`;
}

/** 전투 연습실(W8-①) — 총 · 탄환 분류(없으면 더해요) · 연습 총과 탄환 · 적 셋을 목록에(이름이 같은 줄은 이번 모습으로 · 번호 그대로) */
async function labBattle(ctx: DoorCtx, world: string, stat: string): Promise<{ foe: (k: LabFoeKey) => string; item: (k: LabArmKey) => string }> {
  const { tx, now } = ctx;
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const lists = readLists(raw.lists);
  const cats = [...lists.cats];
  for (const c of LAB_CATS) if (!cats.some((x) => x.m === c.m) && cats.length < ITEM_LIMITS.cats.max) cats.push(c);
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, lists: { ...((raw.lists as Raw | undefined) ?? {}), cats } } as never)} where world_id = ${world}`;
  const put = async (kind: "item" | "enemy", key: string, name: string, data: Raw, ord: number): Promise<string> => {
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, ${kind}, ${name}, ${worldNameKey(name)}, ${tx.json({ ...data, lab_key: key } as never)}, ${ord}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at`;
    return ((await tx`select id from app.w_list_items where world_id = ${world} and kind = ${kind} and name_key = ${worldNameKey(name)} and owner_char is null`) as unknown as Raw[])[0]!.id as string;
  };
  const of = (m: "gun" | "ammo") => cats.find((c) => c.m === m)?.id ?? "";
  const items = new Map<LabArmKey, string>();
  const item = (k: LabArmKey) => items.get(k) ?? "";
  // 총은 탄환의 번호를 가리켜서 탄환 뒤에 놓아요(목록의 차례 그대로)
  for (const [i, k] of (["round", "pierce", "shell", "pistol", "bat", "gauze"] as const).entries()) {
    const a = labArms({ gun: of("gun"), ammo: of("ammo") }, readRules(raw).eq[0]?.id ?? "", item).find((y) => y.key === k)!;
    items.set(k, await put("item", k, a.name, a.data, 200 + i));
  }
  const foes = new Map<LabFoeKey, string>();
  for (const [i, f] of labFoes(stat).entries()) foes.set(f.key, await put("enemy", f.key, f.name, f.data, 200 + i));
  return { item, foe: (k) => foes.get(k) ?? "" };
}

/** 블록 연습실 — 연습 플래그(이름으로 하나씩) · 연습 진입(표시 lab = true — 다시 열면 지우고 새로) / 연습 플래그 켜기 · 끄기 */
async function labBlocks(ctx: DoorCtx, world: string, op: "blocks" | "flag", char: string | null, room: string): Promise<number> {
  const { tx, now } = ctx;
  for (const [i, f] of LAB_FLAGS.entries())
    await tx`
      insert into app.w_flag_defs (id, world_id, name, scope, ord, created_at) values (${newId()}, ${world}, ${f.name}, ${f.scope}, ${i}, ${now}::timestamptz)
      on conflict (world_id, name) do nothing`;
  const defs = (await tx`select id, name from app.w_flag_defs where world_id = ${world} and name = any(${LAB_FLAGS.map((f) => f.name)})`) as unknown as Raw[];
  const idOf = (key: "fw" | "fc") => defs.find((d) => d.name === LAB_FLAGS.find((f) => f.key === key)!.name)!.id as string;
  if (op === "flag") {
    const [on] = (await tx`select 1 from app.w_flag_values where flag_id = ${idOf("fw")} and room_id is null and character_id is null`) as unknown as Raw[];
    await tx`delete from app.w_flag_values where flag_id = any(${[idOf("fw"), idOf("fc")]})`;
    if (!on) {
      await tx`insert into app.w_flag_values (world_id, flag_id, at) values (${world}, ${idOf("fw")}, ${now}::timestamptz)`;
      if (char) await tx`insert into app.w_flag_values (world_id, flag_id, character_id, at) select ${world}, ${idOf("fc")}, id, ${now}::timestamptz from app.w_characters where id = ${char} and world_id = ${world}`;
    }
    return on ? 0 : 1;
  }
  const [band] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'item' and name = ${LAB_BANDAGE} limit 1`) as unknown as Raw[];
  const had = await labSong(tx, world); // 지우기 전에 — 넣어 둔 연습 브금은 다시 열어도 그대로
  await tx`delete from app.w_entries where world_id = ${world} and data ->> 'lab' = 'true'`;
  // 첫 주스탯 · 연습 브금(W4-② — 세계 브금과 다른 곡이어야 바뀌는 게 들려서, GM이 [연습 브금 넣기]로 넣은 곡을 다시 열어도 그대로 둬요)
  const [w] = (await tx`select p.rules from app.w_world_private p where p.world_id = ${world} for update`) as unknown as Raw[];
  const raw = (w?.rules ?? {}) as Raw;
  const stat = readRules(raw).stats[0]?.id ?? "s1";
  // 흐름(W4-③): 투표 · 제한시간 · 퍼즐 시스템을 켜고(처음엔 꺼져 있어요) · 연습 엔딩을 엔딩 목록에 하나(이름이 같은 것이 있으면 그것을)
  const sys = { ...((raw.sys as Raw | undefined) ?? {}), ...Object.fromEntries(LAB_SYS.map((k) => [k, true])) };
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, sys } as never)} where world_id = ${world}`;
  await tx`
    insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
    values (${newId()}, ${world}, 'ending', ${LAB_ENDING.name}, ${worldNameKey(LAB_ENDING.name)}, ${tx.json({ body: LAB_ENDING.body } as never)}, 0, ${now}::timestamptz, ${now}::timestamptz)
    on conflict (world_id, kind, name_key) where owner_char is null do nothing`;
  const [end] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'ending' and name_key = ${worldNameKey(LAB_ENDING.name)} limit 1`) as unknown as Raw[];
  const fight = await labBattle(ctx, world, stat);
  const list0 = labEntries({ fw: idOf("fw"), fc: idOf("fc") }, (band?.id as string | undefined) ?? null, `${newId().slice(0, 8)}-`, stat, had, (end?.id as string | undefined) ?? "");
  // 상태이상 · 부활 · 전투 스킬(W8-①-나)
  const body = await labBody(tx, now, world, room, { stat, gauze: fight.item("gauze") });
  // 추적자 · 드롭(W8-②-가)
  const list = [...list0, ...labBattleEntries(fight, `${newId().slice(0, 8)}-`, stat), ...body, ...(await labHunt(tx, now, world, { stat, gauze: fight.item("gauze") })), ...(await labMut(tx, now, world, { stat })), ...(await labDex(tx, now, world))]; // 변이 · 광기 · 도달(W8-②-나) · 끝은 정보와 핸드아웃(W10-①-가)
  for (const [i, e] of list.entries())
    await tx`
      insert into app.w_entries (id, world_id, place_id, name, kind, ord, data, created_at, updated_at)
      values (${newId()}, ${world}, null, ${e.name}, ${e.kind}, ${i}, ${tx.json({ ...e.data, lab: true } as never)}, ${now}::timestamptz, ${now}::timestamptz)`;
  return list.length;
}

/** 지금 연습 진입에 든 연습 브금(첫 [브금 바꾸기 · 다른 곡]의 값) — 없으면 null */
async function labSong(tx: Tx, world: string): Promise<{ yt: string; list: string } | null> {
  const rows = (await tx`select data from app.w_entries where world_id = ${world} and data ->> 'lab' = 'true'`) as unknown as Raw[];
  for (const r of rows)
    for (const b of ((r.data as Raw).blocks as Raw[] | undefined) ?? []) {
      const v = (b?.v ?? {}) as Raw;
      if (b?.t === "bgm" && v.mode === "set" && (v.yt || v.list)) return { yt: String(v.yt ?? ""), list: String(v.list ?? "") };
    }
  return null;
}

/**
 * 블록 연습실의 [연습 브금 넣기](W4-② · 시험용 홈에서 찾음 2026-12-19) — 블록 편집기(W9-④)가 생기기 전까지 [브금 바꾸기] 블록에 곡을 넣는 길.
 * 연습 진입 가운데 "다른 곡으로"인 브금 블록에만 그 곡을 넣어요. 시험용 홈의 GM 쪽만(w_lab과 같음 — 진짜 홈에서는 없는 문).
 */
export const w_lab_bgm = defineDoor<{ room: unknown; url: string; key: unknown }, { n: number }>({
  name: "w_lab_bgm",
  mode: "write",
  open: "signed_in",
  input: (args) => (typeof args[1] === "string" && args[1].length <= HAPPEN.bgmUrl ? { ok: true, value: { room: args[0], url: args[1], key: args[2] } } : { ok: false, fail: invalid("url") }),
  run: async (ctx, { room, url, key }) => {
    if (!labOn()) return NOT_FOUND;
    return onceDoor<{ n: number }>(ctx, "w_lab_bgm", key, async () => {
      const { tx, now } = ctx;
      const r = await lockRoom(ctx, room);
      if (isFail(r)) return r;
      if (!gmSide(r.w.t.seat) || worldCan(ctx.viewer, "world.config", r.w.t).result !== "ok") return NOT_FOUND;
      const src = bgmSource(url);
      if (!src) return invalid("url");
      const song = src.kind === "playlist" ? { yt: src.first ?? "", list: src.list } : { yt: src.id, list: "" };
      const rows = (await tx`select id, data from app.w_entries where world_id = ${r.w.id} and data ->> 'lab' = 'true' order by id for update`) as unknown as Raw[];
      let n = 0;
      const put = (list: unknown): unknown =>
        Array.isArray(list)
          ? list.map((b: Raw) => {
              const v = (b?.v ?? {}) as Raw;
              const out: Raw = { ...b, ...(Array.isArray(b?.br) ? { br: (b.br as Raw[]).map((x) => ({ ...x, ch: put(x.ch) })) } : {}) };
              if (b?.t === "bgm" && v.mode === "set") {
                n++;
                out.v = { ...v, ...song };
              }
              return out;
            })
          : list;
      for (const e of rows) {
        const before = n;
        const data = { ...(e.data as Raw), blocks: put((e.data as Raw).blocks) };
        if (n > before) await tx`update app.w_entries set data = ${tx.json(data as never)}, updated_at = ${now}::timestamptz where id = ${e.id as string}`;
      }
      return done({ n });
    });
  },
});

/**
 * 장소 연습실(W5-①) — 연습 플래그 · 아이템 · 장소 일곱 · 연결 · 장소 진입을 그 세계에 놓아요(다시 누르면 처음 모습으로 · 같은 이름의 것은 그대로 써요).
 * 처음 장소 = 실험 마당 · 지도 시스템과 "연결된 곳만 갈 수 있음"을 켜요 · 오염도를 켜요(입김 검문) · 장소 없는 이 방은 처음 장소로. 장소는 표시 lab_key로 찾아요(방이 가리키는 장소는 못 지워서 지우지 않고 고쳐요)
 */
export async function labPlacesOp(ctx: DoorCtx, world: string, room: string | null, place: string | null): Promise<number> {
  const { tx, now } = ctx;
  for (const [i, f] of LAB_PLACE_FLAGS.entries())
    await tx`
      insert into app.w_flag_defs (id, world_id, name, scope, ord, created_at) values (${newId()}, ${world}, ${f.name}, ${f.scope}, ${100 + i}, ${now}::timestamptz)
      on conflict (world_id, name) do nothing`;
  const defs = new Map(((await tx`select id, name from app.w_flag_defs where world_id = ${world} and name = any(${LAB_PLACE_FLAGS.map((f) => f.name)})`) as unknown as Raw[]).map((d) => [d.name as string, d.id as string]));
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const was = readRules(raw);
  const items = new Map<string, string>();
  for (const [i, x] of LAB_PLACE_ITEMS.entries()) {
    const good = checkItem(newId(), { ...x.data, n: x.name }, readLists(raw.lists), { stats: was.stats, traits: was.traits, bars: was.bars }, was.eq);
    if (!good.ok) continue;
    const data = Object.fromEntries(Object.entries(good.value).filter(([k]) => k !== "id" && k !== "n"));
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, 'item', ${x.name}, ${worldNameKey(x.name)}, ${tx.json(data as never)}, ${100 + i}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do nothing`;
    const [row] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'item' and name_key = ${worldNameKey(x.name)}`) as unknown as Raw[];
    if (row) items.set(x.key, row.id as string);
  }
  const old = new Map(((await tx`select id, data ->> 'lab_key' as k from app.w_places where world_id = ${world} and data ? 'lab_key'`) as unknown as Raw[]).map((r) => [r.k as string, r.id as string]));
  const ids = new Map<LabPlaceKey, string>();
  for (const k of LAB_PLACE_KEYS) ids.set(k, old.get(k) ?? newId());
  const x: LabIds = { place: (k) => ids.get(k)!, flag: (k) => defs.get(LAB_PLACE_FLAGS.find((f) => f.key === k)!.name) ?? "", item: (k) => items.get(k) ?? "", stat: was.stats[0]?.id ?? "s1", look: ([...was.stats, ...was.traits].find((s) => s.n.trim() === "관찰") ?? was.stats[1] ?? was.stats[0])?.id ?? "s1" };
  // 목록 한 줄을 놓아요 — 이름이 같은 줄이 있으면 그 줄의 내용을 이번 모습으로(번호 그대로)
  const putList = async (kind: "mpc" | "training" | "quest" | "recipe" | "farm" | "facility" | "gauge" | "pet" | "gacha" | "explore" | "bond_stage" | "coop_skill", name: string, data: Raw, ord: number): Promise<string> => {
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, ${kind}, ${name}, ${worldNameKey(name)}, ${tx.json(data as never)}, ${ord}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at`;
    const [row] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = ${kind} and name_key = ${worldNameKey(name)}`) as unknown as Raw[];
    return (row?.id as string | undefined) ?? "";
  };
  // 시설(W7-②) — 서로를 가리켜서(짓는 조건 · 시설 레벨) 이름만 먼저 놓고 번호를 받은 뒤 내용을 적어요. 지어 둔 레벨은 그대로 둬요
  const facs = new Map<LabFacKey, string>();
  for (const [i, k] of LAB_FAC_KEYS.entries()) facs.set(k, await putList("facility", LAB_FAC_NAME[k], { lab_key: k }, 100 + i));
  x.fac = (k) => facs.get(k) ?? "";
  for (const [i, f] of labFacs({ item: (k) => items.get(k) ?? "", look: x.look ?? "s1", fac: x.fac, rest: x.place("rest") }).entries()) await putList("facility", f.name, { ...f.data, lab_key: f.key }, 100 + i);
  // 레시피 · 키울 것(W7-①) — 물건 · 시설만 가리켜서 먼저. 배운 기록 · 심은 것은 그대로 둬요
  const made0 = { item: (k: LabCraftItemKey | "band") => items.get(k) ?? "", stat: x.stat ?? "s1", look: x.look ?? "s1", fac: x.fac("bench"), garden: x.fac("garden") };
  const recipes = new Map<string, string>();
  for (const [i, r] of labRecipes(made0).entries()) recipes.set(r.key, await putList("recipe", r.name, { ...r.data, lab_key: r.key }, 100 + i));
  for (const [i, f] of labFarms(made0).entries()) await putList("farm", f.name, { ...f.data, lab_key: f.key }, 100 + i);
  x.recipe = (k) => recipes.get(k) ?? "";
  await tieBook(tx, world);
  // 생존 게이지 · 펫(W7-④) — 물건과 서로 가리켜서, 번호를 받은 뒤 물건의 효과를 이어요. 캐릭터의 값 · 펫은 그대로 둬요
  const live0 = { item: (k: LabLiveItemKey) => items.get(k) ?? "", stat: x.stat ?? "s1", look: x.look ?? "s1" };
  const gauges = new Map<string, string>();
  for (const [i, g] of labGauges(live0).entries()) gauges.set(g.key, await putList("gauge", LAB_GAUGE_NAME[g.key], { ...g.data, lab_key: g.key }, 100 + i));
  const pets = new Map<string, string>();
  for (const [i, g] of labPets(live0).entries()) pets.set(g.key, await putList("pet", LAB_PET_NAME[g.key], { ...g.data, lab_key: g.key }, 100 + i));
  x.gauge = (k) => gauges.get(k) ?? "";
  x.pet = (k) => pets.get(k) ?? "";
  for (const e of labLiveEff({ gauge: x.gauge, pet: x.pet })) await tx`update app.w_list_items set data = jsonb_set(data, '{eff}', ${tx.json(e.eff as never)}) where world_id = ${world} and kind = 'item' and name = ${e.name}`;
  // 유대 단계 · 협동 스킬 · 뽑기 표(W7-⑤) — 쌓은 유대 · 천장은 그대로 둬요. 연습 스킬은 이 방 캐릭터 가운데 스킬 글을 안 적었고 스킬도 없는 사람에게만
  for (const [i, t] of LAB_STAGES.entries()) await putList("bond_stage", t.name, t.data, 100 + i);
  for (const [i, t] of LAB_COOPS.entries()) await putList("coop_skill", t.name, JSON.parse(JSON.stringify(t.data).replaceAll(`"v":"${LAB_COOP_STAT}"`, `"v":"${x.stat ?? LAB_COOP_STAT}"`)) as Raw, 100 + i);
  const tables = new Map<string, string>();
  for (const [i, t] of labTables({ item: (k) => items.get(k) ?? "" }).entries()) tables.set(t.key, await putList("gacha", t.name, { ...t.data, lab_key: t.key }, 100 + i));
  x.table = (k) => tables.get(k) ?? "";
  // 탐색 표(W9-②-나)
  const finds = new Map<string, string>();
  for (const [i, t] of labExplores({ item: (k) => items.get(k) ?? "" }).entries()) finds.set(t.key, await putList("explore", t.name, { ...t.data, lab_key: t.key }, 100 + i));
  x.explore = (k) => finds.get(k) ?? "";
  if (room && was.skill)
    for (const c of (await tx`
      select c.id from app.w_characters c join app.w_room_chars rc on rc.character_id = c.id
       where rc.room_id = ${room} and c.owner_id is not null and c.skill_req is null and not exists (select 1 from app.w_list_items l where l.kind = 'skill' and l.owner_char = c.id) order by c.id`) as unknown as Raw[])
      await tx`
        insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord, created_at, updated_at)
        values (${newId()}, ${world}, 'skill', ${LAB_SKILL.name}, ${worldNameKey(LAB_SKILL.name)}, ${tx.json(LAB_SKILL.data as never)}, ${c.id as string}, 100, ${now}::timestamptz, ${now}::timestamptz)`;
  // 겹치는 연습 스킬(W7-⑥) · 고른 여러 명에게 쓰는 연습 스킬(W7-⑦) — 스킬이 이미 있는 캐릭터에게도(글을 적은 사람은 GM이 창으로 붙여 봐요)
  const stat0 = was.stats[0]?.id ?? "s1";
  for (const [i, sk] of (room && was.skill ? [labStackSkill(stat0), labManySkill(stat0)] : []).entries())
    for (const c of (await tx`
      select c.id from app.w_characters c join app.w_room_chars rc on rc.character_id = c.id
       where rc.room_id = ${room} and c.owner_id is not null and c.skill_req is null
         and not exists (select 1 from app.w_list_items l where l.kind = 'skill' and l.owner_char = c.id and l.name = ${sk.name}) order by c.id`) as unknown as Raw[])
      await tx`
        insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord, created_at, updated_at)
        values (${newId()}, ${world}, 'skill', ${sk.name}, ${worldNameKey(sk.name)}, ${tx.json(sk.data as never)}, ${c.id as string}, ${101 + i}, ${now}::timestamptz, ${now}::timestamptz)`;
  // 교육(W6-②) — MPC가 가리켜서 먼저
  const trains = new Map<string, string>();
  for (const [i, t] of labTrains(x).entries()) trains.set(t.key, await putList("training", t.name, { ...t.data, lab_key: t.key }, 100 + i));
  x.train = (k) => trains.get(k) ?? "";
  // 연습 MPC(W6-①) — 이름이 같은 줄이 있으면 그 줄의 내용을 이번 모습으로(번호 그대로 — 호감도가 이어져요) · 재고는 처음으로
  const mpcs = new Map<string, string>();
  for (const [i, m] of labMpcs(x).entries()) {
    const id = await putList("mpc", m.name, { ...m.data, lab_key: m.key }, 100 + i);
    if (id) mpcs.set(m.key, id);
  }
  if (mpcs.size) await tx`delete from app.w_shop_stock where mpc_id = any(${[...mpcs.values()]})`;
  x.mpc = (k) => mpcs.get(k) ?? "";
  // 퀘스트(W6-②) — MPC · 물건 · 장소 · 플래그 · 게시판을 가리켜서 맨 뒤에. 받은 기록은 그대로 둬요(처음 상태로는 [처음 상태로] 단추가)
  const quests = new Map<string, string>();
  for (const [i, q] of labQuests(x).entries()) quests.set(q.key, await putList("quest", q.name, { ...q.data, lab_key: q.key }, 100 + i));
  x.quest = (k) => quests.get(k) ?? "";
  const made = labPlaces(x);
  // 지역 줄 먼저(안쪽 장소가 가리키는 바깥 열쇠 — W5-②)
  const order = [...made.places.entries()].sort(([, a], [, b]) => Number(b.isArea === true) - Number(a.isArea === true));
  for (const [i, pl] of order) {
    const area = pl.area ? x.place(pl.area) : null;
    const got = readPlace({ id: x.place(pl.key), name: pl.name, kind: pl.kind, ord: i, rev: 1, data: pl.data, is_area: pl.isArea === true, area_id: area });
    const data = { ...placeData(got), lab_key: pl.key };
    await tx`
      insert into app.w_places (id, world_id, name, kind, ord, data, is_area, area_id, created_at, updated_at)
      values (${got.id}, ${world}, ${got.name}, ${got.kind}, ${i}, ${tx.json(data as never)}, ${got.isArea}, ${area}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (id) do update set name = excluded.name, kind = excluded.kind, ord = excluded.ord, data = excluded.data, is_area = excluded.is_area, area_id = excluded.area_id, rev = app.w_places.rev + 1, updated_at = excluded.updated_at`;
  }
  const mine = [...ids.values()];
  await tx`delete from app.w_place_links where world_id = ${world} and (a = any(${mine}) or b = any(${mine}))`;
  for (const l of made.links) await tx`insert into app.w_place_links (world_id, a, b, dir) values (${world}, ${l.a}, ${l.b}, ${l.dir}) on conflict (a, b) do update set dir = excluded.dir`;
  await tx`delete from app.w_entries where world_id = ${world} and data ->> 'lab' = 'places'`;
  const stat = was.stats[0]?.id ?? "s1";
  const list = labPlaceEntries(x, `${newId().slice(0, 8)}-`, stat);
  for (const [i, e] of list.entries())
    await tx`
      insert into app.w_entries (id, world_id, place_id, name, kind, ord, data, created_at, updated_at)
      values (${newId()}, ${world}, ${x.place(e.place)}, ${e.name}, ${e.kind}, ${200 + i}, ${tx.json({ ...e.data, lab: "places" } as never)}, ${now}::timestamptz, ${now}::timestamptz)`;
  // 처음 장소 · 지도 시스템 · 오염도(입김 검문의 감염)
  // 연결된 곳만 갈 수 있음(연결을 연습하려고 — 세계 설정 › 지도에서 끌 수 있어요)
  const map = { ...((raw.map as Raw | undefined) ?? {}), start: x.place(LAB_START), link_only: true };
  // 시간 연습(W5-③-가): 탐색 시스템 · 시간대 낮 · 밤 · 탐색 하루 2번(이미 정해 둔 값이 있으면 그대로)
  const sys = { ...((raw.sys as Raw | undefined) ?? {}), map: true, explore: true, shop: true, quest: true, growth: true, craft: true, farm: true, base: true, storage: true, letter: true, comm: true, gauge: true, pet: true, bond: true, gacha: true };
  const bars = { ...was.bars, pol: { ...was.bars.pol, on: true } };
  const time = raw.tzOn === true ? {} : { tzOn: true, tzN: [...LAB_TZ] };
  const acts = { ...was.acts, explore: was.acts.explore || LAB_EXPLORE, train: was.acts.train || LAB_TRAIN_DAY };
  // 게시판 둘(W6-② — 목록 설정). 세계가 만들어 둔 게시판은 그대로 두고 연습 것만 이번 모습으로
  const had = readLists(raw.lists);
  const boards = [...had.boards.filter((b) => !LAB_BOARDS.some((l) => l.id === b.id || l.n === b.n)), ...LAB_BOARDS.map(({ id, n, m, c, h }) => ({ id, n, m, c, h }))].slice(0, BOARDS.max);
  // 제작 등급(이미 정해 둔 값이 있으면 그대로) — 등급마다 효과가 다른 만두를 보려고 켜요
  const craft = checkCraftSet({ craftOn: raw.craftOn, craftN: raw.craftN, craftHow: raw.craftHow, craft: raw.craft, craftSc: raw.craftSc }).ok ? {} : { ...CRAFT_SET_0, craftOn: true };
  const farm = checkFarmSet(raw.farm) ?? FARM_SET_0;
  const lists = { ...((raw.lists as Raw | undefined) ?? {}), boards };
  const had0 = readSys(raw.sys);
  if (!had0.gauge || !had0.pet) await restartClock(tx, [world], now); // 다시 켠 때부터 세요
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, map, sys, bars, ...time, acts, lists, ...craft, farm } as never)} where world_id = ${world}`;
  if (room && !place) {
    await tx`update app.w_rooms set place_id = ${x.place(LAB_START)} where id = ${room}`;
    await tx`insert into app.w_room_marks (room_id, world_id, visited, updated_at) values (${room}, ${world}, ${[x.place(LAB_START)]}, ${now}::timestamptz)
             on conflict (room_id) do update set visited = excluded.visited, updated_at = excluded.updated_at`;
  }
  await tieHunt(tx, world); // 추적자의 고른 장소 · 끌려갈 곳(W8-②-가)
  await sendRoomNews(tx, { world });
  return made.places.length;
}

/**
 * 큰 세계 재기(W5-② · D11-W5-2 2장 ②) — 장소 100곳 · 방 30개 · 해금 진입 하나를 놓아요(다시 누르면 모두 지우고 0).
 * 재는 것은 화면이 해요(문마다 LAB_BIG.calls번 불러 걸린 시간 — 진짜 길 Vercel → Supabase의 값). 놓는 것은 거래 하나예요.
 * 새 방마다 누른 방의 캐릭터(주인 있음)가 들어가요 — 사람이 든 방이어야 해금 알림 줄 · 잠금 길을 밟아요(빈 방은 건너뛰어요).
 */
export async function labBigOp(ctx: DoorCtx, world: string, room: string, big300 = false): Promise<number> {
  const { tx, now } = ctx;
  const had = ((await tx`select id from app.w_places where world_id = ${world} and starts_with(data ->> 'lab_key', ${LAB_BIG_KEY})`) as unknown as Raw[]).map((r) => r.id as string);
  if (had.length) {
    // 방(든 사람 · 글은 방과 같이) → 진입 → 연결 → 장소(지역 줄과 안쪽 장소는 한 번에)
    await tx`delete from app.w_rooms where world_id = ${world} and place_id = any(${had})`;
    await tx`delete from app.w_entries where world_id = ${world} and data ->> 'lab' = ${LAB_BIG_LAB}`;
    await tx`delete from app.w_place_links where world_id = ${world} and (a = any(${had}) or b = any(${had}))`;
    await tx`delete from app.w_places where world_id = ${world} and id = any(${had})`;
    await sendRoomNews(tx, { world });
    return 0;
  }
  await tx`
    insert into app.w_flag_defs (id, world_id, name, scope, ord, created_at) values (${newId()}, ${world}, ${LAB_BIG_FLAG}, 'world', 300, ${now}::timestamptz)
    on conflict (world_id, name) do nothing`;
  const [f] = (await tx`select id from app.w_flag_defs where world_id = ${world} and name = ${LAB_BIG_FLAG}`) as unknown as Raw[];
  // 처음 모습(해금 전)으로 — 전에 켜 둔 해금 플래그는 꺼요
  await tx`delete from app.w_flag_values where world_id = ${world} and flag_id = ${f!.id as string}`;
  const ids = new Map<string, string>();
  const place = (k: string) => {
    if (!ids.has(k)) ids.set(k, newId());
    return ids.get(k)!;
  };
  const pre = `${newId().slice(0, 8)}-`;
  // 300곳 판: 이 세계에 이미 있는 장소만큼 바깥 장소를 줄여 한도(PLACE.max)를 안 넘어요
  const [cnt] = big300 ? ((await tx`select count(*)::int as n from app.w_places where world_id = ${world}`) as unknown as Raw[]) : [];
  const size = big300 ? { ...LAB_BIG_300, outer: Math.max(LAB_BIG.rooms, LAB_BIG_300.outer - Number(cnt?.n ?? 0)) } : LAB_BIG;
  const made = bigWorld(place, f!.id as string, (s) => `${pre}${s}`, size);
  for (const [i, pl] of made.places.entries()) {
    const area = pl.area ? place(pl.area) : null;
    const got = readPlace({ id: place(pl.key), name: pl.name, kind: "normal", ord: 1000 + i, rev: 1, data: pl.data, is_area: pl.isArea, area_id: area });
    await tx`
      insert into app.w_places (id, world_id, name, kind, ord, data, is_area, area_id, created_at, updated_at)
      values (${got.id}, ${world}, ${got.name}, ${got.kind}, ${1000 + i}, ${tx.json({ ...placeData(got), lab_key: pl.key } as never)}, ${got.isArea}, ${area}, ${now}::timestamptz, ${now}::timestamptz)`;
  }
  for (const l of made.links) await tx`insert into app.w_place_links (world_id, a, b, dir) values (${world}, ${l.a}, ${l.b}, 'both') on conflict (a, b) do nothing`;
  const chars = ((await tx`
    select rc.character_id as id from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id
     where rc.room_id = ${room} and c.owner_id is not null order by rc.character_id`) as unknown as Raw[]).map((c) => c.id as string);
  for (const rm of made.rooms) {
    const id = newId();
    await tx`
      insert into app.w_rooms (id, world_id, name, by_gm, mode, place_id, created_at) values (${id}, ${world}, ${rm.name}, true, 'all', ${rm.place}, ${now}::timestamptz)`;
    for (const c of chars) await tx`insert into app.w_room_chars (room_id, character_id, added_at) values (${id}, ${c}, ${now}::timestamptz)`;
  }
  await tx`
    insert into app.w_entries (id, world_id, place_id, name, kind, ord, data, created_at, updated_at)
    values (${newId()}, ${world}, null, ${LAB_BIG_ENTRY}, 'act', 300, ${tx.json({ ...made.entry.data, lab: LAB_BIG_LAB } as never)}, ${now}::timestamptz, ${now}::timestamptz)`;
  // 지도 시스템을 켜요(연결된 곳만 갈 수 있음은 그대로 — 세계 설정의 값)
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, sys: { ...((raw.sys as Raw | undefined) ?? {}), map: true } } as never)} where world_id = ${world}`;
  await sendRoomNews(tx, { world });
  return made.places.length;
}
