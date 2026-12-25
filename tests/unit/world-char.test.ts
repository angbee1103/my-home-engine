import { describe, expect, it } from "vitest";
import type { Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { worldCan, type CharTarget, type WorldTarget } from "@/lib/world/can";
import { charPic, checkChar, checkProfile, emptyDraft, firstBad, readDraft, stepsOf, whyStep } from "@/lib/world/char";
import { designDefault } from "@/lib/world/design";
import { introFit0, picFit0 } from "@/lib/world/fit";
import { CHAR_STATES, SEATS, WORLD_STATUS, type Seat } from "@/lib/world/keys";
import { CHAR_LIMITS } from "@/lib/world/limits";
import { numTyped } from "@/lib/world/num";
import { RULES_0, checkRule, lockedChange, readRules, ruleId, rulesFit, type CharRules } from "@/lib/world/rules";
import { CT } from "@/lib/world/textChar";
import type { WorldDetail } from "@/lib/world/types";
import { joinActs, notesOf, tabOf, tagsOf } from "@/lib/world/view";
import { SHEET } from "../access/sheet";
import { goodChar } from "../seed/charSeed";

/** 세계형 W1-③ — 캐릭터 쪽 권한(정답지의 can 줄) · 캐릭터 규칙 · 만들기의 단계와 검사 · 소개 칸의 버튼 */
const all = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;
const v = (role: Role): Viewer => ({ id: role === "guest" ? null : `u-${role}`, role, delegate: all, keepLogin: true });
const ROLES: Role[] = ["guest", "pending", "world_only", "member", "co", "owner"];
const w = (o: Partial<WorldTarget> = {}): WorldTarget => ({ status: "live", seat: null, spec: "no", join: "all", board_view: "all", max: 10, n: 0, per_char: 0, mine: 0, ...o });
const r = (a: { result: string; reason?: string }) => (a.reason ? `${a.result}:${a.reason}` : a.result);

const PROBES: Record<string, () => void> = {
  "O1-decide": () => {
    for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[]) expect(worldCan(v(role), "char.decide", w({ seat })).result === "ok", `${role} ${seat}`).toBe((seat === "gm" || seat === "cogm") && ["member", "co", "owner"].includes(role));
    expect(r(worldCan(v("member"), "char.decide", w({ seat: "gm", status: "done" })))).toBe("blocked:world_done");
  },
  "O13-max": () => {
    const join = (o: Partial<WorldTarget>) => r(worldCan(v("member"), "world.join", w(o)));
    expect(join({ seat: "in", per_char: 2, mine: 1 })).toBe("ok");
    expect(join({ seat: "in", per_char: 2, mine: 2 })).toBe("blocked:char_full");
    expect(join({ per_char: 1, mine: 1 }), "신청만 해 둔 것도 세요").toBe("blocked:char_full");
    expect(join({ per_char: 0, mine: CHAR_LIMITS.safe - 1 })).toBe("ok");
    expect(join({ per_char: 0, mine: CHAR_LIMITS.safe }), "제한 없음에도 안전 끝").toBe("blocked:char_full");
    // GM이 자기 캐릭터로 참여: 자리는 하나만 써요
    expect(join({ seat: "gm", n: 10, joined: false })).toBe("blocked:full");
    expect(join({ seat: "gm", n: 10, joined: true })).toBe("ok");
  },
  Y36: () => {
    for (const status of WORLD_STATUS) for (const seat of [...SEATS, null] as Seat[]) expect(r(worldCan(v("member"), "world.leave", w({ status, seat }))), `${status} ${seat}`).toBe(seat === "in" && (status === "live" || status === "rest") ? "ok" : "hidden");
    expect(r(worldCan(v("world_only"), "world.leave", w({ seat: "in" })))).toBe("ok");
  },
};

