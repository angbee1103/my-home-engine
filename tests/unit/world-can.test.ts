import { describe, expect, it } from "vitest";
import { can } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { seeWorld, watchWorld, worldCan, type WorldTarget } from "@/lib/world/can";
import { contrast, designDefault, designVars, readDesign, PALETTE_COLORS } from "@/lib/world/design";
import { bodyText, checkField, checkWorldHome, lineText, sameValue, worldName, worldNameKey } from "@/lib/world/input";
import { SEATS, STATUS_NEXT, WORLD_PALETTES, WORLD_SPEC, WORLD_STATUS, type Seat } from "@/lib/world/keys";
import { SHEET } from "../access/sheet";

/** 정답지 — 세계형 W1-① · W1-②의 can 줄(세계 쪽 권한 함수 lib/world/can.ts · 홈 쪽 can.ts의 세계 줄) + 값 검사 · 디자인 */
const all = (on: boolean) => Object.fromEntries(DELEGATE_KEYS.map((k) => [k, on])) as Record<DelegateKey, boolean>;
const v = (role: Role, on = true): Viewer => ({ id: role === "guest" ? null : `u-${role}`, role, delegate: all(on), keepLogin: true });
const ROLES: Role[] = ["guest", "pending", "world_only", "member", "co", "owner"];
const w = (o: Partial<WorldTarget> = {}): WorldTarget => ({ status: "live", seat: null, spec: "no", join: "all", board_view: "all", max: 10, n: 0, per_char: 0, mine: 0, allow_copy: false, ...o });
const r = (a: { result: string; reason?: string }) => (a.reason ? `${a.result}:${a.reason}` : a.result);

