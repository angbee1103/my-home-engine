import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { SendCard } from "@/lib/world/flowCards";
import type { MsgPage, PlacesView, PlayView, RunDone } from "@/lib/world/types";
import { placeMarks } from "@/lib/world/placeEdit/check";
import type { PlaceBase } from "@/lib/world/placeEdit/form";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { addChar } from "../seed/charSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asOutside, asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";
import { LAB_PLACE_KEYS, labPlaceEntries } from "@/lib/world/labPlaces";
import { stepTrash } from "@/lib/server/daily/steps";

/**
 * 정답지 + 진짜 문 — 세계형 W5-①(장소 · 연결 · 지도 이동 · [이동] 블록 · 새 방 · 방 들어가기 검사) + 기능 테스트 세계의 장면 1 ~ 5 · 7 ~ 9.
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(공동 작성자) · 두울(둘째 공동 작성자) · 세엣(사망 · 세계 전용 멤버).
 * 장소는 [장소 연습실 열기](lib/world/labPlaces.ts — 장면의 재료도 같아요)로 놓아요. 처음 장소 = 실험 마당 · 그때 장소가 없던 open 방은 실험 마당으로.
 * 표식 낱말: CANARY-PR · PM(볼 수 없는 장소의 방 이름 · 글) · PH(핀 조건 장소 이름) · PQ · PT(해금 전 장소 이름 · 지문) · PN(핀 없는 장소 이름) · PF(플래그 이름) · PIC(그림 번호).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-place-${String(++seq).padStart(14, "0")}`;

let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
const page = (who: Person, room: string) => good<MsgPage>(who, "w_msgs", room, null);
const texts = async (who: Person, room: string) => (await page(who, room)).lines.map((l) => l.text);
const play = (who: Person) => good<PlayView>(who, "w_play", W.guest);
const places = (who: Person, room: string | null, layer?: string | null) => good<PlacesView>(who, "w_places", W.guest, room, ...(layer === undefined ? [] : [layer]));
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const answer = (who: Person, block: string, act: unknown, char: string | null, room: string = R.open) => call(who, "w_answer", room, block, act, char, key());
const move = (who: Person, room: string, to: string, from: string | null) => call(who, "w_move", room, to, from, key());

/* ── 장소 연습실의 번호 ── */
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const flagOf = async (name: string) => (await sql`select id from app.w_flag_defs where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const itemOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
const roomPlace = async (room: string) => ((await sql`select place_id from app.w_rooms where id = ${room}`)[0]?.place_id as string | null) ?? null;
/** 방에 든 캐릭터(번호 차례 — 시험 자료는 같은 때에 넣어서) */
const charsOf = async (room: string) => (await sql`select character_id from app.w_room_chars where room_id = ${room} order by character_id`).map((r) => r.character_id as string);
const roomsAt = async (place: string) => (await sql`select id from app.w_rooms where place_id = ${place} order by created_at, id`).map((r) => r.id as string);
const atRoom = async (char: string) => ((await sql`select at_room from app.w_char_state where character_id = ${char}`)[0]?.at_room as string | null) ?? null;
const roomFlag = async (room: string, name: string) => (await sql`select 1 from app.w_flag_values where room_id = ${room} and flag_id = ${await flagOf(name)}`).length > 0;
const items = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await itemOf(name)}`)[0]!.n);
const setState = (char: string, o: { pol?: number; money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, ${o.pol ?? 0}, 100, ${o.money ?? 0})
      on conflict (character_id) do update set pol = ${o.pol ?? 0}, money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
async function permit(char: string): Promise<void> {
  await addBag(sql, `b-permit-${char}`, char, await itemOf("거주증"));
}
/** 방을 장소에 두기(시험 준비 — 문을 거치지 않고) */
const putAt = async (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
/** 장소 연습실 열기(GM) */
async function openLab(): Promise<void> {
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  await canSend(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await setState(P.two, { money: 0 });
  await setState(P.one, { money: 777 });
  env.set();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await openLab();
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y1: async () => {
    // 하나의 둘째 캐릭터(누리)가 벙커 내부의 방(하나가 만듦)에 있어요 · 하나는 실험 마당(open)
    const [bunker, yard] = [await placeOf("bunker"), await placeOf("yard")];
    await addChar(sql, { id: "p-nuri", owner: PERSON_ID.co!, name: "누리", world: W.guest });
    await setState("p-nuri", {});
    await addRoom(sql, "r-bunker", "벙커 방", { made_by: PERSON_ID.co!, chars: ["p-nuri"] });
    await putAt("r-bunker", bunker);
    // 연결은 따로 보고(Y67) 여기서는 들어가는 조건만 — "연결된 곳만"을 꺼요
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{map,link_only}', 'false') where world_id = ${W.guest}`;
    const before = (await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money;
    expect(await call("co", "w_room_chars", "r-bunker", { add: [P.one], remove: [] }, key())).toEqual(stop("place_locked"));
    expect(await charsOf("r-bunker")).toEqual(["p-nuri"]);
    expect((await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money).toBe(before);
    // 통행 허가(그 방) + 도장이 있으면 들어가요 · 지금 있는 방이 그 방으로
    await sql`insert into app.w_flag_values (world_id, flag_id, room_id) values (${W.guest}, ${await flagOf("통행 허가")}, 'r-bunker')`;
    await addBag(sql, "b-stamp-1", P.one, await itemOf("입김 확인 도장"));
    await good("co", "w_room_chars", "r-bunker", { add: [P.one], remove: [] }, key());
    expect(await charsOf("r-bunker")).toEqual(["p-nuri", P.one]);
    expect(await atRoom(P.one)).toBe("r-bunker");
    expect(await roomPlace(R.open)).toBe(yard);
  },
  Y2: async () => {
    const [alley, secret, gate, yard] = [await placeOf("alley"), await placeOf("secret"), await placeOf("gate"), await placeOf("yard")];
    const mk = (who: Person, chars: string[], place?: string) => call(who, "w_room_make", W.guest, { name: "새 방", mode: "all", hidden: false, chars, ...(place ? { place } : {}) }, key());
    for (const p of [alley, secret, gate]) expect(await mk("co", [P.one], p), p).toEqual(stop("no_place"));
    const made = (await mk("co", [P.one])) as { ok: true; data: { id: string } };
    expect(made.ok).toBe(true);
    expect(await roomPlace(made.data.id), "안 적으면 내 캐릭터가 있는 장소").toBe(yard);
    // 아직 아무 방에도 없는 캐릭터 = 처음 장소에만
    await addChar(sql, { id: "p-new", owner: PERSON_ID.co!, name: "새내기", world: W.guest });
    await setState("p-new", {});
    expect(await mk("co", ["p-new"], gate)).toEqual(stop("no_place"));
    expect((await mk("co", ["p-new"], yard)).ok).toBe(true);
    // 지도 이동으로도 핀 없는 장소는 없는 것과 같아요
    expect(await move("co", R.open, alley, yard)).toEqual(NONE);
    // GM 쪽은 어디든(검사 없이)
    expect((await mk("member1", [], alley)).ok).toBe(true);
  },
  Y4: async () => {
    const [alley, secret, hall] = [await placeOf("alley"), await placeOf("secret"), await placeOf("hall")];
    for (const [id, place] of [["r-y4a", alley], ["r-y4s", secret], ["r-y4h", hall]] as const) {
      await addRoom(sql, id, `CANARY-PR ${id}`, { made_by: PERSON_ID.co!, chars: [P.one] });
      await putAt(id, place);
      await sql`insert into app.w_messages (id, room_id, seq, kind, speaker_kind, character_id, speaker_name, author_id, body, scope) values (${`m-${id}`}, ${id}, 1, 'chat', 'char', ${P.one}, '하나', ${PERSON_ID.co!}, 'CANARY-PM 글', 'room')`;
    }
    const rooms = ["r-y4a", "r-y4s", "r-y4h"];
    for (const who of peopleOf(line("Y4"))) {
      const seen = JSON.stringify(await call(who, "w_play", W.guest));
      for (const no of line("Y4").leak!) expect(seen.includes(no), `${who} ${no}`).toBe(false);
      for (const r of rooms) {
        expect(seen.includes(r), `${who} ${r} 자리`).toBe(false);
        expect(await call(who, "w_msgs", r, null), `${who} ${r}`).toEqual(NONE);
        expect(await call(who, "w_entries", r), `${who} ${r}`).toEqual(NONE);
        expect(await call(who, "w_rt_token", r), `${who} ${r}`).toEqual(NONE);
      }
      if (who !== "guest") for (const t of ["w_rooms", "w_messages"]) expect((await inner(who, `select * from app.${t} where ${t === "w_rooms" ? "id" : "room_id"} like 'r-y4%'`)).length, `${who} ${t}`).toBe(0);
    }
    // 방에 든 하나 · GM은 봐요
    for (const who of ["co", "member1"] as const) expect(JSON.stringify(await play(who)).includes("CANARY-PR"), who).toBe(true);
    // 그 장소가 보이게 되면 나타나요: 연구실 해금(세계 플래그 — 구경꾼도) · 두울이 튜토리얼을 마침(안내소 — 두울에게만)
    await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${await flagOf("연구실 해금")})`;
    await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, ${await flagOf("튜토리얼 끝")}, ${P.two})`;
    const ids = (v: PlayView) => v.rooms.map((r) => r.id).filter((r) => rooms.includes(r)).sort();
    expect(ids(await play("guest"))).toEqual(["r-y4s"]);
    expect(ids(await play("co2"))).toEqual(["r-y4h", "r-y4s"]);
    expect((await page("co2", "r-y4h")).lines.map((l) => l.text)).toEqual(["CANARY-PM 글"]);
    expect((await play("co2")).rooms.find((r) => r.id === "r-y4h")!.place?.name).toBe("안내소");
    expect(await call("co2", "w_msgs", "r-y4a", null), "핀 없는 장소는 그대로 없음").toEqual(NONE);
  },
  Y5: async () => {
    const hall = await placeOf("hall");
    await sql`update app.w_places set name = 'CANARY-PH' where id = ${hall}`;
    await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, ${await flagOf("튜토리얼 끝")}, ${P.one})`;
    await addRoom(sql, "r-y5", "안내소 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await putAt("r-y5", hall);
    for (const who of peopleOf(line("Y5"))) {
      const r = await call(who, "w_places", W.guest, R.open);
      const seen = JSON.stringify([r, await call(who, "w_play", W.guest)]);
      expect(seen.includes("CANARY-PH"), who).toBe(false);
      expect(seen.includes("r-y5"), who).toBe(false);
    }
    // 그 방에 튜토리얼을 마친 하나가 있어서 방 지도(참여자 · GM)에는 나와요
    for (const who of ["co", "co2", "member1"] as const) expect((await places(who, R.open)).list.some((p) => p.name === "CANARY-PH"), who).toBe(true);
  },
  Y8: async () => {
    const yard = await placeOf("yard");
    await putAt(R.secret, yard);
    await good<RunDone>("co", "w_press", R.secret, await entryOf("나만 격리실로 · 새 방"), P.one, 1, key());
    const made = (await roomsAt(await placeOf("iso")))[0]!;
    expect((await sql`select mode, hidden, made_by from app.w_rooms where id = ${made}`)[0]).toMatchObject({ mode: "members", hidden: false, made_by: PERSON_ID.co });
    for (const who of peopleOf(line("Y8"))) {
      expect(await call(who, "w_msgs", made, null), who).toEqual(NONE);
      const v = await play(who);
      expect(v.slots, `${who} 자리 한 줄`).toContain(made);
      expect(v.rooms.some((r) => r.id === made), who).toBe(false);
      expect((await inner(who, `select * from app.w_messages where room_id = '${made}'`)).length).toBe(0);
    }
    expect((await texts("co", made)).at(-1)).toBe("혼자 격리실에 들어왔다.");
  },
  R26: async () => {
    // 새 방을 만드는 순간 DB가 실패하게(시험만) — 그 요청은 통째로 없던 일
    await sql.unsafe(`create or replace function app.t_fail_room() returns trigger language plpgsql as $$ begin if new.name = '격리실' then raise exception 'fail'; end if; return new; end $$`);
    await sql.unsafe(`create trigger t_fail_room before insert on app.w_rooms for each row execute function app.t_fail_room()`);
    try {
      const before = { lines: (await texts("co", R.open)).length, chars: await charsOf(R.open), rooms: Number((await sql`select count(*)::int as n from app.w_rooms`)[0]!.n) };
      const r = await press("co", await entryOf("나만 격리실로 · 새 방"), P.one);
      expect(r.ok).not.toBe(true);
      expect((await texts("co", R.open)).length).toBe(before.lines);
      expect(await charsOf(R.open)).toEqual(before.chars);
      expect(Number((await sql`select count(*)::int as n from app.w_rooms`)[0]!.n)).toBe(before.rooms);
      expect((await sql`select 1 from app.w_runs`).length).toBe(0);
      expect(await atRoom(P.one)).toBeNull();
    } finally {
      await sql.unsafe(`drop trigger if exists t_fail_room on app.w_rooms; drop function if exists app.t_fail_room()`);
    }
    // 실패가 풀리면 같은 진입이 돼요
    expect((await press("co", await entryOf("나만 격리실로 · 새 방"), P.one)).ok).toBe(true);
  },
  "Y15-a": async () => {
    const secret = await placeOf("secret");
    await sql`update app.w_places set data = data || ${sql.json({ bg: "CANARY-PIC", pic: "CANARY-PIC" } as never)} where id = ${secret}`;
    for (const who of peopleOf(line("Y15-a"))) expect(JSON.stringify(await call(who, "w_places", W.guest, R.open)).includes("CANARY-PIC"), who).toBe(false);
  },
  Y70: async () => {
    // 남이 만든 방 · GM이 만든 방은 못 지워요(그 밖의 사람)
    for (const who of peopleOf(line("Y70"))) for (const room of [R.open, R.gm]) expect((await call(who, "w_room_delete", room, key())).ok, `${who} ${room}`).not.toBe(true);
    expect(await sql`select id from app.w_rooms where deleted_at is not null`).toHaveLength(0);
    // 만든 참여자(co) — 진행 중이면 막힘
    expect((await press("co", await entryOf("골라서 뒷골목으로"), P.one)).ok).toBe(true);
    expect(await call("co", "w_room_delete", R.open, key())).toEqual(stop("room_running"));
    await good("member1", "w_run_end", R.open, key());
    await good("co", "w_room_delete", R.open, key());
    // 지운 방 = GM에게도 없는 방: 대화목록 · 메시지 · 실시간 출입증 · 직접 읽기
    for (const who of ["member1", "co", "co2", "owner"] as Person[]) {
      const v = await call(who, "w_play", W.guest);
      if (v.ok) expect((v.data as PlayView).rooms.some((r) => r.id === R.open), who).toBe(false);
      expect((await call(who, "w_msgs", R.open, null)).ok, `${who} w_msgs`).not.toBe(true);
      expect((await call(who, "w_rt_token", R.open)).ok, `${who} w_rt_token`).not.toBe(true);
      expect(await inner(who, `select id from app.w_rooms where id = '${R.open}'`), who).toEqual([]);
      expect(await inner(who, `select id from app.w_messages where room_id = '${R.open}'`), who).toEqual([]);
    }
    // 캐릭터의 "지금 있는 방"에서도 빠지고 · 플래그 · 아이템 · 상태는 그대로
    expect(await atRoom(P.one)).not.toBe(R.open);
    expect(Number((await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money)).toBe(777);
  },
  Y71: async () => {
    await good("co", "w_room_delete", R.open, key());
    await good("member1", "w_room_delete", R.gm, key());
    for (const who of peopleOf(line("Y71"))) {
      const got = await call(who, "w_room_trash", W.guest);
      if (got.ok) expect(got.data, who).toEqual([]);
    }
    expect((await good<{ id: string }[]>("co", "w_room_trash", W.guest)).map((r) => r.id)).toEqual([R.open]);
    expect((await good<{ id: string; mine: boolean }[]>("member1", "w_room_trash", W.guest)).map((r) => [r.id, r.mine]).sort()).toEqual([[R.gm, true], [R.open, false]]);
  },
  "Y71-b": async () => {
    await good("co", "w_room_delete", R.open, key());
    // 손님은 문 앞에서(로그인 필요) · 그 밖은 없는 것과 같은 답
    for (const who of peopleOf(line("Y71-b"))) expect(await call(who, "w_room_restore", R.open, key()), who).toEqual(who === "guest" ? { ok: false, error: "forbidden" } : NONE);
    await good("co", "w_room_restore", R.open, key());
    const v = await play("co");
    expect(v.rooms.find((r) => r.id === R.open)?.done_at, "되살리면 완료한 방으로").toBeTruthy();
    expect((await texts("co", R.open)).at(-1)).toContain("삭제한 대화방 복원");
  },
  Y69: async () => {
    const [yard, iso, alley] = [await placeOf("yard"), await placeOf("iso"), await placeOf("alley")];
    for (const who of peopleOf(line("Y69"))) {
      const got = await call(who, "w_places", W.guest, R.open);
      if (got.ok) {
        const v = got.data as PlacesView;
        expect([v.gm, v.list.find((p) => p.seen !== undefined)], who).toEqual([undefined, undefined]);
      }
      for (const to of [iso, alley]) expect((await move(who, R.open, to, yard)).ok, `${who} → ${to}`).toBe(false);
    }
    expect(await roomPlace(R.open)).toBe(yard);
  },
  Y64: async () => {
    const [yard, gate] = [await placeOf("yard"), await placeOf("gate")];
    for (const who of peopleOf(line("Y64"))) expect((await move(who, R.open, gate, yard)).ok, who).toBe(false);
    // GM이 만든 방(두울이 듦)은 두울이 못 옮겨요
    await putAt(R.gm, yard);
    expect((await move("co2", R.gm, gate, yard)).ok).toBe(false);
    expect(await roomPlace(R.open)).toBe(yard);
    expect(await roomPlace(R.gm)).toBe(yard);
    // 만든 하나 · GM은 돼요
    await good("co", "w_move", R.open, gate, yard, key());
    await good("member2", "w_move", R.gm, gate, yard, key());
  },
  Y65: async () => {
    const [secret, alley, bunker] = [await placeOf("secret"), await placeOf("alley"), await placeOf("bunker")];
    await sql`update app.w_places set name = 'CANARY-PQ', data = data || '{"text": "CANARY-PT"}'::jsonb where id = ${secret}`;
    await sql`update app.w_places set name = 'CANARY-PN' where id = ${alley}`;
    await sql`update app.w_flag_defs set name = 'CANARY-PF' where id = ${await flagOf("통행 허가")}`;
    await putAt(R.open, await placeOf("gate"));
    for (const who of peopleOf(line("Y65"))) {
      const r = await call(who, "w_places", W.guest, R.open);
      expect(r.ok, who).toBe(true);
      const seen = JSON.stringify([r, await call(who, "w_places", W.guest, null), await call(who, "w_play", W.guest)]);
      for (const no of line("Y65").leak!) expect(seen.includes(no), `${who} ${no}`).toBe(false);
    }
    const v = await places("co", R.open);
    expect(v.list.find((p) => p.id === secret)).toMatchObject({ name: null, go: "place_q" });
    // 막혔을 때 문구만(조건의 내용 · 플래그 이름 없이)
    expect(v.list.find((p) => p.id === bunker)).toMatchObject({ name: "벙커 내부", go: "place_locked", lock: "검문을 마친 사람만 들어갈 수 있다." });
  },
  Y66: async () => {
    for (const t of ["w_places", "w_place_links"]) {
      for (const who of ["co", "co2", "member1", "member2", "owner", "guest", "world_only"] as const) expect(await inner(who, `select * from app.${t}`), `${who} ${t}`).toEqual([]);
      const out = await asOutside(sql, "authenticated", { sub: PERSON_ID.co }, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(out.kind === "denied" || out.rows.length === 0, t).toBe(true);
      const anon = await asOutside(sql, "anon", null, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(anon.kind === "denied" || anon.rows.length === 0, t).toBe(true);
    }
  },
  Y67: async () => {
    const [yard, gate, iso, secret, bunker] = (await Promise.all(["yard", "gate", "iso", "secret", "bunker"].map(placeOf))) as [string, string, string, string, string];
    // 지도를 켠 세계에서 "연결된 곳만 갈 수 있음"을 끄면 보이는 곳 어디로든 · 켜면 이어지지 않은 곳은 막혀요
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{map,link_only}', 'false') where world_id = ${W.guest}`;
    expect((await places("co", R.open)).list.find((p) => p.id === iso)!.go).toBe("ok");
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{map,link_only}', 'true') where world_id = ${W.guest}`;
    expect(await move("co", R.open, iso, yard)).toEqual(stop("no_link"));
    expect(await move("co", R.open, secret, yard)).toEqual(stop("place_q"));
    await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${await flagOf("연구실 해금")})`;
    expect(await move("co", R.open, secret, yard), "두울의 돈이 모자람").toEqual(stop("move_cost"));
    expect((await places("co", R.open)).list.find((p) => p.id === secret)!.lack.map((l) => l.name)).toEqual(["두울"]);
    expect(await move("co", R.open, yard, yard)).toEqual(stop("same_place"));
    expect(await move("co", R.open, gate, gate), "보고 있던 장소가 달라요").toEqual(stop("late"));
    // 진행 중(떼어 보낼 사람을 기다림)
    expect((await press("co", await entryOf("골라서 뒷골목으로"), P.one)).ok).toBe(true);
    expect(await move("co", R.open, gate, yard)).toEqual(stop("room_busy"));
    await good("member1", "w_run_end", R.open, key());
    // 다른 방에 묶인 사람(두울이 GM 방에서 흐름을 기다림)
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, data) values ('e-wait', ${W.guest}, null, '기다림', 'act', ${sql.json({ blocks: [{ id: "cw", t: "choice", v: { q: "?", who: "presser", opts: [{ t: "가" }, { t: "나" }] } }] } as never)})`;
    await good("co2", "w_press", R.gm, "e-wait", P.two, 1, key());
    expect(await move("co", R.open, gate, yard)).toEqual(stop("move_busy"));
    await good("member1", "w_run_end", R.gm, key());
    // 제한시간 "이동 막기"
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, data) values ('e-lock', ${W.guest}, null, '시계', 'act', ${sql.json({ blocks: [{ id: "tw", t: "timer", v: { label: "붕괴", min: 10, lock: true } }] } as never)})`;
    await sql`update app.w_world_private set rules = rules || '{"sys": {"timer": true, "map": true}}'::jsonb where world_id = ${W.guest}`;
    await good("co", "w_press", R.open, "e-lock", P.one, 1, key());
    expect(await move("co", R.open, gate, yard)).toEqual(stop("timer_lock"));
    await good("member1", "w_timer_stop", R.open, key());
    // 행동 못 함(이동)
    await sql`insert into app.w_effects (id, world_id, character_id, k, pick, amt, unit, ctx, from_name, ends, left_n) values ('x-stun', ${W.guest}, ${P.two}, 'stun', 'move', 0, 'n', 'item', '수면', 'turn', 3)`;
    expect(await move("co", R.open, gate, yard)).toEqual(stop("char_stun"));
    await sql`delete from app.w_effects where id = 'x-stun'`;
    // 막힌 동안 바뀐 것 없음(장소 · 돈) — 줄은 진입을 누른 몫만 늘었어요
    expect(await roomPlace(R.open)).toBe(yard);
    expect((await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money).toBe(777);
    // 이제 돼요 — 들어가는 조건(벙커)은 장소 겉의 막힘과 같은 까닭
    await good("co", "w_move", R.open, gate, yard, key());
    expect(await move("co", R.open, bunker, gate)).toEqual(stop("place_locked"));
    expect((await texts("co", R.open)).slice(-2)).toEqual(["하나 — 이 방을 검문소로 이동. 방의 캐릭터 모두 동행.", "철조망 너머로 검문관이 손짓한다."]);
  },
  Y68: async () => {
    const [iso, yard] = [await placeOf("iso"), await placeOf("yard")];
    await addRoom(sql, "r-iso", "격리실 방", { made_by: PERSON_ID.co2!, chars: [P.two] });
    await putAt("r-iso", iso);
    await sql`update app.w_char_state set at_room = 'r-iso' where character_id = ${P.two}`;
    expect(await call("co", "w_room_make", W.guest, { name: "둘이", mode: "all", hidden: false, chars: [P.one, P.two] }, key())).toEqual(stop("other_place"));
    await putAt(R.secret, yard);
    expect(await call("co", "w_room_chars", R.secret, { add: [P.two], remove: [] }, key())).toEqual(stop("other_place"));
    // 같은 장소면 돼요(두울을 실험 마당으로)
    await sql`update app.w_char_state set at_room = ${R.open} where character_id = ${P.two}`;
    await good("co", "w_room_chars", R.secret, { add: [P.two], remove: [] }, key());
    // GM 쪽은 검사 없이 · 손댄 기록
    await sql`update app.w_char_state set at_room = 'r-iso' where character_id = ${P.two}`;
    await addRoom(sql, "r-gm2", "GM 방", { made_by: PERSON_ID.member1!, by_gm: true, chars: [] });
    await putAt("r-gm2", yard);
    await good("member1", "w_room_chars", "r-gm2", { add: [P.two], remove: [] }, key());
    expect((await sql`select what from app.w_gm_log where world_id = ${W.guest}`).map((r) => r.what)).toEqual(["room_add"]);
  },
  "Y47-places": async () => {
    delete process.env.WORLD_LAB;
    // 로그인 안 한 사람은 문 앞에서(forbidden) · 로그인한 사람은 없는 문과 같은 답(GM도 — 진짜 홈)
    for (const who of [...peopleOf(line("Y47-places")), "member1"] as const) expect(await call(who, "w_lab", R.open, "places", null, key()), who).toMatchObject({ ok: false, error: who === "guest" ? "forbidden" : "notfound" });
    process.env.WORLD_LAB = "1";
    for (const who of peopleOf(line("Y47-places"))) expect(await call(who, "w_lab", R.open, "places", null, key()), who).toMatchObject({ ok: false, error: who === "guest" ? "forbidden" : "notfound" });
  },
};

describe("정답지 — 세계형 W5-①", () => {
  for (const l of SHEET.filter((x) => x.since === "W5-1")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("장소 연습실 · 지도 탭의 겉", () => {
  it("다시 열어도 같은 장소 · 진입은 새로 · 방이 가리키는 장소는 그대로", async () => {
    const before = (await sql`select id from app.w_places where world_id = ${W.guest} order by id`).map((r) => r.id);
    expect(before).toHaveLength(LAB_PLACE_KEYS.length);
    await good("member1", "w_lab", R.open, "places", null, key());
    expect((await sql`select id from app.w_places where world_id = ${W.guest} order by id`).map((r) => r.id)).toEqual(before);
    expect(Number((await sql`select count(*)::int as n from app.w_entries where data ->> 'lab' = 'places'`)[0]!.n)).toBe(labPlaceEntries({ place: String, flag: String, item: String }, "x").length);
    expect(await roomPlace(R.open)).toBe(await placeOf("yard"));
  });
  it("지도 탭: 지금 장소 · 연결 · 이동할 수 없는 사람은 null · 새 방 창은 내 캐릭터가 있는 장소", async () => {
    const v = await places("co", R.open);
    expect(v.on).toBe(true);
    expect(v.move).toBe("ok");
    expect(v.list.find((p) => p.here)!.name).toBe("실험 마당");
    expect(v.list.map((p) => p.name)).not.toContain("뒷골목");
    expect(v.with).toEqual(["하나", "두울"]);
    const watch = await places("guest", R.open);
    expect(watch.move).toBeNull();
    expect(watch.list.every((p) => p.go === null)).toBe(true);
    expect((await places("co", null)).open).toEqual([{ id: await placeOf("yard"), name: "실험 마당", chars: [P.one] }]);
    expect((await play("co")).rooms.find((r) => r.id === R.open)).toMatchObject({ place: { name: "실험 마당" }, move: true });
    expect((await play("co2")).rooms.find((r) => r.id === R.open)).toMatchObject({ move: false });
  });
});

/* ── 기능 테스트 세계의 장면(10 문서 3장 G — 진짜 엔진 · 진짜 문 · tests/world/feature/scenes.ts의 계획) ── */
describe("장면 — 입김 검문(진짜 문)", () => {
  /** 검문소에 방째(GM이 옮김) · 하나 · 두울의 감염 · 돈 · 거주증 */
  async function atGate(o: { onePol?: number; twoPol?: number; oneMoney?: number; twoMoney?: number; permit?: boolean } = {}): Promise<{ gate: string; bunker: string; yard: string; iso: string; alley: string }> {
    const ids = { gate: await placeOf("gate"), bunker: await placeOf("bunker"), yard: await placeOf("yard"), iso: await placeOf("iso"), alley: await placeOf("alley") };
    await setState(P.one, { pol: o.onePol ?? 5, money: o.oneMoney ?? 0 });
    await setState(P.two, { pol: o.twoPol ?? 5, money: o.twoMoney ?? 0 });
    if (o.permit !== false) await permit(P.one);
    await good("member1", "w_move", R.open, ids.gate, ids.yard, key());
    return ids;
  }
  const E = entryOf;

  it("장면 1: 둘 다 감염 기준 이하 + 한 명만 거주증 → 통행 허가(그 방만) → 둘 다 도장 → 방째 벙커 내부로 · 바깥으로 가는 지도 연결 없음", async () => {
    const p = await atGate();
    expect(await move("co", R.open, p.bunker, p.gate)).toEqual(stop("place_locked"));
    expect((await press("co", await E("통행 허가를 받는다"), P.one)).ok).toBe(true);
    expect(await roomFlag(R.open, "통행 허가")).toBe(true);
    expect(await press("co2", await E("통행 허가를 받는다"), P.two), "켜지면 버튼이 숨어요").toEqual(NONE);
    expect((await press("co", await E("입김을 보인다"), P.one)).ok).toBe(true);
    expect(await move("co", R.open, p.bunker, p.gate), "방 전원 조건 — 두울은 아직 도장이 없어요").toEqual(stop("place_locked"));
    expect((await press("co2", await E("입김을 보인다"), P.two)).ok).toBe(true);
    expect([await items(P.one, "입김 확인 도장"), await items(P.two, "입김 확인 도장")]).toEqual([1, 1]);
    await good("co", "w_move", R.open, p.bunker, p.gate, key());
    expect(await roomPlace(R.open)).toBe(p.bunker);
    expect(await charsOf(R.open)).toEqual([P.dead, P.one, P.two]);
    expect((await texts("co", R.open)).at(-1)).toBe("두꺼운 문이 닫히고 공기가 따뜻해진다.");
    expect(await move("co", R.open, p.gate, p.bunker)).toEqual(stop("no_link"));
  });

  it("장면 2: 거주증 없음 + 통행료 냄 / 돈이 모자람(허가 안 켜짐 · 이동 막힘)", async () => {
    const p = await atGate({ permit: false, twoMoney: 5 });
    expect((await press("co2", await E("통행 허가를 받는다"), P.two)).ok).toBe(true);
    expect(await roomFlag(R.open, "통행 허가")).toBe(true);
    expect((await sql`select money from app.w_char_state where character_id = ${P.two}`)[0]!.money).toBe(0);
    // 다시: 돈이 4
    await sql`delete from app.w_flag_values`;
    await setState(P.two, { pol: 5, money: 4 });
    expect((await press("co2", await E("통행 허가를 받는다"), P.two)).ok).toBe(true);
    expect(await roomFlag(R.open, "통행 허가")).toBe(false);
    expect((await texts("co2", R.open)).at(-1)).toBe("통행료가 모자라다.");
    expect(await move("co", R.open, p.bunker, p.gate)).toEqual(stop("place_locked"));
  });

  it("장면 3: 한 명이 감염인데 입김을 안 누르고 이동 → 막혔을 때 문구 · 서버 거절", async () => {
    const p = await atGate({ onePol: 60 });
    expect((await press("co", await E("통행 허가를 받는다"), P.one)).ok).toBe(true);
    expect((await press("co2", await E("입김을 보인다"), P.two)).ok).toBe(true);
    expect(await move("co", R.open, p.bunker, p.gate)).toEqual(stop("place_locked"));
    expect((await places("co", R.open)).list.find((x) => x.id === p.bunker)!.lock).toBe("검문을 마친 사람만 들어갈 수 있다.");
    expect(await roomPlace(R.open)).toBe(p.gate);
  });

  it("장면 4: 감염된 사람이 입김 → 따른다 → 그 사람만 격리실 새 방(누른 사람을 따라 흐름도) · 남은 사람은 혼자 벙커 내부로", async () => {
    const p = await atGate({ onePol: 60 });
    expect((await press("co", await E("통행 허가를 받는다"), P.one)).ok).toBe(true);
    expect((await press("co2", await E("입김을 보인다"), P.two)).ok).toBe(true);
    const run = await press("co", await E("입김을 보인다"), P.one);
    expect(run).toMatchObject({ ok: true, data: { run: expect.any(String) } });
    expect(await move("co", R.open, p.bunker, p.gate)).toEqual(stop("room_busy"));
    const blk = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
    expect(await answer("co2", blk, { t: "pick", n: 0 }, P.two)).toEqual(stop("not_yours"));
    await good("co", "w_answer", R.open, blk, { t: "pick", n: 0 }, P.one, key());
    const [made] = await roomsAt(p.iso);
    expect(made).toBeDefined();
    expect(await charsOf(R.open)).toEqual([P.dead, P.two]);
    expect(await charsOf(made!)).toEqual([P.one]);
    expect((await sql`select mode, made_by from app.w_rooms where id = ${made!}`)[0]).toMatchObject({ mode: "all", made_by: PERSON_ID.co });
    expect(await roomFlag(R.open, "통행 허가"), "원래 방의 허가는 그대로").toBe(true);
    expect(await roomFlag(made!, "통행 허가"), "새 방으로 안 따라와요").toBe(false);
    expect(await atRoom(P.one)).toBe(made);
    expect((await sql`select 1 from app.w_runs`).length, "흐름이 끝났어요(원래 방 잠금이 풀림)").toBe(0);
    expect((await texts("co2", R.open)).at(-1)).toBe('하나 — "격리실"로 출발');
    expect((await texts("co", made!))).toEqual(["하나 — 격리실 도착", "하얀 방. 문은 밖에서 잠긴다."]);
    // 남은 두울은 도장이 있으니 혼자 벙커로("방 전원" = 지금 남은 사람만) — 방을 만든 하나가 옮겨요
    await good("co", "w_move", R.open, p.bunker, p.gate, key());
    expect(await roomPlace(R.open)).toBe(p.bunker);
    expect((await texts("co2", R.open)).at(-2)).toBe("방을 만든 사람 — 이 방을 벙커 내부로 이동. 방의 캐릭터 모두 동행.");
    // 격리실에서 지도로 갈 곳은 없어요(연결 없음)
    expect(await move("co", made!, p.gate, p.iso)).toEqual(stop("no_link"));
  });

  it("장면 5: 달아남 성공(수배 중 · 뒷골목 — 핀 없는 곳) / 실패(체력 − · 격리실)", async () => {
    const p = await atGate({ onePol: 60, twoPol: 60 });
    const breath = await E("입김을 보인다");
    // 성공: 주사위 높게(누른 사람 판정은 바로 굴려요)
    _setRollForTests((n, m) => n * m);
    await good("co", "w_press", R.open, breath, P.one, 1, key());
    let blk = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
    await good("co", "w_answer", R.open, blk, { t: "pick", n: 1 }, P.one, key());
    const [alleyRoom] = await roomsAt(p.alley);
    expect(await charsOf(alleyRoom!)).toEqual([P.one]);
    expect((await sql`select 1 from app.w_flag_values where character_id = ${P.one} and flag_id = ${await flagOf("수배 중")}`).length).toBe(1);
    // 실패: 주사위 낮게 — 두울은 체력 −3 · 격리실
    _setRollForTests((n) => n);
    await good("co2", "w_press", R.open, breath, P.two, 1, key());
    blk = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
    await good("co2", "w_answer", R.open, blk, { t: "pick", n: 1 }, P.two, key());
    expect((await sql`select hp from app.w_char_state where character_id = ${P.two}`)[0]!.hp).toBe(97);
    // 두울이 마지막 살아 있는 사람이라 방째 격리실로
    expect(await roomPlace(R.open)).toBe(p.iso);
  });

  it("장면 7: 「출입구를 나선다」 → 도장 회수 · 허가 꺼짐 · 방째 실험 마당 → 다시 오면 처음부터 검문", async () => {
    const p = await atGate();
    await good("co", "w_press", R.open, await E("통행 허가를 받는다"), P.one, 1, key());
    await good("co", "w_press", R.open, await E("입김을 보인다"), P.one, 1, key());
    await good("co2", "w_press", R.open, await E("입김을 보인다"), P.two, 1, key());
    await good("co", "w_press", R.open, await E("출입구를 나선다"), P.one, 1, key());
    expect([await items(P.one, "입김 확인 도장"), await items(P.two, "입김 확인 도장")]).toEqual([0, 0]);
    expect(await roomFlag(R.open, "통행 허가")).toBe(false);
    expect(await roomPlace(R.open)).toBe(p.yard);
    await good("co", "w_move", R.open, p.gate, p.yard, key());
    expect(await move("co", R.open, p.bunker, p.gate)).toEqual(stop("place_locked"));
    const v = await good<{ chips: Record<string, { name: string }[]> }>("co", "w_entries", R.open);
    expect(v.chips[P.one]!.map((c) => c.name)).toContain("통행 허가를 받는다");
  });

  it("장면 8: 튜토리얼 끝 → 핀 등장 조건으로 안내소가 나타남(방 지도) · 늦게 온 사람은 그 장소에 새 방을 못 엶", async () => {
    const hall = await placeOf("hall");
    expect((await places("co", R.open)).list.some((x) => x.id === hall)).toBe(false);
    await good("co", "w_press", R.open, await E("튜토리얼 마치기"), P.one, 1, key());
    // 그 방에 한 명이라도 맞으면 그 방 지도에 — 두울도 봐요
    for (const who of ["co", "co2"] as const) expect((await places(who, R.open)).list.find((x) => x.id === hall)?.name, who).toBe("안내소");
    expect((await places("co", R.open)).list.find((x) => x.id === hall)?.go, "옮길 수 있는 하나에게는 갈 수 있음").toBe("ok");
    await good("co", "w_move", R.open, hall, await placeOf("yard"), key());
    await addChar(sql, { id: "p-late", owner: PERSON_ID.co2!, name: "늦은이", world: W.guest });
    await setState("p-late", {});
    expect(await call("co2", "w_room_make", W.guest, { name: "나도", mode: "all", hidden: false, chars: ["p-late"], place: hall }, key())).toEqual(stop("no_place"));
    expect((await call("co2", "w_room_make", W.guest, { name: "나도", mode: "all", hidden: false, chars: ["p-late"] }, key())).ok).toBe(true);
  });

  it("장면 9: 숨어든다 판정 성공 → 격리실 새 방 → 같은 장소라 서리 방에 합류 → 함께 빠져나간다(인원 2 · 협동) / 판정 없이 바로 넣으면 막힘", async () => {
    const p = await atGate({ onePol: 60 });
    // 하나가 격리실로(장면 4의 길)
    await good("co", "w_press", R.open, await E("입김을 보인다"), P.one, 1, key());
    const blk = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
    await good("co", "w_answer", R.open, blk, { t: "pick", n: 0 }, P.one, key());
    const [isoRoom] = await roomsAt(p.iso);
    // 판정 없이 두울을 바로 넣으면 막혀요(다른 장소의 남의 캐릭터)
    expect(await call("co", "w_room_chars", isoRoom!, { add: [P.two], remove: [] }, key())).toEqual(stop("other_place"));
    // 숨어든다(판정 성공 — 성공한 사람만 격리실로)
    await good("co2", "w_press", R.open, await E("격리 구역에 숨어든다"), P.two, 1, key());
    const sneakBlk = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]?.b as string | undefined;
    if (sneakBlk) await good("co2", "w_answer", R.open, sneakBlk, { t: "roll" }, P.two, key());
    expect(await roomPlace(R.open), "두울이 마지막 살아 있는 사람이라 방째 격리실로").toBe(p.iso);
    // 이제 같은 장소 — 하나의 방에 두울을 넣어요(비용 · 턴 없음)
    await good("co", "w_room_chars", isoRoom!, { add: [P.two], remove: [] }, key());
    expect(await charsOf(isoRoom!)).toEqual([P.one, P.two]);
    // 함께 빠져나간다: 인원 2 이상 · 협동 2명
    const esc = await E("함께 빠져나간다");
    await good("co", "w_press", isoRoom!, esc, P.one, 1, key());
    const coop = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${isoRoom!}`)[0]!.b as string;
    await good("co", "w_answer", isoRoom!, coop, { t: "join" }, P.one, key());
    await good("co2", "w_answer", isoRoom!, coop, { t: "join" }, P.two, key());
    expect(await roomPlace(isoRoom!)).toBe(p.gate);
  });

  it("떼어 보낼 사람 정하기: 카드 → 고른 사람만 새 방 · 누른 사람이 남으면 흐름도 남음 · 받는 사람 아닌 사람은 못 정함", async () => {
    const alley = await placeOf("alley");
    await good("co", "w_press", R.open, await E("골라서 뒷골목으로"), P.one, 1, key());
    const card = (await page("co", R.open)).lines.filter((l) => l.kind === "send").at(-1)!;
    expect((card.flow as SendCard).cands.map((c) => c.n)).toEqual(["하나", "두울"]);
    const blk = (card.flow as SendCard).block;
    for (const who of ["guest", "owner", "world_only"] as const) expect((await answer(who, blk, { t: "send", chars: [P.two] }, null)).ok, who).toBe(false);
    await good("co2", "w_answer", R.open, blk, { t: "send", chars: [P.two] }, P.two, key());
    const [made] = await roomsAt(alley);
    expect(await charsOf(made!)).toEqual([P.two]);
    expect(await charsOf(R.open)).toEqual([P.dead, P.one]);
    expect((await texts("co", R.open)).at(-1)).toBe("골목으로 갈 사람이 정해졌다.");
    expect(((await page("co", R.open)).lines.find((l) => l.id === card.id)!.flow as SendCard).st).toBe("done");
  });
});

