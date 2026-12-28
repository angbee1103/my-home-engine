import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { Fail } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { outerDesign } from "../../design";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { checkChar, checkProfile, charName, charPic, readDraft, type CharValue } from "../../char";
import { worldNameKey } from "../../input";
import type { CharState } from "../../keys";
import { CHAR_LIMITS } from "../../limits";
import { readRules, type CharRules } from "../../rules";
import { bodyText } from "../../text-clean";
import type { CharDesk, CharMade, CharSaved, SkillReq } from "../../types";
import { DRAFT_REF, attachCharPic, dropCharPics, dropDraftPics, fileOf } from "../charPics";
import { dropCharsOf, seatIn } from "../chars";
import { done, isFail, iso, lockWorld, onceDoor, peekWorld, refuse, stop, type Raw, type WorldLine } from "../common";
import { noteApplied, noteAnswered, recountWaiting } from "../note";
import { beginState } from "../sheet";
import { skillNeeds } from "../skills";

/**
 * 캐릭터 만들기 · 고치기 · 승인(W1-③ · 시안 10-7/8 · D6a 5장 · 10-2 · 10-3 · 12장).
 *
 * - 쓰는 문은 모두 세계 줄을 먼저 잠가요 — 자리(최대 인원) · 한 사람당 수 · 같은 이름을 세는 일이 겹치지 않게(R4 · R5).
 * - 인원은 **승인되는 순간**에만 늘어요. 기다리는 사람은 세지 않아요(D6a 4-1).
 * - 승인된 뒤에 이름 · 스탯 · 스킬을 바꾸는 길은 이 파일에 없어요(O13 — GM 도구는 W9-⑤).
 * - 규칙(주스탯 · 총점 …)은 늘 **지금** 세계 설정으로 다시 검사해요(만드는 사이 GM이 바꿨을 수 있어요).
 */
type Id = { id: unknown; key: unknown };
const me = (v: Viewer) => v.id!;

