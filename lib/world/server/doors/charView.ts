import "server-only";
import { NOT_FOUND, defineDoor } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { readCharPic, statsOf, traitsOf } from "../../char";
import type { CharBody, CharState } from "../../keys";
import type { CharView, SkillReq } from "../../types";
import { done, isFail, iso, peekWorld, type Raw } from "../common";
import { shownRules } from "./char";

/**
 * 캐릭터 보기(시안 10-7/8) — "그 사람으로 내려가서" 읽어요. 볼 수 없는 캐릭터는 DB의 읽기 규칙(0022 read_w_characters)에서 이미 0줄이라,
 * 없는 번호 · 남의 기다림 · 구경이 막힌 세계가 모두 같은 "없음"이에요(N13).
 */
export const w_char_get = defineDoor<{ id: unknown }, CharView>({
  name: "w_char_get",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const [r] = isIdLike(input.id) ? ((await tx`select * from app.w_characters where id = ${input.id}`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, r?.world_id ?? null); // 세계형을 껐으면 여기서 닫힘
    if (isFail(w)) return w;
    if (!r) return NOT_FOUND;
    const rules = await shownRules(tx, w.id);
    const owner = (r.owner_id as string | null) ?? null;
    const [who] = owner ? ((await tx`select nickname from app.member_names(${[owner]})`) as unknown as Raw[]) : [];
    const state = r.state as CharState;
    const mine = owner !== null && owner === v.id;
    const gm = gmSide(w.t.seat);
    const edit = worldCan(v, "char.edit", { ...w.t, own: mine, state });
    const decide = state === "wait" ? worldCan(v, "char.decide", w.t) : null;
    const known = new Set(rules.pf.map((f) => f.id));
    const stopped = edit.result === "blocked" ? edit.reason : decide?.result === "blocked" ? decide.reason : null;
    return done({
      id: r.id as string,
      world: { id: w.id, board: w.board_id, name: w.name, design: w.design, status: w.status },
      rules,
      name: r.name as string,
      pic: readCharPic(r.pic),
      owner: (who?.nickname as string | undefined) ?? null,
      mine,
      gm,
      state,
      why: (r.reject_reason as string | null) ?? null,
      body: r.body as CharBody,
      profile: Object.fromEntries(Object.entries((r.profile as Record<string, string>) ?? {}).filter(([k]) => known.has(k))),
      stats: statsOf(r.stats, rules),
      traits: traitsOf(r.traits, rules),
      skill: (r.skill_req as SkillReq | null) ?? null,
      asked: iso(r.asked_at),
      can: { edit: edit.result === "ok", decide: decide?.result === "ok", stop: stopped },
    });
  },
});
