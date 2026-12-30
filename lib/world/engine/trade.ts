/**
 * 주기 · 교환 · 받을 것(W3-② · 기획서 E장 인벤토리 · D6b 10장 · 12장 · 18장 ③ · D11 8-7) — 한 벌(Sheet)만 읽고 바꿔요.
 *
 * - 사람이 고르는 일(주기 · 교환)은 받는 쪽 가방에 **다 들어가야** 해요(giveItem의 strict). 하나라도 안 되면 아무것도 안 바뀌어요.
 * - 엔진이 주는 것(블록 · 보상 · 연습실)은 들어가는 만큼 넣고 나머지를 〈받을 것〉에 맡겨요(grant). 사람이 고르는 일은 〈받을 것〉으로 안 가요.
 * - "남에게 넘겨도 되나"는 passable 하나가 답해요(주기 · 교환 — 뒤에 공동 창고 · 편지 · 대련도 같은 함수를 불러요).
 */
import { freeOf, giveItem, maxSlots, take, usedSlots } from "./bag";
import { alivePet, givePet } from "./lively";
import { moveFree } from "./quest";
import type { BagRow, BagWhy, ClaimRow, ItemDef, Kit, Sheet } from "./types";

type No = { ok: false; why: BagWhy };
const no = (why: BagWhy): No => ({ ok: false, why });

/** 남에게 넘겨도 되는 물건인가(아이템의 "주고받기" 칸) — 퀘스트 진행 중 물건의 잠금은 개수라서 pick이 따로 봐요(quest.ts의 moveFree) */
export const passable = (it: ItemDef): boolean => it.give;

/** 옮겨지는 물건 한 덩어리 — 반쯤 쓴 장비는 남은 횟수(left)를 들고 가요 */
export type Parcel = { item: string; grade: number | null; n: number; left: number | null };

/** 가방 줄에서 n개를 떼어 내요 — 장착 중 · 없는 줄 · 잠긴 개수는 안 돼요 */
export function pick(s: Sheet, row: string, n: number, kit: Kit): No | { ok: true; s: Sheet; p: Parcel; it: ItemDef } {
  const b = s.bag.find((x) => x.id === row && x.slot === null);
  const it = b && kit.item(b.item);
  if (!b || !it || b.n < n) return no("item_gone");
  if (!passable(it)) return no("item_nogive");
  if (freeOf(s, row) < n) return no("item_held");
  if (moveFree(s, row, kit) < n) return no("item_quest"); // 진행 중인 퀘스트에 건네야 하는 물건(W6-② · Y96)
  return { ok: true, s: take(s, row, n), p: { item: it.id, grade: b.grade, n, left: b.left }, it };
}

/**
 * 덩어리 넣기 — 새것은 같은 물건의 덜 찬 줄에 겹치고, 반쯤 쓴 장비는 따로 한 칸(기획서 4장 "반쯤 쓴 아이템은 새것과 안 겹치고 따로 한 칸").
 * 다 안 들어가면 null(strict)
 */
export function put(s: Sheet, p: Parcel, it: ItemDef, kit: Kit): Sheet | null {
  if (p.left === null) {
    const got = giveItem(s, it, p.n, kit, "strict", p.grade);
    return got.rest > 0 ? null : got.s;
  }
  if (usedSlots(s) + 1 > maxSlots(kit.rules.bag)) return null;
  const ord = s.bag.reduce((a, b) => Math.max(a, b.ord), 0) + 1;
  const row: BagRow = { id: kit.id(), item: it.id, grade: p.grade, n: p.n, left: p.left, until: null, slot: null, at: 0, ord };
  return { ...s, bag: [...s.bag, row] };
}

/** 주기 — from의 줄에서 n개를 to에게. 받는 쪽 가방에 다 들어가야 해요 */
export function giveTo(from: Sheet, to: Sheet, row: string, n: number, kit: Kit): No | { ok: true; from: Sheet; to: Sheet; it: ItemDef } {
  if (from.id === to.id) return no("item_gone");
  const got = pick(from, row, n, kit);
  if (!got.ok) return got;
  const next = put(to, got.p, got.it, kit);
  return next ? { ok: true, from: got.s, to: next, it: got.it } : no("to_full");
}

