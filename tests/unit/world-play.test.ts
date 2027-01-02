import { describe, expect, it } from "vitest";
import { DAY_RULES_0 } from "@/lib/world/day";
import { NO_FACE } from "@/lib/world/bag";
import type { Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { insideWorld, readRoom, worldCan, type WorldTarget } from "@/lib/world/can";
import { SEATS, type Seat } from "@/lib/world/keys";
import { LOCK_MAX, MSG_MAX, ROOM_LIMITS } from "@/lib/world/limits";
import { PT } from "@/lib/world/textPlay";
import { isWritePath, ROUTES } from "@/lib/routes";
import { designDefault } from "@/lib/world/design";
import { badgeOf, canGmSay, closedOf, dayBefore, isMine, mergeLines, nearMax, pickRoom, speakersOf, tooLong } from "@/lib/world/play";
import { RULES_0 } from "@/lib/world/rules";
import type { MsgLine, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";

/** 세계형 W2-① — 방과 글의 권한(정답지의 can 줄) */
const all = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;
const v = (role: Role): Viewer => ({ id: role === "guest" ? null : `u-${role}`, role, delegate: all, keepLogin: true });
const ROLES: Role[] = ["guest", "pending", "world_only", "member", "co", "owner"];
const w = (o: Partial<WorldTarget> = {}): WorldTarget => ({ status: "live", seat: null, spec: "guest", join: "all", board_view: "all", max: 10, n: 0, per_char: 0, mine: 0, ...o });
const r = (a: { result: string; reason?: string }) => (a.reason ? `${a.result}:${a.reason}` : a.result);
const MEMBERS = ["member", "co", "owner"];
const asChar = { as: "char" as const, own: true, in_room: true, body: "ok" as const, done: false };

const PROBES: Record<string, () => void> = {
  O3: () => {
    for (const role of ROLES) for (const seat of [null, "invited"] as Seat[]) {
      expect(r(worldCan(v(role), "msg.send", { ...w({ seat }), ...asChar })), `${role} ${seat}`).toBe("hidden");
    }
    expect(r(worldCan(v("member"), "msg.send", { ...w({ seat: "in" }), ...asChar, body: "dead" }))).toBe("blocked:char_dead");
    expect(r(worldCan(v("world_only"), "msg.send", { ...w({ seat: "in" }), ...asChar }))).toBe("ok");
  },
  "O3-make": () => {
    for (const role of ROLES) for (const seat of [null, "invited"] as Seat[]) expect(r(worldCan(v(role), "room.create", { ...w({ seat }), alive: 1 })), `${role} ${seat}`).toBe("hidden");
    expect(r(worldCan(v("member"), "room.create", { ...w({ seat: "in" }), alive: 0 })), "살아 있는 캐릭터가 없으면").toBe("hidden");
    expect(r(worldCan(v("member"), "room.create", { ...w({ seat: "in" }), alive: 1 }))).toBe("ok");
    expect(r(worldCan(v("member"), "room.create", { ...w({ seat: "gm" }), alive: 0 }))).toBe("ok");
  },
  O4: () => {
    for (const seat of ["in", "gm", "cogm"] as Seat[]) {
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat }), ...asChar, in_room: false })), `${seat} 안 든`).toBe("blocked:not_in_room");
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat }), ...asChar, own: false })), `${seat} 남의`).toBe("hidden");
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat }), ...asChar, body: "dead" })), `${seat} 사망`).toBe("blocked:char_dead");
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat }), ...asChar }))).toBe("ok");
    }
  },
  "O4-gm": () => {
    for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[])
      expect(worldCan(v(role), "msg.send", { ...w({ seat }), as: "gm", done: false }).result === "ok", `${role} ${seat}`).toBe((seat === "gm" || seat === "cogm") && MEMBERS.includes(role));
  },
  O5: () => {
    for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[]) for (const made of [true, false]) for (const by_gm of [true, false]) {
      const gm = (seat === "gm" || seat === "cogm") && MEMBERS.includes(role);
      const mine = seat === "in" && made && !by_gm && (MEMBERS.includes(role) || role === "world_only");
      expect(worldCan(v(role), "room.manage", { ...w({ seat }), made, by_gm }).result === "ok", `${role} ${seat} ${made} ${by_gm}`).toBe(gm || mine);
    }
  },
  O8: () => {
    for (const status of ["live", "rest"] as const) {
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat: "in", status }), ...asChar }))).toBe("ok");
      expect(r(worldCan(v("member"), "msg.send", { ...w({ seat: "gm", status }), as: "gm", done: false }))).toBe("ok");
      expect(r(worldCan(v("member"), "world.enter", w({ seat: "in", status })))).toBe("ok");
    }
  },
  O9: () => {
    const t = w({ seat: "in", status: "done" });
    expect(r(worldCan(v("member"), "msg.send", { ...t, ...asChar }))).toBe("blocked:world_done");
    expect(r(worldCan(v("member"), "msg.send", { ...t, seat: "gm", as: "gm", done: false }))).toBe("blocked:world_done");
    expect(r(worldCan(v("member"), "room.manage", { ...t, made: true, by_gm: false }))).toBe("blocked:world_done");
    expect(r(worldCan(v("member"), "room.create", { ...t, alive: 1 }))).toBe("hidden");
    expect(r(worldCan(v("member"), "world.enter", t)), "읽기는 그대로").toBe("ok");
  },
};