describe("정답지 — 세계형 W1-③ (can)", () => {
  const mine = SHEET.filter((l) => l.since === "W1-3" && l.via.includes("can"));
  it("정답지의 can 줄과 해 보는 일이 빠짐없이 맞아요", () => expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort()));
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", (id) => PROBES[id]!());

  it("내 캐릭터: 남의 것은 늘 안 보임 · 고치기는 승인 뒤 · 취소는 승인 전 · 다시 신청은 거절된 것만 · 완결이면 막힘", () => {
    const t = (o: Partial<CharTarget>): CharTarget => ({ ...w({ seat: "in" }), own: true, state: "ok", ...o });
    for (const act of ["char.edit", "char.cancel", "char.redo"] as const) for (const state of CHAR_STATES) {
      expect(r(worldCan(v("owner"), act, t({ own: false, state, seat: "gm" }))), `${act} 남의 것`).toBe("hidden");
      const want = act === "char.edit" ? state === "ok" : act === "char.redo" ? state === "rejected" : state !== "ok";
      expect(worldCan(v("member"), act, t({ state })).result === "ok", `${act} ${state}`).toBe(want);
      if (want) expect(r(worldCan(v("member"), act, t({ state, status: "done" }))), `${act} 완결`).toBe(act === "char.cancel" ? "ok" : "blocked:world_done");
    }
    expect(r(worldCan(v("member"), "char.redo", t({ state: "rejected", seat: null, n: 10 })))).toBe("blocked:full");
  });
});

const give = (o: Partial<CharRules> = {}): CharRules => ({ ...RULES_0, trMode: "give", trN: 3, ...o });

describe("캐릭터 규칙", () => {
  it("처음 값은 그 자체로 맞는 규칙이에요 · 빈 묶음 · 깨진 묶음은 처음 값으로", () => {
    expect(rulesFit(RULES_0)).toBe(true);
    for (const k of Object.keys(RULES_0) as (keyof CharRules)[]) expect(checkRule(k, RULES_0[k]), k).toEqual({ value: RULES_0[k] });
    expect(readRules({ v: 1 })).toEqual(RULES_0);
    expect(readRules({ stats: [{ id: "s1" }], total: "x", trN: 99, skill: 1 })).toEqual(RULES_0);
    expect(readRules({ stats: RULES_0.stats.slice(0, 2), total: 40 }).total, "총점은 주스탯 수의 범위로").toBe(20);
  });
  it("잠긴 세계에서 막는 칸(이름 · 설명 · 차례 · 더하기는 안 막아요)", () => {
    const R = RULES_0;
    expect(lockedChange(R, { ...R, stats: [...R.stats].reverse().map((s) => ({ ...s, n: `${s.n}!` })), traits: [...R.traits, { id: "t9", n: "운전", d: "", e: "" as const, u: "n" as const, v: 1 }], pf: [...R.pf, { id: "p9", n: "나이", ml: false }], trN: 9, skill: false })).toBeNull();
    expect(lockedChange(R, { ...R, stats: R.stats.slice(1) })).toBe("stats");
    expect(lockedChange(R, { ...R, total: 24 })).toBe("total");
    expect(lockedChange(R, { ...R, traits: [] })).toBe("traits");
    expect(lockedChange(R, { ...R, pf: R.pf.map((f) => ({ ...f, ml: true })) })).toBe("pf");
  });
  it("새 줄의 번호는 겹치지 않고 서버가 받는 모양이에요", () => {
    const list = [...RULES_0.stats.slice(0, 1)];
    for (let i = 0; i < 7; i++) list.push({ id: ruleId("s", list), n: `스탯${i}`, d: "" });
    expect(checkRule("stats", list)).not.toBeNull();
  });
});

