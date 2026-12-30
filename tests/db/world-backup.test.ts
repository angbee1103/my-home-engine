import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { GUEST } from "@/lib/server/door";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { cleanCharRow } from "@/lib/world/server/backup";
import { seeWorld, watchWorld, type WorldTarget } from "@/lib/world/can";
import { SEATS, WORLD_SPEC, WORLD_STATUS, type Seat } from "@/lib/world/keys";
import { WORLD_BACKUP_TABLES } from "@/lib/world/server/backup";
import { SNAPSHOT_TABLES, takeSnapshot } from "../../db/snapshot.mjs";
import { PEOPLE } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { C, addChar, seedChars } from "../seed/charSeed";
import { P, R, addMsg, addRoom, seedPlay } from "../seed/playSeed";
import { B, I, addItem, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { asReader, connect, rolledBack } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 세계형 W1-① — 홈 백업의 세계 몫(D6a 15장 ② · D11 4장 7번 "다섯 곳에 한 줄씩") + DB의 "세계를 보는 차례"가 화면의 권한 함수와 같은 답인지.
 * 들여놓기는 거래 안에서 해 보고 없던 일로 돌려요(홈의 다른 시험 자료가 그대로).
 */
const sql = connect(2);
beforeAll(() => seedWorlds(sql));
beforeEach(() => seedWorlds(sql));
afterAll(async () => {
  await clearWorlds(sql);
  await sql.end();
});

type Data = Record<string, Record<string, unknown>[]>;
const owner = { ...GUEST, id: PERSON_ID.owner, role: "owner" as const };
const take = async () => (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as { data: Data; counts: Record<string, number>; home_id: string };
async function apply(data: Data, mode: "merge" | "replace", same: boolean, look: (tx: TransactionSql, out: { narrowed: number; missing: number }) => Promise<void>, before?: (tx: TransactionSql) => Promise<unknown>) {
  const cols = await tableCols(sql);
  const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, same)!;
  expect(picked.skipped, "건너뛴 줄").toBe(0);
  await rolledBack(sql, async (tx) => {
    if (before) await before(tx);
    const out = await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode, same, viewer: owner, uploads: new Map(), now: new Date(), cols });
    await look(tx, out);
  });
}
const rows = async (tx: TransactionSql, t: string) => (await tx.unsafe(`select to_jsonb(x) - 'rt_key' as r from app.${t} x order by 1`)).map((r) => r.r as Record<string, unknown>);

