import "server-only";
import { defineDoor, invalid, NOT_FOUND, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { charPic } from "../../char";
import { worldNameKey } from "../../input";
import { readRules } from "../../rules";
import { readSys } from "../../rollRules";
import { SKILL } from "../../limits";
import { checkSkill } from "../../skills";
import { bodyText } from "../../text-clean";
import { attachCharPic, dropCharPics, fileOf } from "../charPics";
import { done, isFail, onceDoor, refuse, stop, type Raw } from "../common";
import { noteSkill } from "../note";
import { skillsOf } from "../skills";
import { seenOf } from "../../kit/ails";
import { shotOf } from "../../fit";
import { lockChar } from "./char";

/**
 * 스킬 효과 붙이기 · 떼기(GM 쪽) · 스킬의 그림과 글(주인) — W7-⑤ · 시안 World-Char · D6a 5-1 · D11-W7-4 2장 ② · 9장 6 · 7번.
 *
 * - 캐릭터마다 여럿(확정 2026-12-24 — 붙이는 사람이 GM이라 수를 안 막아요): 목록의 `skill` 줄(주인 = owner_char). 주인이 신청 때 적은 글(skill_req)은 그대로 둬요.
 * - GM이 고쳐도 주인이 넣은 그림 · 대사 · 설명은 남아요. 이미 걸린 효과는 끝날 때까지 예전 값이에요(D6b 13장).
 * - 그림 · 대사 · 설명은 그 캐릭터의 주인만(Y141). 파일은 캐릭터 사진과 같은 자리(w_char · w_ref = 캐릭터)라 볼 수 있는 사람도 같아요.
 */
type One = { id: unknown; skill: string | null; key: unknown };
const skillArg = (x: unknown): string | null | undefined => (x === null || x === undefined ? null : isIdLike(x) ? (x as string) : undefined);

/** skill = 고칠 스킬(비우면 새로 붙여요) */
export const w_skill_set = defineDoor<One & { raw: unknown }, { id: string }>({
  name: "w_skill_set",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const skill = skillArg(args[1]);
    return skill === undefined ? { ok: false, fail: invalid("skill") } : { ok: true, value: { id: args[0], skill, raw: args[2], key: args[3] } };
  },
  run: (ctx, input) =>
    onceDoor<{ id: string }>(ctx, "w_skill_set", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const a = worldCan(v, "skill.set", { ...w.t, state: c.state });
      if (a.result !== "ok") return refuse(a);
      if (c.owner_id === null) return NOT_FOUND;
      const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
      const rules = readRules(p?.rules);
      if (!rules.skill || !readSys((p?.rules as Raw | undefined)?.sys).bond) return stop("bond_off");
      // 고른 게이지 · 비용 아이템이 이 세계의 것인지(숨긴 것도 됨 — GM이 고르는 일이라)
      const known = new Map(((await tx`select id, kind from app.w_list_items where world_id = ${w.id} and kind in ('item', 'gauge', 'ailment')`) as unknown as Raw[]).map((r) => [r.id as string, r.kind as string]));
      const got = checkSkill(input.raw, (() => { const w = seenOf(p?.rules, rules, [...known].flatMap(([id, k]) => (k === "ailment" ? [{ id }] : []))); return { ...w, has: { ...w.has, gauge: (id: string) => known.get(id) === "gauge" } }; })(), { item: (id) => known.get(id) === "item" });
      if (!got.ok) return invalid(got.why);
      const { n, ...data } = got.value;
      const all = await skillsOf(tx, c.id, true);
      const old = input.skill === null ? null : all.find((d) => d.id === input.skill);
      if (old === undefined) return stop("skill_none"); // 남의 스킬 · 그사이 뗀 스킬
      if (!old && all.length >= SKILL.per) return stop("skill_full");
      const id = old?.id ?? newId();
      if (old) {
        // 주인이 넣은 것(그림 · 대사 · 설명)은 그대로
        const mine = { ...(old.pic ? { pic: old.pic, ...(old.fit ? { pic_fit: old.fit } : {}) } : {}), ...(old.say ? { say: old.say } : {}), ...(old.desc ? { desc: old.desc } : {}) };
        await tx`update app.w_list_items set name = ${n}, name_key = ${worldNameKey(n)}, data = ${tx.json({ ...data, ...mine } as never)}, rev = rev + 1, draft = false, updated_at = ${now}::timestamptz where id = ${id}`;
      } else
        await tx`
          insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord, created_at, updated_at)
          values (${id}, ${w.id}, 'skill', ${n}, ${worldNameKey(n)}, ${tx.json(data as never)}, ${c.id},
                  (select coalesce(max(ord), 0) + 1 from app.w_list_items where kind = 'skill' and owner_char = ${c.id}), ${now}::timestamptz, ${now}::timestamptz)`;
      await noteSkill(ctx, w, c.owner_id, c.id);
      return done({ id });
    }),
});