describe("만들기", () => {
  it("단계: 특성은 포인트를 나누고 특성이 있을 때 · 스킬은 켰을 때만", () => {
    expect(stepsOf(RULES_0)).toEqual(["pf", "stat", "skill", "ok"]);
    expect(stepsOf(give())).toEqual(["pf", "stat", "trait", "skill", "ok"]);
    expect(stepsOf(give({ traits: [], skill: false }))).toEqual(["pf", "stat", "ok"]);
  });
  it("앞 단계가 끝나야 다음 — 안 끝난 까닭을 말로", () => {
    const rules = give();
    const d = emptyDraft(rules);
    const say = (step: Parameters<typeof whyStep>[0], x = d, taken = false) => {
      const y = whyStep(step, x, rules, taken);
      return y && CT.whyText(y);
    };
    expect([say("pf"), say("pf", { ...d, name: "하나" }, true), say("pf", { ...d, name: "하나" })]).toEqual(["캐릭터 이름을 써 주세요", "이 세계에 같은 이름의 캐릭터가 있어요", null]);
    expect(say("stat")).toBe("점수가 21 남았어요 — 다 나눠야 해요");
    expect(say("trait")).toBe("특성 포인트가 3 남았어요 — 다 나눠야 해요");
    expect(say("skill", { ...d, skill: { n: "응급처치", d: " " } })).toBe("스킬로 하고 싶은 것을 써 주세요");
    expect(firstBad(d, rules, false)).toBe(0);
    expect(firstBad({ ...d, name: "하나" }, rules, false)).toBe(1);
  });
  it("만들던 것: 규칙이 바뀌면 없어진 칸은 빠지고 · 넘친 점수는 처음부터 · 단계는 안으로", () => {
    const d = { ...goodChar("하나"), step: 9 };
    expect(readDraft(d, RULES_0)).toMatchObject({ name: "하나", stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, step: 3 });
    const less = { ...RULES_0, total: 12, stats: RULES_0.stats.slice(0, 2), pf: [] };
    expect(readDraft(d, less)).toMatchObject({ stats: { s1: 1, s2: 1 }, profile: {} });
    for (const x of [null, 3, [], "x"]) expect(readDraft(x, RULES_0)).toEqual(emptyDraft(RULES_0));
  });
  it("신청: 스킬을 끈 세계면 스킬은 안 적혀요 · 특성 포인트가 없으면 모두 1 · 여러 줄 칸은 줄바꿈이 남아요", () => {
    const off = checkChar(goodChar("하나", { traits: { t1: 99 }, profile: { p2: "한 줄\n두 줄" } }), { ...RULES_0, skill: false });
    expect(off).toMatchObject({ ok: true, value: { skill: null, traits: { t1: 1, t2: 1, t3: 1 }, profile: { p2: "한 줄\n두 줄" } } });
    expect(checkProfile({ p1: "한\n줄" }, RULES_0)).toEqual({ ok: true, value: { p1: "한 줄" } });
    expect(checkChar(goodChar("하나", { pic: { album_post: "p1" } }), RULES_0)).toEqual({ ok: false, field: "pic" });
  });
});

describe("사진의 맞춘 모양 · 숫자 칸(D11-W1-3 12장)", () => {
  it("맞춘 값은 범위 안으로 · 처음 모양이면 안 적고 · 모르는 칸 · 앨범 글은 거절", () => {
    expect(charPic({ file: "f1", crop: { zoom: 180, x: 10, y: 90 } })).toEqual({ file: "f1", crop: { zoom: 180, x: 10, y: 90 } });
    expect(charPic({ file: "f1", crop: { zoom: 99999, x: -5, y: "x", evil: 1 } })).toEqual({ file: "f1", crop: { zoom: 300, x: 0, y: 50 } });
    expect(charPic({ file: "f1", crop: { zoom: 100, x: 50, y: 50 } })).toEqual({ file: "f1" });
    expect([charPic({ file: "f1" }), charPic(null)]).toEqual([{ file: "f1" }, null]);
    for (const x of [{ file: "f1", url: "http://evil" }, { album_post: "p1" }, { crop: { zoom: 100 } }, "f1", [1]]) expect(charPic(x), JSON.stringify(x)).toBeUndefined();
  });
  it("숫자 칸: 끝을 넘기면 끝 값 · 처음보다 작으면 아직 안 넣음 · 글자는 빠지고 · 전각 숫자도 받아요", () => {
    expect(numTyped("7", 1, 10)).toEqual({ text: "7", n: 7 });
    expect(numTyped("12", 1, 10)).toEqual({ text: "10", n: 10 });
    expect(numTyped("2", 5, 50)).toEqual({ text: "2", n: null });
    expect(numTyped("25점", 5, 50)).toEqual({ text: "25", n: 25 });
    expect(numTyped("８", 1, 10)).toEqual({ text: "8", n: 8 });
    expect(numTyped("-3", 1, 10)).toEqual({ text: "3", n: 3 });
    expect(numTyped("가", 1, 10)).toEqual({ text: "", n: null });
  });
});