describe("홈 백업 — 세계", () => {
  it("자료 묶음에 세계 · 안쪽 설정 · 세계 사람 · 세계 그림이 들어가고, 휴지통에 있는 세계 · GM 넘기기 요청 · 요청 번호표는 안 들어가요", async () => {
    await sql`update app.w_world_private set gm_offer_to = ${PERSON_ID.co!}, gm_offer_at = now() where world_id = ${W.guest}`;
    const s = await take();
    expect(SNAPSHOT_TABLES).toEqual(expect.arrayContaining([...WORLD_BACKUP_TABLES]));
    const ids = s.data.w_worlds!.map((w) => w.id).sort();
    expect(ids).toEqual([W.prep, W.closed, W.memberOnly, W.guest, W.guestOnMemberBoard, W.invite, W.orphan].sort());
    const text = JSON.stringify(s.data);
    for (const no of ["CANARY-W7", "CANARY-W8", "gm_offer_to", "w_requests"]) expect(text, no).not.toContain(no);
    expect(s.data.files!.some((f) => f.id === W.prepPic && f.state === "w_world")).toBe(true);
    expect(s.counts.worlds).toBe(7);
    expect(JSON.stringify(s.data.authors)).toContain(PERSON_ID.member2!);
  });

  it("되돌리기(같은 홈 · 바꾸기): 바꾸고 지운 세계가 백업의 모습 그대로 · 그 뒤에 만든 세계와 휴지통의 세계는 사라져요", async () => {
    const s = await take();
    const before = await Promise.all(WORLD_BACKUP_TABLES.map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    await apply(s.data, "replace", true, async (tx, out) => {
      const live = (r: Record<string, unknown>) => ![W.trashed, W.trashedPrep].includes((r.id ?? r.world_id) as never);
      for (const [i, t] of WORLD_BACKUP_TABLES.entries()) expect(await rows(tx, t), t).toEqual(before[i]!.filter(live));
      expect(out.missing).toBe(0);
      expect((await tx`select state, world_id from app.files where id = ${W.prepPic}`)[0]).toEqual({ state: "w_world", world_id: W.prep });
    }, async (tx) => {
      await tx`update app.w_worlds set name = '바뀐 이름', name_key = '바뀐 이름', one = '바뀜', status = 'done' where id = ${W.guest}`;
      await tx`delete from app.w_worlds where id = ${W.closed}`;
      await tx`delete from app.w_world_people`;
      // 지운 세계의 이름을 새 세계가 쓰고 있어도 되돌려져요
      await tx`insert into app.w_worlds (id, board_id, name, name_key, gm_id) values ('w-later', ${W.board}, '닫힌 세계 CANARY-W2', '닫힌 세계 canary-w2', ${PERSON_ID.co!})`;
    });
  });

  it("GM을 못 이으면 GM이 없어진 세계(진행 중 → 쉬는 중 · 준비 중은 그대로) · 세계 전용 멤버의 참여는 이어져요", async () => {
    const s = await take();
    // 다른 홈의 백업: 사람 번호가 다르고 아이디로만 이어요. 멤버 1(GM)은 이 홈에 같은 아이디가 없는 것으로
    const other = JSON.parse(JSON.stringify(s.data).replaceAll(`"${PERSON_ID.world_only}"`, '"x-wo"').replaceAll(`"${PERSON_ID.member1}"`, '"x-gm"').replaceAll(`"${PERSON_ID.member2}"`, '"x-m2"')) as Data;
    for (const a of other.authors!) if (a.id === "x-gm") a.login_id = "nobody-here";
    await apply(other, "merge", false, async (tx) => {
      const w = new Map((await rows(tx, "w_worlds")).map((r) => [r.id as string, r]));
      expect(w.get(W.closed)).toMatchObject({ gm_id: null, status: "rest" });
      expect(w.get(W.prep)).toMatchObject({ gm_id: null, status: "prep" });
      const p = await rows(tx, "w_world_people");
      expect(p.find((r) => r.world_id === W.invite)).toMatchObject({ member_id: PERSON_ID.world_only, part: "in" });
      expect(p.filter((r) => r.co_gm).map((r) => r.member_id)).toEqual([PERSON_ID.member2, PERSON_ID.member2, PERSON_ID.member2]);
      expect((await tx`select count(*)::int as n from app.files where world_id = ${W.prep}`)[0]!.n, "다른 홈의 파일은 원본을 안 올렸으면 빈칸").toBe(0);
    }, (tx) => tx`delete from app.w_worlds`.then(() => tx`delete from app.files where world_id is not null`));
  });

  it("더하기: 이미 있는 세계는 안 건드리고 · 같은 이름이면 뒤에 2 · 지금 게시판이 더 넓게 열려 있으면 구경을 좁혀요", async () => {
    const s = await take();
    await apply(s.data, "merge", true, async (tx, out) => {
      const w = new Map((await rows(tx, "w_worlds")).map((r) => [r.id as string, r]));
      expect(w.get(W.guest)!.one, "있는 세계는 그대로").toBe("지금 값");
      expect(String(w.get(W.closed)!.name).endsWith(" 2")).toBe(true);
      expect(w.get(W.guestOnMemberBoard)!.spec, "멤버부터 게시판의 '손님도' → '홈 멤버만'").toBe("member");
      expect(out.narrowed).toBe(1);
    }, async (tx) => {
      await tx`update app.w_worlds set one = '지금 값' where id = ${W.guest}`;
      await tx`delete from app.w_worlds where id in (${W.closed}, ${W.guestOnMemberBoard})`;
      await tx`insert into app.w_worlds (id, board_id, name, name_key) values ('w-later', ${W.board}, '닫힌 세계 CANARY-W2', '닫힌 세계 canary-w2')`;
      await tx`update app.boards set view = 'all' where id = ${W.boardMember}`;
    });
  });

  it("안 믿는 묶음의 세계 줄은 화면과 같은 검사로 다듬어요(모르는 값은 건너뛰고 · 색은 처음 값으로)", async () => {
    const s = await take();
    const g = s.data.w_worlds!.find((x) => x.id === W.guest)!;
    g.design = { v: 1, style: "x", pal: "wine", cust: { bg: "url(http://evil)" } };
    g.intro = "가".repeat(4000);
    g.pic_fit = { card: { zoom: 5000, x: 1, y: 2 }, evil: 1 };
    s.data.w_worlds!.find((x) => x.id === W.closed)!.status = "open";
    const p = pickBackup(s.data, await tableCols(sql), false)!;
    expect(p.skipped).toBe(1);
    const got = p.rows.w_worlds.find((x) => x.id === W.guest)!;
    expect(got.design).toEqual({ v: 1, style: "modern", pal: "wine", cust: null, font: "noto", tfont: null, bgmOn: false, bgmYt: "", bgmList: "", bgmT: "", bgmVol: 60, bg: null, bgDim: 35, bgTr: 0, fx: null, dark: null, cur: { at: "sys", cfg: null } }); // 브금 칸(W4-②) · 배경 칸(W9-①)은 처음 값으로
    expect(got.pic_fit).toEqual({ card: { zoom: 300, x: 1, y: 2 }, hero: { zoom: 100, x: 50, y: 50 } });
    expect(got.intro).toBe("");
  });
});

describe("홈 백업 — 캐릭터(W1-③)", () => {
  beforeEach(() => seedChars(sql));

  it("묶음에 캐릭터와 사진이 들어가고 · 만들던 캐릭터와 그 사진은 안 들어가요(본인만 보는 것)", async () => {
    const s = await take();
    expect(s.data.w_characters!.map((c) => c.id).sort()).toEqual([C.ok, C.rej, C.wait]);
    expect(s.data.files!.filter((f) => f.state === "w_char").map((f) => f.id).sort()).toEqual([C.okPic, C.rejPic, C.waitPic]);
    for (const no of ["CANARY-CD", C.draftPic, "w_char_drafts"]) expect(JSON.stringify(s.data), no).not.toContain(no);
    expect(s.data.authors!.map((a) => a.id)).toEqual(expect.arrayContaining([PERSON_ID.member2!, PERSON_ID.co2!]));
  });

  it("되돌리기(같은 홈 · 바꾸기): 고치고 지운 캐릭터가 백업의 모습 그대로 · 그 뒤에 만든 캐릭터는 사라지고 · 만들던 것은 그대로", async () => {
    const s = await take();
    const before = await rolledBack(sql, (tx) => rows(tx, "w_characters"));
    await apply(s.data, "replace", true, async (tx, out) => {
      expect(await rows(tx, "w_characters")).toEqual(before);
      expect(out.missing).toBe(0);
      expect((await tx`select id, w_ref from app.files where state = 'w_char' order by id`).map((r) => [r.id, r.w_ref])).toEqual([[C.draftPic, "draft"], [C.okPic, C.ok], [C.rejPic, C.rej], [C.waitPic, C.wait]]);
      expect((await tx`select data ->> 'name' as n from app.w_char_drafts`).map((r) => r.n)).toEqual(["CANARY-CD"]);
    }, async (tx) => {
      await tx`delete from app.w_characters where id = ${C.rej}`;
      // 이름을 서로 바꿔 둬도 되돌려져요(같은 이름은 하나뿐이라 잠깐 비켜 둬요)
      await tx`update app.w_characters set name = 'x', name_key = 'x' where id = ${C.ok}`;
      await tx`update app.w_characters set name = 'CANARY-CO', name_key = 'canary-co' where id = ${C.wait}`;
      await addChar(tx as never, { id: "c-later", owner: PERSON_ID.owner!, name: "나중에" });
    });
  });

  it("다른 홈의 백업: 이어진 사람의 것만 주인이 이어지고 · 못 이은 승인 캐릭터는 주인 없이 남고 · 못 이은 신청은 빠져요 · 승인된 사람은 꼭 참여 중", async () => {
    const s = await take();
    const other = JSON.parse(JSON.stringify(s.data).replaceAll(`"${PERSON_ID.member2}"`, '"x-m2"').replaceAll(`"${PERSON_ID.co2}"`, '"x-c2"')) as Data;
    for (const a of other.authors!) if (a.id === "x-m2") a.login_id = "nobody-here";
    other.w_world_people = other.w_world_people!.filter((p) => p.member_id !== "x-c2"); // 손으로 참여 줄을 뺀 묶음
    other.w_characters!.push({ ...other.w_characters!.find((c) => c.id === C.ok)!, id: "c-gone", owner_id: "x-m2", name: "못이은이" });
    await apply(other, "merge", false, async (tx) => {
      const c = await rows(tx, "w_characters");
      expect(c.map((x) => [x.id, x.owner_id]).sort()).toEqual([["c-gone", null], [C.ok, PERSON_ID.co2]]);
      expect((await rows(tx, "w_world_people")).find((p) => p.world_id === W.closed && p.member_id === PERSON_ID.co2)).toMatchObject({ part: "in" });
    }, (tx) => tx`delete from app.w_worlds`.then(() => tx`delete from app.files where world_id is not null`));
  });

  it("안 믿는 묶음의 캐릭터 줄은 화면과 같은 끝으로 다듬어요(글자 수 · 점수 범위 · 모르는 상태)", async () => {
    const s = await take();
    const c = s.data.w_characters!.find((x) => x.id === C.ok)!;
    Object.assign(c, { profile: { p1: "가".repeat(900), p2: "괜찮아요", "<b>": "x" }, stats: { s1: 999, s2: 5, s3: "7" }, skill_req: { n: "x".repeat(50), d: "y" }, pic: { url: "http://evil" } });
    s.data.w_characters!.find((x) => x.id === C.wait)!.state = "boss";
    s.data.w_characters!.find((x) => x.id === C.rej)!.name = "가".repeat(40);
    const p = pickBackup(s.data, await tableCols(sql), false)!;
    expect(p.skipped).toBe(2);
    expect(p.rows.w_characters[0]).toMatchObject({ id: C.ok, profile: { p2: "괜찮아요" }, stats: { s2: 5 }, skill_req: null, pic: null });
    // 사진의 맞춘 모양은 남고 범위 안으로
    expect(cleanCharRow({ ...c, name: "가", pic: { file: C.okPic, crop: { zoom: 9999, x: 10, y: 20 } } }).pic).toEqual({ file: C.okPic, crop: { zoom: 300, x: 10, y: 20 } });
  });
});

describe("홈 백업 — 대화방 · 글(W2-①)", () => {
  beforeEach(() => seedPlay(sql));
  const T = ["w_rooms", "w_room_chars", "w_messages", "w_message_targets", "w_gm_log"];
  const all = async (tx: TransactionSql) => Object.fromEntries(await Promise.all(T.map(async (t) => [t, (await rows(tx, t)).map((x) => JSON.stringify(x)).sort()])));

  it("묶음에 방 · 든 사람 · 글 · 받는 이가 들어가고(비공개 방 · 귓속말까지) · 휴지통에 있는 세계의 것은 안 들어가요 · 쓴 사람이 사람 목록에", async () => {
    await addRoom(sql, "r-trash", "CANARY-TR", { world: W.trashed });
    await addMsg(sql, "r-trash", "CANARY-TM", { char: null, by: "name", kind: "acct" });
    const s = await take();
    expect([s.data.w_rooms!.length, s.data.w_messages!.length, s.data.w_message_targets!.length]).toEqual([7, 9, 1]);
    for (const no of ["CANARY-TR", "CANARY-TM"]) expect(JSON.stringify(s.data), no).not.toContain(no);
    expect(JSON.stringify(s.data)).toContain("CANARY-WH");
    expect(JSON.stringify(s.data), "실시간 채널의 열쇠는 안 담아요(Y40)").not.toContain("rt_key");
    expect(s.data.authors!.map((a) => a.id)).toEqual(expect.arrayContaining([PERSON_ID.co!, PERSON_ID.co2!, PERSON_ID.member1!]));
  });

  it("되돌리기(같은 홈 · 바꾸기): 고치고 지운 방과 글이 백업의 모습 그대로 · 그 뒤의 방은 사라져요", async () => {
    const s = await take();
    const before = await rolledBack(sql, all);
    await apply(s.data, "replace", true, async (tx) => expect(await all(tx)).toEqual(before), async (tx) => {
      await tx`delete from app.w_rooms where id = ${R.secret}`;
      await tx`update app.w_messages set body = 'x' where room_id = ${R.open}`;
      await tx`update app.w_rooms set mode = 'all', name = 'x' where id = ${R.duo}`;
      await addRoom(tx as never, "r-later", "나중", { chars: [P.one] });
    });
  });

  it("다른 홈의 백업: 못 이은 사람의 캐릭터는 방에서 빠지고 글은 이름만 · 만든 사람 · 쓴 계정은 비워요 · 귓속말은 넓어지지 않아요", async () => {
    const s = await take();
    const other = JSON.parse(JSON.stringify(s.data).replaceAll(`"${PERSON_ID.co}"`, '"x-co"')) as Data;
    for (const a of other.authors!) if (a.id === "x-co") a.login_id = "nobody-here";
    other.w_characters = other.w_characters!.filter((c) => c.id !== P.two); // 받는 이의 캐릭터가 빠진 묶음
    await apply(other, "merge", false, async (tx) => {
      expect((await rows(tx, "w_rooms")).find((r) => r.id === R.open)).toMatchObject({ made_by: null, seq: 4 });
      expect((await rows(tx, "w_room_chars")).map((r) => `${r.room_id}/${r.character_id}`).sort()).toEqual([`${R.open}/${P.dead}`, `${R.secret}/${P.dead}`, `${R.shut}/${P.shut}`].sort());
      const m = (await rows(tx, "w_messages")).filter((x) => x.room_id === R.open).sort((a, b) => Number(a.seq) - Number(b.seq));
      expect(m.map((x) => [x.character_id, x.author_id, x.speaker_name, x.scope])).toEqual([[P.one, null, "하나", "room"], [null, PERSON_ID.member1, "시스템", "chars"], [null, null, "", "gm"], [null, PERSON_ID.co2, "두울", "room"]]);
      expect(await rows(tx, "w_message_targets")).toEqual([]);
    }, (tx) => tx`delete from app.w_worlds`.then(() => tx`delete from app.files where world_id is not null`));
  });

  it("더하기: 손으로 고친 파일이 이 홈에 이미 있는 방에 글 · 사람을 끼워 넣지 못해요 · 방의 다음 번호는 실제 글에서", async () => {
    const s = await take();
    const w = { ...s.data.w_worlds!.find((x) => x.id === W.guest)!, id: "w-new", name: "새 세계" };
    const msg = s.data.w_messages!.find((x) => x.room_id === R.open)!;
    Object.assign(s.data, {
      w_worlds: [w], w_world_private: [], w_world_people: [], w_characters: [],
      w_rooms: [{ ...s.data.w_rooms!.find((x) => x.id === R.open)!, world_id: "w-new" }, { ...s.data.w_rooms!.find((x) => x.id === R.gm)!, id: "r-new", world_id: "w-new", seq: 0 }],
      w_room_chars: [{ room_id: R.open, character_id: P.one }, { room_id: "r-new", character_id: P.one }],
      w_messages: [{ ...msg, id: "m-x1", seq: 77, body: "끼워 넣기" }, { ...msg, id: "m-x2", room_id: "r-new", seq: 9 }, { ...msg, id: "m-x3", room_id: "r-new", seq: 9 }],
      w_message_targets: [],
    });
    await apply(s.data, "merge", false, async (tx) => {
      const m = await rows(tx, "w_messages");
      expect(m.filter((x) => x.room_id === R.open).length).toBe(4);
      expect(m.filter((x) => x.room_id === "r-new").map((x) => [x.id, x.character_id])).toEqual([["m-x2", null]]);
      expect((await rows(tx, "w_rooms")).find((x) => x.id === "r-new")).toMatchObject({ seq: 9, world_id: "w-new" });
      expect((await rows(tx, "w_rooms")).find((x) => x.id === R.open)).toMatchObject({ world_id: W.guest });
    });
  });

  it("안 믿는 묶음의 방 · 글은 화면과 같은 끝으로 다듬어요 · 틀린 줄은 건너뛰어요", async () => {
    const s = await take();
    const room = (id: string) => s.data.w_rooms!.find((x) => x.id === id)!;
    Object.assign(room(R.open), { name: "가".repeat(31) });
    Object.assign(room(R.gm), { hidden: true }); // "모두"인데 숨김
    const open = s.data.w_messages!.filter((x) => x.room_id === R.duo || x.room_id === R.secret || x.room_id === R.hide);
    Object.assign(open[0]!, { body: "가\u202e나", card: { x: 1 }, media: [1] });
    Object.assign(open[1]!, { kind: "<b>" });
    Object.assign(open[2]!, { deleted_kind: "gm" });
    const p = pickBackup(s.data, await tableCols(sql), false)!;
    expect(p.skipped).toBe(4);
    expect(p.rows.w_messages.find((x) => x.id === open[0]!.id)).toMatchObject({ body: "가나", card: null, media: null });
  });

  /* ── W2-③: 주사위 · 사진 · 손댄 기록 ── */
  const rolls = { t: "num", n: 2, s: 6, m: 1, rolls: [3, 4], total: 8, secret: true, opened: false };
  async function seedW23() {
    await sql`delete from app.w_gm_log`;
    const base = (seq: number) => sql`${R.duo}, ${seq}, now() + ${seq} * interval '1 ms'`;
    await sql`insert into app.w_messages (id, room_id, seq, created_at, kind, speaker_kind, speaker_name, character_id, scope, card) values ('m-dice', ${base(50)}, 'dice', 'char', '하나', ${P.one}, 'chars', ${sql.json(rolls)})`;
    await sql`insert into app.w_messages (id, room_id, seq, created_at, kind, speaker_kind, speaker_name, character_id, media, changed_at, calls) values ('m-pic', ${base(51)}, 'chat', 'char', '하나', ${P.one}, ${sql.json([{ t: "img", file: "f-msg", w: 10, h: 10 }])}, now(), ${[P.two]})`;
    await sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values ('f-msg', ${PERSON_ID.co!}, 'w_msg', ${W.guest}, 'm-pic', 'image/png', 100, 10, 10, '사진', ${["orig", "view", "thumb"]})`;
    await sql`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values ('g-1', ${W.guest}, now(), ${PERSON_ID.member1!}, 'msg_delete', ${sql.json({ room: "열린 방", who: "하나", kind: "chat" })})`;
    await sql`insert into app.w_prefs (world_id, member_id, since) values (${W.guest}, ${PERSON_ID.co!}, now()) on conflict do nothing`;
  }
  const unseed = async () => {
    await sql`delete from app.files where id = 'f-msg'`;
    await sql`delete from app.w_gm_log`;
    await sql`delete from app.w_prefs`;
  };

  it("주사위 · 사진 · 손댄 기록이 백업에 들어가고 되돌아와요 · 본인만 보는 설정과 화면이 잠깐 쓰는 칸은 안 들어가요", async () => {
    await seedW23();
    try {
      const s = await take();
      expect([s.data.files!.some((f) => f.id === "f-msg"), s.data.w_gm_log!.length, "w_prefs" in s.data, "w_notify" in s.data]).toEqual([true, 1, false, false]);
      for (const no of ["changed_at", "calls", "turn_at"]) expect(JSON.stringify([s.data.w_messages, s.data.w_rooms]), no).not.toContain(`"${no}"`);
      await apply(s.data, "replace", true, async (tx) => {
        const m = await rows(tx, "w_messages");
        expect(m.find((x) => x.id === "m-dice")).toMatchObject({ scope: "chars", card: rolls });
        expect(m.find((x) => x.id === "m-pic")).toMatchObject({ media: [{ t: "img", file: "f-msg", w: 10, h: 10 }], changed_at: null });
        expect((await rows(tx, "files")).find((x) => x.id === "f-msg")).toMatchObject({ state: "w_msg", w_ref: "m-pic", world_id: W.guest });
        expect(await rows(tx, "w_gm_log")).toMatchObject([{ id: "g-1", actor_id: PERSON_ID.member1, what: "msg_delete" }]);
      }, async (tx) => {
        await tx`update app.w_messages set card = null, media = null, deleted_at = now(), deleted_kind = 'gm' where id in ('m-dice', 'm-pic')`;
        await tx`delete from app.w_gm_log`;
      });
      // 안 믿는 묶음: 주사위는 아는 모양만 · 사진 칸은 주소를 못 담고 · 기록은 짧은 글자만
      const msg = (id: string) => s.data.w_messages!.find((x) => x.id === id)!;
      msg("m-dice").card = { ...rolls, rolls: [99, 99], html: "<b>" };
      msg("m-pic").media = [{ t: "img", file: "f-msg", w: -5, h: 1e9, url: "http://evil" }, { t: "x", file: "y" }];
      s.data.w_gm_log![0]!.data = { who: "가".repeat(500), deep: { a: 1 } };
      s.data.w_gm_log!.push({ id: "g-2", world_id: W.guest, at: "2026-01-01T00:00:00Z", actor_id: null, what: "<b>", data: {} });
      const p = pickBackup(s.data, await tableCols(sql), false)!;
      const got = (id: string) => p.rows.w_messages.find((x) => x.id === id)!;
      expect(JSON.stringify([got("m-dice"), got("m-pic")])).not.toMatch(/evil|html|99, ?99/);
      expect(got("m-pic").media).toEqual([{ t: "img", file: "f-msg", w: 0, h: 100_000 }]);
      expect(p.rows.w_gm_log.length).toBe(1);
      expect(Object.keys(p.rows.w_gm_log[0]!.data as object)).toEqual(["who"]);
      expect(((p.rows.w_gm_log[0]!.data as { who: string }).who ?? "").length).toBeLessThanOrEqual(200);
    } finally {
      await unseed();
    }
  });
});

describe("홈 백업 — 놀이 상태(W3-①)", () => {
  const T = ["w_list_items", "w_char_state", "w_inventory", "w_effects"] as const;
  beforeEach(async () => {
    await sql`delete from app.files where state = 'w_mat'`;
    await seedPlay(sql);
    await seedState(sql);
  });
  afterAll(() => sql`delete from app.files where state = 'w_mat'`);

  it("묶음에 목록 · 막대와 화폐 · 가방 · 걸린 효과 · 아이템 그림이 들어가고 · 휴지통에 있는 세계의 것은 안 들어가요", async () => {
    await addItem(sql, "i-trash", "CANARY-TRASH", { cat: "c3" }, W.trashed);
    const s = await take();
    expect(T.map((t) => s.data[t]!.length)).toEqual([10, 1, 6, 2]);
    expect(JSON.stringify(s.data)).not.toContain("CANARY-TRASH");
    expect(s.data.files!.filter((f) => f.state === "w_mat").map((f) => f.id).sort()).toEqual([I.pic, I.picPipe].sort());
  });

  it("되돌리기(같은 홈 · 바꾸기): 쓰고 · 벗고 · 지운 것이 백업의 모습 그대로 · 그 뒤에 생긴 것은 사라져요", async () => {
    const s = await take();
    const before = await Promise.all(T.map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    await apply(s.data, "replace", true, async (tx, out) => {
      for (const [i, t] of T.entries()) expect(await rows(tx, t), t).toEqual(before[i]);
      expect(out.missing).toBe(0);
    }, async (tx) => {
      await tx`delete from app.w_effects`;
      await tx`update app.w_inventory set slot = null where id = ${B.pipe}`;
      await tx`delete from app.w_inventory where id = ${B.band}`;
      await tx`insert into app.w_inventory (id, world_id, character_id, item_id, n, slot) values ('b-new', ${W.guest}, ${P.one}, ${I.knife}, 1, 'e1')`;
      await tx`update app.w_char_state set hp = 1, money = 0`;
      await tx`update app.w_list_items set name = '바뀜', name_key = '바뀜' where id = ${I.band}`;
    });
  });

  it("다른 홈의 백업: 주인을 못 이은 캐릭터의 막대 · 가방 · 효과는 안 들어와요(이름만 남는 캐릭터) · 목록은 들어와요", async () => {
    const s = await take();
    for (const a of s.data.authors as { id: string; login_id: string }[]) if (a.id === PERSON_ID.co) a.login_id = "nobody-here";
    const other = JSON.parse(JSON.stringify(s.data).replaceAll(`"${PERSON_ID.co}"`, '"x-co"')) as Data;
    await apply(other, "merge", false, async (tx) => {
      expect([(await rows(tx, "w_list_items")).length, (await rows(tx, "w_char_state")).length, (await rows(tx, "w_inventory")).length, (await rows(tx, "w_effects")).length]).toEqual([10, 0, 0, 0]);
    }, (tx) => tx`delete from app.w_worlds`.then(() => tx`delete from app.files where world_id is not null`));
  });

  it("더하기: 손으로 고친 파일이 이 홈에 이미 있는 캐릭터에게 물건 · 돈 · 효과를 끼워 넣지 못해요", async () => {
    const s = await take();
    const was = await Promise.all(T.map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    s.data.w_inventory!.push({ ...s.data.w_inventory![0]!, id: "b-evil", n: 99, slot: null });
    s.data.w_effects!.push({ ...s.data.w_effects![0]!, id: "x-evil", ends: "perm", ref_id: null, left_n: null, until_at: null });
    s.data.w_char_state![0]!.money = 9_000_000;
    s.data.w_list_items!.push({ ...s.data.w_list_items![0]!, id: "i-evil", name: "끼워 넣은 것" });
    await apply(s.data, "merge", true, async (tx) => {
      for (const [i, t] of T.entries()) expect(await rows(tx, t), t).toEqual(was[i]);
    });
  });

  it("안 믿는 묶음의 틀린 줄은 건너뛰어요(범위 밖 막대 · 0개 · 모르는 효과 · 장비 없이 남은 장착 효과 · 남의 세계의 물건)", async () => {
    const s = await take();
    const [b, f] = [s.data.w_inventory!.find((x) => x.id === B.band)!, s.data.w_effects!.find((x) => x.ends === "turn")!];
    s.data.w_char_state![0]!.hp = 500;
    s.data.w_inventory!.push({ ...b, id: "b-zero", n: 0 }, { ...b, id: "b-two", slot: "e1", n: 2 }, { ...b, id: "b-half", n: 1.5 });
    s.data.w_effects!.push({ ...f, id: "x-unknown", k: "evil" }, { ...f, id: "x-nan", amt: "NaN" }, { ...f, id: "x-noturn", left_n: null });
    s.data.w_list_items!.push({ ...s.data.w_list_items![0]!, id: "i-big", name: "큰 것", data: { d: "가".repeat(70_000) } }, { ...s.data.w_list_items![0]!, id: "i-kind", name: "모르는 종류", kind: "evil" });
    const p = pickBackup(s.data, await tableCols(sql), false)!;
    expect(p.skipped).toBe(9);
    // 검사는 지났지만 이어지지 않는 것은 들일 때 빠져요
    const t = await take();
    t.data.w_effects!.push({ ...f, id: "x-orphan", ends: "worn", ref_id: "no-such", left_n: null });
    t.data.w_inventory!.push({ ...b, id: "b-other", item_id: "no-such", ord: 99 }, { ...t.data.w_inventory!.find((x) => x.id === B.pipe)!, id: "b-same-slot" });
    await apply(t.data, "replace", true, async (tx) => {
      expect([(await rows(tx, "w_inventory")).length, (await rows(tx, "w_effects")).length]).toEqual([6, 2]);
    });
  });
});

describe("홈 백업 — 받을 것 · 교환(W3-②)", () => {
  const card = (st: string) => ({ v: 1, id: "t-1", st, from: { id: P.one, n: "하나" }, to: { id: P.two, n: "두울" }, item: "붕대", n: 2, want: "", got: null });
  beforeEach(async () => {
    await sql`delete from app.files where state = 'w_mat'`;
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_claims (id, world_id, character_id, item_id, grade, n, src, ord) values ('c-1', ${W.guest}, ${P.one}, ${I.herb}, null, 4, 'lab', 1)`;
    const m = await addMsg(sql, R.open, "[교환] 하나 → 두울", { kind: "trade", scope: "chars", to: [P.one, P.two] });
    await sql`update app.w_messages set card = ${sql.json(card("wait"))} where id = ${m}`;
    await sql`insert into app.w_trades (id, world_id, room_id, message_id, from_char, to_char, row_id, n) values ('t-1', ${W.guest}, ${R.open}, ${m}, ${P.one}, ${P.two}, ${B.band}, 2)`;
  });
  afterAll(() => sql`delete from app.files where state = 'w_mat'`);

  it("받을 것은 들어가고 되돌아와요 · 기다리는 교환(잠금)은 안 들어가고 카드는 '저절로 취소'로", async () => {
    const s = await take();
    expect([s.data.w_claims!.length, s.data.w_trades]).toEqual([1, undefined]);
    const before = await rolledBack(sql, (tx) => rows(tx, "w_claims"));
    await apply(s.data, "replace", true, async (tx) => {
      expect(await rows(tx, "w_claims")).toEqual(before);
      expect((await rows(tx, "w_trades")).length, "잠금은 백업에 없어요").toBe(0);
      const [m] = await tx`select card from app.w_messages where kind = 'trade'`;
      expect((m!.card as { st: string }).st).toBe("void");
    }, async (tx) => {
      await tx`delete from app.w_claims`;
    });
  });

  it("다른 홈의 백업: 주인을 못 이은 캐릭터의 받을 것은 안 들어와요 · 손으로 고친 파일이 남의 캐릭터에게 받을 것을 끼워 넣지 못해요", async () => {
    const s = await take();
    for (const a of s.data.authors as { id: string; login_id: string }[]) if (a.id === PERSON_ID.co) a.login_id = "nobody-here";
    const other = JSON.parse(JSON.stringify(s.data).replaceAll(`"${PERSON_ID.co}"`, '"x-co"')) as Data;
    await apply(other, "merge", false, async (tx) => {
      expect((await rows(tx, "w_claims")).length).toBe(0);
    }, (tx) => tx`delete from app.w_worlds`.then(() => tx`delete from app.files where world_id is not null`));
    const t = await take();
    const was = await rolledBack(sql, (tx) => rows(tx, "w_claims"));
    t.data.w_claims!.push({ ...t.data.w_claims![0]!, id: "c-evil", n: 999 }, { ...t.data.w_claims![0]!, id: "c-more", item_id: I.band });
    await apply(t.data, "merge", true, async (tx) => {
      expect(await rows(tx, "w_claims")).toEqual(was);
    });
  });

  it("안 믿는 묶음의 틀린 받을 것 줄은 건너뛰어요 · 세계를 지우면 받을 것 · 교환도 같이 지워져요", async () => {
    const s = await take();
    const c = s.data.w_claims![0]!;
    s.data.w_claims!.push({ ...c, id: "c-zero", n: 0 }, { ...c, id: "c-big", n: 1000 }, { ...c, id: "c-src", src: "EVIL!" }, { ...c, id: "c-grade", grade: 10 });
    expect(pickBackup(s.data, await tableCols(sql), false)!.skipped).toBe(4);
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect([(await rows(tx, "w_claims")).length, (await rows(tx, "w_trades")).length]).toEqual([0, 0]);
    });
  });
});

