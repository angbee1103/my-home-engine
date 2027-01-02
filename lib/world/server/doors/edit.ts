import "server-only";
import { mapFieldsOf } from "../../engine/places";
import { ROLL_KEYS, readRoll, readSys, rollFit, type RollRules, type SysRules } from "../../rollRules";
import { DAY_KEYS, readDayRules } from "../../day";
import { writeAudit } from "@/lib/server/audit";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import type { Tx } from "@/lib/server/db";
import { toImageRef } from "@/lib/media/refs";
import { boardTarget } from "@/lib/data/readCore";
import { can, isOk } from "@/lib/auth/can";
import { toBoard } from "@/lib/server/boardRows";
import { baseSet } from "../../baseSet";
import { worldCan } from "../../can";
import { designDefault, readDesign } from "../../design";
import { readIntroFit, readPicFit } from "../../fit";
import { FIELD_KEYS, checkField, readSysPic, sameValue, worldName, worldNameKey, worldOne } from "../../input";
import { fxWorldOf } from "../../engine/fxWorld";
import { validEffect } from "../../engine/valid";
import { BARS, WORLD_APPROVE_0, WORLD_STATUS, type WorldStatus } from "../../keys";
import { WORLD_LIMITS } from "../../limits";
import type { WorldFieldKey, WorldFields, WorldSaved } from "../../types";
import { done, isFail, lockWorld, onceDoor, refuse, stop, type Raw, type WorldLine } from "../common";
import { cut, sendRoomNews } from "../live";
import { voidRuns, voidTimers } from "../board";
import { arriveBy } from "../letters";
import { restartClock, turnClock } from "../lively";
import { craftSetOf, farmSetOf } from "../../crafts";
import { boxSetOf } from "../../bases";
import { letterSetOf } from "../../letters";
import { combatSetOf, healSetOf } from "../../battleSet";
import { pairSetOf } from "../../pairs";
import { dexSetOf } from "../../handouts";
import { sparSetOf } from "../../spars";
import { commSetOf, type CommSet } from "../../comms";
import { alSetOf } from "../../alarms";
import { shopOf } from "../../items";
import { RULE_KEYS, bagShort, lockedChange, readRules, rulesFit, type CharRules } from "../../rules";
import { charStats } from "../chars";
import { type DesignPicAt, attachDesignPic, attachWorldPic, dropSpareDesignPics, dropSparePics } from "../pics";
import { mapRule } from "../mapSet";
import { noteEdit } from "../recent";

/** 새 세계 · 설정 저장 · 진행 상태 · 지우기(D6a 13장 "세계" · 시안 10-5 새 세계 만들기 · GM 탭 · 11-1) */

const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});

/** 지금 가장 많이 든 가방 칸 수(0026 ⑧과 같은 셈 — 쓰기 문은 서버 그대로 세요) */
const bagHeld = async (tx: Tx, worldId: string): Promise<number> =>
  Number(((await tx`select coalesce(max(n), 0)::int as n from (select count(*) as n from app.w_inventory where world_id = ${worldId} and slot is null group by character_id) x`) as unknown as Raw[])[0]?.n ?? 0);
/** 이름이 겹쳐 DB 색인이 거절하면 그 물음만 되돌려요(둘이 동시에 같은 이름 — 늦은 쪽은 "이미 있는 이름" · R4) */
async function uniqueName<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T | "taken"> {
  try {
    return await tx.savepoint((sp) => fn(sp as unknown as Tx));
  } catch (e) {
    const x = e as { code?: string; constraint_name?: string };
    if (x.code === "23505" && x.constraint_name === "w_worlds_name_live") return "taken";
    throw e;
  }
}
const nameTaken = async (tx: Tx, name: string, except: string | null) => (await tx`select 1 from app.w_worlds where deleted_at is null and name_key = ${worldNameKey(name)} and id is distinct from ${except} limit 1`).length > 0;

