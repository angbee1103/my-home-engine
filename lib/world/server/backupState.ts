import "server-only";
import { isEffect } from "../engine/effects";
import { worldNameKey } from "../input";
import { BARS, LIST_KINDS } from "../keys";
import { mutOf, madsIn, metIn } from "../mindRows";
import { AIL, BAG, BAR, BASE, BOND, EFFECT, FAVOR, GAUGE, MAD, PET, REACH } from "../limits";
import { bodyText, lineText } from "../text-clean";
import type { Raw } from "./common";

/**
 * 홈 백업의 세계 몫 가운데 놀이 상태(W3-① · D6b 15-5) — 목록 항목 · 캐릭터 상태 · 가방 · 걸린 효과 · 받을 것(W3-②).
 * 걸려 있는 교환(w_trades)은 그 순간의 상태라 안 넣어요(D6b 15-5) — 카드는 "저절로 취소됨"으로 들어와요(backup.ts의 cleanMsgRow).
 * backup.ts가 다른 세계 표와 같이 불러요. 아이템의 내용 묶음은 **읽을 때마다** lib/world/items.ts의 readItem이 다시 검사해서, 여기서는 모양과 크기만 봐요.
 */
/** 쓴 행동 횟수 묶음(0034의 검사와 같은 끝) */
const actsOk = (v: unknown): boolean =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 10 && Object.entries(v as Raw).every(([k, n]) => /^[a-z]{1,12}$/.test(k) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 1000);

/** 생존 게이지 묶음(0041) — 게이지 번호 → { v 0 ~ 100, t, d } */
const gaugesOk = (v: unknown): boolean =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 50 &&
  Object.entries(v as Raw).every(([k, x]) => { const r = x as Raw | null; return /^[A-Za-z0-9_-]{1,64}$/.test(k) && !!r && int(r.v, GAUGE.v.min, GAUGE.v.max) && typeof r.t === "number" && Number.isFinite(r.t) && int(r.d, 0, 1_000_000) && Object.keys(r).length === 3; });

/** 이 차례대로 넣어요 — 도감은 가방보다 먼저(가방에 넣는 순간 방아쇠가 도감에도 적어서 · W10-①-가) */
export const STATE_TABLES = ["w_list_items", "w_char_state", "w_dex", "w_handouts", "w_inventory", "w_effects", "w_claims", "w_favor", "w_shop_stock", "w_quests", "w_recipes", "w_crafting", "w_farm_slots", "w_facility_levels", "w_storage", "w_storage_log", "w_letters", "w_growth_log", "w_pets", "w_bonds", "w_pairs", "w_gacha_pity", "w_char_ails"] as const;
/** 장소(베이스캠프)를 가리켜서 장소를 들인 뒤에 넣는 표 */
export const AFTER_PLACES: readonly StateTable[] = ["w_farm_slots", "w_facility_levels"];
/** 방을 가리켜서(다음 시간대를 기다리는 편지) 방을 들인 뒤에 넣는 표 */
export const AFTER_ROOMS: readonly StateTable[] = ["w_letters"];
export type StateTable = (typeof STATE_TABLES)[number];
export type StateRows = Record<StateTable, Raw[]>;