describe("홈 백업 — 호감도 · 상점 재고(W6-①)", () => {
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('m-1', ${W.guest}, 'mpc', '상인', '상인', ${sql.json({ loveOn: true, cShop: true } as never)})`;
    await sql`insert into app.w_favor (world_id, character_id, mpc_id, n) values (${W.guest}, ${P.one}, 'm-1', 42)`;
    await sql`insert into app.w_shop_stock (world_id, mpc_id, item_id, day_key, sold) values (${W.guest}, 'm-1', ${I.band}, 'd:3', 2)`;
  });

  it("호감도 · 재고는 들어가고 되돌아와요 · 손으로 고친 줄(범위 밖 · 남의 캐릭터 · MPC 아닌 번호)은 건너뛰어요", async () => {
    const s = await take();
    expect([s.data.w_favor!.length, s.data.w_shop_stock!.length]).toEqual([1, 1]);
    const before = await Promise.all(["w_favor", "w_shop_stock"].map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    await apply(s.data, "replace", true, async (tx) => {
      expect(await rows(tx, "w_favor")).toEqual(before[0]);
      expect(await rows(tx, "w_shop_stock")).toEqual(before[1]);
    }, async (tx) => {
      await tx`update app.w_favor set n = 1`;
      await tx`delete from app.w_shop_stock`;
    });
    // 범위 밖 = 건너뜀(셈에 들어가요)
    const bad = await take();
    bad.data.w_favor!.push({ ...bad.data.w_favor![0]!, n: 1000 });
    bad.data.w_shop_stock!.push({ ...bad.data.w_shop_stock![0]!, sold: -1 });
    expect(pickBackup(bad.data, await tableCols(sql), false)!.skipped).toBe(2);
    // 모양은 맞지만 가리키는 것이 틀린 줄 = 안 들어와요(MPC 아닌 번호 · 다른 세계의 캐릭터 · 같은 캐릭터 × MPC 두 줄)
    const t = await take();
    const f = t.data.w_favor![0]!;
    t.data.w_favor!.push({ ...f, mpc_id: I.band }, { ...f, character_id: P.shut }, { ...f, n: 7 });
    t.data.w_shop_stock!.push({ ...t.data.w_shop_stock![0]!, mpc_id: I.herb });
    await apply(t.data, "replace", true, async (tx) => {
      expect(await rows(tx, "w_favor")).toEqual(before[0]);
      expect(await rows(tx, "w_shop_stock")).toEqual(before[1]);
    });
  });

  it("세계를 지우면 · 캐릭터가 사라지면 같이 지워져요", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_characters where id = ${P.one}`;
      expect((await rows(tx, "w_favor")).length).toBe(0);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await rows(tx, "w_shop_stock")).length).toBe(0);
    });
  });
});