/** 새 세계(빈 세계) — 늘 준비 중으로 생기고 만든 사람이 GM. 기본 세트 · 복제 · 파일은 W9 · W10이 길을 더해요 */
export const w_create = defineDoor<{ raw: unknown; key: unknown }, { id: string }>({
  name: "w_create",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor(ctx, "w_create", input.key, async (home) => {
      const { tx, viewer: v } = ctx;
      const a = worldCan(v, "world.create", { makers: home.makers });
      if (a.result !== "ok") return refuse(a);
      const r = obj(input.raw);
      if (!isIdLike(r.board)) return NOT_FOUND;
      const [b] = (await tx`select *, true as world_on from app.boards where id = ${r.board} and t = 'board' and kind = 'world' and deleted_at is null for share`) as unknown as Raw[];
      if (!b || !isOk(can(v, "board.view", boardTarget(toBoard(b))))) return NOT_FOUND;
      const name = worldName(r.name);
      const one = r.one === undefined ? "" : worldOne(r.one);
      if (!name || one === null) return invalid(...(!name ? ["name"] : []), ...(one === null ? ["one"] : []));
      if (await nameTaken(tx, name, null)) return invalid("name_taken");
      const how = r.how === undefined || r.how === "blank" ? "blank" : r.how === "base" ? "base" : null;
      if (!how) return invalid("how");
      const id = newId();
      const made = await uniqueName(
        tx,
        (sp) => sp`
          insert into app.w_worlds (id, board_id, name, name_key, one, gm_id, max_people, approve, sys_name, design, created_at, updated_at)
          values (${id}, ${r.board as string}, ${name}, ${worldNameKey(name)}, ${one}, ${v.id}, ${WORLD_LIMITS.people0}, ${WORLD_APPROVE_0}, '시스템', ${sp.json(designDefault(home.font) as never)}, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)
          returning id`,
      );
      if (made === "taken") return invalid("name_taken");
      // 기본 세트(W9-②-다) — 예시 항목 스물넷과 그것을 쓰는 시스템 · 상태를 켠 채로. 만든 뒤에는 보통 항목이에요
      const set = how === "base" ? baseSet(newId) : null;
      await tx`insert into app.w_world_private (world_id, started_from, rules) values (${id}, ${how}, ${tx.json({ v: 1, ...set?.rules } as never)})`;
      if (set)
        await tx`
          insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
          select x.id, ${id}, x.kind, x.n, x.k, x.d, x.o, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz
            from jsonb_to_recordset(${tx.json(set.rows.map((x, i) => ({ ...x, k: worldNameKey(x.n), o: i + 1 })) as never)}::jsonb) as x (id text, kind text, n text, k text, d jsonb, o int)`;
      await writeAudit(tx, ctx.now, v.id, "world.create", { kind: "world", label: name });
      return done({ id });
    }),
});

/** 지금 저장된 칸 값(화면의 w_get이 준 모양 그대로 — "내가 본 값"과 견줘요) */
function fieldsNow(w: WorldLine, p: Raw | undefined): WorldFields {
  const r = w.row;
  const rules = readRules(p?.rules);
  const d = w.design;
  return {
    name: r.name as string,
    one: r.one as string,
    intro: r.intro as string,
    intro_pic: toImageRef(r.intro_pic),
    intro_fit: readIntroFit(r.intro_fit),
    pic: toImageRef(r.pic),
    pic_fit: readPicFit(r.pic_fit),
    bright: r.bright as WorldFields["bright"],
    notice_on: r.notice_on === true,
    notice: r.notice as string,
    credit: r.credit as string,
    allow_copy: p?.allow_copy === true,
    allow_reexport: p?.allow_reexport === true,
    join: r.join_mode as WorldFields["join"],
    max: Number(r.max_people),
    per_char: Number(r.per_char),
    spec: r.spec as WorldFields["spec"],
    sys_name: r.sys_name as string,
    sys_pic: readSysPic(r.sys_pic) ?? { t: "mark" },
    style: d.style,
    pal: d.pal,
    cust: d.cust,
    font: d.font,
    tfont: d.tfont,
    bgmOn: d.bgmOn,
    bgmYt: d.bgmYt,
    bgmList: d.bgmList,
    bgmT: d.bgmT,
    bgmVol: d.bgmVol,
    bg: d.bg,
    bgDim: d.bgDim,
    bgTr: d.bgTr,
    fx: d.fx,
    dark: d.dark,
    cur: d.cur,
    approve: r.approve as WorldFields["approve"],
    ...rules,
    ...readRoll(p?.rules),
    ...readDayRules(p?.rules),
    sys: readSys((p?.rules as Raw | null | undefined)?.sys),
    map: mapFieldsOf(p?.rules),
    shop: shopOf(p?.rules),
    craftSet: craftSetOf(p?.rules),
    farmSet: farmSetOf(p?.rules),
    boxSet: boxSetOf(p?.rules),
    letterSet: letterSetOf(p?.rules),
    commSet: commSetOf(p?.rules),
    combatSet: combatSetOf(p?.rules),
    healSet: healSetOf(p?.rules),
    pairSet: pairSetOf(p?.rules),
    sparSet: sparSetOf(p?.rules),
    dexSet: dexSetOf(p?.rules),
    al: alSetOf(p?.rules),
  };
}


