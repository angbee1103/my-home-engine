import { describe, expect, it } from "vitest";
import { DAY_RULES_0 } from "@/lib/world/day";
import { NO_FACE } from "@/lib/world/bag";
import type { Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { worldCan, type MsgTarget } from "@/lib/world/can";
import { designDefault } from "@/lib/world/design";
import { diceLine, diceText, parseDice, readAsk, readDice, rollDice, type DiceCard } from "@/lib/world/dice";
import { SEATS, type Seat } from "@/lib/world/keys";
import { DICE, MSG_EDIT_H, MSG_PHOTOS, UNREAD } from "@/lib/world/limits";
import { readFix, readMsg } from "@/lib/world/live";
import { readMedia } from "@/lib/world/media";
import { callsIn, lineActs, mergeLines, newer, pinned, putFix, sameSend, unreadText } from "@/lib/world/play";
import { RULES_0 } from "@/lib/world/rules";
import type { MsgLine, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";

/** 세계형 W2-③ — 고치기 · 지우기 · 주사위의 권한(정답지의 can 줄)과 화면의 셈 */
const all = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;
const v = (role: Role): Viewer => ({ id: role === "guest" ? null : `u-${role}`, role, delegate: all, keepLogin: true });
const ROLES: Role[] = ["guest", "pending", "world_only", "member", "co", "owner"];
const INSIDE = ["world_only", "member", "co", "owner"];
const MEMBERS = ["member", "co", "owner"];
const m = (o: Partial<MsgTarget> = {}): MsgTarget => ({ status: "live", seat: "in", spec: "guest", join: "all", board_view: "all", max: 10, n: 0, per_char: 0, mine: 0, done: false, kind: "chat", own: true, in_room: true, body: "ok", late: false, gone: false, ...o });
const r = (a: { result: string; reason?: string }) => (a.reason ? `${a.result}:${a.reason}` : a.result);
const isGm = (role: Role, seat: Seat) => (seat === "gm" || seat === "cogm") && MEMBERS.includes(role);
const everyone = (fn: (role: Role, seat: Seat) => void) => {
  for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[]) fn(role, seat);
};

const PROBES: Record<string, () => void> = {
  O6: () => {
    everyone((role, seat) => {
      for (const kind of ["acct", "sys", "dice"]) expect(r(worldCan(v(role), "msg.edit", m({ seat, kind }))), `${role} ${seat} ${kind}`).toBe("hidden");
      expect(r(worldCan(v(role), "msg.edit", m({ seat, own: false }))), `${role} ${seat}`).toBe("hidden");
      expect(r(worldCan(v(role), "msg.edit", m({ seat }))), `${role} ${seat} 내 글`).toBe(isGm(role, seat) || (seat === "in" && INSIDE.includes(role)) ? "ok" : "hidden");
    });
    expect(r(worldCan(v("member"), "msg.edit", m({ in_room: false })))).toBe("blocked:not_in_room");
    expect(r(worldCan(v("member"), "msg.edit", m({ body: "dead" })))).toBe("blocked:char_dead");
    expect(r(worldCan(v("member"), "msg.edit", m({ gone: true })))).toBe("blocked:msg_gone");
  },
  "O6-late": () => {
    expect(r(worldCan(v("member"), "msg.edit", m({ late: true })))).toBe("blocked:edit_late");
    expect(r(worldCan(v("member"), "msg.delete", m({ late: true })))).toBe("ok");
    for (const seat of ["gm", "cogm"] as Seat[]) expect(r(worldCan(v("member"), "msg.edit", m({ late: true, seat })))).toBe("ok");
  },
  "O6-closed": () => {
    for (const action of ["msg.edit", "msg.delete"] as const) for (const seat of ["in", "gm"] as Seat[]) {
      expect(r(worldCan(v("member"), action, m({ seat, done: true })))).toBe("blocked:room_done");
      expect(r(worldCan(v("member"), action, m({ seat, status: "done" })))).toBe("blocked:world_done");
      expect(r(worldCan(v("member"), action, m({ seat, status: "prep" })))).toBe("hidden");
    }
  },
  O7: () => {
    for (const seat of ["gm", "cogm"] as Seat[]) for (const kind of ["chat", "acct", "dice"]) {
      expect(r(worldCan(v("member"), "msg.edit", m({ seat, own: false, kind }))), `${seat} ${kind}`).toBe("hidden");
      expect(r(worldCan(v("member"), "msg.delete", m({ seat, own: false, kind }))), `${seat} ${kind}`).toBe("ok");
    }
    expect(r(worldCan(v("member"), "msg.delete", m({ seat: "gm", kind: "sys" }))), "시스템 줄은 아무도").toBe("hidden");
  },
  "O7-del": () =>
    everyone((role, seat) => {
      if (isGm(role, seat)) return;
      expect(r(worldCan(v(role), "msg.delete", m({ seat, own: false }))), `${role} ${seat} 남의 글`).toBe("hidden");
      expect(r(worldCan(v(role), "msg.delete", m({ seat, kind: "dice" }))), `${role} ${seat} 내 주사위`).toBe("hidden");
    }),
};

describe("정답지 — 세계형 W2-③ (can)", () => {
  const mine = SHEET.filter((l) => l.since === "W2-3" && l.via.includes("can"));
  it("정답지의 can 줄과 해 보는 일이 빠짐없이 맞아요", () => expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort()));
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", (id) => PROBES[id]!());

  it("비밀 주사위 공개는 굴린 사람만 — GM도 남의 것은 안 돼요", () => {
    expect(r(worldCan(v("member"), "dice.open", m({ kind: "dice" })))).toBe("ok");
    for (const seat of ["in", "gm", "cogm"] as Seat[]) expect(r(worldCan(v("member"), "dice.open", m({ kind: "dice", own: false, seat })))).toBe("hidden");
    expect(r(worldCan(v("member"), "dice.open", m({ kind: "chat" })))).toBe("hidden");
  });
});