describe("홈 백업 — 블록 엔진(W4-①)", () => {
  const choiceCard = (st: string) => ({ v: 1, run: "run-1", block: "c1", q: "어디로?", opts: [{ n: 0, t: "왼쪽" }], who: "presser", by: { id: P.one, n: "하나" }, votes: [], voters: [], pick: null, st, ends: null, tie: false });
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_entries (id, world_id, name, kind, ord, data) values ('e-1', ${W.guest}, '문 열기', 'act', 1, ${sql.json({ cnt: "n", cntN: 2, blocks: [{ id: "t1", t: "text", v: { body: [{ t: "열렸어요" }] } }] } as never)})`;
    await sql`insert into app.w_flag_defs (id, world_id, name, scope) values ('f-w', ${W.guest}, '전기', 'world'), ('f-c', ${W.guest}, '열쇠', 'char'), ('f-r', ${W.guest}, '불', 'room')`;
    await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, 'f-w')`;
    await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, 'f-c', ${P.one})`;
    await sql`insert into app.w_flag_values (world_id, flag_id, room_id) values (${W.guest}, 'f-r', ${R.open})`;
    await sql`insert into app.w_counters (world_id, k, n, character_id) values (${W.guest}, ${`e:e-1:c:${P.one}`}, 1, ${P.one})`;
    const m = await addMsg(sql, R.open, "어디로?", { kind: "choice", by: null, char: null, name: "", author: null });
    await sql`update app.w_messages set card = ${sql.json(choiceCard("wait"))} where id = ${m}`;
    const j = await addMsg(sql, R.open, "판정", { kind: "judge", by: null, char: null, name: "", author: null });
    await sql`insert into app.w_message_gm (message_id, world_id, data) values (${j}, ${W.guest}, ${sql.json({ t: "judge", entry: "문 열기", block: "j1", judge: { entry: "문 열기", block: "j1", dc: 8, die: "1D10", rolls: [], res: "ok" } } as never)})`;
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data) values ('run-1', ${W.guest}, ${R.open}, 'e-1', ${P.one}, ${[P.one]}, ${sql.json({ id: "run-1" } as never)})`;
  });

  it("진입 · 플래그 · 횟수 · GM 덧칸은 들어가고 되돌아와요 · 도는 흐름은 안 들어가고 기다리던 카드는 '끝난 진행'으로", async () => {
    const s = await take();
    expect([s.data.w_entries!.length, s.data.w_flag_defs!.length, s.data.w_flag_values!.length, s.data.w_counters!.length, s.data.w_message_gm!.length, s.data.w_runs]).toEqual([1, 3, 3, 1, 1, undefined]);
    const play = ["w_entries", "w_flag_defs", "w_flag_values", "w_counters", "w_message_gm"];
    const before = await Promise.all(play.map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    await apply(s.data, "replace", true, async (tx) => {
      for (const [i, t] of play.entries()) expect(await rows(tx, t), t).toEqual(before[i]);
      expect((await rows(tx, "w_runs")).length, "도는 흐름은 비어요").toBe(0);
      const [m] = await tx`select card from app.w_messages where kind = 'choice'`;
      expect((m!.card as { st: string }).st).toBe("void");
    }, async (tx) => {
      await tx`delete from app.w_entries`;
      await tx`delete from app.w_flag_values`;
      await tx`update app.w_counters set n = 2`;
    });
  });

  it("다른 홈의 백업: 진입은 엔진과 같은 함수로 다시 읽고(모르는 칸 · 틀린 블록 0) · 남의 방 · 캐릭터를 가리키는 플래그 · 횟수는 안 들어와요", async () => {
    const s = await take();
    s.data.w_entries![0]!.data = { blocks: [{ id: "x", t: "evil", v: {} }, { id: "t1", t: "text", v: { body: [{ t: "열렸어요" }], onclick: "alert(1)" } }], script: "<b>" };
    s.data.w_flag_values!.push({ world_id: W.guest, flag_id: "f-c", room_id: null, character_id: "p-nobody", at: new Date().toISOString() });
    s.data.w_counters!.push({ world_id: W.guest, k: "e:e-1:c:p-nobody", n: 9, room_id: null, character_id: "p-nobody", at: new Date().toISOString() });
    s.data.w_counters!.push({ world_id: W.guest, k: "e:bad key", n: 1, room_id: null, character_id: null, at: new Date().toISOString() });
    const picked = pickBackup(JSON.parse(JSON.stringify(s.data)), await tableCols(sql), false)!;
    expect(picked.skipped, "틀린 열쇠의 횟수 줄").toBe(1);
    await apply({ ...s.data, w_counters: s.data.w_counters!.filter((c) => c.k !== "e:bad key") }, "replace", false, async (tx) => {
      const [e] = await tx`select data from app.w_entries`;
      const data = e!.data as { blocks: { t: string; v: Record<string, unknown> }[]; script?: unknown };
      expect([data.blocks.map((b) => b.t), data.script, data.blocks[0]!.v.onclick]).toEqual([["text"], undefined, undefined]);
      expect((await rows(tx, "w_flag_values")).some((v) => v.character_id === "p-nobody")).toBe(false);
      expect((await rows(tx, "w_counters")).some((v) => v.character_id === "p-nobody")).toBe(false);
    });
  });

  it("세계를 진짜 지우면 진입 · 플래그 · 횟수 · 흐름 · GM 덧칸도 같이 · 방을 지우면 그 방의 것도 같이", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_rooms where id = ${R.open}`;
      expect([(await rows(tx, "w_runs")).length, (await tx`select 1 from app.w_flag_values where room_id is not null`).length, (await rows(tx, "w_message_gm")).length]).toEqual([0, 0, 0]);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      for (const t of ["w_entries", "w_flag_defs", "w_flag_values", "w_counters", "w_runs", "w_message_gm"]) expect((await rows(tx, t)).length, t).toBe(0);
    });
  });
});

describe("홈 백업 — 블록이 바꾼 브금(W4-②)", () => {
  beforeEach(async () => {
    await seedPlay(sql);
    await sql`insert into app.w_world_state (world_id, bgm) values (${W.guest}, ${sql.json({ off: true, by: "정전", fade: "now" } as never)})`;
    await sql`insert into app.w_room_marks (room_id, world_id, bgm) values (${R.open}, ${W.guest}, ${sql.json({ yt: "dQw4w9WgXcQ", list: "", title: "방 곡", by: "음악", fade: "slow" } as never)})`;
  });

  it("세계 · 방의 브금은 들어가고 되돌아와요", async () => {
    const s = await take();
    expect([s.data.w_world_state!.length, s.data.w_room_marks!.length]).toEqual([1, 1]);
    const before = await Promise.all(["w_world_state", "w_room_marks"].map((t) => rolledBack(sql, (tx) => rows(tx, t))));
    await apply(s.data, "replace", true, async (tx) => {
      expect(await rows(tx, "w_world_state")).toEqual(before[0]);
      expect(await rows(tx, "w_room_marks")).toEqual(before[1]);
    }, async (tx) => {
      await tx`delete from app.w_room_marks`;
      await tx`update app.w_world_state set bgm = null`;
    });
  });

  it("다른 홈의 백업: 틀린 곡 번호 · 주소 · 모르는 칸은 버리고 · 없는 방 · 다른 세계의 방을 가리키면 안 들어와요", async () => {
    const s = await take();
    s.data.w_room_marks![0]!.bgm = { yt: "https://evil.example/x", title: "<b>", onplay: "alert(1)" };
    s.data.w_room_marks!.push({ room_id: "r-nobody", world_id: W.guest, bgm: { off: true }, updated_at: new Date().toISOString() });
    s.data.w_room_marks!.push({ room_id: R.shut, world_id: W.guest, bgm: { off: true }, updated_at: new Date().toISOString() });
    s.data.w_world_state![0]!.bgm = { yt: "dQw4w9WgXcQ", title: "세계 곡", fade: "now", extra: 1 };
    const picked = pickBackup(JSON.parse(JSON.stringify(s.data)), await tableCols(sql), false)!;
    expect(picked.skipped, "틀린 곡 주소의 줄").toBe(1);
    await apply({ ...s.data, w_room_marks: s.data.w_room_marks!.slice(1) }, "replace", false, async (tx) => {
      expect((await rows(tx, "w_room_marks")).length, "없는 방 · 다른 세계의 방").toBe(0);
      expect((await rows(tx, "w_world_state")).map((w) => w.bgm)).toEqual([{ yt: "dQw4w9WgXcQ", list: "", title: "세계 곡", by: "", fade: "now" }]);
    });
  });

  it("세계 · 방을 진짜 지우면 브금도 같이", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_rooms where id = ${R.open}`;
      expect((await rows(tx, "w_room_marks")).length).toBe(0);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await rows(tx, "w_world_state")).length).toBe(0);
    });
  });
});