const uniqBy = (list: readonly Raw[], key: (r: Raw) => string): Raw[] => {
  const seen = new Set<string>();
  return list.filter((r) => !seen.has(key(r)) && !!seen.add(key(r)));
};
const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120;
const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const orNull = (v: unknown, ok: (x: unknown) => boolean) => v === null || v === undefined || ok(v);
const isTime = (v: unknown) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const bar = (v: unknown) => int(v, BAR.min, BAR.max);
/** 아이템 한 개의 내용 묶음이 이보다 크면 손으로 고친 것이에요(효과 열두 줄 × 조각 여섯이어도 한참 작아요) */
const DATA_MAX = 64 * 1024;
const LEFT_MAX = 99 * 3600;
/** 도감의 줄(W10-①-가) — 얻은 곳의 이름 · 일차 */
const DEX_KINDS = ["item", "enemy", "tracker", "info", "train", "edu"] as const;
const spotOk = (r: Raw) => lineText(r.place ?? "", 60) !== null && int(r.day ?? 0, 0, 99_999);
/** 도감 한 줄의 묶음을 다시 읽은 모양 — 정보 = 제목과 글 · 배울 곳 = 이름 · 쓰는 횟수 · MPC · 오르는 것 · 값 · 지난번 결과. 모르는 칸은 떨어져 나가요 · 틀리면 null */
function dexData(r: Raw): Raw | null {
  const d = r.data as Raw;
  if (r.kind === "info") {
    const [t, b] = [lineText(d.t, 60), bodyText(d.b ?? "", 4000)];
    return t && b !== null ? { t, b } : null;
  }
  if (r.kind !== "train" && r.kind !== "edu") return {};
  const out: Raw = { n: lineText(d.n, 60) };
  if (!out.n) return null;
  for (const k of ["by", "u", "c", "r"]) if (d[k] !== undefined) { out[k] = lineText(d[k], 400); if (out[k] === null) return null; }
  if (d.a !== undefined) { if (!int(d.a, 1, 1000)) return null; out.a = d.a; }
  return out;
}