describe("주사위", () => {
  it.each([
    ["2d6", { t: "num", n: 2, s: 6, m: 0 }, false],
    ["d20", { t: "num", n: 1, s: 20, m: 0 }, false],
    [" 3D10 + 5 ", { t: "num", n: 3, s: 10, m: 5 }, false],
    ["1d6-2", { t: "num", n: 1, s: 6, m: -2 }, false],
    ["비밀 2d6", { t: "num", n: 2, s: 6, m: 0 }, true],
    ["s2d6", { t: "num", n: 2, s: 6, m: 0 }, true],
    ["choice[가, 나,다]", { t: "pick", items: ["가", "나", "다"] }, false],
    ["선택[왼쪽,오른쪽]", { t: "pick", items: ["왼쪽", "오른쪽"] }, false],
    ["/choice 왼쪽 문, 오른쪽 문", { t: "pick", items: ["왼쪽 문", "오른쪽 문"] }, false],
    ["yn", { t: "yn" }, false],
    ["비밀 예아니오", { t: "yn" }, true],
  ])("글로 치는 명령 %s", (text, ask, secret) => expect(parseDice(text)).toEqual({ ask, secret }));

  it.each(["", "2d6 굴릴게", "나는 2d6", "0d6", "99d6", "2d1", "2d", "d", "choice[하나]", "choice", "선택", "yes", "s", "비밀", "2d6+9999", "안녕하세요"])("대화 속의 글 '%s'은 그냥 글이에요", (text) => expect(parseDice(text)).toBeNull());

  it("보이는 글: 무엇을 · 계산 · 결과", () => {
    const seal = { v: 1 as const, secret: false, opened: false };
    expect(diceText({ ...seal, t: "num", n: 2, s: 6, m: 1, rolls: [3, 4] })).toEqual({ what: "2d6+1", calc: "[3, 4] + 1", result: "8" });
    expect(diceText({ ...seal, t: "num", n: 1, s: 20, m: 0, rolls: [17] })).toEqual({ what: "1d20", calc: "", result: "17" });
    expect(diceText({ ...seal, t: "num", n: 1, s: 6, m: -2, rolls: [1] }).result).toBe("-1");
    expect(diceLine({ ...seal, t: "pick", items: ["가", "나"], at: 1 })).toBe("선택지 · 가 · 나 = 나");
    expect(diceLine({ ...seal, t: "yn", yes: true })).toBe("예 · 아니오 = 예");
  });

  it("굴린 값은 늘 범위 안 · 저장한 것을 그대로 다시 읽어요 · 결과를 고친 카드는 못 읽어요", () => {
    let x = 7;
    const pick = (n: number) => (x = (x * 48271) % 2147483647) % n;
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const c = rollDice({ t: "num", n: 2, s: 6, m: 0 }, i % 2 === 0, pick) as Extract<DiceCard, { t: "num" }>;
      for (const k of c.rolls) seen.add(k);
      expect(readDice(JSON.parse(JSON.stringify(c)))).toEqual(c);
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    const c = rollDice({ t: "num", n: 2, s: 6, m: 0 }, false, pick);
    for (const o of [{ rolls: [7, 1] }, { rolls: [1] }, { rolls: "x" }, { n: 3 }, { t: "x" }]) expect(readDice({ ...c, ...o })).toBeNull();
    expect(readDice({ v: 1, t: "pick", items: ["가", "나"], at: 2 })).toBeNull();
    expect(readAsk({ t: "pick", items: Array(DICE.items.max + 1).fill("가") })).toBeNull();
  });
});