describe("홈 백업 — 흐름 블록(W4-③): 일차 · 본 엔딩 · 제한시간", () => {
  beforeEach(async () => {
    await seedPlay(sql);
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('n-1', ${W.guest}, 'ending', '탈출 엔딩', '탈출 엔딩', '{}'::jsonb) on conflict do nothing`;
    await sql`insert into app.w_world_state (world_id, day) values (${W.guest}, 4) on conflict (world_id) do update set day = 4`;
    await sql`insert into app.w_endings (world_id, character_id, ending_id, room_id) values (${W.guest}, ${P.one}, 'n-1', ${R.open}) on conflict do nothing`;
    await sql`insert into app.w_timers (room_id, world_id, data, ends) values (${R.open}, ${W.guest}, '{"label":"시계"}'::jsonb, now() + interval '1 hour') on conflict do nothing`;
    // 기다리던 흐름 카드 셋(도는 제한시간 · 열린 투표 · 풀던 퍼즐) — 되돌리면 흐름 · 제한시간이 비워지니 카드도 "끝난 진행"이어야 해요(D11-review-4 3장 ⑨)
    const cards: [string, Record<string, unknown>][] = [
      ["timer", { v: 1, t: "timer", label: "시계", secs: 3600, ends: new Date(Date.now() + 3_600_000).toISOString(), show: true, lock: false, warn: 120, st: "run" }],
      ["vote", { v: 1, t: "vote", run: "run-1", block: "v1", q: "어디로", cand: "list", opts: [{ n: 0, t: "북" }, { n: 1, t: "남" }], open: false, abst: false, closeBy: "all", tally: [1, 0], abstN: 0, voted: 1, voters: [], picks: [], ends: null, round: 1, st: "wait", win: [], how: "" }],
      ["puzzle", { v: 1, t: "puzzle", run: "run-1", block: "z1", q: "암호는", tries: 3, left: 2, wrong: 1, hint: null, hintIn: 0, st: "wait", by: null }],
    ];
    for (const [kind, card] of cards) {
      const m = await addMsg(sql, R.open, "흐름 카드", { kind, by: null, char: null, name: "", author: null });
      await sql`update app.w_messages set card = ${sql.json(card as never)} where id = ${m}`;
    }
  });

  it("이 홈의 백업을 되돌려도 기다리던 제한시간 · 투표 · 퍼즐 카드는 '끝난 진행'으로(누를 수 없는 카드가 열린 채 남지 않아요)", async () => {
    const s = await take();
    await apply(s.data, "replace", true, async (tx) => {
      const got = await tx`select kind, card from app.w_messages where kind in ('timer', 'vote', 'puzzle') order by kind`;
      expect(got.map((m) => [m.kind, (m.card as { st: string }).st])).toEqual([["puzzle", "void"], ["timer", "void"], ["vote", "void"]]);
    });
  });

  it("일차 · 본 엔딩은 들어가고 되돌아와요 · 제한시간은 안 들어가고 되돌리면 비워져요", async () => {
    const s = await take();
    expect(s.data.w_world_state!.find((x) => x.world_id === W.guest)!.day).toBe(4);
    expect(s.data.w_endings!.map((e) => [e.character_id, e.ending_id])).toEqual([[P.one, "n-1"]]);
    expect(s.data.w_timers, "제한시간은 그 순간의 상태").toBeUndefined();
    const before = await rolledBack(sql, (tx) => rows(tx, "w_endings"));
    await apply(s.data, "replace", true, async (tx) => {
      expect(await rows(tx, "w_endings")).toEqual(before);
      expect((await tx`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day).toBe(4);
      expect((await tx`select 1 from app.w_timers`).length).toBe(0);
    });
  });

  it("다른 홈의 백업: 틀린 일차 · 없는 캐릭터 · 다른 종류의 목록 항목을 가리키는 본 엔딩은 안 들어와요 · 옛 백업(일차 칸 없음)은 1일차", async () => {
    const s = await take();
    s.data.w_world_state!.find((x) => x.world_id === W.guest)!.day = 0;
    const picked = pickBackup(JSON.parse(JSON.stringify(s.data)), await tableCols(sql), false)!;
    expect(picked.skipped, "틀린 일차의 줄").toBe(1);
    const old = JSON.parse(JSON.stringify(s.data)) as Data;
    for (const x of old.w_world_state!) delete x.day;
    old.w_endings!.push({ world_id: W.guest, character_id: "p-nobody", ending_id: "n-1", room_id: null, at: new Date().toISOString() });
    old.w_endings!.push({ world_id: W.guest, character_id: P.two, ending_id: I.band, room_id: "r-nobody", at: new Date().toISOString() });
    await apply(old, "replace", false, async (tx) => {
      expect((await rows(tx, "w_endings")).map((e) => [e.character_id, e.ending_id])).toEqual([[P.one, "n-1"]]);
      expect((await tx`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day).toBe(1);
    });
  });

  it("지운 메시지(〈삭제된 메시지〉)는 지운 표시 그대로 되돌아와요 — 지움 표시를 버려 짝 규칙에 걸리던 고침(12-19 시험용 홈)", async () => {
    const [m] = await sql`select id from app.w_messages where room_id = ${R.open} and kind = 'chat' order by seq limit 1`;
    await sql`update app.w_messages set body = '', deleted_at = now(), deleted_kind = 'gm' where id = ${m!.id}`;
    const s = await take();
    await apply(s.data, "replace", true, async (tx) => {
      const [r] = await tx`select deleted_kind, deleted_at is not null as gone from app.w_messages where id = ${m!.id}`;
      expect(r).toEqual({ deleted_kind: "gm", gone: true });
    });
    await apply(s.data, "replace", false, async (tx) => {
      expect((await tx`select deleted_kind from app.w_messages where id = ${m!.id}`)[0]?.deleted_kind ?? "gm").toBe("gm");
    });
  });

  it("캐릭터 · 엔딩 목록 · 방 · 세계를 지우면 같이", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_rooms where id = ${R.open}`;
      expect([(await rows(tx, "w_timers")).length, (await rows(tx, "w_endings")).length]).toEqual([0, 1]);
      await tx`delete from app.w_list_items where id = 'n-1'`;
      expect((await rows(tx, "w_endings")).length).toBe(0);
    });
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      for (const t of ["w_endings", "w_timers", "w_world_state"]) expect((await rows(tx, t)).length, t).toBe(0);
    });
  });
});