/** 스킬 떼기(GM 쪽) — 줄과 그림이 지워져요(되돌릴 수 없어서 화면이 먼저 물어요). 이미 걸린 효과는 끝날 때까지 남아요 */
export const w_skill_del = defineDoor<One, { done: true }>({
  name: "w_skill_del",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], skill: args[1] as string, key: args[2] } } : { ok: false, fail: invalid("skill") }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_skill_del", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const a = worldCan(v, "skill.set", { ...w.t, state: c.state });
      if (a.result !== "ok") return refuse(a);
      if (!(await skillsOf(tx, c.id, true)).some((d) => d.id === input.skill)) return stop("skill_none");
      await tx`delete from app.w_list_items where id = ${input.skill} and kind = 'skill' and owner_char = ${c.id}`;
      await dropCharPics(ctx, [c.id], fileOf(c.pic));
      if (c.owner_id) await noteSkill(ctx, w, c.owner_id, c.id);
      return done({ done: true as const });
    }),
});

/** 주인만 하는 일의 앞 — 잠그고 · 내 캐릭터인지 · 그 캐릭터의 스킬인지 */
async function mySkill(ctx: DoorCtx, input: One) {
  const x = await lockChar(ctx, input.id);
  if (isFail(x)) return x;
  const { w, c } = x;
  const a = worldCan(ctx.viewer, "char.edit", { ...w.t, own: c.owner_id === ctx.viewer.id, state: c.state });
  if (a.result !== "ok") return refuse(a);
  const d = (await skillsOf(ctx.tx, c.id, true)).find((k) => k.id === input.skill);
  return d ? { w, c, d } : stop("skill_none");
}

/** 스킬 그림 넣기 · 맞추기 · 지우기(pic = null · fit = 보일 모양과 자리) — 그 캐릭터의 주인만 */
export const w_skill_pic = defineDoor<One & { pic: unknown }, { done: true }>({
  name: "w_skill_pic",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], skill: args[1] as string, pic: args[2] ?? null, key: args[3] } } : { ok: false, fail: invalid("skill") }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_skill_pic", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const x = await mySkill(ctx, input);
      if (isFail(x)) return x;
      const { w, c, d } = x;
      // { file, fit? } — fit는 보일 모양과 자리(없으면 원본 그대로)
      const { fit: rawFit, ...only } = (input.pic && typeof input.pic === "object" ? input.pic : {}) as Raw;
      const fit = shotOf(rawFit);
      const pic = charPic(input.pic === null ? null : only);
      if (pic === undefined || !(await attachCharPic(tx, v.id!, w.id, pic, c.id, c.id))) return invalid("pic");
      await tx`update app.w_list_items set data = ${pic === null ? tx`data - 'pic' - 'pic_fit'` : tx`(data - 'pic_fit') || ${tx.json({ pic: fileOf(pic), ...(fit ? { pic_fit: fit } : {}) } as never)}`}, updated_at = ${now}::timestamptz where id = ${d.id}`;
      await dropCharPics(ctx, [c.id], fileOf(c.pic));
      return done({ done: true as const });
    }),
});

/** 스킬의 대사 · 설명(주인만 · 둘 다 비울 수 있어요) — 쓸 때 세계의 대사 다음에 나와요(skillSay.ts) */
export const w_skill_text = defineDoor<One & { say: string; desc: string }, { done: true }>({
  name: "w_skill_text",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const o = (args[2] && typeof args[2] === "object" ? args[2] : {}) as Raw;
    const [say, desc] = [bodyText(o.say, SKILL.say), bodyText(o.desc, SKILL.desc)];
    if (!isIdLike(args[1])) return { ok: false, fail: invalid("skill") };
    return say === null || desc === null ? { ok: false, fail: invalid(say === null ? "say" : "desc") } : { ok: true, value: { id: args[0], skill: args[1] as string, say: say.trim(), desc: desc.trim(), key: args[3] } };
  },
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_skill_text", input.key, async () => {
      const x = await mySkill(ctx, input);
      if (isFail(x)) return x;
      const put = { ...(input.say ? { say: input.say } : {}), ...(input.desc ? { desc: input.desc } : {}) };
      await ctx.tx`update app.w_list_items set data = (data - 'say' - 'desc') || ${ctx.tx.json(put)}, updated_at = ${ctx.now}::timestamptz where id = ${x.d.id}`;
      return done({ done: true as const });
    }),
});