/**
 * 교환 — a가 건 것(row · n — 이 교환이 잠근 개수는 이미 뺀 held로)과 b가 돌려주는 것(없을 수도)을 **한 번에** 바꿔요.
 * 양쪽 다 먼저 빼고 나서 넣어요(빠지는 칸을 셈에 넣으려고). 어느 한쪽이라도 안 들어가면 아무것도 안 바뀌어요.
 * 까닭은 누구 탓인지 알 수 있게: 건 물건이 없어짐 = item_gone · 받는 쪽(b)에 자리 없음 = to_full · 거는 쪽(a)에 자리 없음 = no_room
 */
export function swap(a: Sheet, row: string, n: number, b: Sheet, back: { row: string; n: number } | null, kit: Kit): No | { ok: true; a: Sheet; b: Sheet; give: ItemDef; got: ItemDef | null } {
  if (a.id === b.id) return no("item_gone");
  const out = pick(a, row, n, kit);
  if (!out.ok) return out;
  const ret = back ? pick(b, back.row, back.n, kit) : null;
  if (ret && !ret.ok) return ret;
  const b2 = put(ret ? ret.s : b, out.p, out.it, kit);
  if (!b2) return no("to_full");
  const a2 = ret ? put(out.s, ret.p, ret.it, kit) : out.s;
  if (!a2) return no("no_room");
  return { ok: true, a: a2, b: b2, give: out.it, got: ret ? ret.it : null };
}

/** 엔진이 주는 것 — 들어가는 만큼 가방에, 나머지는 〈받을 것〉에(가방이 가득 차도 흐름이 안 멈춰요). kept = 맡아 둔 개수 */
export function grant(s: Sheet, it: ItemDef, n: number, kit: Kit, src: string, grade: number | null = null): { s: Sheet; kept: number } {
  const got = giveItem(s, it, n, kit, "engine", grade);
  if (got.rest <= 0) return { s: got.s, kept: 0 };
  const ord = s.claims.reduce((a, c) => Math.max(a, c.ord), 0) + 1;
  const claim: ClaimRow = { id: kit.id(), item: it.id, grade, n: got.rest, src, ord };
  return { s: { ...got.s, claims: [...got.s.claims, claim] }, kept: got.rest };
}

/** [받기] — 다 들어가야 받아요(반만 받기 없음). 받은 줄은 〈받을 것〉에서 빠져요 */
export function takeClaim(s: Sheet, id: string, kit: Kit): No | { ok: true; s: Sheet; it: ItemDef | null; n: number } {
  const c = s.claims.find((x) => x.id === id);
  if (c?.pet) {
    // 맡아 둔 펫(W7-④) — 지금 함께하는 펫이 없어야 받아요
    const def = kit.live?.petOn ? kit.live.pet(c.item) : undefined;
    if (!def) return no("item_gone");
    if (alivePet(s, kit)) return no("pet_have");
    return { ok: true, s: givePet({ ...s, claims: s.claims.filter((x) => x.id !== id) }, kit, def, "pet").s, it: null, n: 1 };
  }
  const it = c && kit.item(c.item);
  if (!c || !it) return no("item_gone");
  const got = giveItem({ ...s, claims: s.claims.filter((x) => x.id !== id) }, it, c.n, kit, "strict", c.grade);
  return got.rest > 0 ? no("no_room") : { ok: true, s: got.s, it, n: c.n };
}

/** [버리기] — 받을 것에서 지워요(되돌릴 수 없어요). 여럿이면 하나라도 없을 때 아무것도 안 지워요 */
export function dropClaims(s: Sheet, ids: readonly string[]): No | { ok: true; s: Sheet } {
  return ids.every((id) => s.claims.some((x) => x.id === id)) ? { ok: true, s: { ...s, claims: s.claims.filter((x) => !ids.includes(x.id)) } } : no("item_gone");
}