describe("홈 백업 — 장소 · 연결(W5-①)", () => {
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_places (id, world_id, name, kind, ord, data) values ('pl-a', ${W.guest}, '광장', 'normal', 0, '{"text":"넓다","lab_key":"yard","evil":1}'::jsonb), ('pl-b', ${W.guest}, '골목', 'danger', 1, '{"pin":{"m":"none"}}'::jsonb) on conflict do nothing`;
    await sql`insert into app.w_place_links (world_id, a, b, dir) values (${W.guest}, 'pl-a', 'pl-b', 'one') on conflict do nothing`;
    await sql`update app.w_rooms set place_id = 'pl-a' where id = ${R.open}`;
    await sql`update app.w_char_state set at_room = ${R.open} where character_id = ${P.one}`;
  });

  it("장소 · 연결 · 방의 장소는 들어가고 되돌아와요(모르는 칸은 떨어져 나가요) · 캐릭터의 지금 있는 방은 안 들어가요", async () => {
    const s = await take();
    expect(s.data.w_places!.map((p) => p.id).sort()).toEqual(["pl-a", "pl-b"]);
    expect(JSON.stringify(s.data.w_char_state)).not.toContain("at_room");
    await apply(s.data, "replace", true, async (tx) => {
      expect((await tx`select id, name, kind from app.w_places order by id`).map((r) => [r.id, r.name, r.kind])).toEqual([["pl-a", "광장", "normal"], ["pl-b", "골목", "danger"]]);
      const [a] = await tx`select data from app.w_places where id = 'pl-a'`;
      expect(a!.data).toMatchObject({ text: "넓다", lab_key: "yard" });
      expect(JSON.stringify(a!.data)).not.toContain("evil");
      expect((await tx`select a, b, dir from app.w_place_links`).map((r) => [r.a, r.b, r.dir])).toEqual([["pl-a", "pl-b", "one"]]);
      expect((await tx`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id).toBe("pl-a");
      expect((await tx`select at_room from app.w_char_state where character_id = ${P.one}`)[0]!.at_room).toBeNull();
    }, (tx) => tx`delete from app.w_rooms`.then(() => tx`delete from app.w_places`));
  });

  it("다른 홈의 백업: 없는 장소를 가리키는 방 · 진입은 장소 없이 · 다른 세계의 장소를 잇는 연결은 안 들어와요", async () => {
    const s = await take();
    const other = JSON.parse(JSON.stringify(s.data)) as Data;
    other.w_rooms!.find((r) => r.id === R.secret)!.place_id = "pl-nowhere";
    other.w_place_links!.push({ world_id: W.guest, a: "pl-a", b: "pl-zz", dir: "both" });
    await apply(other, "replace", false, async (tx) => {
      expect((await tx`select place_id from app.w_rooms where id = ${R.secret}`)[0]!.place_id).toBeNull();
      expect((await tx`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id).toBe("pl-a");
      expect((await tx`select count(*)::int as n from app.w_place_links`)[0]!.n).toBe(1);
    });
  });

  // 지역(W5-② · D11-W5-2 5장 "다섯 곳") — 안쪽 장소의 번호가 지역보다 앞에 와도(묶음의 차례) 지역 줄을 먼저 들여요
  const addArea = async () => {
    await sql`insert into app.w_places (id, world_id, name, kind, ord, is_area, data) values ('pl-z', ${W.guest}, '폐건물', 'normal', 2, true, '{"area_start":"pl-c","near_only":true}'::jsonb) on conflict do nothing`;
    await sql`insert into app.w_places (id, world_id, name, kind, ord, area_id, data) values ('pl-c', ${W.guest}, '1층', 'normal', 3, 'pl-z', '{"text":"로비","can_exit":true}'::jsonb), ('pl-d', ${W.guest}, '2층', 'normal', 4, 'pl-z', '{"kick":true,"kick_to":"pl-a"}'::jsonb) on conflict do nothing`;
    await sql`insert into app.w_place_links (world_id, a, b, dir) values (${W.guest}, 'pl-c', 'pl-d', 'both'), (${W.guest}, 'pl-a', 'pl-z', 'both') on conflict do nothing`;
  };
  it("지역: 지역 줄 · 안쪽 장소 · 지역의 칸(처음 장소 · 연결된 곳만 · 나갈 수 있음 · 쫓겨남)이 들어가고 되돌아와요", async () => {
    await addArea();
    const s = await take();
    expect(s.data.w_places!.map((p) => p.id).sort()).toEqual(["pl-a", "pl-b", "pl-c", "pl-d", "pl-z"]);
    await apply(s.data, "replace", true, async (tx) => {
      expect((await tx`select id, is_area, area_id from app.w_places order by id`).map((r) => [r.id, r.is_area, r.area_id])).toEqual([
        ["pl-a", false, null], ["pl-b", false, null], ["pl-c", false, "pl-z"], ["pl-d", false, "pl-z"], ["pl-z", true, null],
      ]);
      const d = Object.fromEntries((await tx`select id, data from app.w_places where id in ('pl-z', 'pl-c', 'pl-d')`).map((r) => [r.id, r.data]));
      expect(d["pl-z"]).toMatchObject({ area_start: "pl-c", near_only: true });
      expect(d["pl-c"]).toMatchObject({ can_exit: true });
      expect(d["pl-d"]).toMatchObject({ kick: true, kick_to: "pl-a" });
      expect((await tx`select a, b from app.w_place_links order by a, b`).map((r) => `${r.a}-${r.b}`)).toEqual(["pl-a-pl-b", "pl-a-pl-z", "pl-c-pl-d"]);
    }, (tx) => tx`delete from app.w_rooms`.then(() => tx`delete from app.w_places`));
  });
  it("지역 · 다른 홈의 백업: 지역 줄에 앉은 방 · 진입은 처음 장소로 · 지역이 없는 안쪽 장소는 바깥으로 · 층이 다른 연결은 안 들어와요", async () => {
    await addArea();
    const s = await take();
    const other = JSON.parse(JSON.stringify(s.data)) as Data;
    other.w_rooms!.find((r) => r.id === R.secret)!.place_id = "pl-z";
    other.w_places!.find((p) => p.id === "pl-d")!.area_id = "pl-gone";
    other.w_places!.push({ ...other.w_places!.find((p) => p.id === "pl-c")!, id: "pl-e", name: "지하", area_id: "pl-a" });
    other.w_place_links!.push({ world_id: W.guest, a: "pl-a", b: "pl-c", dir: "both" });
    await apply(other, "replace", false, async (tx) => {
      expect((await tx`select place_id from app.w_rooms where id = ${R.secret}`)[0]!.place_id).toBe("pl-c");
      expect((await tx`select id, is_area, area_id from app.w_places where id in ('pl-c', 'pl-d', 'pl-e') order by id`).map((r) => [r.id, r.area_id])).toEqual([["pl-c", "pl-z"], ["pl-d", null], ["pl-e", null]]);
      // pl-c-pl-d는 이제 층이 달라요(pl-d가 바깥으로) · pl-a-pl-c도 층이 달라요
      expect((await tx`select a, b from app.w_place_links order by a, b`).map((r) => `${r.a}-${r.b}`)).toEqual(["pl-a-pl-b", "pl-a-pl-z"]);
    });
  });

  it("세계를 지우면 장소 · 연결도 같이 · 방 · 진입이 가리키는 장소는 혼자 못 지워요", async () => {
    await rolledBack(sql, async (tx) => {
      await expect(tx`delete from app.w_places where id = 'pl-a'`).rejects.toThrow();
    });
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      for (const t of ["w_places", "w_place_links"]) expect((await rows(tx, t)).length, t).toBe(0);
    });
    // 지역(W5-②): 세계를 지우면 지역 · 안쪽 장소도 같이 · 안쪽 장소가 있는 지역은 혼자 못 지워요
    await addArea();
    await rolledBack(sql, async (tx) => {
      await expect(tx`delete from app.w_places where id = 'pl-z'`).rejects.toThrow();
    });
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await rows(tx, "w_places")).length).toBe(0);
    });
  });
});

describe("세계를 보는 차례 — DB의 함수와 화면의 권한 함수가 같은 답(D6a 9-1 · 9-2)", () => {
  it("상태 4 × 구경 3 × 게시판 3 × 자리 5 × 사람 — 볼 수 있나 · 구경할 수 있나", async () => {
    const roleOf: Record<string, string> = { guest: "guest", pending: "pending", rejected: "pending", world_only: "world_only", member2: "member", co: "co", owner: "owner" };
    let n = 0;
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_worlds`;
      const all: { id: string; t: WorldTarget }[] = [];
      for (const view of ["all", "member", "co"] as const) {
        await tx`insert into app.boards (id, t, kind, name, in_menu, on_desk, ord, view, write, comments, show_pw, show_member, per_pc, per_mob, new_tab) values (${`b-${view}`}, 'board', 'world', ${`세계 ${view}`}, true, true, 950, ${view}, 'co', 'off', 'lock', 'lock', 10, 10, false)`;
        for (const status of WORLD_STATUS) for (const spec of WORLD_SPEC) for (const seat of [...SEATS, null] as Seat[]) {
          const id = `x${++n}`;
          await tx`insert into app.w_worlds (id, board_id, name, name_key, status, spec) values (${id}, ${`b-${view}`}, ${id}, ${id}, ${status}, ${spec})`;
          all.push({ id, t: { status, spec, seat, join: "all", board_view: view } });
        }
      }
      for (const who of PEOPLE.filter((p) => p in roleOf)) {
        const me = PERSON_ID[who];
        await tx`delete from app.w_world_people`;
        await tx`update app.w_worlds set gm_id = null`;
        if (me) for (const w of all) {
          if (w.t.seat === "gm") await tx`update app.w_worlds set gm_id = ${me} where id = ${w.id}`;
          else if (w.t.seat) await tx`insert into app.w_world_people (world_id, member_id, co_gm, co_at, part) values (${w.id}, ${me}, ${w.t.seat === "cogm"}, ${w.t.seat === "cogm" ? new Date() : null}, ${w.t.seat === "cogm" ? "none" : w.t.seat})`;
        }
        await tx`select set_config('app.viewer_id', ${me ?? ""}, true)`;
        const [got] = await tx`select app.w_visible_worlds() as see, app.w_inside_worlds() as inside, app.w_gm_worlds() as gm`;
        const v = { ...GUEST, id: me, role: roleOf[who] as "guest" };
        for (const w of all) {
          const t = me ? w.t : { ...w.t, seat: null };
          const gm = (t.seat === "gm" || t.seat === "cogm") && ["member", "co", "owner"].includes(v.role);
          const where = `${who} ${JSON.stringify(t)}`;
          expect((got!.see as string[]).includes(w.id), `볼 수 있나 ${where}`).toBe(seeWorld(v, t));
          expect((got!.gm as string[]).includes(w.id), `GM 쪽인가 ${where}`).toBe(gm);
          expect((got!.inside as string[]).includes(w.id), `안을 읽나 ${where}`).toBe(gm || (t.seat === "in" && t.status !== "prep" && ["world_only", "member", "co", "owner"].includes(v.role)) || watchWorld(v, t));
        }
      }
    });
    expect(n).toBe(180);
  });

  it("안쪽 읽기 역할은 세계 표를 읽기만 해요(쓰기 거절)", async () => {
    for (const q of ["update app.w_worlds set name = 'x'", "delete from app.w_world_people", "insert into app.w_home default values"]) {
      const got = await asReader(sql, PERSON_ID.member1, (tx) => tx.unsafe(q)).catch((e: { code?: string }) => ({ kind: "denied" as const, code: e.code }));
      expect(got.kind, q).toBe("denied");
    }
  });
});