const PROBES: Record<string, () => void> = {
  M7: () => {
    const who = (makers: "owner" | "co" | "member") => ROLES.filter((x) => worldCan(v(x), "world.create", { makers }).result === "ok");
    expect([who("member"), who("co"), who("owner")]).toEqual([["member", "co", "owner"], ["co", "owner"], ["owner"]]);
  },
  M9: () => {
    const m = v("member");
    expect(r(worldCan(m, "world.join", w()))).toBe("ok");
    for (const status of ["prep", "done"] as const) expect(r(worldCan(m, "world.join", w({ status, seat: "invited" }))), status).toBe("hidden");
    expect(r(worldCan(m, "world.join", w({ n: 10 })))).toBe("blocked:full");
    expect(r(worldCan(m, "world.join", w({ seat: "in", n: 10 }))), "이미 들어와 있으면 자리가 아니라 캐릭터 수").toBe("ok");
    expect(r(worldCan(m, "world.join", w({ seat: "in", per_char: 2, mine: 2 })))).toBe("blocked:char_full");
    expect(r(worldCan(m, "world.join", w({ join: "invite" })))).toBe("hidden");
    expect(r(worldCan(m, "world.join", w({ join: "invite", seat: "invited" })))).toBe("ok");
    // 세계 전용 멤버는 "누구나 참여"여도 초대가 있어야 · 손님 쪽은 늘 안 보임
    expect(r(worldCan(v("world_only"), "world.join", w({ spec: "guest" })))).toBe("hidden");
    expect(r(worldCan(v("world_only"), "world.join", w({ seat: "invited" })))).toBe("ok");
    for (const x of ["guest", "pending"] as const) expect(r(worldCan(v(x), "world.join", w({ spec: "guest" }))), x).toBe("hidden");
  },
  "M12-purge": () => {
    const t = { kind: "world" as const, deleted_by: "u-member", author_id: null, author_is_owner: false, prep: false };
    expect(ROLES.filter((x) => can(v(x), "trash.purge", t).result === "ok")).toEqual(["owner"]);
    expect(ROLES.filter((x) => can(v(x), "trash.restore", t).result === "ok"), "지운 본인 · 맡은 공동 작성자 · 주인").toEqual(["member", "co", "owner"]);
    expect(can(v("co", false), "trash.see", t).result).toBe("notfound");
  },
  M13: () => {
    const t = { kind: "world" as const, deleted_by: "u-member", author_id: null, author_is_owner: false, prep: true };
    expect(ROLES.filter((x) => can(v(x), "trash.see", t).result === "ok")).toEqual(["member", "owner"]);
  },
  M17: () => expect(ROLES.filter((x) => worldCan(v(x), "world.owner", null).result === "ok")).toEqual(["owner"]),
  "O1-save": () => {
    for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[]) expect(worldCan(v(role), "world.config", w({ seat })).result === "ok", `${role} ${seat}`).toBe((seat === "gm" || seat === "cogm") && ["member", "co", "owner"].includes(role));
  },
  "O1-status": () => {
    for (const seat of ["in", "invited", null] as Seat[]) expect(r(worldCan(v("owner"), "world.status", w({ seat })))).toBe("hidden");
    for (const from of WORLD_STATUS) for (const to of WORLD_STATUS) expect(worldCan(v("member"), "world.status", { ...w({ seat: "cogm", status: from }), to }).result === "ok", `${from} → ${to}`).toBe(STATUS_NEXT[from].includes(to));
    expect(WORLD_STATUS.some((s) => STATUS_NEXT[s].includes("prep")), "준비 중으로 가는 길 0").toBe(false);
  },
  O2: () => expect(r(worldCan(v("co"), "gm.transfer", w({ seat: "cogm" })))).toBe("hidden"),
  "O2-cogm": () => expect(r(worldCan(v("co"), "cogm.manage", w({ seat: "cogm" })))).toBe("hidden"),
  "O2-delete": () => expect(r(worldCan(v("co"), "world.delete", w({ seat: "cogm" })))).toBe("hidden"),
  O10: () => {
    const copy = (role: Role, seat: Seat, allow_copy: boolean, makers: "owner" | "co" | "member" = "member") => r(worldCan(v(role), "world.copy", { ...w({ seat, allow_copy }), makers }));
    expect(copy("member", "in", false)).toBe("hidden");
    expect(copy("member", "in", true)).toBe("ok");
    expect(copy("member", null, true), "스스로 나간 사람(줄이 없음)").toBe("hidden");
    expect(copy("world_only", "in", true), "세계 전용 멤버").toBe("hidden");
    expect(copy("member", "gm", false), "GM은 늘").toBe("ok");
    expect(copy("member", "gm", false, "co"), "새 세계를 만들 수 없는 사람").toBe("hidden");
  },
  M6: () => {
    expect(r(worldCan(v("world_only"), "world.join", w({ seat: "invited" })))).toBe("ok");
    for (const join of ["all", "invite"] as const) for (const spec of WORLD_SPEC) expect(r(worldCan(v("world_only"), "world.join", w({ join, spec }))), `${join} ${spec}`).toBe("hidden");
  },
  M8: () => {
    for (const role of ["world_only", "member", "owner"] as const) {
      expect(seeWorld(v(role), w({ seat: "invited" })), role).toBe(true);
      expect(watchWorld(v(role), w({ seat: "invited" })), `${role}의 안`).toBe(false);
    }
  },
  M15: () => {
    for (const role of ROLES) for (const seat of [...SEATS, null] as Seat[]) expect(worldCan(v(role), "world.invite", w({ seat })).result === "ok", `${role} ${seat}`).toBe((seat === "gm" || seat === "cogm") && ["member", "co", "owner"].includes(role));
  },
  M18: () => {
    for (const seat of ["gm", "cogm"] as const) {
      expect(r(worldCan(v("member"), "world.invite", w({ seat, status: "prep" })))).toBe("blocked:not_started");
      expect(r(worldCan(v("member"), "world.invite", w({ seat, status: "done" })))).toBe("hidden");
      expect(r(worldCan(v("member"), "world.invite", w({ seat, status: "rest" })))).toBe("ok");
    }
    expect(r(worldCan(v("owner"), "world.invite", w({ status: "prep" }))), "GM이 아닌 주인").toBe("hidden");
  },
  Y28: () => {
    for (const seat of ["in", "invited", null] as Seat[]) expect(r(worldCan(v("owner"), "world.invite", w({ seat })))).toBe("hidden");
  },
  Y30: () => {
    const t = { id: "x", role: "member" as const, to: "world_only" as const };
    const who = (on: boolean, act: () => (x: Viewer) => { result: string }) => ROLES.filter((x) => act()(v(x, on)).result === "ok");
    expect(who(true, () => (x) => can(x, "member.role", { ...t, world_on: true }))).toEqual(["co", "owner"]);
    expect(who(false, () => (x) => can(x, "member.role", { ...t, world_on: true }))).toEqual(["owner"]);
    expect(who(true, () => (x) => can(x, "member.role", t)), "세계형을 안 쓰는 홈").toEqual([]);
    expect(who(true, () => (x) => can(x, "join.approve", { to: "world_only", world_on: true }))).toEqual(["co", "owner"]);
    expect(who(true, () => (x) => can(x, "join.approve", { to: "world_only" }))).toEqual([]);
    expect(can(v("co"), "member.role", { ...t, role: "co", world_on: true }).result, "다른 공동 작성자").toBe("hidden");
    // 홈 멤버로 올리기 = 두 스위치 다
    const only = (...ks: DelegateKey[]): Viewer => ({ ...v("co", false), delegate: { ...all(false), ...Object.fromEntries(ks.map((k) => [k, true])) } });
    expect([only("world"), only("members"), only("world", "members")].map((x) => can(x, "world.promote").result)).toEqual(["hidden", "hidden", "ok"]);
    expect(ROLES.filter((x) => can(v(x), "world.promote").result === "ok")).toEqual(["co", "owner"]);
  },
  Y17: () => {
    expect(ROLES.filter((x) => can(v(x), "home.world_config").result === "ok")).toEqual(["co", "owner"]);
    expect(can(v("co", false), "home.world_config").result).toBe("hidden");
  },
};