type SkinPicAt = Exclude<DesignPicAt, "map">;
/** 커서의 그림 넷 — 평소 · 버튼 위 · 누를 때 · 따라다니는 내 그림(자리마다 한 장). 이 세계 커서가 아니게 되면 넷 다 지워져요 */
const curPics = (c: WorldFields["cur"]) => ({ cur_n: c.cfg?.mine.n?.file ?? null, cur_h: c.cfg?.mine.h?.file ?? null, cur_p: c.cfg?.mine.p?.file ?? null, cur_tr: c.cfg?.tr_mine?.file ?? null });
const DESIGN_KEYS: readonly WorldFieldKey[] = ["style", "pal", "cust", "font", "tfont", "bgmOn", "bgmYt", "bgmList", "bgmT", "bgmVol", "bg", "bgDim", "bgTr", "fx", "dark", "cur"];
const PRIVATE_KEYS: readonly WorldFieldKey[] = ["allow_copy", "allow_reexport"];
/** 규칙 묶음(w_world_private.rules)에 적는 칸 — 묶음의 다른 칸(뒤 묶음의 것)은 그대로 둬요 */
const isRule = (k: WorldFieldKey) => (RULE_KEYS as readonly string[]).includes(k) || (ROLL_KEYS as readonly string[]).includes(k) || isTime(k);
const isRoll = (k: WorldFieldKey) => (ROLL_KEYS as readonly string[]).includes(k);
/** 규칙 묶음에 묶음째로 적는 설정 — 화면의 칸 이름 → 저장하는 열쇠(★). craftSet은 여러 열쇠라 빈 글 */
const SET_AT: Partial<Record<WorldFieldKey, string>> = { craftSet: "", farmSet: "farm", boxSet: "box", letterSet: "letter", commSet: "comm", combatSet: "combat", healSet: "heal", pairSet: "pair", sparSet: "spar", dexSet: "dex", al: "al" };
/** 시간 · 시스템 켜기(W4-③) — 규칙 묶음에 적지만 캐릭터 규칙의 검사(총점 · 잠긴 칸)와는 상관없어요 */
const isTime = (k: WorldFieldKey) => (DAY_KEYS as readonly string[]).includes(k) || k === "sys" || k === "map" || k === "shop" || k in SET_AT;
/** 묶음(JSON)째로 적는 칸 */
const JSON_KEYS: readonly WorldFieldKey[] = ["pic", "pic_fit", "intro_pic", "intro_fit", "sys_pic"];
const COLUMN: Partial<Record<WorldFieldKey, string>> = { join: "join_mode", max: "max_people" };

/**
 * 세계 설정 저장 — 바뀐 칸만 { 칸: { from: 내가 본 값, to: 새 값 } }으로.
 * 저장의 단위는 칸 하나예요(D6b 13장): 내가 연 뒤로 남이 바꾼 칸을 나도 바꿨으면, **아무것도 저장하지 않고** 그 칸의 지금 값을 돌려줘요
 * (화면이 "그 값 보기 · 내 값으로 덮기 · 내 것 버리기"를 물어요). 겹치지 않은 칸은 남의 저장을 덮지 않고 그대로 들어가요.
 */