/* ── GM 비상구 · 갇힘 검사 · 탐험(확인 2026-12-19 · D11-W5-1 11장) ── 설계 · 코드가 틀려서 "넘어가야 하는데 못 넘어가는" 일을 찾는 시험 */
describe("GM 비상구 · 나가는 길 점검 · 탐험(W5-① 확인 뒤)", () => {
  it("GM 비상구: GM은 이어지지 않은 곳 · 해금 전 · 핀 없는 곳으로도 옮겨요(비용 · 턴 없음 · 손댄 기록) — 참여자는 그대로 막혀요", async () => {
    const [yard, iso, secret, alley] = await Promise.all([placeOf("yard"), placeOf("iso"), placeOf("secret"), placeOf("alley")]);
    const g = await places("member1", R.open);
    expect(g.gm).toBe(true);
    // GM은 모든 장소를 이름째 · 플레이어에게 어떻게 보이는지는 꼬리표로
    expect(g.list.find((p) => p.id === secret)).toMatchObject({ name: "비밀 연구실", seen: "q", go: "ok" });
    expect(g.list.find((p) => p.id === alley)).toMatchObject({ name: "뒷골목", seen: "no", go: "ok" });
    expect(g.list.find((p) => p.id === iso)).toMatchObject({ seen: "yes", go: "ok", near: false });
    // 참여자에게는 GM 칸이 없어요
    const c = await places("co", R.open);
    expect(c.gm).toBeUndefined();
    expect(c.list.some((p) => p.seen !== undefined)).toBe(false);
    expect(await move("co", R.open, iso, yard)).toEqual(stop("no_link"));
    // GM 비상구로 격리실 → 해금 전 비밀 연구실(비용 장소) → 핀 없는 뒷골목
    const money = async () => Number((await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money);
    const before = await money();
    expect((await move("member1", R.open, iso, yard)).ok).toBe(true);
    expect(await roomPlace(R.open)).toBe(iso);
    expect((await move("member1", R.open, secret, iso)).ok).toBe(true);
    expect((await move("member1", R.open, alley, secret)).ok).toBe(true);
    expect(await roomPlace(R.open)).toBe(alley);
    expect(await money(), "GM 비상구는 비용을 안 받아요").toBe(before);
    expect(await texts("member1", R.open)).toContain("GM — 이 방을 격리실로 이동. 방의 캐릭터 모두 동행.");
    expect((await texts("co", R.open)).some((t) => t.startsWith("GM 비상구로")), "GM에게만 가는 줄").toBe(false);
    const log = await sql`select what, data from app.w_gm_log where world_id = ${W.guest} and what = 'room_move' order by at, id`;
    expect(log.map((r) => (r.data as { to: string }).to)).toEqual([iso, secret, alley]);
    // 같은 곳 · 진행 중은 GM도 그대로(진행은 GM이 [진행 끝내기]로)
    expect(await move("member1", R.open, alley, alley)).toEqual(stop("same_place"));
    await putAt(R.open, yard);
    expect((await press("co", await entryOf("골라서 뒷골목으로"), P.one)).ok).toBe(true);
    expect(await move("member1", R.open, iso, yard)).toEqual(stop("room_busy"));
  });

  it("나가는 길 점검: 연습실의 막다른 곳(뒷골목)과 조건 걸린 길만 있는 곳(격리실 · 벙커 내부)을 장소 · 지도 편집에서 알려요(W9-③)", async () => {
    const g = await good<PlaceBase>("member1", "w_place_base", W.guest);
    const marks = (linkOnly: boolean) => placeMarks({ list: g.places, ways: g.ways, opened: new Set(g.opened), mapOn: true, linkOnly });
    expect(g.map.linkOnly).toBe(true);
    const name = (k: "none" | "cond") => [...marks(true)].filter(([, x]) => x === k).map(([id]) => g.places.find((p) => p.id === id)!.n).sort();
    // 벙커 내부는 W6-①부터 진입 [허락받고 떠난다] · [몰래 떠난다]의 [이동]이 나가는 길이에요 — 호감도 조건이 걸린 길이라 "조건 걸린 길만"(장면 10)
    expect(name("none")).toEqual(["뒷골목"]);
    expect(name("cond")).toEqual(["격리실", "벙커 내부"]);
    // 연결된 곳만이 아닌 세계면 늘 보이고 열린 곳으로 지도 이동이 되니 막다른 곳이 없어요
    expect([...marks(false)]).toEqual([]);
  });

  it("탐험 ①: 보이는 것 = 되는 것 — 장소마다 · 해금 전과 뒤에, 지도가 '갈 수 있다'고 한 곳은 옮겨지고 막혔다고 한 곳은 같은 까닭으로 막혀요", async () => {
    const all = (await sql`select id from app.w_places where world_id = ${W.guest} order by id`).map((r) => r.id as string);
    // 방은 지역 줄에 못 놓여요(W5-② — 지역 줄은 갈 곳으로만)
    const froms = (await sql`select id from app.w_places where world_id = ${W.guest} and not is_area order by id`).map((r) => r.id as string);
    const tut = await flagOf("튜토리얼 끝");
    const lab = await flagOf("연구실 해금");
    let checked = 0;
    for (const phase of ["before", "after"] as const) {
      if (phase === "after") {
        await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${lab})`;
        await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, ${tut}, ${P.one})`;
        await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${await flagOf("폐건물 해금")})`;
      }
      for (const from of froms) {
        await putAt(R.open, from);
        // 지역(W5-②): 이 방이 든 겹 + 바깥 지도 — 두 장에 다 없는 곳은 갈 수 없어요
        const view = await places("co", R.open);
        const outer = view.layer ? await places("co", R.open, "") : null;
        const faces = [...view.list, ...(outer?.list ?? [])];
        const shown = new Set(faces.map((p) => p.id));
        for (const to of all) {
          if (to === from) continue;
          // 장소 효과로 체력이 닳아 사망하면 그 사람은 못 움직이고 이동 비용에서도 빠져요(W8-①) — 여기서는 길만 봐요(같은 방의 모두)
          await sql`update app.w_char_state set hp = 100 where world_id = ${W.guest}`;
          const face = faces.find((p) => p.id === to);
          const got = await move("co", R.open, to, from);
          // 지도에 없는 곳 = 없는 것과 같아요 · 지역 안의 다른 곳(처음 장소가 아닌 곳)은 지역이 보일 때만 "안에 들어가서"
          if (!face) expect([JSON.stringify(NONE), JSON.stringify(stop("area_inside"))], `${phase} ${from}→${to}: 지도에 없는 곳 ${JSON.stringify(got)}`).toContain(JSON.stringify(got));
          else if (face.go === "ok") expect(got.ok, `${phase} ${from}→${to}: 지도는 갈 수 있다는데 막힘 ${JSON.stringify(got)}`).toBe(true);
          else expect(got, `${phase} ${from}→${to}`).toEqual(stop(face.go!));
          checked++;
          if (got.ok) await putAt(R.open, from);
        }
        expect(shown.size).toBeGreaterThan(0);
      }
    }
    expect(checked).toBe(2 * froms.length * (all.length - 1));
  });

  it("탐험 ②: 장소마다 그 장소의 진입을 하나씩 눌러 봐요(판정은 성공 · 실패 둘 다) — 서버 오류 0 · 흐름은 끝나거나 GM이 끝낼 수 있고 · 그 뒤 지도 · 진입 줄이 그대로 열려요", async () => {
    // 연습실을 다시 열 때마다 번호가 새로 생겨서 장소는 연습실 열쇠 · 진입은 이름으로 다시 찾아요
    const keys = (await sql`select data ->> 'lab_key' as k from app.w_places where world_id = ${W.guest} and not is_area order by 1`).map((r) => r.k as string);
    const fresh = async (key0: string) => {
      await restoreDb(sql, snap);
      browsers = new Map();
      await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
      await sql`delete from app.rate_counters`;
      await seedWorlds(sql);
      await seedPlay(sql);
      await seedState(sql);
      await setState(P.one, { money: 777 });
      await setState(P.two, { money: 777 });
      await openLab();
      await putAt(R.open, await placeOf(key0));
    };
    let pressed = 0;
    for (const dice of [6, 1] as const) {
      for (const k of keys) {
        await fresh(k);
        const view = await good<{ chips: Record<string, { id: string; name: string; lock: string | null; left: number | null }[]> }>("co", "w_entries", R.open);
        const names = (view.chips[P.one] ?? []).filter((c) => c.lock === null && c.left !== 0).map((c) => c.name);
        for (const name of names) {
          // 진입 하나마다 처음 판(그 장소 · 같은 사람들)에서
          await fresh(k);
          _setRollForTests(() => dice);
          const r = await call("co", "w_press", R.open, await entryOf(name), P.one, 1, key());
          _setRollForTests(null);
          expect(r.error, `${k} 「${name}」: 서버 오류 ${JSON.stringify(r)}`).not.toBe("server");
          pressed++;
          // 기다리는 블록은 GM이 [진행 끝내기]로 끝낼 수 있어야 해요(방이 영영 묶이지 않게) — 흐름이 옮겨 간 방까지
          for (const room of (await sql`select room_id from app.w_runs`).map((x) => x.room_id as string))
            expect((await call("member1", "w_run_end", room, key())).ok, `${k} 「${name}」: ${room}의 진행을 끝낼 수 없음`).toBe(true);
          // 그 뒤 열린 방마다 지도 · 진입 줄이 열리고 묶인 방이 없어요 · 두 캐릭터는 늘 어느 열린 방에 있어요
          for (const room of (await sql`select id from app.w_rooms where world_id = ${W.guest} and done_at is null`).map((x) => x.id as string)) {
            expect((await call("member1", "w_places", W.guest, room)).ok, `${k} 「${name}」: ${room}의 지도`).toBe(true);
            const ev = await call("member1", "w_entries", room);
            expect(ev.ok, `${k} 「${name}」: ${room}의 진입 줄`).toBe(true);
            expect((ev.data as { busy: unknown }).busy, `${k} 「${name}」: ${room}이 묶여 남음`).toBeNull();
          }
          const homeless = await sql`select c.id from app.w_characters c where c.id = any(${[P.one, P.two]}) and not exists (select 1 from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id where rc.character_id = c.id and r.done_at is null)`;
          expect(homeless.length, `${k} 「${name}」: 방을 잃은 캐릭터`).toBe(0);
        }
      }
    }
    expect(pressed).toBeGreaterThan(10);
  }, 600_000);

  it("대화방 지우기 → 휴지통 30일 → 하루 한 번 도는 일이 영구 삭제(메시지 · 방에 든 캐릭터 같이) · 캐릭터 · 플래그 · 아이템은 그대로", async () => {
    await good("co", "w_room_delete", R.open, key());
    const store = memoryStore();
    const now = new Date();
    const deps = { db: sql, store: () => store, now, origin: "http://home.test", log: () => {} };
    // 30일이 안 지났으면 그대로
    await stepTrash(deps);
    expect(await sql`select id from app.w_rooms where id = ${R.open}`).toHaveLength(1);
    await sql`update app.w_rooms set deleted_at = ${new Date(now.getTime() - 31 * 86_400_000)} where id = ${R.open}`;
    const got = await stepTrash(deps);
    expect(got.purged).toBeGreaterThanOrEqual(1);
    expect(await sql`select id from app.w_rooms where id = ${R.open}`).toHaveLength(0);
    expect(await sql`select id from app.w_messages where room_id = ${R.open}`).toHaveLength(0);
    expect(await sql`select id from app.w_characters where id = ${P.one}`).toHaveLength(1);
    expect(Number((await sql`select money from app.w_char_state where character_id = ${P.one}`)[0]!.money)).toBe(777);
  });
});