describe("정답지 — 세계형 W1-① · W1-② (can)", () => {
  const mine = SHEET.filter((l) => ["W1-1", "W1-2"].includes(l.since) && l.via.includes("can"));
  it("정답지의 can 줄과 해 보는 일이 빠짐없이 맞아요", () => expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort()));
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", (id) => PROBES[id]!());
});

describe("세계를 보는 일곱 차례(D6a 9-1)", () => {
  it("주인도 남의 준비 중 세계는 못 봐요 · 구경은 게시판 범위를 안 넘어요 · 초대받은 사람은 게시판과 상관없이 봐요", () => {
    expect(seeWorld(v("owner"), w({ status: "prep", spec: "guest" }))).toBe(false);
    expect(seeWorld(v("member"), w({ status: "prep", seat: "cogm" }))).toBe(true);
    expect(seeWorld(v("guest"), w({ spec: "guest", board_view: "member" }))).toBe(false);
    expect(seeWorld(v("guest"), w({ spec: "guest" }))).toBe(true);
    expect(seeWorld(v("world_only"), w({ seat: "invited", board_view: "co" }))).toBe(true);
    expect(seeWorld(v("member"), w({ board_view: "co" }))).toBe(false);
    expect(seeWorld(v("pending"), w({ seat: "invited" })), "승인 대기는 손님과 같아요").toBe(false);
  });
  it("구경할 수 있으면 늘 볼 수 있어요(안이 겉보다 넓게 열리는 일 0)", () => {
    for (const role of ROLES) for (const status of WORLD_STATUS) for (const spec of WORLD_SPEC) for (const board_view of ["all", "member", "co"] as const) for (const seat of [...SEATS, null] as Seat[]) {
      const t = w({ status, spec, board_view, seat });
      if (watchWorld(v(role), t)) expect(seeWorld(v(role), t), JSON.stringify({ role, ...t })).toBe(true);
    }
  });
});

describe("값 검사 · 디자인", () => {
  it("이름 · 글: 조작 글자를 떼고 · 빈칸을 모으고 · 글자 수는 보이는 글자로 세요", () => {
    expect(worldName("  달빛 \n 여관 ")).toBe("달빛 여관");
    expect(worldName("가".repeat(20))).toBe("가".repeat(20));
    expect([worldName("가".repeat(21)), worldName("   "), worldName(3)]).toEqual([null, null, null]);
    const hidden = String.fromCharCode(0x202e) + "a" + String.fromCharCode(0x200b) + "b";
    expect(lineText(hidden, 5)).toBe("ab");
    expect(bodyText("한 줄\r\n두 줄\n\n", 20)).toBe("한 줄\n두 줄");
    expect(worldNameKey(" Moon  INN ")).toBe("moon inn");
  });
  it("세계 설정의 칸: 모르는 값은 거절 · 홈 설정도", () => {
    expect(checkField("notice", "")).toEqual({ value: "" });
    expect(checkField("one", "")).toBeNull();
    expect(checkField("pic", null)).toEqual({ value: null });
    expect(checkField("sys_pic", { t: "file", file: "f1", url: "x" })).toEqual({ value: { t: "file", file: "f1" } });
    // 맞춘 자리(손대지 않은 값이면 칸이 없어요 · 기본 마크에는 안 남아요)
    expect(checkField("sys_pic", { t: "file", file: "f1", crop: { zoom: 150, x: 10, y: 90, z: 1 } })).toEqual({ value: { t: "file", file: "f1", crop: { zoom: 150, x: 10, y: 90 } } });
    expect(checkField("sys_pic", { t: "pic", crop: { zoom: 100, x: 50, y: 50 } })).toEqual({ value: { t: "pic" } });
    expect(checkField("sys_pic", { t: "mark", crop: { zoom: 150, x: 10, y: 90 } })).toEqual({ value: { t: "mark" } });
    expect(checkWorldHome({ on: true, makers: "co" })).toEqual({ ok: true, value: { on: true, makers: "co" } });
    expect(checkWorldHome({})).toMatchObject({ ok: false });
    expect(checkWorldHome({ font: "comic" })).toEqual({ ok: false, field: "font" });
    expect(sameValue({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });
  it("디자인: 모르는 값은 처음 값으로 · 색 샘플 일곱은 글자가 읽혀요(본문 4.5)", () => {
    expect(readDesign({ style: "neon", pal: 3, cust: { bg: "url(x)" }, font: "plex" })).toEqual({ ...designDefault(), font: "plex" });
    for (const p of WORLD_PALETTES) {
      const c = PALETTE_COLORS[p];
      expect(contrast(c.tx, c.sf), p).toBeGreaterThanOrEqual(4.5);
      const vars = designVars({ ...designDefault(), pal: p });
      expect(contrast(vars["--w-on"]!, c.ac), `${p} 강조 버튼의 글자`).toBeGreaterThanOrEqual(3);
    }
  });
});