export const w_save = defineDoor<{ id: unknown; raw: unknown; key: unknown }, WorldSaved>({
  name: "w_save",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<WorldSaved>(ctx, "w_save", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(v, "world.config", w.t);
      if (a.result !== "ok") return refuse(a);
      const raw = obj(input.raw);
      const keys = Object.keys(raw);
      if (!keys.length || keys.some((k) => !(FIELD_KEYS as readonly string[]).includes(k))) return invalid("patch");
      const bad: string[] = [];
      const next = {} as Record<WorldFieldKey, unknown>;
      for (const k of keys as WorldFieldKey[]) {
        const c = checkField(k, obj(raw[k]).to);
        if (c) next[k] = c.value;
        else bad.push(k);
      }
      if (bad.length) return invalid(...bad);
      const [p] = (await tx`select allow_copy, allow_reexport, rules from app.w_world_private where world_id = ${w.id} for update`) as unknown as Raw[];
      const now = fieldsNow(w, p);
      const conflicts = (keys as WorldFieldKey[]).filter((k) => !sameValue(now[k], obj(raw[k]).from) && !sameValue(now[k], next[k])).map((k) => ({ key: k, now: now[k] as unknown }));
      if (conflicts.length) return done({ saved: false as const, conflicts });
      const change = (keys as WorldFieldKey[]).filter((k) => !sameValue(now[k], next[k]));
      if (!change.length) return done({ saved: true as const });
      if (change.includes("max") && (next.max as number) < w.people) return stop("people_over");
      // 캐릭터 규칙 — 총점은 주스탯 수와 맞아야 하고 · 캐릭터가 있으면 잠긴 칸이 있어요(Y34). 한 사람당 수는 지금 가진 수 밑으로 못 줄여요
      const rules = change.filter(isRule);
      // 판정 · 주사위 — 대성공 · 대실패의 끝이 주사위와 맞아야 해요(진행 중에도 바꿀 수 있고, 다음 판정부터 바뀌어요)
      if (rules.some(isRoll) && !rollFit({ ...readRoll(p?.rules), ...Object.fromEntries(rules.filter(isRoll).map((k) => [k, next[k]])) } as RollRules)) return invalid("critHi");
      // 정신력 · 광기는 정신력 상태가 켜져 있어야 켜요(시안 World-Set — 끄는 것은 늘 돼요).
      // 거꾸로 — 그 시스템을 켠 채 정신력 상태만 끄는 저장도 거절해요(9단계 뒤 검토 · D11-review-9 3장 — 화면은 둘을 같이 꺼서 보내요). 이미 그렇게 저장된 세계의 다른 저장은 그대로 돼요
      if (change.includes("sys") || change.includes("bars")) {
        const bars = change.includes("bars") ? (next.bars as CharRules["bars"]) : readRules(p?.rules).bars;
        const mad = change.includes("sys") ? (next.sys as SysRules).madness : (now.sys as SysRules).madness;
        const turnedOn = mad && !(now.sys as SysRules).madness;
        const barOff = change.includes("bars") && !bars.men.on && now.bars.men.on;
        if (mad && !bars.men.on && (turnedOn || barOff)) return invalid(turnedOn ? "sys" : "bars");
      }
      if (rules.some((k) => !isRoll(k) && !isTime(k)) || change.includes("per_char")) {
        const chars = await charStats(tx, w.id);
        const before = readRules(p?.rules);
        const after: CharRules = { ...before, ...Object.fromEntries(rules.filter((k) => !isRoll(k) && !isTime(k)).map((k) => [k, next[k]])) };
        if (!rulesFit(after)) return invalid("total");
        if (chars.any && lockedChange(before, after)) return stop("rules_locked");
        if (rules.includes("bag") && bagShort(after.bag, await bagHeld(tx, w.id))) return stop("bag_held");
        // 변이한 동안 효과(W8-②-나) — 이 세계에 맞는 것만(스킬 · 아이템의 효과와 같은 검사)
        if (rules.includes("bars") && BARS.some((k) => after.bars[k].on && after.bars[k].end === "mut" && after.bars[k].mutE.some((e) => !validEffect(e, { ctx: "mut", save: true }, fxWorldOf(after)).ok))) return invalid("bars");
        // 시작 아이템은 이 세계의 아이템만(숨긴 것도 이미 고른 것은 그대로 둘 수 있어요)
        if (rules.includes("items") && after.items.length) {
          const have = (await tx`select id from app.w_list_items where world_id = ${w.id} and kind = 'item' and id = any(${after.items.map((x) => x.item)})`) as unknown as Raw[];
          if (have.length !== after.items.length) return invalid("items");
        }
        if (change.includes("per_char") && (next.per_char as number) > 0 && (next.per_char as number) < chars.most) return stop("per_char_over");
      }
      // 시간대(W5-③-가 · Y80) — 캐릭터가 있으면 켜고 끄기 · 개수는 못 바꿔요(이름만 됨 — 시안 World-Set 진행 중 잠금 글)
      if (change.includes("tzOn") || change.includes("tzN")) {
        const d0 = readDayRules(p?.rules);
        const on = change.includes("tzOn") ? (next.tzOn as boolean) : d0.tzOn;
        const n = change.includes("tzN") ? (next.tzN as string[]).length : d0.tzN.length;
        if ((on !== d0.tzOn || n !== d0.tzN.length) && (await charStats(tx, w.id)).any) return stop("rules_locked");
      }
      if (change.includes("name") && (await nameTaken(tx, next.name as string, w.id))) return invalid("name_taken");
      // 처음 장소는 이 세계의 장소만(W5-①)
      const start = change.includes("map") ? (next.map as WorldFields["map"]).start : "";
      if (start && !((await tx`select 1 from app.w_places where id = ${start} and world_id = ${w.id}`) as unknown as Raw[]).length) return invalid("map");
      // 통신(W7-③) — 고른 아이템 · 장소는 이 세계의 것만
      if (change.includes("commSet")) {
        const c = next.commSet as CommSet;
        const its = [...new Set([c.item, c.bat].filter((x) => x))];
        const [n] = (await tx`
          select (select count(*)::int from app.w_list_items where world_id = ${w.id} and kind = 'item' and id = any(${its})) as i,
                 (select count(*)::int from app.w_places where world_id = ${w.id} and id = any(${c.pl})) as p`) as unknown as Raw[];
        if (Number(n!.i) !== its.length || Number(n!.p) !== c.pl.length) return invalid("commSet");
      }
      // 전투 · 회복(W8-①) — 고른 스탯 · 깨어날 장소가 이 세계의 것인지.
      // **이번에 바꾼 칸만** 봐요(9단계 뒤 검토 · D11-review-9 3장): 주스탯 · 특성은 캐릭터가 없는 동안 지울 수 있어서, 지운 스탯의 번호가 이 묶음에 남아 있을 수 있어요(놀 때는 첫 주스탯으로 셈해요 — statPick).
      // 남은 옛 번호까지 보면, 그 칸을 화면에서 고를 수 없을 때(꺼 둔 상태의 회복 스탯) 이 묶음의 다른 칸을 영영 못 고쳐요
      const stat = (id: string) => id === "" || [...(next.stats as WorldFields["stats"] | undefined ?? readRules(p?.rules).stats), ...(next.traits as WorldFields["traits"] | undefined ?? readRules(p?.rules).traits)].some((x) => x.id === id);
      if (change.includes("combatSet")) {
        const [c, was] = [next.combatSet as WorldFields["combatSet"], now.combatSet];
        if ((["atk", "def", "flee"] as const).some((k) => c[k] !== was[k] && !stat(c[k])) || (c.wipeTo && !(await tx`select 1 from app.w_places where world_id = ${w.id} and id = ${c.wipeTo}`).length)) return invalid("combatSet");
      }
      if (change.includes("healSet") && BARS.some((k) => (next.healSet as WorldFields["healSet"])[k].stat !== now.healSet[k].stat && !stat((next.healSet as WorldFields["healSet"])[k].stat))) return invalid("healSet");
      // 지도 그림(W5-③-나): 내가 올린 떠도는 그림 · 이미 이 세계의 지도 그림만(파일 상태 w_design)
      const mapPic = change.includes("map") ? (next.map as WorldFields["map"]).pic : undefined;
      if (mapPic && !(await attachDesignPic(tx, v.id!, w.id, mapPic.file, "map"))) return invalid("map");
      // 배경 그림 · 화면 효과의 그림(W9-①) — 같은 규칙(효과의 "진짜 눈"만 영상도 돼요 · Y189)
      const fx = next.fx as WorldFields["fx"] | undefined;
      const skin: Partial<Record<SkinPicAt, string | null>> = {
        ...(change.includes("bg") ? { bg: (next.bg as WorldFields["bg"])?.file ?? null } : {}), ...(change.includes("fx") ? { fx_mine: fx?.mine?.file ?? null, fx_ovl: fx?.ovl?.file ?? null } : {}),
        ...(change.includes("cur") ? curPics(next.cur as WorldFields["cur"]) : {}),
      };
      const was: Partial<Record<SkinPicAt, string | null>> = { bg: now.bg?.file ?? null, fx_mine: now.fx?.mine?.file ?? null, fx_ovl: now.fx?.ovl?.file ?? null, ...curPics(now.cur) };
      for (const [at, file] of Object.entries(skin) as [SkinPicAt, string | null][]) {
        // 효과의 양 · 색만 고친 저장은 그림을 다시 안 봐요(사진 없는 백업으로 되돌린 세계에서도 고칠 수 있게)
        if (file && file !== was[at] && !(await attachDesignPic(tx, v.id!, w.id, file, at))) return invalid(at === "bg" ? "bg" : at === "fx_mine" || at === "fx_ovl" ? "fx" : "cur");
      }
      // 그림: 내가 올린 떠도는 그림 · 이미 이 세계의 그림만
      for (const [k, at] of [["pic", "pic"], ["intro_pic", "intro"], ["sys_pic", "sys"]] as const) {
        if (!change.includes(k)) continue;
        const ref = next[k] as { file?: string; t?: string } | null;
        const file = ref?.file;
        if (file && !(await attachWorldPic(tx, v.id!, w.id, file, at))) return invalid(k);
      }
      const set: Raw = {};
      for (const k of change) {
        if (DESIGN_KEYS.includes(k) || PRIVATE_KEYS.includes(k) || isRule(k)) continue;
        const val = next[k];
        set[COLUMN[k] ?? k] = JSON_KEYS.includes(k) ? (val === null ? null : tx.json(val as never)) : val;
        if (k === "name") set.name_key = worldNameKey(val as string);
      }
      if (change.some((k) => DESIGN_KEYS.includes(k))) {
        const d: Raw = { ...obj(w.row.design), ...w.design };
        for (const k of change) if (DESIGN_KEYS.includes(k)) d[k] = next[k];
        set.design = tx.json({ ...d, ...readDesign(d) } as never);
      }
      set.updated_at = ctx.now;
      const cols = Object.keys(set);
      const got = await uniqueName(tx, (sp) => sp`update app.w_worlds set ${sp(set, ...cols)} where id = ${w.id} returning id`);
      if (got === "taken") return invalid("name_taken");
      // 구경을 좁히면 구경하던 사람이 더 못 듣게(넓힐 때는 그대로)
      if (change.includes("spec") && next.spec !== "guest") await cut(tx, { world: w.id });
      const priv = change.filter((k) => PRIVATE_KEYS.includes(k));
      if (priv.length) await tx`update app.w_world_private set ${tx(Object.fromEntries(priv.map((k) => [k, next[k]])), ...priv)} where world_id = ${w.id}`;
      // 지도(W5-① · W5-②)는 규칙 묶음의 map 안의 세 칸만 바꿔요(지도 그림 · 핀 색 같은 뒤 묶음의 칸은 그대로)
      const ruleVal = (k: WorldFieldKey): unknown => {
        if (k !== "map") return next[k];
        return mapRule(p?.rules, next.map as WorldFields["map"]);
      };
      // 상점(W6-①)은 lists 안의 두 칸만 바꿔요(분류 · 희귀도 같은 목록 설정은 그대로) — 열쇠 이름이 lists라 따로 적어요
      const shop = rules.includes("shop") ? { lists: { ...obj(obj(p?.rules).lists), ...(next.shop as WorldFields["shop"]) } } : {};
      // 제작 · 키우기(W7-①)의 두 묶음은 ★ 열쇠(craftOn · craftN · craftHow · craft · craftSc · farm) 그대로 규칙 묶음에
      const made = { ...(rules.includes("craftSet") ? (next.craftSet as WorldFields["craftSet"]) : {}), ...Object.fromEntries(rules.flatMap((k) => (SET_AT[k] ? [[SET_AT[k], next[k]]] : []))) };
      if (rules.length)
        await tx`update app.w_world_private set rules = ${tx.json({ ...obj(p?.rules), ...Object.fromEntries(rules.filter((k) => k !== "shop" && !(k in SET_AT)).map((k) => [k, ruleVal(k)])), ...shop, ...made } as never)} where world_id = ${w.id}`;
      // 생존 게이지 · 펫 · 상태이상을 다시 켰으면 지금부터 세요 — 꺼 둔 며칠 치가 한꺼번에 깎이지 않게(W7-④)
      if (change.includes("sys")) {
        const [was, now] = [readSys(obj(p?.rules).sys), readSys(next.sys)];
        if ((now.gauge && !was.gauge) || (now.pet && !was.pet) || (now.ailment && !was.ailment) || (now.madness && !was.madness)) await restartClock(tx, [w.id], ctx.now);
      }
      if (change.some((k) => k === "pic" || k === "intro_pic" || k === "sys_pic")) await dropSparePics(ctx, w.id);
      if (mapPic !== undefined) await dropSpareDesignPics(ctx, w.id, "map", mapPic?.file ?? null);
      for (const [at, file] of Object.entries(skin) as [SkinPicAt, string | null][]) await dropSpareDesignPics(ctx, w.id, at, file);
      await noteEdit(tx, w.id, v.id!, "set", change, ctx.now);
      return done({ saved: true as const });
    }),
});