/** 규칙(쓰기 문 — 서버 그대로). 읽기 문은 정해진 칸만 주는 app.w_char_rules로 읽어요 */
async function rulesOf(tx: Tx, worldId: string): Promise<CharRules> {
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${worldId}`) as unknown as Raw[];
  return readRules(p?.rules);
}
export async function shownRules(tx: Tx, worldId: string): Promise<CharRules> {
  const [r] = (await tx`select app.w_char_rules(${worldId}) as rules`) as unknown as Raw[];
  return readRules(r?.rules);
}

type CharLine = { id: string; world_id: string; owner_id: string | null; state: CharState; name: string; pic: unknown; asked: string; row: Raw };
const toChar = (r: Raw): CharLine => ({ id: r.id as string, world_id: r.world_id as string, owner_id: (r.owner_id as string | null) ?? null, state: r.state as CharState, name: r.name as string, pic: r.pic, asked: iso(r.asked_at), row: r });

/** 캐릭터 번호로 세계를 찾아 세계 → 캐릭터 차례로 잠가요. 볼 수 없는 캐릭터(남의 기다림 · 거절 …) = 없는 것처럼 */
export async function lockChar(ctx: DoorCtx, id: unknown): Promise<{ w: WorldLine; c: CharLine } | Fail> {
  if (!isIdLike(id)) return NOT_FOUND;
  const [at] = (await ctx.tx`select world_id from app.w_characters where id = ${id}`) as unknown as Raw[];
  if (!at) return NOT_FOUND;
  const w = await lockWorld(ctx, at.world_id);
  if (isFail(w)) return w;
  const [r] = (await ctx.tx`select * from app.w_characters where id = ${id} and world_id = ${w.id} for update`) as unknown as Raw[];
  if (!r) return NOT_FOUND;
  const c = toChar(r);
  if (c.owner_id !== ctx.viewer.id && !gmSide(w.t.seat) && !(c.state === "ok" && inside(ctx.viewer, w))) return NOT_FOUND;
  return { w, c };
}
const inside = (v: Viewer, w: WorldLine) => w.t.seat === "in" || worldCan(v, "world.watch", w.t).result === "ok";

/** 이 세계에 같은 이름이 있나(나간 캐릭터의 이름은 다시 쓸 수 있어요) */
async function nameTaken(tx: Tx, worldId: string, name: string, except: string | null): Promise<boolean> {
  return (await tx`select 1 from app.w_characters where world_id = ${worldId} and owner_id is not null and name_key = ${worldNameKey(name)} and id is distinct from ${except} limit 1`).length > 0;
}

/* ── 만들기 화면 ─────────────────────────────────────── */

/** 만들기 화면이 처음에 받는 것(규칙 · 만들던 것 · 지금 만들 수 있나). redo = 거절된 내 캐릭터를 고쳐서 다시 신청 */
export const w_char_desk = defineDoor<{ id: unknown; redo: unknown }, CharDesk>({
  name: "w_char_desk",
  mode: "read",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], redo: args[1] ?? null } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const seen = await peekWorld(ctx, input.id);
    if (isFail(seen)) return seen;
    // 그 사람으로 내려가면 남의 "세계 사람" 줄이 안 와요 — 참여 인원은 정해진 함수(숫자뿐)로
    const [cnt] = (await tx`select n from app.w_people_counts(${[seen.id]})`) as unknown as Raw[];
    const w = { ...seen, t: { ...seen.t, n: Number(cnt?.n ?? 0) } };
    let redo: CharDesk["redo"] = null;
    let old: Raw | undefined;
    if (input.redo !== null) {
      if (!isIdLike(input.redo)) return NOT_FOUND;
      [old] = (await tx`select * from app.w_characters where id = ${input.redo} and world_id = ${w.id} and owner_id = ${v.id} and state = 'rejected'`) as unknown as Raw[];
      if (!old) return NOT_FOUND;
      redo = { id: old.id as string, name: old.name as string, why: old.reject_reason as string };
    }
    const a = redo ? worldCan(v, "char.redo", { ...w.t, own: true, state: "rejected" }) : worldCan(v, "world.join", w.t);
    if (a.result === "hidden") return FORBIDDEN;
    const rules = await shownRules(tx, w.id);
    const [d] = (await tx`select data, saved_at from app.w_char_drafts where world_id = ${w.id} and member_id = ${v.id} and redo_of = ${redo?.id ?? ""}`) as unknown as Raw[];
    const from = d?.data ?? (old && { name: old.name, pic: old.pic, profile: old.profile, stats: old.stats, traits: old.traits, skill: old.skill_req });
    const r = w.row;
    return done({
      world: {
        id: w.id, board: w.board_id, name: w.name, design: outerDesign(w.design), approve: r.approve as CharDesk["world"]["approve"],
        notice: r.notice_on === true && r.notice ? (r.notice as string) : null,
        instant: r.approve !== "need" || gmSide(w.t.seat),
      },
      rules,
      draft: from ? readDraft(from, rules) : null,
      saved_at: d ? iso(d.saved_at) : null,
      first: !d && !redo && (w.t.mine ?? 0) === 0,
      redo,
      stop: a.result === "blocked" ? a.reason : null,
    });
  },
});

/** 만드는 자리를 볼 수 있나 — 새로 만들기 = 참여할 수 있는 사람 · 고치기 = 거절된 내 캐릭터 */
async function draftSpot(ctx: DoorCtx, w: WorldLine, redo: unknown): Promise<{ redo: CharLine | null } | Fail> {
  if (redo === null) {
    const a = worldCan(ctx.viewer, "world.join", w.t);
    return a.result === "ok" ? { redo: null } : refuse(a);
  }
  if (!isIdLike(redo)) return NOT_FOUND;
  const [r] = (await ctx.tx`select * from app.w_characters where id = ${redo} and world_id = ${w.id} and owner_id = ${ctx.viewer.id} and state = 'rejected'`) as unknown as Raw[];
  if (!r) return NOT_FOUND;
  const a = worldCan(ctx.viewer, "char.redo", { ...w.t, own: true, state: "rejected" });
  return a.result === "ok" ? { redo: toChar(r) } : refuse(a);
}

/**
 * 저절로 임시 저장 — 세계 × 사람에 하나(고치는 것은 캐릭터마다 하나). 늘 "그 칸들 전체"를 덮어써서, 같은 요청이 두 번 와도 결과가 같아요
 * (그래서 번호표를 안 써요 — 글자를 쓸 때마다 번호표 줄이 쌓이지 않게). 답의 taken = 이 세계에 같은 이름이 있나(미리 알려 주기)
 */
export const w_char_draft_save = defineDoor<{ id: unknown; redo: unknown; raw: unknown }, CharSaved>({
  name: "w_char_draft_save",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], redo: args[1] ?? null, raw: args[2] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return w;
    const spot = await draftSpot(ctx, w, input.redo);
    if (isFail(spot)) return spot;
    const { redo } = spot;
    const draft = readDraft(input.raw, await rulesOf(tx, w.id));
    if (!(await attachCharPic(tx, me(v), w.id, draft.pic, DRAFT_REF, redo?.id ?? null))) return invalid("pic");
    await tx`
      insert into app.w_char_drafts (world_id, member_id, redo_of, data, saved_at) values (${w.id}, ${me(v)}, ${redo?.id ?? ""}, ${tx.json(draft as never)}, ${ctx.now}::timestamptz)
      on conflict (world_id, member_id, redo_of) do update set data = excluded.data, saved_at = excluded.saved_at`;
    await dropDraftPics(ctx, me(v), w.id);
    const name = charName(draft.name);
    return done({ saved_at: iso(ctx.now), taken: !!name && (await nameTaken(tx, w.id, name, redo?.id ?? null)) });
  },
});

/** [처음부터 다시] — 만들던 것을 지워요(참여할 수 없게 된 뒤에도 내 것은 지울 수 있어요) */
export const w_char_draft_drop = defineDoor<{ id: unknown; redo: unknown }, { done: true }>({
  name: "w_char_draft_drop",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], redo: args[1] ?? null } }),
  run: async (ctx, input) => {
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return w;
    if (input.redo !== null && !isIdLike(input.redo)) return NOT_FOUND;
    await ctx.tx`delete from app.w_char_drafts where world_id = ${w.id} and member_id = ${me(ctx.viewer)} and redo_of = ${(input.redo as string | null) ?? ""}`;
    await dropDraftPics(ctx, me(ctx.viewer), w.id);
    return done({ done: true as const });
  },
});

/* ── 신청 ────────────────────────────────────────────── */

/** 값을 줄에 적을 모양으로 */
const cols = (tx: Tx, c: CharValue) => ({
  name: c.name,
  name_key: worldNameKey(c.name),
  pic: c.pic === null ? null : tx.json(c.pic as never),
  profile: tx.json(c.profile),
  stats: tx.json(c.stats),
  traits: tx.json(c.traits),
  skill_req: c.skill === null ? null : tx.json(c.skill),
});

/** 주인이 적은 스킬 글이 그대로인가(DB는 칸의 차례를 바꿔 돌려줘서 칸마다 견줘요) */
const sameSkill = (a: SkillReq | null, b: SkillReq | null) => (a?.n ?? "") === (b?.n ?? "") && (a?.d ?? "") === (b?.d ?? "");

/** 같은 이름으로 동시에 만들어 DB 색인이 거절하면 그 물음만 되돌려요(늦은 쪽은 "이미 있는 이름" — R4) */
async function uniqueName(tx: Tx, fn: (sp: Tx) => Promise<unknown>): Promise<boolean> {
  try {
    await tx.savepoint((sp) => fn(sp as unknown as Tx));
    return true;
  } catch (e) {
    const x = e as { code?: string; constraint_name?: string };
    if (x.code === "23505" && x.constraint_name === "w_characters_name_live") return false;
    throw e;
  }
}

/**
 * 만들고 참여하기 · 만들고 승인 신청 · 다시 신청하기(redo). 되면 만들던 것은 지워져요.
 * GM · 공동 GM의 자기 캐릭터는 승인 없이 바로 참여예요(스스로 승인할 수 있는 사람이라 — D11-W1-3 4장).
 */
export const w_char_make = defineDoor<Id & { redo: unknown; raw: unknown }, CharMade>({
  name: "w_char_make",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], redo: args[1] ?? null, raw: args[2], key: args[3] } }),
  run: (ctx, input) =>
    onceDoor<CharMade>(ctx, "w_char_make", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      // 나가는 중인 사람의 캐릭터가 주인 없이 남지 않게 내 줄을 쥐어요(세계 → 사람의 차례 — leave.ts)
      const [m] = (await tx`select role from app.members where id = ${me(v)} for share`) as unknown as Raw[];
      if (!m || m.role !== v.role) return FORBIDDEN;
      const spot = await draftSpot(ctx, w, input.redo);
      if (isFail(spot)) return spot;
      const redo = spot.redo;
      const c = checkChar(input.raw, await rulesOf(tx, w.id));
      if (!c.ok) return invalid(c.field);
      if (await nameTaken(tx, w.id, c.value.name, redo?.id ?? null)) return invalid("name_taken");
      const id = redo?.id ?? newId();
      if (!(await attachCharPic(tx, me(v), w.id, c.value.pic, id, redo?.id ?? null))) return invalid("pic");
      const ok = w.row.approve !== "need" || gmSide(w.t.seat);
      const set = {
        ...cols(tx, c.value), state: ok ? "ok" : "wait", reject_reason: null, asked_at: now, updated_at: now,
        approved_at: ok ? now : null, approved_by: ok && gmSide(w.t.seat) ? me(v) : null,
      };
      const named = await uniqueName(tx, (sp) =>
        redo
          ? sp`update app.w_characters set ${sp(set as never)} where id = ${id} and state = 'rejected'`
          : sp`insert into app.w_characters ${sp({ ...set, id, world_id: w.id, owner_id: me(v), created_at: now } as never)}`,
      );
      if (!named) return invalid("name_taken");
      // 고쳐서 다시 신청하며 스킬 글이 바뀌었으면 GM이 붙여 둔 효과를 지워요(다시 붙여야 승인돼요 — W7-⑤)
      if (redo && !sameSkill(redo.row.skill_req as SkillReq | null, c.value.skill)) await tx`delete from app.w_list_items where kind = 'skill' and owner_char = ${id}`;
      await dropCharPics(ctx, [id], fileOf(c.value.pic));
      await tx`delete from app.w_char_drafts where world_id = ${w.id} and member_id = ${me(v)} and redo_of = ${redo?.id ?? ""}`;
      await dropDraftPics(ctx, me(v), w.id);
      if (ok) {
        await seatIn(tx, w.id, me(v), now);
        await beginState(tx, w.id, id, now); // 시작값 · 시작 아이템 · 시작 화폐(한 번만)
      } else await noteApplied(ctx, w);
      return done({ id, state: ok ? ("ok" as const) : ("wait" as const) });
    }),
});

/** 신청 취소(본인) — 기다림 · 거절된 캐릭터만. 만든 캐릭터는 지워져요(시안 10-7). 초대는 그대로 남아서 다시 신청할 수 있어요 */
export const w_char_cancel = defineDoor<Id, { done: true }>({
  name: "w_char_cancel",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_char_cancel", input.key, async () => {
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const own = c.owner_id === ctx.viewer.id;
      if (own && c.state === "ok") return stop("late"); // 취소를 누르는 사이 승인됨
      const a = worldCan(ctx.viewer, "char.cancel", { ...w.t, own, state: c.state });
      if (a.result !== "ok") return refuse(a);
      await dropCharPics(ctx, [c.id]);
      await ctx.tx`delete from app.w_characters where id = ${c.id}`;
      await ctx.tx`delete from app.w_char_drafts where world_id = ${w.id} and member_id = ${me(ctx.viewer)} and redo_of = ${c.id}`;
      await dropDraftPics(ctx, me(ctx.viewer), w.id);
      await recountWaiting(ctx.tx, w.id, ctx.now); // 취소한 신청은 GM 쪽 알림의 수에서 빠져요
      return done({ done: true as const });
    }),
});

/** 승인된 내 캐릭터의 사진 · 프로필 칸 고치기 — 이 두 칸 말고는 어떤 칸을 보내도 거절(O13) */
export const w_char_edit = defineDoor<Id & { raw: unknown }, { done: true }>({
  name: "w_char_edit",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_char_edit", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const a = worldCan(v, "char.edit", { ...w.t, own: c.owner_id === v.id, state: c.state });
      if (a.result !== "ok") return refuse(a);
      const raw = input.raw && typeof input.raw === "object" && !Array.isArray(input.raw) ? (input.raw as Raw) : {};
      const keys = Object.keys(raw);
      if (!keys.length || keys.some((k) => k !== "pic" && k !== "profile")) return invalid("patch");
      if ("profile" in raw) {
        const p = checkProfile(raw.profile, await rulesOf(tx, w.id));
        if (!p.ok) return invalid("profile");
        await tx`update app.w_characters set profile = ${tx.json(p.value)}, updated_at = ${ctx.now}::timestamptz where id = ${c.id}`;
      }
      if ("pic" in raw) {
        const pic = charPic(raw.pic);
        if (pic === undefined || !(await attachCharPic(tx, me(v), w.id, pic, c.id, c.id))) return invalid("pic");
        await tx`update app.w_characters set pic = ${pic === null ? null : tx.json(pic as never)}, updated_at = ${ctx.now}::timestamptz where id = ${c.id}`;
        await dropCharPics(ctx, [c.id], fileOf(pic));
      }
      return done({ done: true as const });
    }),
});

/**
 * 승인 · 거절(GM · 공동 GM) — "내가 본 그 신청일 때만"(asked = 신청을 낸 때): 그사이 취소 · 다시 신청 · 다른 GM이 정함이면 늦음(R6 · Y37).
 * 승인하는 순간에 자리를 세요(R5). 거절에는 이유가 꼭 있어야 해요(CHAR_LIMITS.reason).
 */
export const w_char_decide = defineDoor<Id & { asked: unknown; ok: unknown; why: unknown }, { state: CharState }>({
  name: "w_char_decide",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], asked: args[1], ok: args[2], why: args[3] ?? null, key: args[4] } }),
  run: (ctx, input) =>
    onceDoor<{ state: CharState }>(ctx, "w_char_decide", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const a = worldCan(v, "char.decide", w.t);
      if (a.result !== "ok") return refuse(a);
      if (typeof input.ok !== "boolean") return invalid("ok");
      const why = input.ok ? null : bodyText(input.why, CHAR_LIMITS.reason)?.trim() || null;
      if (!input.ok && !why) return invalid("why");
      if (c.state !== "wait" || c.owner_id === null || c.asked !== input.asked) return stop("late");
      if (!input.ok) {
        await tx`update app.w_characters set state = 'rejected', reject_reason = ${why}, updated_at = ${now}::timestamptz where id = ${c.id}`;
      } else {
        const [p] = (await tx`select part from app.w_world_people where world_id = ${w.id} and member_id = ${c.owner_id}`) as unknown as Raw[];
        if (p?.part !== "in" && w.people >= w.t.max!) return stop("full");
        // 승인 받는 세계 — 주인이 적은 스킬에 효과를 붙여야 승인돼요(D11-W7-4 2장 ② · 유대 · 스킬 시스템을 켠 세계만)
        if (await skillNeeds(tx, w.id, c.id, c.row.skill_req)) return stop("skill_need");
        await tx`update app.w_characters set state = 'ok', approved_by = ${me(v)}, approved_at = ${now}::timestamptz, updated_at = ${now}::timestamptz where id = ${c.id}`;
        await seatIn(tx, w.id, c.owner_id, now);
        await beginState(tx, w.id, c.id, now);
      }
      await recountWaiting(tx, w.id, now); // 정한 신청은 GM 쪽 알림의 수에서 빠져요(모두 정했으면 읽음)
      await noteAnswered(ctx, w, c.owner_id, c.id, input.ok);
      return done({ state: input.ok ? ("ok" as const) : ("rejected" as const) });
    }),
});

/** 세계에서 나가기(참여자 본인) — 캐릭터 정리(dropCharsOf) + 세계 사람 줄 지우기. GM · 공동 GM은 먼저 자리에서 내려와야 해요(D6a 10-3) */
export const w_leave = defineDoor<Id, { done: true }>({
  name: "w_leave",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_leave", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "world.leave", w.t);
      if (a.result !== "ok") return refuse(a);
      await dropCharsOf(ctx, me(ctx.viewer), ctx.now, w.id);
      await ctx.tx`delete from app.w_world_people where world_id = ${w.id} and member_id = ${me(ctx.viewer)}`;
      await ctx.tx`delete from app.w_prefs where world_id = ${w.id} and member_id = ${me(ctx.viewer)}`; // 고정 · 음소거 · 읽은 곳도 같이
      return done({ done: true as const });
    }),
});
