import type { WorldDetail } from "@/lib/world/types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { FIELD_KEYS } from "@/lib/world/input";
import { SHEET } from "../access/sheet";
import { PEOPLE, peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";

/**
 * 정답지 — 세계형 W1-①(세계 · 사람 · 권한)의 줄을 서버 문과 "그 사람으로 내려가 읽기"에 해 봐요.
 * 줄마다 해 보는 일은 PROBES에 줄 번호로 있어요(정답지에 W1-1의 api · inner 줄이 있는데 여기 없으면 — 또는 거꾸로 — 떨어져요).
 * can 줄은 tests/unit/world-can.test.ts. 세계형은 가짜 문이 없어서(서버에만) 두 문을 견주지 않아요.
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const id = (who: Person) => PERSON_ID[who]!;
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const OFF = { ok: false, error: "blocked", reason: "world_off" };
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-key-${String(++seq).padStart(16, "0")}`;

let snap: Snap;
const browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const setDelegates = (spec: Parameters<typeof delegatesOf>[0]) => sql`update app.home_private set delegates = ${sql.json(delegatesOf(spec))}`;
const see = async (who: Person, w: string) => (await call(who, "w_get", w)).data as WorldDetail;
const world = async (w: string) => (await sql`select * from app.w_worlds where id = ${w}`)[0]!;
const noLeak = (n: string, body: unknown, who: string) => {
  for (const c of line(n).leak ?? []) expect(JSON.stringify(body), `${n} ${who}에게 ${c}`).not.toContain(c);
};

beforeAll(async () => {
  snap = await snapshotDb(sql);
});
beforeEach(async () => {
  await setDelegates("all");
  await seedWorlds(sql);
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const ALL_DOORS = (): [string, unknown[]][] => [
  ["w_list", [W.board]],
  ["w_get", [W.guest]],
  ["w_get", ["no-such"]],
  ["w_create", [{ board: W.board, name: "끈 홈" }, key()]],
  ["w_save", [W.guest, { one: { from: "", to: "x" } }, key()]],
  ["w_status", [W.guest, "live", "rest", key()]],
  ["w_gm_offer", [W.guest, id("member2"), key()]],
  ["w_gm_answer", [W.guest, true, key()]],
  ["w_cogm_set", [W.guest, id("co"), true, key()]],
  ["w_delete", [W.guest, "x", key()]],
  ["w_member_pick", [W.guest]],
];

const PROBES: Record<string, () => Promise<void>> = {
  M1: async () => {
    for (const who of peopleOf(line("M1"))) {
      if (who === "member2") continue; // 멤버 2는 공동 GM — 아래 M1-gm
      const r = await call(who, "w_get", W.prep);
      expect(r, who).toEqual(NONE);
    }
    // 공동 GM에서 빠지면 바로 없는 것처럼
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    expect(await call("member2", "w_get", W.prep)).toEqual(NONE);
  },
  "M1-list": async () => {
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    for (const who of peopleOf(line("M1-list"))) {
      const r = await call(who, "w_list", W.board);
      expect(r.ok, who).toBe(true);
      noLeak("M1-list", r, who);
    }
  },
  "M1-inner": async () => {
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    for (const who of peopleOf(line("M1-inner"))) {
      for (const [t, c] of [["w_worlds", "id"], ["w_world_private", "world_id"], ["w_world_people", "world_id"]] as const) {
        const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from ${tx(`app.${t}`)} where ${tx(c)} = ${W.prep}`);
        expect(got.kind === "rows" && got.rows.length, `${who} ${t}`).toBe(0);
      }
      const all = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from app.w_worlds`);
      noLeak("M1-inner", all, who);
      const priv = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from app.w_world_private`);
      const gmOf = who === "member2" ? [W.closed, W.guest] : [];
      expect(priv.kind === "rows" ? priv.rows.map((r) => r.world_id).sort() : [], `${who} 안쪽 설정`).toEqual([...gmOf].sort());
    }
  },
  "M1-gm": async () => {
    for (const who of ["member1", "member2"] as const) {
      const r = await call(who, "w_get", W.prep);
      expect(r.ok && (r.data as { seat: string }).seat, who).toBe(who === "member1" ? "gm" : "cogm");
      expect(JSON.stringify(await call(who, "w_list", W.board))).toContain("CANARY-W1");
    }
  },
  "M1-file": async () => {
    // 저장소를 안 붙인 시험이라 "읽을 수 있는 파일인가"만 봐요: GM은 주소를 만들려다 저장소가 없어서 멈추고, 나머지는 줄이 아예 없어요
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    const see = async (who: Person) => {
      const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select id from app.files where id = ${W.prepPic}`);
      return got.kind === "rows" ? got.rows.length : 0;
    };
    for (const who of peopleOf(line("M1-file"))) {
      expect(await see(who), who).toBe(0);
      expect(await call(who, "file_url", { file: W.prepPic }), who).toEqual(NONE);
    }
    expect(await see("member1")).toBe(1);
    await sql`update app.w_worlds set status = 'live' where id = ${W.prep}`;
    expect(await see("guest"), "진행을 시작하면 볼 수 있는 사람에게 열려요").toBe(1);
  },
  M2: async () => {
    const r = await call("owner", "w_owner_list");
    const rows = r.data as Record<string, unknown>[];
    const prep = rows.find((x) => x.id === W.prep)!;
    expect(Object.keys(prep).sort()).toEqual(["created_at", "gm", "id", "name", "status"]);
    expect(prep.status).toBe("prep");
    noLeak("M2", r, "owner");
    expect(rows.some((x) => x.id === W.trashed), "지운 세계는 목록에 없어요").toBe(false);
  },
  M3: async () => {
    for (const who of peopleOf(line("M3")))
      for (const w of [W.closed, W.memberOnly, W.invite]) {
        if (who === "world_only" && w === W.invite) continue; // 초대받은 세계
        expect(await call(who, "w_get", w), `${who} ${w}`).toEqual(NONE);
      }
    expect((await call("world_only", "w_get", W.invite)).ok, "이어진 세계는 봐요").toBe(true);
  },
  "M3-list": async () => {
    for (const who of peopleOf(line("M3-list"))) {
      const r = await call(who, "w_list", W.board);
      const ids = (r.data as { cards: { id: string }[] }).cards.map((c) => c.id).sort();
      expect(ids, who).toEqual([W.guest, W.orphan, ...(who === "world_only" ? [W.invite] : [])].sort());
      if (who !== "world_only") noLeak("M3-list", r, who);
      expect((r.data as { can_create: boolean }).can_create, who).toBe(false);
    }
  },
  M4: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed} and member_id = ${id("member2")}`;
    for (const who of peopleOf(line("M4"))) {
      const r = await call(who, "w_get", W.closed);
      expect(r.ok, who).toBe(true);
      const d = r.data as Record<string, unknown>;
      expect(d.gm_side, who).toBeNull();
      expect(d.faces).toEqual([{ nickname: expect.any(String), seat: "gm", me: false, chars: 0, names: null }]); // 초대만 받은 사람은 없어요
      const text = JSON.stringify(r);
      for (const c of ["CANARY-W2-RULES", id("member1"), id("co2"), "invited"]) expect(text, `${who} ${c}`).not.toContain(c);
    }
    const me = await call("co2", "w_get", W.closed);
    expect((me.data as { seat: string }).seat, "초대받은 본인은 알아요").toBe("invited");
  },
  M5: async () => {
    for (const who of peopleOf(line("M5"))) {
      expect(await call(who, "w_get", W.guestOnMemberBoard), who).toEqual(NONE);
      const l = await call(who, "w_list", W.boardMember);
      expect(l, `${who} 목록`).toEqual(NONE);
    }
    expect((await call("member2", "w_get", W.guestOnMemberBoard)).ok).toBe(true);
  },
  M7: async () => {
    for (const who of peopleOf(line("M7"))) expect(await call(who, "w_create", { board: W.board, name: `${who}의 세계` }, key()), who).toEqual(DENY);
    for (const [makers, ok, no] of [["member", ["member2", "co", "owner"], []], ["co", ["co", "owner"], ["member2"]], ["owner", ["owner"], ["member2", "co"]]] as const) {
      await sql`update app.w_home set makers = ${makers}`;
      for (const who of no) expect(await call(who, "w_create", { board: W.board, name: `${makers} ${who}` }, key()), `${makers} ${who}`).toEqual(DENY);
      for (const who of ok) expect((await call(who, "w_create", { board: W.board, name: `${makers} ${who}` }, key())).ok, `${makers} ${who}`).toBe(true);
    }
  },
  M10: async () => {
    await sql`update app.w_home set use_world = false`;
    for (const who of PEOPLE) {
      if (who === "left") continue;
      for (const [door, args] of ALL_DOORS()) {
        const r = await call(who, door, ...args);
        // 로그인이 꼭 있어야 하는 문은 손님에게 그보다 먼저 거절이에요
        expect([JSON.stringify(OFF), ...(who === "guest" ? [JSON.stringify(DENY)] : [])], `${who} ${door}`).toContain(JSON.stringify(r));
        noLeak("M10", r, who);
      }
      for (const t of ["w_worlds", "w_world_private", "w_world_people"]) {
        const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from ${tx(`app.${t}`)}`);
        expect(got.kind === "rows" && got.rows.length, `${who} ${t}`).toBe(0);
      }
    }
    expect((await sql`select count(*)::int as n from app.w_worlds`)[0]!.n, "자료는 그대로").toBe(9);
  },
  "M10-board": async () => {
    const has = async (who: Person, door: string) => JSON.stringify(await call(who, door)).includes(W.board);
    expect(await has("guest", "list_boards"), "켠 동안에는 메뉴에 있어요").toBe(true);
    await sql`update app.w_home set use_world = false`;
    for (const who of ["guest", "world_only", "member1", "co", "owner"] as const) expect(await has(who, "list_boards"), who).toBe(false);
    const admin = (await call("owner", "board_admin_list")).data as { id: string; world_on?: boolean }[];
    expect(admin.find((b) => b.id === W.board)?.world_on, "제어판 목록에는 꺼짐으로").toBe(false);
    expect(await call("member1", "get_board", W.board)).toEqual(OFF);
    expect(await call("guest", "get_board", W.boardMember), "못 보는 게시판은 세계형이 꺼졌다는 말도 안 해요").toEqual(DENY);
    expect(await call("owner", "board_create", { name: "새 세계형", kind: "world" })).toEqual({ ok: false, error: "invalid", fields: ["kind"] });
    await sql`update app.w_home set use_world = true`;
    expect((await call("owner", "board_create", { name: "새 세계형", kind: "world" })).ok).toBe(true);
  },
  M11: async () => {
    const raw = async (w: string) => {
      const r = await new Browser().call("w_get", w);
      const h = Object.fromEntries([...r.headers.entries()].filter(([k]) => k !== "date"));
      return JSON.stringify({ s: r.status, b: r.body, h });
    };
    const [gone, hidden, never] = [await raw(W.trashed), await raw(W.prep), await raw("w-never")];
    expect(gone).toBe(never);
    expect(hidden).toBe(never);
  },
  M12: async () => {
    await setDelegates("only:trash");
    const r = await call("co", "trash_list");
    const row = (r.data as Record<string, unknown>[]).find((x) => x.id === W.trashed)!;
    expect(row).toMatchObject({ kind: "world", label: "지운 세계 CANARY-W7" });
    noLeak("M12", r, "co");
    await setDelegates("except:trash");
    for (const who of ["co", "member2"] as const) expect(JSON.stringify(await call(who, "trash_list")), who).not.toContain("CANARY-W");
    // 되살리기: 맡은 공동 작성자도 돼요
    await setDelegates("only:trash");
    expect((await call("co", "trash_restore", [W.trashed])).ok).toBe(true);
    expect((await world(W.trashed)).deleted_at).toBeNull();
  },
  "M12-purge": async () => {
    for (const who of ["co", "member1"] as const) expect(await call(who, "trash_purge", [W.trashed]), who).toEqual(DENY);
    // 휴지통 비우기는 홈의 시험 자료(지운 글 …)까지 지워서, 그동안 잠깐 "안 지운 것"으로 비켜 둬요
    const aside = await Promise.all((["posts", "memo_entries", "comments", "widgets", "boards"] as const).map(async (t) => ({ t, rows: await sql`select id, deleted_at from ${sql(`app.${t}`)} where deleted_at is not null` })));
    for (const { t, rows } of aside) await sql`update ${sql(`app.${t}`)} set deleted_at = null, ${t === "boards" ? sql`name = name || ' (비킴)'` : sql`deleted_by = deleted_by`} where id = any(${rows.map((x) => x.id as string)})`;
    try {
      expect((await call("co", "trash_empty")).ok).toBe(true);
    } finally {
      for (const { t, rows } of aside) for (const x of rows) await sql`update ${sql(`app.${t}`)} set deleted_at = ${x.deleted_at as Date}, ${t === "boards" ? sql`name = replace(name, ' (비킴)', '')` : sql`deleted_by = deleted_by`} where id = ${x.id as string}`;
    }
    expect(await world(W.trashed), "공동 작성자가 휴지통을 비워도 세계 줄은 남아요").toBeTruthy();
    expect((await call("owner", "trash_purge", [W.trashed])).ok).toBe(true);
    expect(await world(W.trashed)).toBeUndefined();
  },
  M13: async () => {
    const r = await call("co", "trash_list");
    expect(JSON.stringify(r), "진행을 시작했던 지운 세계는 보여요").toContain("CANARY-W7");
    noLeak("M13", r, "co");
    expect(await call("co", "trash_restore", [W.trashedPrep])).toEqual(NONE);
    for (const who of ["member1", "owner"] as const) expect(JSON.stringify(await call(who, "trash_list")), who).toContain("CANARY-W8");
  },
  M17: async () => {
    for (const who of peopleOf(line("M17"))) {
      const r = await call(who, "w_owner_list");
      expect(r, who).toEqual(DENY);
    }
  },
  "M17-close": async () => {
    for (const who of peopleOf(line("M17-close"))) expect(await call(who, "w_owner_close", W.guest, key()), who).toEqual(DENY);
    expect((await world(W.guest)).deleted_at).toBeNull();
    expect((await call("owner", "w_owner_close", W.guest, key())).ok).toBe(true);
    expect(await world(W.guest)).toMatchObject({ deleted_by: id("owner") });
    expect(JSON.stringify(await call("member1", "trash_list")), "주인이 닫은 세계는 GM의 휴지통에 안 떠요").not.toContain("CANARY-W4");
  },
  "M17-gm": async () => {
    for (const who of peopleOf(line("M17-gm"))) expect(await call(who, "w_owner_set_gm", W.orphan, id("member2"), key()), who).toEqual(DENY);
    expect(await call("owner", "w_owner_set_gm", W.closed, id("member2"), key())).toEqual({ ok: false, error: "blocked", reason: "has_gm" });
    for (const bad of [id("world_only"), id("pending"), "no-such"]) expect(await call("owner", "w_owner_set_gm", W.orphan, bad, key()), bad).toMatchObject({ ok: false, error: "invalid" });
    expect((await call("owner", "w_owner_set_gm", W.orphan, id("member2"), key())).ok).toBe(true);
    expect((await world(W.orphan)).gm_id).toBe(id("member2"));
  },
  "O1-save": async () => {
    await sql`delete from app.w_world_people where world_id = ${W.guest}`;
    for (const who of peopleOf(line("O1-save"))) expect(await call(who, "w_save", W.guest, { one: { from: "CANARY-W4-ONE 한 줄", to: "바꿈" } }, key()), who).toEqual(DENY);
    // 참여자 · 초대받은 사람도
    expect(await call("world_only", "w_save", W.invite, { one: { from: "", to: "바꿈" } }, key())).toEqual(DENY);
    expect(await call("co2", "w_save", W.closed, { one: { from: "", to: "바꿈" } }, key())).toEqual(DENY);
    // 볼 수 없는 세계는 없는 것처럼
    expect(await call("owner", "w_save", W.prep, { one: { from: "", to: "바꿈" } }, key())).toEqual(NONE);
    expect((await world(W.guest)).one).toBe("CANARY-W4-ONE 한 줄");
  },
  "O1-status": async () => {
    await sql`delete from app.w_world_people where world_id = ${W.guest}`;
    for (const who of peopleOf(line("O1-status"))) expect(await call(who, "w_status", W.guest, "live", "done", key()), who).toEqual(DENY);
    expect(await call("owner", "w_status", W.prep, "prep", "live", key())).toEqual(NONE);
    expect((await world(W.prep)).status).toBe("prep");
  },
  O2: async () => {
    expect(await call("member2", "w_gm_offer", W.guest, id("member2"), key())).toEqual(DENY);
    await call("member1", "w_gm_offer", W.guest, id("co"), key());
    expect(await call("member2", "w_gm_offer", W.guest, null, key()), "취소도 GM만").toEqual(DENY);
    expect((await sql`select gm_offer_to from app.w_world_private where world_id = ${W.guest}`)[0]!.gm_offer_to).toBe(id("co"));
  },
  "O2-cogm": async () => {
    expect(await call("member2", "w_cogm_set", W.guest, id("co"), true, key())).toEqual(DENY);
    expect(await call("member2", "w_cogm_set", W.guest, id("member2"), false, key())).toEqual(DENY);
  },
  "O2-delete": async () => {
    expect(await call("member2", "w_delete", W.guest, "열린 세계 CANARY-W4", key())).toEqual(DENY);
    expect((await world(W.guest)).deleted_at).toBeNull();
  },
  "O2-answer": async () => {
    await call("member1", "w_gm_offer", W.prep, id("co2"), key());
    for (const who of peopleOf(line("O2-answer"))) for (const w of [W.prep, W.guest, "no-such"]) expect(await call(who, "w_gm_answer", w, true, key()), `${who} ${w}`).toEqual(DENY);
    expect((await world(W.prep)).gm_id).toBe(id("member1"));
  },
  "O2-pick": async () => {
    for (const who of peopleOf(line("O2-pick"))) for (const w of [W.guest, W.prep, "no-such"]) expect(await call(who, "w_member_pick", w), `${who} ${w}`).toEqual(DENY);
    expect(await call("owner", "w_member_pick", W.guest), "GM이 있는 세계는 주인도").toEqual(DENY);
    const r = await call("member1", "w_member_pick", W.guest);
    const rows = r.data as Record<string, unknown>[];
    expect(Object.keys(rows[0]!).sort()).toEqual(["cogm", "id", "nickname"]);
    const homeMembers = (await sql`select id from app.members where role in ('owner', 'co', 'member') and id <> ${id("member1")}`).map((x) => x.id as string);
    expect(rows.map((x) => x.id as string).sort()).toEqual(homeMembers.sort()); // 승인 대기 · 거절됨 · 세계 전용 멤버 0
    noLeak("O2-pick", r, "member1");
    expect((await call("owner", "w_member_pick", W.orphan)).ok).toBe(true);
  },
  Y17: async () => {
    await setDelegates("except:world");
    for (const who of peopleOf(line("Y17"))) expect(await call(who, "w_home_set", { on: false }), who).toEqual(DENY);
    expect((await sql`select use_world from app.w_home`)[0]!.use_world).toBe(true);
    await setDelegates("only:world");
    expect((await call("co", "w_home_set", { makers: "co", font: "batang" })).data).toEqual({ on: true, makers: "co", font: "batang" });
    expect(await call("owner", "w_home_set", { on: "yes" })).toMatchObject({ error: "invalid" });
    expect(await call("owner", "w_home_set", { theme: 1 })).toMatchObject({ error: "invalid" });
  },
  "Y17-get": async () => {
    for (const who of PEOPLE) expect((await call(who, "w_home_get")).data, who).toEqual({ on: true, makers: "member", font: "noto" });
  },
  "Y17-off": async () => {
    await sql`update app.w_home set use_world = false`;
    for (const who of ["guest", "member1", "owner"] as const) for (const w of [W.guest, W.prep, "no-such"]) expect(await call(who, "w_get", w), `${who} ${w}`).toEqual(OFF);
  },
  "R4-w": async () => {
    const [a, b] = [await as("member1"), await as("member2")];
    const rs = await Promise.all([a, b, a, b].map((x) => x.call("w_create", { board: W.board, name: "같은 이름" }, key())));
    expect(rs.filter((r) => r.body.ok).length).toBe(1);
    for (const r of rs.filter((x) => !x.body.ok)) expect(r.body).toEqual({ ok: false, error: "invalid", fields: ["name_taken"] });
    const k = key();
    const twice = await Promise.all([1, 2, 3].map(() => a.call("w_create", { board: W.board, name: "한 번만" }, k)));
    expect(new Set(twice.map((r) => JSON.stringify(r.body))).size, "같은 번호표 = 같은 답").toBe(1);
    expect((await sql`select count(*)::int as n from app.w_worlds where name = '한 번만'`)[0]!.n).toBe(1);
    expect((await sql`select distinct approve from app.w_worlds where name in ('같은 이름', '한 번만')`).map((r) => r.approve), "새 세계는 GM 승인 필요부터").toEqual(["need"]);
    expect((await call("member1", "w_create", { board: W.board, name: "  한   번만 " }, key())).fields, "빈칸만 다른 이름도 같은 이름").toEqual(["name_taken"]);
  },
  R5: async () => {
    const gm = await as("member1");
    expect((await gm.call("w_cogm_set", W.guest, id("co"), true, key())).body.ok).toBe(true); // 멤버 2 · 공 = 둘
    const rs = await Promise.all([id("co2"), id("owner")].map((m) => gm.call("w_cogm_set", W.guest, m, true, key())));
    expect(rs.map((r) => r.body.ok).sort()).toEqual([false, true]);
    expect(rs.find((r) => !r.body.ok)!.body).toEqual({ ok: false, error: "blocked", reason: "cogm_full" });
    expect((await sql`select count(*)::int as n from app.w_world_people where world_id = ${W.guest} and co_gm`)[0]!.n).toBe(3);
  },
  R6: async () => {
    for (let i = 0; i < 6; i++) {
      await seedWorlds(sql);
      const gm = await as("member1");
      const to = await as("member2");
      await gm.call("w_gm_offer", W.guest, id("member2"), key());
      const [yes, no] = await Promise.all([to.call("w_gm_answer", W.guest, true, key()), gm.call("w_gm_offer", W.guest, null, key())]);
      const w = await world(W.guest);
      const cos = (await sql`select member_id from app.w_world_people where world_id = ${W.guest} and co_gm`).map((r) => r.member_id);
      if (yes.body.ok) {
        expect(w.gm_id).toBe(id("member2"));
        expect(cos, "넘긴 사람은 공동 GM으로").toEqual([id("member1")]);
        expect(no.body, "늦은 취소는 이제 GM이 아니라서 거절").toEqual(DENY);
      } else {
        expect(yes.body).toEqual(DENY);
        expect(no.body.ok).toBe(true);
        expect(w.gm_id).toBe(id("member1"));
        expect(cos).toEqual([id("member2")]);
      }
    }
  },
  "R6-status": async () => {
    const [a, b] = [await as("member1"), await as("member2")];
    const rs = await Promise.all([a.call("w_status", W.guest, "live", "rest", key()), b.call("w_status", W.guest, "live", "done", key())]);
    expect(rs.filter((r) => r.body.ok).length).toBe(1);
    expect(rs.find((r) => !r.body.ok)!.body).toEqual({ ok: false, error: "blocked", reason: "late" });
    expect((await world(W.guest)).status).toBe((rs.find((r) => r.body.ok)!.body.data as { status: string }).status);
  },
};

describe("정답지 — 세계형 W1-①", () => {
  const mine = SHEET.filter((l) => l.since === "W1-1" && (l.via.includes("api") || l.via.includes("inner")));
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });
});

describe("세계 설정 저장(D6b 13장)", () => {
  const detail = async (who: Person, w: string) => (await call(who, "w_get", w)).data as Record<string, unknown>;
  it("바뀐 칸만 들어가고, 겹친 칸이 있으면 아무것도 저장하지 않고 지금 값을 돌려줘요", async () => {
    const d = await detail("member1", W.guest);
    expect((await call("member2", "w_save", W.guest, { one: { from: d.one, to: "공동 GM이 먼저" }, max: { from: 10, to: 12 } }, key())).data).toEqual({ saved: true });
    const late = await call("member1", "w_save", W.guest, { one: { from: d.one, to: "GM이 나중에" }, intro: { from: d.intro, to: "새 소개" } }, key());
    expect(late.data).toEqual({ saved: false, conflicts: [{ key: "one", now: "공동 GM이 먼저" }] });
    expect((await world(W.guest)).intro).toBe(d.intro);
    // 다른 칸은 남의 저장을 덮지 않아요
    expect((await call("member1", "w_save", W.guest, { intro: { from: d.intro, to: "새 소개" } }, key())).data).toEqual({ saved: true });
    expect(await world(W.guest)).toMatchObject({ one: "공동 GM이 먼저", max_people: 12, intro: "새 소개" });
  });
  it("값 검사: 길이 · 범위 · 모르는 칸 · 모르는 값 · 참여 인원보다 적은 최대 인원", async () => {
    const bad: [string, unknown][] = [["name", ""], ["name", "가".repeat(21)], ["one", ""], ["one", "가".repeat(41)], ["max", 0], ["max", 31], ["max", 1.5], ["per_char", -1], ["spec", "all"], ["join", "any"], ["style", "neon"], ["cust", { bg: "red", sf: "#ffffff", tx: "#000000", ac: "#000000" }], ["sys_pic", { t: "url", url: "https://x" }], ["pic", { album_post: "p-1" }]];
    for (const [k, to] of bad) expect(await call("member1", "w_save", W.guest, { [k]: { from: null, to } }, key()), `${k} ${JSON.stringify(to)}`).toEqual({ ok: false, error: "invalid", fields: [k] });
    for (const k of ["status", "gm_id", "deleted_at", "rules", "no_export", "board_id"]) expect(await call("member1", "w_save", W.guest, { [k]: { from: null, to: "x" } }, key()), k).toEqual({ ok: false, error: "invalid", fields: ["patch"] });
    expect(FIELD_KEYS).not.toContain("status");
    await sql`insert into app.w_world_people (world_id, member_id, part, joined_at) values (${W.guest}, ${id("co")}, 'in', now()), (${W.guest}, ${id("owner")}, 'in', now())`;
    expect(await call("member1", "w_save", W.guest, { max: { from: 10, to: 1 } }, key())).toEqual({ ok: false, error: "blocked", reason: "people_over" });
  });
  it("그림: 내가 올린 떠도는 그림만 붙고, 바꾸면 옛 그림 줄이 지워져요 · 남의 그림 · 글 사진은 거절", async () => {
    const put = (f: string, owner: string, state = "temp") => sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${f}, ${owner}, ${state}, 'image/png', 9, 5, 5, 'x', ${[] as string[]}::text[])`;
    await put("t-wpic-1", id("member1"));
    await put("t-wpic-2", id("member1"));
    await put("t-wpic-x", id("member2"));
    try {
      expect((await call("member1", "w_save", W.guest, { pic: { from: null, to: { file: "t-wpic-1" } } }, key())).data).toEqual({ saved: true });
      expect((await sql`select state, world_id, w_ref from app.files where id = 't-wpic-1'`)[0]).toEqual({ state: "w_world", world_id: W.guest, w_ref: "pic" });
      expect(await call("member1", "w_save", W.guest, { pic: { from: { file: "t-wpic-1" }, to: { file: "t-wpic-x" } } }, key())).toEqual({ ok: false, error: "invalid", fields: ["pic"] });
      expect(await call("member1", "w_save", W.closed, { pic: { from: null, to: { file: "t-wpic-1" } } }, key()), "다른 세계의 그림").toEqual({ ok: false, error: "invalid", fields: ["pic"] });
      expect((await call("member1", "w_save", W.guest, { pic: { from: { file: "t-wpic-1" }, to: { file: "t-wpic-2" } } }, key())).data).toEqual({ saved: true });
      expect((await sql`select id from app.files where id like 't-wpic-%' order by id`).map((r) => r.id)).toEqual(["t-wpic-2", "t-wpic-x"]);
    } finally {
      await sql`delete from app.files where id like 't-wpic-%'`;
    }
  });
});

describe("그림 맞춤 · 제목 글꼴(0020)", () => {
  it("GM이 저장하면 목록과 소개에 같은 값이 와요 · 범위 밖은 끝 값 · 모르는 글꼴은 거절 · 남은 못 고쳐요", async () => {
    const d = await see("member1", W.guest);
    expect([d.pic_fit, d.intro_fit, d.design.tfont]).toEqual([{ card: { zoom: 100, x: 50, y: 50 }, hero: { zoom: 100, x: 50, y: 50 } }, { shape: "orig", crop: { zoom: 100, x: 50, y: 50 } }, null]);
    const fit = { card: { zoom: 160, x: 20, y: 80 }, hero: { zoom: 100, x: 50, y: 0 } };
    const patch = { pic_fit: { from: d.pic_fit, to: { ...fit, card: { zoom: 160, x: 20, y: 80, more: 1 } } }, intro_fit: { from: d.intro_fit, to: { shape: "sq", crop: { zoom: 900, x: 0, y: 0 } } }, tfont: { from: null, to: "batang" } };
    expect((await call("member1", "w_save", W.guest, patch, key())).data).toEqual({ saved: true });
    const after = await see("guest", W.guest);
    expect(after).toMatchObject({ pic_fit: fit, intro_fit: { shape: "sq", crop: { zoom: 300, x: 0, y: 0 } }, design: { font: d.design.font, tfont: "batang" } });
    const list = (await call("guest", "w_list", W.board)).data as { cards: { id: string; pic_fit: unknown }[] };
    expect(list.cards.find((c) => c.id === W.guest)!.pic_fit).toEqual(fit);
    expect((await call("member1", "w_save", W.guest, { tfont: { from: "batang", to: null } }, key())).data).toEqual({ saved: true });
    expect((await see("guest", W.guest)).design.tfont).toBeNull();
    for (const [k, to] of [["tfont", "Comic Sans"], ["pic_fit", null], ["intro_fit", "sq"]] as const) expect(await call("member1", "w_save", W.guest, { [k]: { from: null, to } }, key()), k).toEqual({ ok: false, error: "invalid", fields: [k] });
    // member2는 이 세계의 공동 GM이라 되고, 주인이어도 GM 쪽이 아니면 안 돼요
    expect((await call("owner", "w_save", W.guest, { pic_fit: { from: fit, to: fit } }, key())).ok).toBe(false);
  });
});

describe("진행 상태 · 지우기 · 사람이 나갈 때", () => {
  it("진행 상태는 정해진 길로만 — 준비 중으로는 못 돌아가요", async () => {
    const go = async (from: string, to: string) => (await call("member1", "w_status", W.prep, from, to, key())).ok;
    expect([await go("prep", "rest"), await go("prep", "done"), await go("prep", "live"), await go("live", "prep"), await go("live", "rest"), await go("rest", "done"), await go("done", "rest"), await go("done", "live")]).toEqual([false, false, true, false, true, true, false, true]);
  });
  it("세계 지우기: 이름을 그대로 써야 하고, 휴지통에서 되살리면 같은 이름이 있을 때 뒤에 2가 붙어요", async () => {
    expect(await call("member1", "w_delete", W.guest, "열린 세계", key())).toEqual({ ok: false, error: "invalid", fields: ["name"] });
    expect((await call("member1", "w_delete", W.guest, "열린 세계 CANARY-W4", key())).ok).toBe(true);
    expect(await call("member1", "w_get", W.guest)).toEqual(NONE);
    expect((await call("member2", "w_create", { board: W.board, name: "열린 세계 CANARY-W4" }, key())).ok).toBe(true);
    expect((await call("member1", "trash_restore", [W.guest])).ok).toBe(true);
    const name = (await world(W.guest)).name as string;
    expect(name.endsWith(" 2") && [...name].length <= 20, name).toBe(true);
  });
  it("세계형 게시판을 지우면 세계도 안 보이고, 영구 삭제하면 세계 · 파일 줄이 같이 지워져요", async () => {
    expect((await call("owner", "board_delete", W.board)).ok).toBe(true);
    expect(await call("member1", "w_get", W.guest)).toEqual(NONE);
    expect(await call("member1", "trash_restore", [W.trashed])).toEqual({ ok: false, error: "blocked", reason: "board_in_trash" });
    await sql`update app.files set variants = '{}' where id = ${W.prepPic}`; // 저장소 없이 줄만 봐요
    expect((await call("owner", "trash_purge", [W.board])).ok).toBe(true);
    expect((await sql`select id from app.w_worlds`).map((r) => r.id)).toEqual([W.guestOnMemberBoard]);
    expect((await sql`select count(*)::int as n from app.files where world_id is not null`)[0]!.n).toBe(0);
  });
  it("GM이 스스로 탈퇴하면 가장 먼저 된 공동 GM이 이어받고, 공동 GM이 없으면 쉬는 중 — 준비 중은 준비 중 그대로(모두에게 보이지 않게)", async () => {
    await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.guest}, ${id("co")}, true, '2020-01-01')`;
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    expect((await (await as("member1")).call("account_leave", "탈퇴")).body.ok).toBe(true);
    browsers.delete("member1");
    expect((await world(W.guest)).gm_id, "먼저 된 사람").toBe(id("co"));
    expect((await sql`select member_id from app.w_world_people where world_id = ${W.guest} and co_gm`).map((r) => r.member_id)).toEqual([id("member2")]);
    expect(await world(W.memberOnly)).toMatchObject({ gm_id: null, status: "rest" });
    expect(await world(W.prep)).toMatchObject({ gm_id: null, status: "prep" });
    await restoreDb(sql, snap);
    browsers.clear();
  });
  it("남이 내보내면 저절로 안 넘어가요 — 내보낸 공동 작성자가 그 세계의 공동 GM이어도(X1-21)", async () => {
    await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.memberOnly}, ${id("co")}, true, now())`;
    expect((await call("co", "member_kick", id("member1"))).ok).toBe(true);
    expect(await world(W.memberOnly)).toMatchObject({ gm_id: null, status: "rest" });
    await restoreDb(sql, snap);
    browsers.clear();
  });
  it("나에게 온 GM 넘기기 요청은 나에게만 보이고, 받으면 자리가 바뀌어요", async () => {
    await call("member1", "w_gm_offer", W.prep, id("co2"), key());
    const offers = async (who: Person) => ((await call(who, "w_list", W.board)).data as { offers: unknown[] }).offers;
    expect(await offers("co2")).toEqual([{ world_id: W.prep, name: "만드는 세계 CANARY-W1", gm: expect.any(String) }]);
    for (const who of ["owner", "co", "guest"] as const) expect(await offers(who), who).toEqual([]);
    expect((await call("co2", "w_gm_answer", W.prep, true, key())).ok).toBe(true);
    expect((await world(W.prep)).gm_id).toBe(id("co2"));
    for (const bad of [id("world_only"), id("pending"), id("member1"), "x"]) expect((await call("co2", "w_gm_offer", W.prep, bad, key())).ok, bad).toBe(bad === id("member1"));
  });
});
