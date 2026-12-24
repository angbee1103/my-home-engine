import "server-only";
import { defineDoor, invalid, NOT_FOUND } from "@/lib/server/door";
import { newId } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { charPic } from "../../char";
import { worldNameKey } from "../../input";
import { readRules } from "../../rules";
import { readSys } from "../../rollRules";
import { checkSkill } from "../../skills";
import { attachCharPic, dropCharPics, fileOf } from "../charPics";
import { done, isFail, onceDoor, refuse, stop, type Raw } from "../common";
import { noteSkill } from "../note";
import { skillOf } from "../skills";
import { lockChar } from "./char";

/**
 * 스킬 효과 붙이기(GM 쪽) · 스킬 그림(주인) — W7-⑤ · 시안 World-Char · D6a 5-1 · D11-W7-4 2장 ② · 9장 6 · 7번.
 *
 * - 캐릭터마다 스킬 하나: 목록의 `skill` 줄(주인 = owner_char). 주인이 적은 글(skill_req)은 그대로 두고 이름만 다듬어 적어요.
 * - GM이 고쳐도 주인이 넣은 그림은 남아요. 이미 걸린 효과는 끝날 때까지 예전 값이에요(D6b 13장).
 * - 그림은 그 캐릭터의 주인만 · 승인된 뒤에만(Y141). 파일은 캐릭터 사진과 같은 자리(w_char · w_ref = 캐릭터)라 볼 수 있는 사람도 같아요.
 */
export const w_skill_set = defineDoor<{ id: unknown; raw: unknown; key: unknown }, { done: true }>({
  name: "w_skill_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_skill_set", input.key, async () => {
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
      const known = new Map(((await tx`select id, kind from app.w_list_items where world_id = ${w.id} and kind in ('item', 'gauge')`) as unknown as Raw[]).map((r) => [r.id as string, r.kind as string]));
      const got = checkSkill(input.raw, { stats: rules.stats, traits: rules.traits, bars: rules.bars, has: { gauge: (id) => known.get(id) === "gauge" } }, { item: (id) => known.get(id) === "item" });
      if (!got.ok) return invalid(got.why);
      const { n, ...data } = got.value;
      const old = await skillOf(tx, c.id, true);
      const body = tx.json({ ...data, ...(old?.pic ? { pic: old.pic } : {}) } as never);
      if (old) await tx`update app.w_list_items set name = ${n}, name_key = ${worldNameKey(n)}, data = ${body}, rev = rev + 1, draft = false, updated_at = ${now}::timestamptz where id = ${old.id}`;
      else
        await tx`
          insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, created_at, updated_at)
          values (${newId()}, ${w.id}, 'skill', ${n}, ${worldNameKey(n)}, ${body}, ${c.id}, ${now}::timestamptz, ${now}::timestamptz)`;
      await noteSkill(ctx, w, c.owner_id, c.id);
      return done({ done: true as const });
    }),
});

/** 스킬 그림 넣기 · 지우기(pic = null) — 그 캐릭터의 주인만 */
export const w_skill_pic = defineDoor<{ id: unknown; pic: unknown; key: unknown }, { done: true }>({
  name: "w_skill_pic",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], pic: args[1] ?? null, key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_skill_pic", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const x = await lockChar(ctx, input.id);
      if (isFail(x)) return x;
      const { w, c } = x;
      const a = worldCan(v, "char.edit", { ...w.t, own: c.owner_id === v.id, state: c.state });
      if (a.result !== "ok") return refuse(a);
      const d = await skillOf(tx, c.id, true);
      if (!d) return stop("skill_none");
      const pic = charPic(input.pic);
      if (pic === undefined || !(await attachCharPic(tx, v.id!, w.id, pic, c.id, c.id))) return invalid("pic");
      await tx`update app.w_list_items set data = ${pic === null ? tx`data - 'pic'` : tx`data || ${tx.json({ pic: fileOf(pic) })}`}, updated_at = ${now}::timestamptz where id = ${d.id}`;
      await dropCharPics(ctx, [c.id], fileOf(c.pic));
      return done({ done: true as const });
    }),
});