describe("소개 칸의 버튼(시안 10-5 acts)", () => {
  const d = (o: Partial<WorldDetail> = {}): WorldDetail => ({
    id: "w", name: "달빛 여관", one: "", status: "live", seat: null, join: "all", spec: "member", max: 10, n: 2, gm: "밤송이", pic: null, pic_fit: picFit0(), bright: "auto", design: designDefault(), created_at: "", apply: null,
    board_id: "b", intro: "", intro_pic: null, intro_fit: introFit0(), notice_on: false, notice: "", credit: "", origin_credit: "", per_char: 0, approve: "need", sys_name: "", sys_pic: { t: "mark" }, faces: [], mine: [], used: (o.mine ?? []).length, draft: null, joined: false, notice_read: null, gm_side: null, ...o,
  });
  const mine = (state: "wait" | "rejected" | "ok") => ({ id: state, name: "하나", state, why: null, pic: null, dead: false });
  const acts = (o: Partial<WorldDetail>, role: Role = "member") => {
    const a = joinActs(v(role), d(o), "all");
    return [r(a.make), a.label, a.more, a.leave];
  };
  it("처음이면 참여하기 · 초대받았으면 수락하고 · 만들던 것이 있으면 이어서 · 캐릭터가 있으면 더 만들기", () => {
    expect(acts({})).toEqual(["ok", "참여하기", false, false]);
    expect(acts({ seat: "invited" })).toEqual(["ok", "수락하고 참여하기", false, false]);
    expect(acts({ draft: { name: "" } })).toEqual(["ok", "이어서 만들기", false, false]);
    expect(acts({ seat: "in", joined: true, mine: [mine("ok")] })).toEqual(["ok", "캐릭터 더 만들기", true, true]);
    expect(acts({ seat: "gm" })).toEqual(["ok", "캐릭터 만들기", true, false]);
  });
  it("한 명까지인 세계에는 '더 만들기'가 없고 · 여러 명까지면 다 찼을 때 막힘 · 못 하는 사람에게는 안 보여요", () => {
    expect(acts({ seat: "in", joined: true, per_char: 1, mine: [mine("ok")] })[0]).toBe("hidden");
    expect(acts({ seat: "in", joined: true, per_char: 2, mine: [mine("ok"), mine("wait")] })[0]).toBe("blocked:char_full");
    expect(acts({ n: 10 })[0]).toBe("blocked:full");
    for (const role of ["guest", "pending", "world_only"] as const) expect(acts({}, role)[0], role).toBe("hidden");
    expect(acts({ status: "done" })[0]).toBe("hidden");
  });
  it("신청해 둔 세계는 내 세계 탭에 · 태그도", () => {
    expect([tabOf(d({ apply: "wait" })), tabOf(d({ apply: "rejected" })), tabOf(d({ apply: "draft" })), tabOf(d())]).toEqual(["mine", "mine", "look", "look"]);
    expect(tagsOf(v("member"), d({ apply: "wait", spec: "member" }), "all").map((t) => t.t)).toEqual(["진행 중", "승인 기다림"]);
    expect(notesOf(v("member"), d({ seat: "invited", apply: "wait" }), "all").map((n) => n.t)).not.toContain("GM의 초대를 받았어요.");
  });
});