/** 진행 상태 바꾸기 — "내가 본 상태일 때만"(둘이 동시에 누르면 먼저 닿은 쪽만 · R6). 준비 중으로는 못 돌아가요 */
export const w_status = defineDoor<{ id: unknown; from: unknown; to: unknown; key: unknown }, { status: WorldStatus }>({
  name: "w_status",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], from: args[1], to: args[2], key: args[3] } }),
  run: (ctx, input) =>
    onceDoor<{ status: WorldStatus }>(ctx, "w_status", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "world.status", w.t);
      if (a.result !== "ok") return refuse(a);
      const known = (x: unknown): x is WorldStatus => (WORLD_STATUS as readonly unknown[]).includes(x);
      if (!known(input.from) || !known(input.to)) return invalid("status");
      if (w.status !== input.from) return stop("late");
      const go = worldCan(ctx.viewer, "world.status", { ...w.t, to: input.to });
      if (go.result !== "ok") return invalid("status");
      await turnClock(ctx.tx, w.id, input.to, ctx.now); // 쉬는 동안에는 실제 시간으로 나빠지는 것이 멈춰요(W7-④ · D11 2장 ③)
      await ctx.tx`update app.w_worlds set status = ${input.to}, updated_at = ${ctx.now}::timestamptz where id = ${w.id} and status = ${input.from}`;
      // 완결하면 도는 진행 · 제한시간은 결과 없이 끝나요 — 다시 열었을 때 며칠 묵은 "끝나면" 갈래가 한꺼번에 돌지 않게(D11-review-4 3장 ⑥ · 세계 줄을 잠근 채라 방의 문들은 기다려요)
      if (input.to === "done") {
        await voidRuns(ctx.tx, { world: w.id }, ctx.now);
        await voidTimers(ctx.tx, { world: w.id }, ctx.now);
        await arriveBy(ctx.tx, { world: w.id }, ctx.now); // 다음 시간대를 기다리던 편지는 읽을 수 있게(완결한 세계라 알림은 없어요 — W7-③)
      }
      await sendRoomNews(ctx.tx, { world: w.id });
      return done({ status: input.to });
    }),
});

/** 세계를 휴지통으로(TRASH_DAYS 동안 되살릴 수 있어요) — 기다리던 GM 넘기기 요청은 같이 없어져요 */
export async function trashWorld(ctx: DoorCtx, w: WorldLine): Promise<void> {
  await cut(ctx.tx, { world: w.id }); // 보던 사람의 화면이 바로 "없는 세계"가 되게 · 옛 출입증도 끝
  await ctx.tx`update app.w_worlds set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${ctx.viewer.id} where id = ${w.id}`;
  await ctx.tx`update app.w_world_private set gm_offer_to = null, gm_offer_at = null where world_id = ${w.id}`;
  await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "world.delete", { kind: "world", label: w.name });
}

/** 세계 지우기 — GM만 · 세계 이름을 그대로 보내야 돼요(두 번째 확인 — 09-3 결정 6) */
export const w_delete = defineDoor<{ id: unknown; name: unknown; key: unknown }, { done: true }>({
  name: "w_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], name: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_delete", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "world.delete", w.t);
      if (a.result !== "ok") return refuse(a);
      if (typeof input.name !== "string" || input.name.trim() !== w.name) return invalid("name");
      await trashWorld(ctx, w);
      return done({ done: true as const });
    }),
});