describe("홈 백업 — 퀘스트(W6-②)", () => {
  const def = (o: object = {}) => sql.json({ from: "block", goals: [{ k: "give", x: I.band, c: 1 }], ...o } as never);
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('q-1', ${W.guest}, 'quest', '심부름', '심부름', ${def()}), ('q-2', ${W.guest}, 'quest', '순찰', '순찰', ${def()})`;
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, prog, n, day_key, via, inv, got_at, team) values
      (${W.guest}, ${P.one}, 'q-1', 'got', ${["place:pl-1"]}, 2, 'r:2026-12-22', 'give', null, now(), 'tm-1'),
      (${W.guest}, ${P.two}, 'q-1', 'none', '{}', 0, '', 'give', ${sql.json({ from: P.one, n: "하나", team: "tm-1" })}, null, '')`;
  });
  it("받은 퀘스트 · 진행도 · 초대가 들어가고 되돌아와요 · 손으로 고친 줄은 건너뛰어요", async () => {
    const s = await take();
    expect(s.data.w_quests!.length).toBe(2);
    const before = await rolledBack(sql, (tx) => rows(tx, "w_quests"));
    await apply(s.data, "replace", true, async (tx) => expect(await rows(tx, "w_quests")).toEqual(before), async (tx) => void (await tx`delete from app.w_quests`));
    // 범위 밖 · 모르는 상태 · 끝없는 진행도 = 건너뜀
    const bad = await take();
    const r = bad.data.w_quests![0]!;
    bad.data.w_quests!.push({ ...r, quest_id: "q-2", st: "won" }, { ...r, quest_id: "q-2", n: -1 }, { ...r, quest_id: "q-2", prog: Array.from({ length: 13 }, (_, i) => `place:${i}`) }, { ...r, quest_id: "q-2", team: "띄어 쓴 표시" });
    expect(pickBackup(bad.data, await tableCols(sql), false)!.skipped).toBe(4);
    // 가리키는 것이 틀린 줄(퀘스트 아닌 번호 · 다른 세계의 캐릭터 · 같은 캐릭터 × 퀘스트 두 줄) = 안 들어와요
    const t = await take();
    const g = t.data.w_quests!.find((x) => x.character_id === P.one)!;
    t.data.w_quests!.push({ ...g, quest_id: I.band }, { ...g, character_id: P.shut }, { ...g, n: 7 });
    await apply(t.data, "replace", true, async (tx) => expect(await rows(tx, "w_quests")).toEqual(before));
  });
  it("캐릭터 · 세계를 지우면 같이 지워져요", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_characters where id = ${P.one}`;
      expect((await rows(tx, "w_quests")).length).toBe(1);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await rows(tx, "w_quests")).length).toBe(0);
    });
  });
});

describe("홈 백업 — 제작 · 키우기(W7-①)", () => {
  const T = ["w_recipes", "w_crafting", "w_farm_slots"] as const;
  const all = (tx: Parameters<typeof rows>[0]) => Promise.all(T.map((t) => rows(tx, t)));
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_places (id, world_id, name) values ('pl-b7', ${W.guest}, '베이스')`;
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values
      ('rc-1', ${W.guest}, 'recipe', '수프', '수프', ${sql.json({ gm: "none", res: I.band, mats: [{ i: I.herb, c: 1 }], know: "learn" })}),
      ('rc-2', ${W.guest}, 'recipe', '죽', '죽', ${sql.json({ gm: "none", res: I.band, mats: [{ i: I.herb, c: 1 }], know: "learn" })}),
      ('fm-1', ${W.guest}, 'farm', '감자', '감자', ${sql.json({ fk: "crop", seed: I.herb, stages: [{ n: "싹", h: 1 }], yield: [{ i: I.herb, a: 1, b: 1, w: 1 }] })})`;
    await sql`insert into app.w_recipes (world_id, character_id, recipe_id) values (${W.guest}, ${P.one}, 'rc-1')`;
    await sql`insert into app.w_crafting (id, world_id, character_id, recipe_id, recipe_name, item_id, grade, grade_name, n, at, ends_at, noted) values
      ('cr-1', ${W.guest}, ${P.one}, 'rc-1', '수프', ${I.band}, 1, '좋음', 2, now(), now() + interval '1 hour', false), ('cr-2', ${W.guest}, ${P.two}, null, '지운 레시피', ${I.band}, null, '', 1, now(), now(), true)`;
    await sql`insert into app.w_farm_slots (id, world_id, character_id, place_id, kind, slot, farm_id, from_at, ends_at, fast, care, care_at, got, noted) values
      ('fs-1', ${W.guest}, ${P.one}, null, 'crop', 0, 'fm-1', now(), now() + interval '1 hour', 12.5, 2, now(), 1, false), ('fs-2', ${W.guest}, ${P.one}, 'pl-b7', 'crop', 0, 'fm-1', now(), now(), 0, 0, null, 0, true)`;
  });
  it("배운 레시피 · 만드는 중 · 심은 칸이 들어가고 되돌아와요 · 손으로 고친 줄은 건너뛰어요", async () => {
    const s = await take();
    expect(T.map((t) => s.data[t]!.length)).toEqual([1, 2, 2]);
    const before = await rolledBack(sql, all);
    await apply(s.data, "replace", true, async (tx) => expect(await all(tx)).toEqual(before), async (tx) => {
      for (const t of T) await tx.unsafe(`delete from app.${t}`);
    });
    // 범위 밖 · 모르는 종류 = 건너뜀
    const bad = await take();
    const [c, f] = [bad.data.w_crafting![0]!, bad.data.w_farm_slots!.find((x) => x.id === "fs-1")!];
    bad.data.w_crafting!.push({ ...c, id: "x1", n: 0 }, { ...c, id: "x2", grade: 10 }, { ...c, id: "x3", recipe_name: "가".repeat(61) });
    bad.data.w_farm_slots!.push({ ...f, id: "y1", slot: 100 }, { ...f, id: "y2", slot: 1, kind: "fish" }, { ...f, id: "y3", slot: 1, fast: 100 });
    expect(pickBackup(bad.data, await tableCols(sql), false)!.skipped).toBe(6);
    // 가리키는 것이 틀린 줄(레시피 아닌 번호 · 다른 세계의 캐릭터 · 같은 칸에 두 번) = 안 들어와요
    const t = await take();
    const [r, j, p] = [t.data.w_recipes![0]!, t.data.w_crafting!.find((x) => x.id === "cr-1")!, t.data.w_farm_slots!.find((x) => x.id === "fs-1")!];
    t.data.w_recipes!.push({ ...r, recipe_id: I.band }, { ...r, character_id: P.shut, recipe_id: "rc-2" }, { ...r });
    t.data.w_crafting!.push({ ...j, id: "x4", character_id: P.shut }, { ...j, id: "x5", item_id: "rc-1" });
    t.data.w_farm_slots!.push({ ...p, id: "y4" }, { ...p, id: "y5", slot: 1, farm_id: "rc-1" }, { ...p, id: "y6", slot: 2, character_id: P.shut });
    await apply(t.data, "replace", true, async (tx) => expect(await all(tx)).toEqual(before));
  });
  it("캐릭터를 지우면 셋 다 · 장소를 지우면 그곳의 칸만 · 레시피를 지우면 만들던 것은 남아요", async () => {
    const n = async (tx: Parameters<typeof rows>[0]) => (await all(tx)).map((x) => x.length);
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_places where id = 'pl-b7'`;
      expect(await n(tx)).toEqual([1, 2, 1]);
      await tx`delete from app.w_list_items where id = 'rc-1'`;
      expect(await n(tx)).toEqual([0, 2, 1]);
      await tx`delete from app.w_characters where id = ${P.one}`;
      expect(await n(tx)).toEqual([0, 1, 0]);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect(await n(tx)).toEqual([0, 0, 0]);
    });
  });
});