export const STATE_ROW_OK: Record<StateTable, (r: Raw) => boolean> = {
  w_list_items: (r) =>
    okId(r.id) && okId(r.world_id) && (LIST_KINDS as readonly unknown[]).includes(r.kind) && !!lineText(r.name, 60) && !!r.data && typeof r.data === "object" && !Array.isArray(r.data) && JSON.stringify(r.data).length <= DATA_MAX,
  // 행동 횟수(W5-③-가 · 0034) — 쓴 수는 종류 → 0 이상의 정수(없으면 하나도 안 씀) · 채운 기준은 짧은 글
  w_char_state: (r) =>
    okId(r.character_id) && okId(r.world_id) && bar(r.hp) && bar(r.pol) && bar(r.men) && int(r.money, 0, BAG.moneyMax) &&
    (r.acts === undefined || actsOk(r.acts)) && (r.acts_at === undefined || r.acts_at === null || (typeof r.acts_at === "string" && r.acts_at.length >= 1 && r.acts_at.length <= 40)) &&
    (r.gauges === undefined || gaugesOk(r.gauges)) && (r.gauge_say === undefined || (typeof r.gauge_say === "string" && [...r.gauge_say].length <= 1000 && bodyText(r.gauge_say, 1000) !== null)) &&
    (r.ail_say === undefined || (typeof r.ail_say === "string" && [...r.ail_say].length <= 1000 && bodyText(r.ail_say, 1000) !== null)) &&
    // 변이 · 광기 증상 · 이미 닿은 수치 · 마지막으로 본 막대(W8-②-나 · 0047의 검사와 같은 끝 — 옛 백업에는 칸이 없어요)
    orNull(r.mut, (x) => mutOf(x) !== null) && (r.mads === undefined || (Array.isArray(r.mads) && r.mads.length <= MAD.each && madsIn(r.mads).length === r.mads.length)) &&
    (r.met === undefined || (Array.isArray(r.met) && r.met.length <= REACH.max && metIn(r.met).length === r.met.length)) && orNull(r.bars_at, (x) => !!x && typeof x === "object" && BARS.every((k) => bar((x as Raw)[k]))),
  w_inventory: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && okId(r.item_id) && int(r.n, 1, 999) && orNull(r.grade, (x) => int(x, 0, 9)) && orNull(r.left_n, (x) => int(x, 1, LEFT_MAX)) &&
    orNull(r.slot, (x) => typeof x === "string" && /^[a-z][a-z0-9]{0,15}$/.test(x)) && int(r.slot_at ?? 0, 0, 9) && orNull(r.until_at, isTime) && (r.slot ? r.n === 1 : !r.until_at),
  w_effects: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && isEffect(r.k) && Math.abs(Number(r.amt)) <= EFFECT.num * 100 && ["n", "p"].includes(r.unit as string) &&
    ["turn", "time", "next", "bat", "move", "story", "perm", "worn"].includes(r.ends as string) && (r.ends === "turn") === int(r.left_n, 1, EFFECT.dur.max) && (r.ends === "time") === isTime(r.until_at) &&
    // "다음 N번"의 남은 번 · 일차로 끝나는 줄의 일차 수(W7-⑥ · 0043의 검사와 같은 끝 — 옛 백업에는 칸이 없어요)
    orNull(r.uses_n, (x) => int(x, EFFECT.uses.min, EFFECT.uses.max) && r.ends === "next") && orNull(r.day_n, (x) => int(x, 0, 1_000_000) && r.ends === "story") &&
    (r.ends !== "worn" || okId(r.ref_id)) && lineText(r.from_name ?? "", 60) !== null,
  w_claims: (r) => okId(r.id) && okId(r.world_id) && okId(r.character_id) && okId(r.item_id) && int(r.n, 1, 999) && orNull(r.grade, (x) => int(x, 0, 9)) && typeof r.src === "string" && /^[a-z]{1,12}$/.test(r.src) && ["boolean", "undefined"].includes(typeof r.pet),
  // 호감도 · 상점 재고(W6-① · 0035의 검사와 같은 끝)
  w_favor: (r) => okId(r.world_id) && okId(r.character_id) && okId(r.mpc_id) && int(r.n, FAVOR.min, FAVOR.max),
  w_shop_stock: (r) => okId(r.world_id) && okId(r.mpc_id) && okId(r.item_id) && typeof (r.day_key ?? "") === "string" && String(r.day_key ?? "").length <= 40 && int(r.sold, 0, 1_000_000),
  // 퀘스트(W6-② · 0036의 검사와 같은 끝)
  w_quests: (r) =>
    okId(r.world_id) && okId(r.character_id) && okId(r.quest_id) && ["none", "got", "done", "quit"].includes(r.st as string) && ["give", "invite"].includes((r.via ?? "give") as string) &&
    Array.isArray(r.prog ?? []) && ((r.prog ?? []) as unknown[]).length <= 12 && ((r.prog ?? []) as unknown[]).every((x) => typeof x === "string" && /^[a-z]{1,8}:[A-Za-z0-9_-]{1,64}$/.test(x)) &&
    int(r.n ?? 0, 0, 1_000_000) && typeof (r.day_key ?? "") === "string" && String(r.day_key ?? "").length <= 40 && orNull(r.got_at, isTime) && /^[A-Za-z0-9_-]{0,64}$/.test(String(r.team ?? "")) &&
    orNull(r.inv, (x) => !!x && typeof x === "object" && !Array.isArray(x) && okId((x as Raw).from) && JSON.stringify(x).length <= 300),
  // 배운 레시피 · 만드는 중 · 심은 칸(W7-① · 0038의 검사와 같은 끝)
  w_recipes: (r) => okId(r.world_id) && okId(r.character_id) && okId(r.recipe_id) && orNull(r.at, isTime),
  w_crafting: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && orNull(r.recipe_id, okId) && okId(r.item_id) && !!lineText(r.recipe_name, 60) && orNull(r.grade, (x) => int(x, 0, 9)) && lineText(r.grade_name ?? "", 20) !== null &&
    int(r.n, 1, 999) && isTime(r.at) && isTime(r.ends_at) && ["boolean", "undefined"].includes(typeof r.noted),
  w_farm_slots: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && orNull(r.place_id, okId) && ["crop", "ani"].includes(r.kind as string) && int(r.slot, 0, 99) && okId(r.farm_id) && isTime(r.from_at) && isTime(r.ends_at) &&
    Number(r.fast ?? 0) >= 0 && Number(r.fast ?? 0) <= 99 && int(r.care ?? 0, 0, 999) && orNull(r.care_at, isTime) && int(r.got ?? 0, 0, 1_000_000) && ["boolean", "undefined"].includes(typeof r.noted),
  // 시설 레벨 · 공동 창고 · 기록(W7-② · 0039의 검사와 같은 끝)
  w_facility_levels: (r) => okId(r.world_id) && okId(r.facility_id) && okId(r.place_id) && int(r.lv, BASE.lv.min, BASE.lv.max) && orNull(r.updated_at, isTime),
  w_storage: (r) => okId(r.id) && okId(r.world_id) && okId(r.item_id) && int(r.n, 1, 999) && orNull(r.grade, (x) => int(x, 0, 9)) && orNull(r.left_n, (x) => int(x, 1, LEFT_MAX)) && int(r.ord ?? 0, 0, 2_000_000_000),
  w_storage_log: (r) =>
    okId(r.id) && okId(r.world_id) && isTime(r.at) && int(r.day, 1, 1_000_000) && lineText(r.char_name, 60) !== null && ["put", "take", "drop", "pay"].includes(r.kind as string) && lineText(r.fac_name ?? "", 60) !== null &&
    Array.isArray(r.items) && r.items.length <= 12 && r.items.every((x: Raw) => !!x && typeof x === "object" && lineText(x.n, 60) !== null && int(x.c, 1, 100_000) && Object.keys(x).length === 2),
  // 편지 · 훈련 기록(W7-③ · 0040의 검사와 같은 끝)
  w_letters: (r) =>
    okId(r.id) && okId(r.world_id) && ["char", "mpc", "quest", "sys"].includes(r.from_kind as string) && orNull(r.from_char, okId) && lineText(r.from_name, 60) !== null && okId(r.to_char) && !!lineText(r.title, 60) && !!bodyText(r.body, 2000) &&
    orNull(r.item_id, okId) && orNull(r.n, (x) => int(x, 1, 999)) && orNull(r.grade, (x) => int(x, 0, 9)) && orNull(r.left_n, (x) => int(x, 1, LEFT_MAX)) && isTime(r.sent_at) && int(r.day ?? 1, 1, 1_000_000) &&
    orNull(r.arrive_at, isTime) && orNull(r.wait_room, okId) && orNull(r.read_at, isTime) && ["boolean", "undefined"].includes(typeof r.taken) && ["boolean", "undefined"].includes(typeof r.noted),
  w_growth_log: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && isTime(r.at) && int(r.day ?? 1, 1, 1_000_000) && ["train", "edu"].includes(r.kind as string) && lineText(r.name, 60) !== null && lineText(r.res, 300) !== null && lineText(r.cost ?? "", 120) !== null,
  // 펫(W7-④ · 0041의 검사와 같은 끝)
  w_pets: (r) =>
    okId(r.id) && okId(r.world_id) && okId(r.character_id) && okId(r.pet_id) && lineText(r.name ?? "", PET.name) !== null && int(r.hp, 0, PET.hp.max) && int(r.grow ?? 0, 0, 9999) && orNull(r.buff_to, okId) &&
    isTime(r.got_at) && isTime(r.hung_at) && int(r.hung_day ?? 0, 0, 1_000_000) && ["boolean", "undefined"].includes(typeof r.low) && orNull(r.alert_at, isTime) && orNull(r.alert_day, (x) => int(x, 0, 2_000_000)),
  // 유대 · 뽑기 천장(W7-⑤ · 0042의 검사와 같은 끝)
  w_bonds: (r) => okId(r.world_id) && okId(r.a) && okId(r.b) && (r.a as string) < (r.b as string) && int(r.n, 0, BOND.max.max),
  // 페어(W8-③-가 · 0048의 검사와 같은 끝) — 맺은 것만
  w_pairs: (r) => okId(r.world_id) && okId(r.a) && okId(r.b) && (r.a as string) < (r.b as string) && (r.from_char === r.a || r.from_char === r.b) && isTime(r.at) && isTime(r.created_at),
  w_gacha_pity: (r) => okId(r.world_id) && okId(r.character_id) && okId(r.table_id) && int(r.n ?? 0, 0, 999),
  // 걸린 상태이상(W8-①-나 · 0045의 검사와 같은 끝)
  w_char_ails: (r) =>
    okId(r.world_id) && okId(r.character_id) && okId(r.ail_id) && int(r.n ?? 1, 1, AIL.stackN.max) && orNull(r.left_n, (x) => int(x, 1, AIL.left)) && orNull(r.until_at, isTime) && !(r.left_n && r.until_at) && isTime(r.tick_at) && isTime(r.auto_at) && int(r.ord ?? 1, 0, 1_000_000),
  // 도감 · 받은 핸드아웃(W10-①-가 · 0057의 검사와 같은 끝)
  w_dex: (r) =>
    okId(r.world_id) && okId(r.character_id) && (DEX_KINDS as readonly unknown[]).includes(r.kind) && typeof r.ref_id === "string" && r.ref_id.length >= 1 && r.ref_id.length <= 260 && int(r.n ?? 0, 0, 1_000_000) && spotOk(r) && isTime(r.at) &&
    !!r.data && typeof r.data === "object" && !Array.isArray(r.data) && dexData(r) !== null,
  w_handouts: (r) => okId(r.world_id) && okId(r.character_id) && okId(r.handout_id) && ["boolean", "undefined"].includes(typeof r.open) && spotOk(r) && isTime(r.at),
};