describe("정답지 — 세계형 W2-① (can)", () => {
  const mine = SHEET.filter((l) => l.since === "W2-1" && l.via.includes("can"));
  it("정답지의 can 줄과 해 보는 일이 빠짐없이 맞아요", () => expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort()));
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", (id) => PROBES[id]!());

  it("준비 중인 세계에는 GM도 아직 들어갈 화면이 없어요 · 방의 일도 모두 안 보임", () => {
    const t = w({ seat: "gm", status: "prep" });
    for (const a of [worldCan(v("owner"), "world.enter", t), worldCan(v("owner"), "room.create", { ...t, alive: 1 }), worldCan(v("owner"), "room.manage", { ...t, made: true, by_gm: true }), worldCan(v("owner"), "msg.send", { ...t, as: "gm", done: false })]) expect(r(a)).toBe("hidden");
  });

  it("방을 읽는 차례: GM 쪽 → 모두 → 그 방에 든 사람 · 홈 주인의 예외는 없어요 · 구경이 '안 됨'이면 밖에서는 0", () => {
    expect(readRoom(v("owner"), { ...w(), mode: "members", in: false })).toBe(false);
    expect(readRoom(v("owner"), { ...w(), mode: "all", in: false })).toBe(true);
    expect(readRoom(v("member"), { ...w({ seat: "in" }), mode: "members", in: true })).toBe(true);
    expect(readRoom(v("member"), { ...w({ seat: "in" }), mode: "members", in: false })).toBe(false);
    expect(readRoom(v("member"), { ...w({ seat: "cogm" }), mode: "members", in: false })).toBe(true);
    for (const role of ROLES) for (const seat of [null, "invited"] as Seat[]) expect(insideWorld(v(role), w({ seat, spec: "no" })), `${role} ${seat}`).toBe(false);
  });

  it("한 방의 끝은 한 번에 잠글 수 있는 캐릭터 수보다 작고, 화면 글의 숫자는 설정값에서 와요", () => {
    expect(ROOM_LIMITS.chars).toBeLessThanOrEqual(LOCK_MAX.chars);
    expect(PT.tooLong).toContain(MSG_MAX.toLocaleString("ko-KR"));
  });
});