describe("대화의 줄", () => {
  const T = (s: number) => new Date(Date.UTC(2026, 10, 5, 12, 0, s)).toISOString();
  const at = (id: string, s: number, o: Partial<MsgLine> = {}): MsgLine => ({ id, kind: "chat", by: "char", char: "a", name: "a", text: id, scope: "room", at: T(s), edited: false, gone: null, rev: null, to: [], dice: null, trade: null, media: [], ...o });

  it("늦게 온 옛 모습이 고친 글을 덮지 않아요 · 같은 모습이면 받는 이를 합쳐요", () => {
    const [old, v1, v2] = [at("m", 1), at("m", 1, { text: "고침 1", rev: T(5) }), at("m", 1, { text: "고침 2", rev: T(6) })];
    for (const seq of [[old, v1, v2], [v2, old, v1], [v1, v2, old]]) expect(seq.reduce<MsgLine[]>((a, l) => mergeLines(a, [l]), [])).toEqual([v2]);
    expect(newer(at("w", 1, { to: ["x"] }), at("w", 1, { to: ["y"] })).to).toEqual(["x", "y"]);
    // 지운 뒤에 늦게 온 원래 글이 되살아나지 않아요
    expect(mergeLines([at("m", 1, { text: "", gone: "self", rev: T(9) })], [old])[0]!.gone).toBe("self");
  });

  it("바뀐 줄: 받아 둔 구간 밖의 줄은 끼워 넣지 않아요(빈틈이 생기지 않게)", () => {
    const have = [at("b", 10), at("c", 12)];
    const ids = (l: MsgLine, more: boolean) => putFix(have, more, l).map((x) => x.id);
    expect(ids(at("a", 5, { rev: T(20) }), true)).toEqual(["b", "c"]);
    expect(ids(at("a", 5, { rev: T(20) }), false)).toEqual(["a", "b", "c"]);
    expect(ids(at("d", 11, { rev: T(20) }), true)).toEqual(["b", "d", "c"]);
    expect(putFix(have, true, at("b", 10, { text: "고침", rev: T(20) }))[0]!.text).toBe("고침");
  });

  it("채널로 온 값은 아는 칸만 · 바뀐 때가 없는 '바뀐 줄'은 안 받아요", () => {
    const l = at("m", 1);
    expect(readMsg({ ...l, evil: "<b>", author_id: "x" })).toEqual(l);
    expect(readFix({ l })).toBeNull();
    expect(readFix({ l: { ...l, rev: T(3) } })?.rev).toBe(T(3));
    for (const o of [{ to: "x" }, { to: [1] }, { scope: "모두" }, { edited: 1 }, { text: null }]) expect(readMsg({ ...l, ...o }), JSON.stringify(o)).toBeNull();
    expect(readMsg({ ...l, kind: "chat", dice: { v: 1, t: "yn", yes: true } })?.dice).toBeNull();
  });

  it("사진과 영상: 모르는 모양은 빼고 · 사진은 정한 수까지 · 영상은 하나만", () => {
    const img = (file: string) => ({ t: "img", file, w: 10, h: 20 });
    expect(readMedia([img("a"), { t: "x", file: "b" }, { t: "img" }, null, { ...img("c"), url: "http://evil" }])).toEqual([img("a"), img("c")]);
    expect(readMedia(Array.from({ length: 9 }, (_, i) => img(`f${i}`))).length).toBe(MSG_PHOTOS);
    expect(readMedia([img("a"), { t: "video", file: "v", w: 1, h: 1 }])).toEqual([{ t: "video", file: "v", w: 1, h: 1 }]);
    for (const x of [null, "x", {}, 3]) expect(readMedia(x)).toEqual([]);
  });

  it("@이름: 긴 이름부터 · 뒤에 조사가 붙어도 · 같은 사람은 한 번", () => {
    const cs = [{ id: "1", name: "박" }, { id: "2", name: "박웅" }, { id: "3", name: "김 하나" }];
    expect(callsIn("@박웅아 @박 봤어? @박웅!", cs)).toEqual(["2", "1"]);
    expect(callsIn("@김 하나는 어디", cs)).toEqual(["3"]);
    expect(callsIn("박웅 mail@example", cs)).toEqual([]);
    expect(callsIn("@", [{ id: "x", name: "" }])).toEqual([]);
  });

  const ch = (id: string, o: Partial<PlayChar> = {}): PlayChar => ({ id, name: id, pic: null, mine: false, body: "ok", gone: false, stats: {}, traits: {}, face: NO_FACE, ...o });
  const rm = (id: string, o: Partial<PlayRoom> = {}): PlayRoom => ({ id, name: id, mode: "all", hidden: false, done_at: null, last_at: "", chars: ["a", "x"], by: null, by_gm: false, mine: false, manage: false, unread: 0, place: null, move: false, tz: "", ...o });
  const view = (o: Partial<PlayView> = {}, status: PlayView["world"]["status"] = "live"): PlayView => ({
    world: { id: "w", board: "b", name: "세계", design: designDefault(), status, sys_name: "시스템", sys_pic: { t: "mark" }, sys_face: null },
    gm: false, joined: true, panes: { dex: false, quest: false, craft: false, farm: false, base: false, storage: false, letter: false, comm: false, growth: false, pet: false, bond: false }, rules: RULES_0, chars: [ch("a", { mine: true }), ch("d", { mine: true, body: "dead" }), ch("x")], rooms: [], slots: [], create: true, prefs: null, heals: [], pair: null, revive: { mode: "off", hp: 50, fresh: true }, lab: false, bgm: { world: null, rooms: {} }, day: { n: 1, rules: DAY_RULES_0 }, ...o,
  });

  it("줄에 그릴 버튼: 내 글 = 고치기 · 지우기 / 24시간 뒤 = 지우기만 / 남의 글 = GM만 지우기 / 시스템 줄 · 지운 줄 · 닫힌 방 = 없음", () => {
    const now = Date.parse(T(0));
    const later = now + MSG_EDIT_H * 3600_000 + 60_000;
    const acts = (l: MsgLine, o: { v?: PlayView; r?: PlayRoom; now?: number } = {}) => {
      const a = lineActs(o.v ?? view(), o.r ?? rm("r"), l, o.now ?? now);
      return [a.edit && "edit", a.del, a.open && "open"].filter(Boolean).join(" ");
    };
    const gm = view({ gm: true });
    const dice = at("d", 1, { kind: "dice", scope: "chars" });
    expect(acts(at("m", 1))).toBe("edit self");
    expect(acts(at("m", 1), { now: later })).toBe("self");
    expect(acts(at("m", 1), { now: later, v: gm }), "GM 쪽의 자기 캐릭터").toBe("edit self");
    expect(acts(at("m", 1, { char: "x" }))).toBe("");
    expect(acts(at("m", 1, { char: "x" }), { v: gm })).toBe("gm");
    expect([acts(dice), acts({ ...dice, scope: "room" }), acts(dice, { v: gm })]).toEqual(["open", "", "gm open"]);
    expect(acts(at("s", 1, { kind: "sys", by: null, char: null }), { v: gm })).toBe("");
    expect(acts(at("m", 1, { gone: "self" }), { v: gm })).toBe("");
    for (const o of [{ r: rm("r", { done_at: T(0) }) }, { v: view({}, "done") }, { r: rm("r", { chars: ["x"] }) }]) expect(acts(at("m", 1), o)).toBe("");
    expect(acts(at("m", 1, { char: "d" }), { r: rm("r", { chars: ["d"] }) }), "사망한 캐릭터").toBe("");
  });

  it("고정한 방은 고정한 차례로 맨 위 · 안 읽은 수는 99+까지 · 받는 이나 사진이 다르면 다른 글이에요", () => {
    expect(pinned([rm("1"), rm("2"), rm("3")], ["3", "없는 방", "1"]).map((x) => x.id)).toEqual(["3", "1", "2"]);
    expect([unreadText(1), unreadText(UNREAD.max - 1), unreadText(UNREAD.max), unreadText(9999)]).toEqual(["1", "99", "99+", "99+"]);
    const as = { t: "acct" as const };
    expect(new Set([sameSend("r", as, "x"), sameSend("r", as, "x", { to: ["a"] }), sameSend("r", as, "x", { media: ["f"] })]).size).toBe(3);
  });
});
