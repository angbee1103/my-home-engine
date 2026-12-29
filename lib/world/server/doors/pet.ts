import "server-only";
import type { Fail } from "@/lib/data/types";
import { defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { alivePet, buffsOf, isLow, petName, raisePet } from "../../engine/lively";
import { fxLine } from "../../engine/happenText";
import { payable, takeOpen } from "../../engine/quest";
import { emit } from "../../engine/run";
import type { Effect, Kit, Sheet } from "../../engine/types";
import { amountOf } from "../../engine/apply";
import { PET } from "../../limits";
import { feedOf, growMax, stageAt, type PetDef } from "../../pets";
import { lineText } from "../../text-clean";
import { LV } from "../../textPet";
import type { MakeDone, PetView } from "../../types";
import { done, isFail, stop, type Raw } from "../common";
import type { Loaded2 } from "../board";
import { seat, sysDoor, type In } from "./sysDoor";
import { shotFace } from "../../fit";

/**
 * 펫창(W7-④ · 기획서 10장 · 시안 World-Sys `sxPetV` · `sxFeed` · D11 8-5 · D11-W7-4 3장) — 읽기 w_pet · 먹이 w_pet_feed · 이름 w_pet_name · 버프 줄 사람 w_pet_buff · 놓아주기 w_pet_free.
 *
 * - 보는 사람 = 그 캐릭터의 주인 · GM 쪽. 그 밖에는 없는 캐릭터와 같은 답(P5-pet). 바꾸는 것은 그 방에 든 살아 있는 내 캐릭터로만(Y134).
 * - 화면은 무엇을 줄지 · 누구에게 줄지만 보내요. 체력 · 성장은 서버가 셈해요(Y136).
 * - 먹이는 퀘스트가 잠근 만큼 · 교환에 건 것 · 장착 중인 것은 안 세요(Y135). 턴으로 안 세요(D11-W7-4 9장 5번).
 */

/** 버프를 글로 — "힘 +2 · 판정 +1"(받는 사람 s의 값으로) */
function buffText(def: PetDef, grow: number, s: Sheet, kit: Kit): string {
  const even: Kit = { ...kit, live: undefined, roll: (n, m) => Math.round((n * (m + 1)) / 2) };
  const one = (e: Effect) => fxLine({ k: e.k, pick: e.pick, amt: e.parts.length ? amountOf(e, s, s, even) : 0, unit: e.unit, ends: "perm", left: null, until: null }, kit);
  return buffsOf(def, grow, kit).map(one).join(" · ");
}

export const w_pet = defineDoor<{ char: unknown; room: unknown }, PetView>({
  name: "w_pet",
  mode: "read",
  open: "signed_in",
  // 펫 표는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터의 주인 · GM 쪽인지 먼저 봐요(P5-pet)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const x = await seat(ctx, char, room, "pet");
    if (isFail(x)) return x;
    const { s, w } = x;
    const kit = w.kit;
    const head = { char: { id: x.id, name: x.name }, can: x.can };
    const row = s.pet ?? null;
    const def = row ? kit.live!.pet(row.pet) : undefined;
    if (!row || !def) return done({ ...head, pet: null, gone: null });
    if (row.hp <= 0) return done({ ...head, pet: null, gone: petName(row, def) });
    const at = stageAt(def, row.grow);
    const next = def.stages[at + 1];
    const from = at >= 0 ? def.stages[at]!.a : 0;
    // 먹이 — 이 펫이 먹는 것 가운데 가진 것(분류 전체 줄까지) · 목록에 적힌 것의 이름은 아이템 줄만(분류는 그 분류의 이름)
    const mine = [...new Set(s.bag.filter((b) => b.slot === null).map((b) => b.item))].flatMap((id) => {
      const it = kit.item(id);
      const f = it && feedOf(def, it);
      return f ? [{ item: id, n: it.n, have: payable(s, id, kit), grow: f.grow, hp: f.hp }] : [];
    });
    const ids = def.feeds.filter((f) => !f.item.startsWith("cat:")).map((f) => f.item);
    const names = ids.length ? new Map(((await ctx.tx`select id, name from app.w_list_items where world_id = ${w.world} and kind = 'item' and id = any(${ids})`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string])) : new Map<string, string>();
    const eats = def.feeds.flatMap((f) => {
      const n = f.item.startsWith("cat:") ? w.lists.cats.find((c) => `cat:${c.id}` === f.item)?.n : names.get(f.item);
      return n ? [{ n, grow: f.grow, hp: f.hp }] : [];
    });
    const here = x.room?.chars.filter((c) => c.owner !== null && c.body !== "dead") ?? [];
    const to = row.buff && kit.live!.mates.get(x.id) ? row.buff : null;
    const toName = row.buff ? (((await ctx.tx`select name from app.w_characters where id = ${row.buff}`) as unknown as Raw[])[0]?.name as string | undefined) : undefined;
    return done({
      ...head, gone: null,
      pet: {
        n: petName(row, def), name: row.name, kind: def.n, ...shotFace(def, at >= 0 ? def.stages[at] : undefined), stage: at >= 0 ? def.stages[at]!.n : "", help: at >= 0 ? def.stages[at]!.h : "", hp: row.hp, max: def.hp, low: isLow(row.hp, def.hp),
        grow: row.grow, pct: next ? Math.max(0, Math.min(100, Math.round((100 * (row.grow - from)) / Math.max(1, next.a - from)))) : 100, left: next ? next.a - row.grow : 0, stages: def.stages.length > 0,
        role: def.role, buff: buffText(def, row.grow, s, kit), withN: def.withN, hunger: def.hunger, eats, mine, full: row.hp >= def.hp && row.grow >= growMax(def),
        to: { id: row.buff ?? x.id, n: row.buff ? (toName ?? "") : x.name, away: row.buff !== null && to === null }, mates: here.map((c) => ({ id: c.id, n: c.name, own: c.id === x.id })),
      },
    });
  },
});