describe("플레이 화면의 '무엇을 보여 줄까'", () => {
  const ch = (id: string, o: Partial<PlayChar> = {}): PlayChar => ({ id, name: id, pic: null, mine: false, body: "ok", gone: false, stats: {}, traits: {}, face: NO_FACE, ...o });
  const rm = (id: string, o: Partial<PlayRoom> = {}): PlayRoom => ({ id, name: id, mode: "all", hidden: false, done_at: null, last_at: "", chars: [], by: null, by_gm: false, mine: false, manage: false, unread: 0, place: null, move: false, tz: "", ...o });
  const view = (o: Partial<PlayView> = {}, status: PlayView["world"]["status"] = "live"): PlayView => ({
    world: { id: "w", board: "b", name: "세계", design: designDefault(), status, sys_name: "시스템", sys_pic: { t: "mark" }, sys_face: null },
    gm: false, joined: true, panes: { dex: false, quest: false, craft: false, farm: false, base: false, storage: false, letter: false, comm: false, growth: false, pet: false, bond: false }, rules: RULES_0, chars: [ch("a", { mine: true }), ch("d", { mine: true, body: "dead" }), ch("x")], rooms: [], slots: [], create: true, prefs: null, heals: [], pair: null, revive: { mode: "off", hp: 50, fresh: true }, lab: false, bgm: { world: null, rooms: {} }, day: { n: 1, rules: DAY_RULES_0 }, ...o,
  });
  const at = (id: string, when: string, o: Partial<MsgLine> = {}): MsgLine => ({ id, kind: "chat", by: "char", char: "a", name: "a", text: id, scope: "room", at: when, edited: false, gone: null, rev: null, to: [], dice: null, trade: null, media: [], ...o });

  it("왜 못 쓰나: 완결 → 완료 → 사망 → 방에 없음 → 구경 · 쓸 수 있으면 없음", () => {
    const v0 = view();
    expect(closedOf(v0, rm("r", { chars: ["a", "x"] }))).toBeNull();
    expect(closedOf(v0, rm("r", { chars: ["d"] }))).toBe("dead");
    expect(closedOf(v0, rm("r", { chars: ["x"] }))).toBe("out");
    expect(closedOf(v0, rm("r", { chars: ["a"], done_at: "2026-11-05" }))).toBe("done");
    expect(closedOf(view({}, "done"), rm("r", { chars: ["a"] }))).toBe("world");
    expect(closedOf(view({ joined: false, chars: [ch("x")] }), rm("r", { chars: ["x"] }))).toBe("watch");
    expect(speakersOf(v0, rm("r", { chars: ["d", "x", "a"] })).map((c) => c.id)).toEqual(["a"]);
    expect([canGmSay(view({ gm: true }), rm("r")), canGmSay(view({ gm: true }), rm("r", { done_at: "x" })), canGmSay(v0, rm("r"))]).toEqual([true, false, false]);
    expect([badgeOf(v0), badgeOf(view({ chars: [ch("d", { mine: true, body: "dead" })] })), badgeOf(view({ joined: false })), badgeOf(view({ gm: true })), badgeOf(view({}, "done"))]).toEqual(["참여 중", "관전 중", "구경 중", "GM", "완결 · 읽기만"]);
  });

  it("처음에 열 방: 주소의 방 → 쓸 수 있는 방 → 내가 든 방 → 진행 중 → 아무 방", () => {
    const rooms = [rm("done", { done_at: "x", chars: ["a"] }), rm("other", { chars: ["x"] }), rm("dead", { chars: ["d"] }), rm("mine", { chars: ["a"] })];
    expect(pickRoom(view({ rooms }), "done")!.id).toBe("done");
    expect(pickRoom(view({ rooms }), "no-such")!.id).toBe("mine");
    expect(pickRoom(view({ rooms: rooms.slice(0, 3) }), "")!.id).toBe("dead");
    expect(pickRoom(view({ rooms: rooms.slice(0, 2) }), "")!.id).toBe("other");
    expect(pickRoom(view({ rooms: rooms.slice(0, 1) }), "")!.id).toBe("done");
    expect(pickRoom(view(), "")).toBeNull();
  });

  it("글 합치기: 같은 줄은 새것으로 · 때의 차례로 / 날짜 줄은 홈 시간대로 바뀔 때만", () => {
    const l = mergeLines([at("1", "2026-11-05T14:59:00.000Z"), at("3", "2026-11-05T15:10:00.000Z")], [at("2", "2026-11-05T15:00:00.000Z"), at("3", "2026-11-05T15:10:00.000Z", { text: "고침" })]);
    expect(l.map((x) => x.text)).toEqual(["1", "2", "고침"]);
    expect(l.map((_, i) => dayBefore(l, i))).toEqual(["11월 5일", "11월 6일", null]);
    expect([isMine(view(), l[0]!), isMine(view(), at("9", "", { char: "x" })), isMine(view(), at("9", "", { by: "acct", char: null }))]).toEqual([true, false, false]);
  });

  it("글자 수는 끝에 가까울 때만 보여 주고, 이모지도 한 글자로 세요", () => {
    expect([nearMax("가".repeat(100)), nearMax("가".repeat(MSG_MAX)), tooLong("😀".repeat(MSG_MAX)), tooLong("가".repeat(MSG_MAX + 1))]).toEqual([false, true, false, true]);
  });

  it("주소: 폰에서 홈의 머리줄 · 아래 탭을 접는 화면이에요", () => {
    expect(ROUTES.worldPlay("b 1", "w/2", "r")).toBe("/b/b%201/w%2F2/play?r=r");
    expect(isWritePath(ROUTES.worldPlay("b", "w"))).toBe(true);
    expect(isWritePath(ROUTES.worldLists("b", "w"))).toBe(true);
    expect(isWritePath(ROUTES.worldChar("b", "w"))).toBe(false);
  });
});