describe("홈 백업 — 거점 · 공동 창고(W7-②)", () => {
  const T = ["w_facility_levels", "w_storage", "w_storage_log"] as const;
  const all = (tx: Parameters<typeof rows>[0]) => Promise.all(T.map((t) => rows(tx, t)));
  const ask = { v: 1, t: "ask", what: "build", name: "작업대", n: 2, who: { id: P.one, n: "하나" }, st: "wait" };
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    await sql`insert into app.w_places (id, world_id, name, kind) values ('pl-c1', ${W.guest}, '장터', 'camp'), ('pl-c2', ${W.guest}, '쉼터', 'camp'), ('pl-shut', ${W.closed}, '남의 곳', 'camp')`;
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('fc-1', ${W.guest}, 'facility', '작업대', '작업대', ${sql.json({ maxLv: 3 })})`;
    await sql`insert into app.w_facility_levels (world_id, facility_id, place_id, lv) values (${W.guest}, 'fc-1', 'pl-c1', 2), (${W.guest}, 'fc-1', 'pl-c2', 1)`;
    await sql`insert into app.w_storage (id, world_id, item_id, grade, n, left_n, ord) values ('st-1', ${W.guest}, ${I.band}, 1, 4, null, 1), ('st-2', ${W.guest}, ${I.herb}, null, 1, 3, 2)`;
    await sql`insert into app.w_storage_log (id, world_id, at, day, char_name, kind, items, fac_name) values
      ('sl-1', ${W.guest}, now(), 1, '하나', 'put', ${sql.json([{ n: "붕대", c: 4 }])}, ''), ('sl-2', ${W.guest}, now(), 2, '나간이', 'pay', ${sql.json([{ n: "지운 물건", c: 1 }])}, '작업대')`;
    const m = await addMsg(sql, R.open, "부탁", { kind: "ask", by: null, char: null, name: "", author: null });
    await sql`update app.w_messages set card = ${sql.json(ask)} where id = ${m}`;
    await sql`insert into app.w_asks (id, world_id, room_id, message_id, character_id, kind, facility_id, place_id, lv, pay) values ('ak-1', ${W.guest}, ${R.open}, ${m}, ${P.one}, 'build', 'fc-1', 'pl-c1', 3, 'inv')`;
  });
  it("시설 레벨 · 창고 · 기록이 들어가고 되돌아와요 · 부탁은 안 넣고 그 카드는 저절로 취소 · 손으로 고친 줄은 건너뛰어요", async () => {
    const s = await take();
    expect(T.map((t) => s.data[t]!.length)).toEqual([2, 2, 2]);
    expect(Object.keys(s.data)).not.toContain("w_asks");
    const before = await rolledBack(sql, all);
    await apply(s.data, "replace", true, async (tx) => {
      expect(await all(tx)).toEqual(before);
      expect((await tx`select card ->> 'st' as st from app.w_messages where kind = 'ask'`).map((r) => r.st)).toEqual(["void"]);
      expect((await tx`select count(*)::int as n from app.w_asks`)[0]!.n).toBe(0);
    }, async (tx) => {
      for (const t of T) await tx.unsafe(`delete from app.${t}`);
      await tx`delete from app.w_messages where kind = 'ask'`; // 있는 줄은 안 덮어써서 지운 뒤에 되살려 봐요
    });
    // 범위 밖 · 모르는 종류 = 건너뜀
    const bad = await take();
    const [f, b, l] = [bad.data.w_facility_levels![0]!, bad.data.w_storage![0]!, bad.data.w_storage_log![0]!];
    bad.data.w_facility_levels!.push({ ...f, place_id: "pl-x", lv: 0 }, { ...f, place_id: "pl-y", lv: 11 });
    bad.data.w_storage!.push({ ...b, id: "x1", n: 0 }, { ...b, id: "x2", grade: 10 }, { ...b, id: "x3", left_n: 0 });
    bad.data.w_storage_log!.push({ ...l, id: "y1", kind: "steal" }, { ...l, id: "y2", char_name: "가".repeat(61) }, { ...l, id: "y3", day: 0 });
    expect(pickBackup(bad.data, await tableCols(sql), false)!.skipped).toBe(8);
    // 가리키는 것이 틀린 줄(시설 아닌 번호 · 다른 세계의 장소 · 다른 세계의 물건 · 같은 짝 두 번) = 안 들어와요
    const t = await take();
    const [f2, b2] = [t.data.w_facility_levels!.find((x) => x.place_id === "pl-c1")!, t.data.w_storage!.find((x) => x.id === "st-1")!];
    t.data.w_facility_levels!.push({ ...f2, facility_id: I.band }, { ...f2, place_id: "pl-shut" }, { ...f2, lv: 3 });
    t.data.w_storage!.push({ ...b2, id: "x4", item_id: "fc-1" }, { ...b2, id: "x5", world_id: W.closed });
    await apply(t.data, "replace", true, async (tx) => expect(await all(tx)).toEqual(before));
  });
  it("장소를 지우면 그곳의 레벨만 · 시설을 지우면 레벨만(기록은 남아요) · 물건을 지우면 그 칸만 · 세계를 지우면 다", async () => {
    const n = async (tx: Parameters<typeof rows>[0]) => (await all(tx)).map((x) => x.length);
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_places where id = 'pl-c2'`;
      expect(await n(tx)).toEqual([1, 2, 2]);
      await tx`delete from app.w_list_items where id = 'fc-1'`;
      expect([await n(tx), (await tx`select 1 from app.w_asks`).length]).toEqual([[0, 2, 2], 0]);
      await tx`delete from app.w_inventory where item_id = ${I.band}`; // 가방에 든 물건은 못 지워요(0026)
      await tx`delete from app.w_list_items where id = ${I.band}`;
      expect(await n(tx)).toEqual([0, 1, 2]);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect(await n(tx)).toEqual([0, 0, 0]);
    });
  });
});

describe("홈 백업 — 편지 · 훈련 기록(W7-③)", () => {
  const T = ["w_letters", "w_growth_log"] as const;
  const all = (tx: Parameters<typeof rows>[0]) => Promise.all(T.map((t) => rows(tx, t)));
  beforeEach(async () => {
    await seedPlay(sql);
    await seedState(sql);
    // 도착한 것(물건 · 읽음) · 다음 시간대를 기다리는 것 · 퀘스트가 보낸 오는 중 · 이름만 남은 사람이 보낸 것
    await sql`insert into app.w_letters (id, world_id, from_kind, from_char, from_name, to_char, title, body, item_id, n, grade, left_n, sent_at, day, arrive_at, wait_room, read_at, taken, noted) values
      ('lt-1', ${W.guest}, 'char', ${P.one}, '하나', ${P.two}, '안부', '잘 지내?\n둘째 줄', ${I.band}, 3, 1, null, now(), 2, now(), null, now(), false, true),
      ('lt-2', ${W.guest}, 'char', ${P.two}, '두울', ${P.one}, '기다림', '밤에 봐', null, null, null, null, now(), 1, null, ${R.open}, null, false, false),
      ('lt-3', ${W.guest}, 'quest', null, '심부름', ${P.one}, '고마워요', '덕분이에요', null, null, null, null, now(), 1, now() + interval '9 hours', null, null, false, false)`;
    await sql`insert into app.w_growth_log (id, world_id, character_id, at, day, kind, name, res, cost) values ('gl-1', ${W.guest}, ${P.one}, now(), 1, 'train', '달리기', '힘 +1', '행동 횟수(훈련) 1'), ('gl-2', ${W.guest}, ${P.two}, now(), 1, 'edu', '약초', '상승 없음', '')`;
  });
  it("편지와 기록이 들어가고 되돌아와요 · 1분 예약의 상태는 안 들어가요 · 손으로 고친 줄은 건너뛰어요", async () => {
    const s = await take();
    expect([T.map((t) => s.data[t]!.length), Object.keys(s.data).includes("w_wake")]).toEqual([[3, 2], false]);
    const before = await rolledBack(sql, all);
    const wipe = async (tx: Parameters<typeof rows>[0]) => { for (const t of T) await tx.unsafe(`delete from app.${t}`); };
    await apply(s.data, "replace", true, async (tx) => expect(await all(tx)).toEqual(before), wipe);
    const bad = await take();
    const [l, g] = [bad.data.w_letters![0]!, bad.data.w_growth_log![0]!];
    bad.data.w_letters!.push({ ...l, id: "x1", title: "" }, { ...l, id: "x2", body: "가".repeat(2001) }, { ...l, id: "x3", n: 0 }, { ...l, id: "x4", from_kind: "god" }, { ...l, id: "x5", arrive_at: "내일" });
    bad.data.w_growth_log!.push({ ...g, id: "y1", kind: "win" }, { ...g, id: "y2", day: 0 });
    expect(pickBackup(bad.data, await tableCols(sql), false)!.skipped).toBe(7);
  });
  it("가리키는 것이 틀린 편지: 다른 세계의 받는 사람 = 안 들어옴 · 다른 세계의 보낸 사람과 물건 = 그 칸만 비움 · 없는 방을 기다리던 편지 = 바로 도착", async () => {
    const t = await take();
    const by = (id: string) => t.data.w_letters!.find((x) => x.id === id)!;
    t.data.w_letters!.push({ ...by("lt-1"), id: "z1", to_char: P.shut }, { ...by("lt-1"), id: "z2", from_char: P.shut, item_id: "i-none" }, { ...by("lt-2"), id: "z3", wait_room: R.shut }, { ...by("lt-2"), id: "z4", wait_room: null });
    await apply(t.data, "replace", true, async (tx) => {
      const got = new Map(((await tx`select * from app.w_letters`) as unknown as Record<string, unknown>[]).map((x) => [x.id, x]));
      expect([...got.keys()].sort()).toEqual(["lt-1", "lt-2", "lt-3", "z2", "z3", "z4"]);
      expect([got.get("z2")!.from_char, got.get("z2")!.from_name, got.get("z2")!.item_id]).toEqual([null, "하나", null]);
      expect([got.get("lt-2")!.arrive_at, got.get("lt-2")!.wait_room]).toEqual([null, R.open]);
      for (const id of ["z3", "z4"]) expect([got.get(id)!.wait_room, got.get(id)!.arrive_at !== null], id).toEqual([null, true]);
    });
  });
  it("더하기: 지운 세계와 같이 편지 · 기록도 돌아오고 · 있는 세계의 것은 안 건드려요", async () => {
    const s = await take();
    const before = await rolledBack(sql, all);
    await apply(s.data, "merge", true, async (tx) => expect(await all(tx)).toEqual(before), (tx) => tx`delete from app.w_worlds where id = ${W.guest}`);
    await apply(s.data, "merge", true, async (tx) => expect((await all(tx)).map((x) => x.length)).toEqual([0, 0]), async (tx) => { for (const t of T) await tx.unsafe(`delete from app.${t}`); });
  });
  it("기다리던 방을 지우면 편지는 남고 · 물건을 지우면 그 칸만 · 받는 캐릭터를 지우면 편지도 · 보낸 캐릭터를 지우면 이름만 · 세계를 지우면 다", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_inventory where item_id = ${I.band}`;
      await tx`delete from app.w_list_items where id = ${I.band}`;
      expect((await tx`select item_id from app.w_letters where id = 'lt-1'`)[0]!.item_id).toBeNull();
      await tx`delete from app.w_rooms where id = ${R.open}`;
      expect((await tx`select wait_room from app.w_letters where id = 'lt-2'`)[0]!.wait_room).toBeNull();
      await tx`delete from app.w_characters where id = ${P.one}`;
      expect((await tx`select id, from_char, from_name from app.w_letters`).map((r) => [r.id, r.from_char, r.from_name])).toEqual([["lt-1", null, "하나"]]);
      expect((await tx`select id from app.w_growth_log`).map((r) => r.id)).toEqual(["gl-2"]);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await all(tx)).map((x) => x.length)).toEqual([0, 0]);
    });
  });
});