const io = { mode: "write" as const, open: "signed_in" as const };
const tell = (x: Loaded2, text: string, to: string[]) => emit(x.b, x.l.w.kit, { room: x.b.room, kind: "sys", scope: "chars", to, by: null, name: "", text });
/** 지금 함께하는 펫과 그 종류 — 없으면 거절 */
const petAt = (s: Sheet, kit: Kit): { p: NonNullable<Sheet["pet"]>; def: PetDef } | Fail => {
  const p = alivePet(s, kit);
  const def = p && kit.live!.pet(p.pet);
  return p && def ? { p, def } : stop("pet_none");
};

/** 먹이 주기 — what = 줄 아이템의 번호. 자라면 방에 한 줄 · 먹인 것은 그 사람에게만(R38) */
export const w_pet_feed = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_pet_feed",
  input: (args) => (isIdLike(args[2]) ? { ok: true, value: { room: args[0], char: args[1], what: args[2] as string, key: args[3] } } : { ok: false, fail: invalid("id") }),
  run: (ctx, input) =>
    sysDoor(ctx, "w_pet_feed", "pet", input, [], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const got = petAt(s, kit);
      if (isFail(got)) return got;
      const it = kit.item(input.what);
      const f = it && feedOf(got.def, it);
      if (!it || !f || payable(s, it.id, kit) < 1) return stop("pet_feed");
      const up = raisePet(s, kit, got.def, f.grow, f.hp);
      if (!up.grow && !up.hp) return stop("pet_full");
      x.b.sheets.set(me, takeOpen(up.s, it.id, 1));
      const n = petName(got.p, got.def);
      const say = LV.fedUp(up.grow, up.hp);
      tell(x, LV.line.fed(s.name, n, it.n, say), [me]);
      if (up.up) emit(x.b, kit, { room: x.b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: LV.line.up(n, up.up) });
      return { res: { win: true, text: LV.fed(n, say) } };
    }),
});

/** 이름 짓기 — 빈 글이면 종류 이름으로. 대화방 줄은 없어요 */
export const w_pet_name = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_pet_name",
  input: (args) => {
    const name = lineText(args[2], PET.name);
    return name === null ? { ok: false, fail: invalid("name") } : { ok: true, value: { room: args[0], char: args[1], what: name, key: args[3] } };
  },
  run: (ctx, input) =>
    sysDoor(ctx, "w_pet_name", "pet", input, [], ({ x, me, s }) => {
      const got = petAt(s, x.l.w.kit);
      if (isFail(got)) return got;
      x.b.sheets.set(me, { ...s, pet: { ...got.p, name: input.what } });
      return { res: { win: true, text: LV.renamed(input.what || got.def.n) } };
    }),
});

/** 버프 줄 사람 — 지금 이 방에 든 살아 있는 캐릭터만(자기 자신 = 주인으로) */
export const w_pet_buff = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_pet_buff",
  input: (args) => (isIdLike(args[2]) ? { ok: true, value: { room: args[0], char: args[1], what: args[2] as string, key: args[3] } } : { ok: false, fail: invalid("id") }),
  run: (ctx, input) =>
    sysDoor(ctx, "w_pet_buff", "pet", input, [], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const got = petAt(s, kit);
      if (isFail(got)) return got;
      const to = x.b.chars.find((c) => c.id === input.what && c.alive && c.owner !== null);
      if (!to) return stop("pet_who");
      x.b.sheets.set(me, { ...s, pet: { ...got.p, buff: to.id === me ? null : to.id } });
      kit.live!.mates.set(me, to.id !== me);
      return { res: { win: true, text: LV.buffed(petName(got.p, got.def), to.name) } };
    }),
});

/** 놓아주기 — 되돌릴 수 없어요(화면이 한 번 물어요). 대화방 줄 0 · 전투 중 막기는 전투가 생기는 W8-① */
export const w_pet_free = defineDoor<In, MakeDone>({
  ...io,
  name: "w_pet_free",
  input: (args) => ({ ok: true, value: { room: args[0], char: args[1], what: null, key: args[2] } }),
  run: (ctx, input) =>
    sysDoor(ctx, "w_pet_free", "pet", input, [], ({ x, me, s }) => {
      const got = petAt(s, x.l.w.kit);
      if (isFail(got)) return got;
      x.b.sheets.set(me, { ...s, pet: null });
      return { res: { win: true, text: LV.freed(petName(got.p, got.def)) } };
    }),
});