/** 들여놓을 것: 들이는 세계의 것만 · 주인이 이어진 승인된 캐릭터의 것만(나간 캐릭터는 이름만 남아요) · 같은 세계의 아이템만 · 한 장비칸에 하나만 */
export function planState(rows: StateRows, worlds: ReadonlySet<string>, chars: readonly Raw[]): StateRows {
  const char = new Map(chars.filter((c) => c.state === "ok" && c.owner_id).map((c) => [c.id as string, c.world_id as string]));
  // 스킬의 주인은 승인을 기다리는 캐릭터여도 돼요(GM이 승인 전에 붙여 둔 것 — W7-⑤)
  const owner = new Map(chars.filter((c) => c.owner_id).map((c) => [c.id as string, c.world_id as string]));
  const mine = (r: Raw) => char.get(r.character_id as string) === r.world_id;
  // 편지를 보낸 사람은 이름만 남은 캐릭터여도 돼요
  const anyone = new Map(chars.filter((c) => c.state === "ok").map((c) => [c.id as string, c.world_id as string]));
  const names = new Set<string>();
  const list = rows.w_list_items.flatMap((r): Raw[] => {
    if (!worlds.has(r.world_id as string) || (r.owner_char && owner.get(r.owner_char as string) !== r.world_id)) return [];
    const name_key = worldNameKey(r.name as string);
    const k = `${r.world_id}\u0000${r.kind}\u0000${r.owner_char ?? ""}\u0000${name_key}`;
    if (names.has(k)) return [];
    names.add(k);
    return [{ ...r, name_key }];
  });
  const item = new Map(list.map((r) => [r.id as string, r.world_id as string]));
  const kindOf = new Map(list.map((r) => [r.id as string, `${r.world_id}\u0000${r.kind}`]));
  const slots = new Set<string>();
  const bag = rows.w_inventory.filter((r) => {
    if (!mine(r) || item.get(r.item_id as string) !== r.world_id) return false;
    if (!r.slot) return true;
    const k = `${r.character_id}\u0000${r.slot}\u0000${r.slot_at ?? 0}`;
    return slots.has(k) ? false : !!slots.add(k);
  });
  const worn = new Map(bag.filter((r) => r.slot).map((r) => [r.id as string, r.character_id as string]));
  return {
    w_list_items: list, w_char_state: rows.w_char_state.filter(mine).map((r) => ({
      ...r,
      // 같은 세계의 광기 표 · 수치 도달 문구만(W8-②-나)
      ...(Array.isArray(r.mads) ? { mads: r.mads.filter((x: Raw) => kindOf.get(x.mad as string) === `${r.world_id}\u0000madness`) } : {}), ...(Array.isArray(r.met) ? { met: r.met.filter((x: unknown) => kindOf.get(x as string) === `${r.world_id}\u0000threshold`) } : {}),
    })), w_inventory: bag,
    // 장착한 동안의 효과는 그 장비가 같이 들어올 때만
    w_effects: rows.w_effects.filter((r) => mine(r) && (r.ends !== "worn" || worn.get(r.ref_id as string) === r.character_id)),
    // 받을 것은 주인이 이어진 캐릭터의 것 · 같은 세계의 아이템만(가방과 같은 규칙)
    w_claims: rows.w_claims.filter((r) => mine(r) && item.get(r.item_id as string) === r.world_id && (r.pet === true) === (kindOf.get(r.item_id as string) === `${r.world_id}\u0000pet`)),
    // 호감도는 주인이 이어진 캐릭터 · 같은 세계의 MPC만 · 캐릭터 × MPC마다 하나 / 재고는 같은 세계의 MPC × 아이템마다 하나(W6-①)
    w_favor: uniqBy(rows.w_favor.filter((r) => mine(r) && kindOf.get(r.mpc_id as string) === `${r.world_id}\u0000mpc`), (r) => `${r.character_id}\u0000${r.mpc_id}`),
    w_shop_stock: uniqBy(
      rows.w_shop_stock.filter((r) => worlds.has(r.world_id as string) && kindOf.get(r.mpc_id as string) === `${r.world_id}\u0000mpc` && item.get(r.item_id as string) === r.world_id),
      (r) => `${r.mpc_id}\u0000${r.item_id}`,
    ),
    // 퀘스트(W6-②)는 주인이 이어진 캐릭터 · 같은 세계의 퀘스트만 · 캐릭터 × 퀘스트마다 하나. 보낸 사람이 같은 세계에 없는 초대는 비워요
    w_quests: uniqBy(rows.w_quests.filter((r) => mine(r) && kindOf.get(r.quest_id as string) === `${r.world_id}\u0000quest`), (r) => `${r.character_id}\u0000${r.quest_id}`).map((r) =>
      r.inv && char.get((r.inv as Raw).from as string) !== r.world_id ? { ...r, inv: null } : r,
    ),
    // 제작 · 키우기(W7-①)는 주인이 이어진 캐릭터 · 같은 세계의 레시피 / 아이템 / 키울 것만. 레시피가 없어진 만드는 중은 그 칸만 비워요 · 칸 하나에 하나
    w_recipes: uniqBy(rows.w_recipes.filter((r) => mine(r) && kindOf.get(r.recipe_id as string) === `${r.world_id}\u0000recipe`), (r) => `${r.character_id}\u0000${r.recipe_id}`),
    w_crafting: uniqBy(rows.w_crafting.filter((r) => mine(r) && kindOf.get(r.item_id as string) === `${r.world_id}\u0000item`), (r) => r.id as string).map((r) => (r.recipe_id && kindOf.get(r.recipe_id as string) !== `${r.world_id}\u0000recipe` ? { ...r, recipe_id: null } : r)),
    w_farm_slots: uniqBy(uniqBy(rows.w_farm_slots.filter((r) => mine(r) && kindOf.get(r.farm_id as string) === `${r.world_id}\u0000farm`), (r) => r.id as string), (r) => `${r.character_id}\u0000${r.place_id ?? ""}\u0000${r.kind}\u0000${r.slot}`),
    // 거점 · 공동 창고(W7-②)는 들이는 세계의 것만 · 같은 세계의 시설 / 아이템만 · 시설 × 장소마다 하나(장소가 같은 세계인지는 backup.ts가 봐요)
    w_facility_levels: uniqBy(rows.w_facility_levels.filter((r) => worlds.has(r.world_id as string) && kindOf.get(r.facility_id as string) === `${r.world_id}\u0000facility`), (r) => `${r.facility_id}\u0000${r.place_id}`),
    w_storage: uniqBy(rows.w_storage.filter((r) => worlds.has(r.world_id as string) && kindOf.get(r.item_id as string) === `${r.world_id}\u0000item`), (r) => r.id as string),
    w_storage_log: uniqBy(rows.w_storage_log.filter((r) => worlds.has(r.world_id as string)), (r) => r.id as string),
    // 편지(W7-③)는 받는 캐릭터의 주인이 이어진 것만 · 보낸 캐릭터 · 물건이 같은 세계의 것이 아니면 그 칸만 비워요(기다리던 방은 backup.ts가 봐요) · 훈련 기록은 주인이 이어진 캐릭터의 것
    w_letters: uniqBy(rows.w_letters.filter((r) => char.get(r.to_char as string) === r.world_id), (r) => r.id as string).map((r) => ({
      ...r, ...(r.from_char && anyone.get(r.from_char as string) !== r.world_id ? { from_char: null } : {}), ...(r.item_id && kindOf.get(r.item_id as string) !== `${r.world_id}\u0000item` ? { item_id: null } : {}),
    })),
    w_growth_log: uniqBy(rows.w_growth_log.filter(mine), (r) => r.id as string),
    // 펫(W7-④)은 주인이 이어진 캐릭터 · 같은 세계의 펫 종류만 · 한 캐릭터에 하나. 버프 줄 사람이 같은 세계에 없으면 주인에게로
    w_pets: uniqBy(uniqBy(rows.w_pets.filter((r) => mine(r) && kindOf.get(r.pet_id as string) === `${r.world_id}\u0000pet`), (r) => r.id as string), (r) => r.character_id as string).map((r) =>
      r.buff_to && char.get(r.buff_to as string) !== r.world_id ? { ...r, buff_to: null } : r,
    ),
    // 유대(W7-⑤)는 두 사람 다 주인이 이어진 같은 세계의 캐릭터 · 쌍마다 하나 / 뽑기 천장은 그 캐릭터 · 같은 세계의 뽑기 표만
    w_bonds: uniqBy(rows.w_bonds.filter((r) => char.get(r.a as string) === r.world_id && char.get(r.b as string) === r.world_id), (r) => `${r.a}\u0000${r.b}`),
    w_pairs: uniqBy(rows.w_pairs.filter((r) => char.get(r.a as string) === r.world_id && char.get(r.b as string) === r.world_id), (r) => `${r.a}\u0000${r.b}`),
    w_gacha_pity: uniqBy(rows.w_gacha_pity.filter((r) => mine(r) && kindOf.get(r.table_id as string) === `${r.world_id}\u0000gacha`), (r) => `${r.character_id}\u0000${r.table_id}`),
    // 걸린 상태이상(W8-①-나)은 주인이 이어진 캐릭터 · 같은 세계의 상태이상만
    w_char_ails: uniqBy(rows.w_char_ails.filter((r) => mine(r) && kindOf.get(r.ail_id as string) === `${r.world_id}\u0000ailment`), (r) => `${r.character_id}\u0000${r.ail_id}`),
    // 도감(W10-①-가)은 주인이 이어진 캐릭터의 것 · 아이템 / 적 / 추적자는 같은 세계의 그 목록만(정보 · 배울 곳은 글로 남는 것이라 그대로) · 핸드아웃은 같은 세계의 핸드아웃만
    w_dex: uniqBy(rows.w_dex.filter((r) => mine(r) && (!["item", "enemy", "tracker"].includes(r.kind as string) || kindOf.get(r.ref_id as string) === `${r.world_id}\u0000${r.kind}`)), (r) => `${r.character_id}\u0000${r.kind}\u0000${r.ref_id}`).map((r) => ({ ...r, data: dexData(r) })),
    w_handouts: uniqBy(rows.w_handouts.filter((r) => mine(r) && kindOf.get(r.handout_id as string) === `${r.world_id}\u0000handout`), (r) => `${r.character_id}\u0000${r.handout_id}`),
  };
}
