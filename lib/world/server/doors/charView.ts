import "server-only";
import { outerDesign } from "../../design";
import { NOT_FOUND, defineDoor } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { readCharPic, statsOf, traitsOf } from "../../char";
import type { CharBody, CharState } from "../../keys";
import type { CharView, SkillReq } from "../../types";
import { done, isFail, iso, peekWorld, type Raw } from "../common";
import { shownRules } from "./char";
import { skillView, type SkillPre } from "../skills";

/**
 * 캐릭터 보기(시안 10-7/8) — "그 사람으로 내려가서" 읽어요. 볼 수 없는 캐릭터는 DB의 읽기 규칙(0022 read_w_characters)에서 이미 0줄이라,
 * 없는 번호 · 남의 기다림 · 구경이 막힌 세계가 모두 같은 "없음"이에요(N13).
 */
export const w_char_get = defineDoor<{ id: unknown }, CharView>({
  name: "w_char_get",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  // GM이 붙인 스킬(W7-⑤) — 목록 표는 GM 쪽만 직접 읽을 수 있어서 내려가기 전에 겉만 지어 둬요. 이 캐릭터를 읽을 수 있을 때만 아래에서 내보내요
  prep: async (ctx, input, keep) => {
    if (isIdLike(input.id)) keep.skill = await skillView(ctx.tx, input.id);
    return {};
  },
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
    // 스킬을 공개하지 않는 세계(28 문서 8-9 · 처음 값) — 주인과 GM 쪽이 아니면 신청 때 적은 글까지 0(Y198)
    const sk = ctx.pre.skill as SkillPre | undefined;
    const shown = gm || mine || sk?.open === true;
    const known = new Set(rules.pf.map((f) => f.id));
    const stopped = edit.result === "blocked" ? edit.reason : decide?.result === "blocked" ? decide.reason : null;
    return done({
      id: r.id as string,
      world: { id: w.id, board: w.board_id, name: w.name, design: outerDesign(w.design), status: w.status },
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
      skill: shown ? ((r.skill_req as SkillReq | null) ?? null) : null,
      skillTab: shown,
      skills: (shown ? (sk?.faces ?? []) : []).map((f) => (gm || mine ? f : { ...f, say: "" })),
      skillRaws: gm ? (sk?.raws ?? []) : [],
      asked: iso(r.asked_at),
      can: { edit: edit.result === "ok", decide: decide?.result === "ok", stop: stopped, skill: gm && !!sk?.on && owner !== null && worldCan(v, "skill.set", { ...w.t, state }).result === "ok", need: !!sk?.need },
    });
  },
});
