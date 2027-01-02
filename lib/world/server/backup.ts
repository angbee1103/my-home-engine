import "server-only";
import type { Tx } from "@/lib/server/db";
import { charName, readCharPic } from "../char";
import { bodyText, lineText, readSysPic, worldName, worldNameKey } from "../input";
import { readDesign } from "../design";
import { readDice } from "../dice";
import { readIntroFit, readPicFit } from "../fit";
import { CHAR_BODY, CHAR_STATES, MSG_SCOPES, ROOM_MODES, SPEAKERS, WORLD_APPROVE, WORLD_BRIGHT, WORLD_JOIN, WORLD_SPEC, WORLD_STATUS } from "../keys";
import { CHAR_LIMITS, GM_MSG_MAX, MSG_MAX, ROOM_LIMITS, RULE_LIMITS, WORLD_LIMITS } from "../limits";
import { readMedia } from "../media";
import { restTrade } from "../trade";
import { restartClock } from "./lively";
import { STATE_ROW_OK, AFTER_PLACES, AFTER_ROOMS, STATE_TABLES, planState } from "./backupState";
import { PLACE_ROW_OK, PLACE_TABLES, keepPlace, planPlaces } from "./backupPlace";
import { PLAY_ROW_OK, PLAY_TABLES, cleanRunCard, planPlay } from "./backupPlay";

/**
 * 홈 백업의 세계 몫(D6a 15장 ② · D6b 15-5 · D11 4장 7번 "다섯 곳에 한 줄씩") — 코어의 읽기 · 들여놓기(lib/server/backup/)가 불러요.
 * 표를 더하는 묶음은 여기의 목록 · 검사 · 들여놓기에 자기 줄을 더해요(자료 묶음을 만드는 쪽은 db/snapshot.mjs).
 */
type Raw = Record<string, unknown>;
export const WORLD_BACKUP_TABLES = ["w_worlds", "w_world_private", "w_world_people", "w_characters", ...PLACE_TABLES, "w_rooms", "w_room_chars", "w_messages", "w_message_targets", "w_gm_log", ...STATE_TABLES, ...PLAY_TABLES] as const;
export type WorldTable = (typeof WORLD_BACKUP_TABLES)[number];
export type WorldRows = Record<WorldTable, Raw[]>;

const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120;
const isIn = (list: readonly string[], v: unknown) => v === undefined || list.includes(v as string);
const within = (v: unknown, lo: number, hi: number) => v === undefined || (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi);

const roomName = (x: unknown) => lineText(x, ROOM_LIMITS.name) || null;

/** 줄마다 꼭 맞아야 하는 것(틀리면 그 줄을 건너뛰고 세요) */
export const WORLD_ROW_OK: Record<WorldTable, (r: Raw) => boolean> = {
  w_worlds: (r) =>
    okId(r.id) && okId(r.board_id) && worldName(r.name) !== null &&
    isIn(WORLD_STATUS, r.status) && isIn(WORLD_JOIN, r.join_mode) && isIn(WORLD_SPEC, r.spec) && isIn(WORLD_APPROVE, r.approve) && isIn(WORLD_BRIGHT, r.bright) &&
    within(r.max_people, WORLD_LIMITS.people.min, WORLD_LIMITS.people.max) && within(r.per_char, 0, 1000),
  w_world_private: (r) => okId(r.world_id) && isIn(["blank", "base", "copy", "file"], r.started_from),
  w_characters: (r) =>
    okId(r.id) && okId(r.world_id) && charName(r.name) !== null && CHAR_STATES.includes(r.state as never) && isIn(CHAR_BODY, r.body) &&
    (r.state === "rejected") === (typeof r.reject_reason === "string" && r.reject_reason !== "") && (r.state === "ok") === (typeof r.approved_at === "string"),
  w_world_people: (r) => okId(r.world_id) && okId(r.member_id) && isIn(["none", "invited", "in"], r.part) && isIn(["pick", "link"], r.invited_via ?? undefined),
  // 숨김은 "참여자만"일 때만 · 글은 차례 번호가 있고 · 지운 때와 지운 이의 종류가 같이 있어야(0023의 검사와 같음)
  // 시간대 번호(W5-③-가 · 0034) — 없으면 첫 시간대 · 세계의 시간대 수보다 크면 볼 때 첫 시간대로 봐요
  w_rooms: (r) => okId(r.id) && okId(r.world_id) && roomName(r.name) !== null && isIn(ROOM_MODES, r.mode) && (r.hidden !== true || r.mode === "members") && (r.tz === undefined || within(r.tz, 0, 5)),
  w_room_chars: (r) => okId(r.room_id) && okId(r.character_id),
  w_messages: (r) =>
    okId(r.id) && okId(r.room_id) && Number(r.seq) > 0 && typeof r.kind === "string" && /^[a-z][a-z0-9_]{0,23}$/.test(r.kind) &&
    isIn(SPEAKERS, r.speaker_kind ?? undefined) && isIn(MSG_SCOPES, r.scope) && (r.kind !== "chat" || r.speaker_kind === "char") &&
    (typeof r.deleted_at === "string") === (typeof r.deleted_kind === "string") && isIn(["self", "gm"], r.deleted_kind ?? undefined),
  w_message_targets: (r) => okId(r.message_id) && okId(r.character_id) && okId(r.room_id),
  w_gm_log: (r) => okId(r.id) && okId(r.world_id) && typeof r.what === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(r.what) && typeof r.at === "string",
  ...STATE_ROW_OK,
  ...PLAY_ROW_OK,
  ...PLACE_ROW_OK,
};
/** 백업에서 받지 않는 칸 — 기다리던 GM 넘기기 요청(그 순간의 상태) · 방의 채널 열쇠(들여놓을 때마다 새로 — 손으로 고친 파일이 열쇠를 정하지 못하게) · 바뀐 때와 불린 캐릭터(화면 · 알림이 잠깐 쓰는 것) · 방에 따라붙은 추적자와 쉬는 굴림(도는 흐름처럼 그 순간의 상태 — W8-②-가) */
export const WORLD_DROP_COLS: Record<string, readonly string[]> = { w_world_private: ["gm_offer_to", "gm_offer_at"], w_rooms: ["rt_key", "turn_at"], w_messages: ["changed_at", "calls"], w_char_state: ["at_room", "kick_due", "place_at"], w_world_state: ["rest_at", "rest_ms", "live_from"], w_pets: ["note"], w_room_marks: ["hunt", "hunt_rest"] };

/** 안 믿는 묶음의 세계 줄: 화면과 같은 검사 함수로 다듬어요(글 길이 · 디자인 · 시스템 계정 그림) */
export function cleanWorldRow(r: Raw): Raw {
  const out: Raw = { ...r, name: worldName(r.name), design: readDesign(r.design), sys_pic: readSysPic(r.sys_pic) ?? { t: "mark" }, pic_fit: readPicFit(r.pic_fit), intro_fit: readIntroFit(r.intro_fit) };
  for (const [k, max, multi] of [["one", WORLD_LIMITS.one, false], ["intro", WORLD_LIMITS.intro, true], ["notice", WORLD_LIMITS.notice, true], ["credit", WORLD_LIMITS.credit, false], ["origin_credit", WORLD_LIMITS.credit, false], ["sys_name", WORLD_LIMITS.sysName, false], ["app_name", WORLD_LIMITS.app, false]] as const)
    if (r[k] !== undefined) out[k] = (multi ? bodyText(r[k], max) : lineText(r[k], max)) ?? "";
  for (const k of ["pic", "intro_pic"]) if (r[k] !== undefined && !(r[k] && typeof r[k] === "object" && okId((r[k] as Raw).file))) out[k] = null;
  return out;
}

/** 안 믿는 묶음의 캐릭터 줄: 글자 수 · 점수 범위 · 칸 수를 화면과 같은 끝으로(규칙에 없는 칸은 화면이 안 보여 줘요) */
export function cleanCharRow(r: Raw): Raw {
  const obj = (x: unknown): [string, unknown][] => (x && typeof x === "object" && !Array.isArray(x) ? Object.entries(x).slice(0, 64) : []);
  const key = (k: string) => /^[a-z][a-z0-9]{0,15}$/.test(k);
  const scores = (x: unknown, lim: { min: number; max: number }) => Object.fromEntries(obj(x).filter(([k, v]) => key(k) && typeof v === "number" && Number.isInteger(v) && v >= lim.min && v <= lim.max));
  const texts = obj(r.profile).flatMap(([k, v]): [string, string][] => {
    const t = key(k) ? bodyText(v, CHAR_LIMITS.text) : null;
    return t ? [[k, t]] : [];
  });
  const s = r.skill_req && typeof r.skill_req === "object" ? (r.skill_req as Raw) : null;
  const [n, d] = [s && lineText(s.n, CHAR_LIMITS.skill.n), s && bodyText(s.d, CHAR_LIMITS.skill.d)];
  const p = readCharPic(r.pic);
  const pic = p && okId(p.file) ? p : null;
  return {
    ...r, name: charName(r.name), pic, profile: Object.fromEntries(texts), stats: scores(r.stats, RULE_LIMITS.stat), traits: scores(r.traits, RULE_LIMITS.trait),
    skill_req: n && d ? { n, d } : null, reject_reason: r.state === "rejected" ? (bodyText(r.reject_reason, CHAR_LIMITS.reason) || "-") : null,
  };
}

const mediaOr = (x: unknown) => {
  const m = readMedia(x);
  return m.length ? m : null;
};
/** 다음 시간대를 기다리던 편지의 방 — 그 방이 안 들어오면 영영 안 오는 편지가 되지 않게 바로 도착으로 */
const letterRoom = (x: Raw, ok: (room: string) => boolean): Raw => (!x.arrive_at && !(x.wait_room && ok(x.wait_room as string)) ? { ...x, wait_room: null, arrive_at: x.sent_at } : x);
/** 안 믿는 묶음의 방 · 글: 화면과 같은 검사로(이름 · 글자 수 · 조작 글자). 카드는 주사위 · 교환만(교환은 기다리던 것도 "저절로 취소됨"으로 — 걸려 있는 교환은 백업에 없어서 · 다른 카드는 그 종류가 생기는 묶음이 검사를 더하기 전까지 안 받아요) · 사진 칸은 번호와 크기만(주소는 파일 줄의 읽기 규칙이 따로 봐서, 남의 파일 번호를 적어도 안 열려요) */
export const cleanRoomRow = (r: Raw): Raw => ({ ...r, name: roomName(r.name) });
/**
 * 이 홈이 만든 백업 — 다른 칸은 그대로 믿고, 기다리던 카드만 끝난 모습으로(걸려 있던 교환 · 승인 부탁(W7-②) · 도는 흐름 · 제한시간은 백업에 없어요).
 * 흐름 블록의 카드(투표 · 퍼즐 · 제한시간 — W4-③)도 같이: 빠져 있어서, 되돌린 뒤에 누를 수 없는 투표 · 퍼즐 카드와 "도는 중"인 제한시간 카드가 열린 채 남았어요(D11-review-4 3장 ⑨)
 */
const WAITING_CARDS: readonly unknown[] = ["choice", "judge", "item", "vote", "puzzle", "timer", "send", "ask", "battle", "hunt", "mutask", "sparask"];
export const voidWaiting = (r: Raw): Raw =>
  r.deleted_at ? r : r.kind === "trade" ? { ...r, card: restTrade(r.card) } : WAITING_CARDS.includes(r.kind) ? { ...r, card: cleanRunCard(r.kind, r.card) } : r;
export const cleanMsgRow = (r: Raw): Raw => ({
  ...r, body: bodyText(r.body, MSG_MAX) ?? "", speaker_name: lineText(r.speaker_name, Math.max(CHAR_LIMITS.name, WORLD_LIMITS.sysName, GM_MSG_MAX.name)) ?? "", card: r.deleted_at ? null : r.kind === "dice" ? readDice(r.card) : r.kind === "trade" ? restTrade(r.card) : (cleanRunCard(r.kind, r.card) ?? null), media: r.deleted_at ? null : mediaOr(r.media),
});
/** 안 믿는 묶음의 손댄 기록: 글자와 수만 · 짧게(모르는 칸은 그대로 두되 글로만 보여 줘요) */
export const cleanLogRow = (r: Raw): Raw => ({
  ...r, data: Object.fromEntries(Object.entries(r.data && typeof r.data === "object" && !Array.isArray(r.data) ? (r.data as Raw) : {}).slice(0, 16).flatMap(([k, v]): [string, unknown][] => (typeof v === "string" ? [[k, lineText(v, 200) ?? ""]] : typeof v === "number" || typeof v === "boolean" ? [[k, v]] : []))),
});

export type WorldMap = {
  /** 백업 속 사람 → 이 홈의 승인된 사람(세계 전용 멤버까지 — 세계 쪽 줄에만 · D6b 17장 19번). 못 이으면 null */
  person(id: unknown): string | null;
  /** 그 가운데 홈 멤버부터(GM · 공동 GM이 될 수 있는 사람) */
  homeMember(id: unknown): string | null;
};

const VIEW_RANK: Record<string, number> = { all: 3, member: 2, co: 1 };

/**
 * 들여놓을 세계 줄을 정해요(DB를 안 건드림).
 * - GM을 못 이으면 "GM이 없어진 세계"(진행 중이던 것은 쉬는 중 · 준비 중은 그대로 — D6a 10-7 · leave.ts와 같은 생각)
 * - 사람 줄은 이어진 사람 것만 · 공동 GM은 홈 멤버부터
 * - views = (더하기) 파일 때와 지금의 게시판 "볼 수 있는 사람": 지금이 더 넓으면 손님에게 열린 구경을 한 단계 좁혀요(K8과 같은 생각)
 */
export function planWorlds(rows: WorldRows, boardOk: (id: string) => boolean, map: WorldMap, views?: (boardId: string) => { then: string; now: string } | null): { rows: WorldRows; ids: Set<string>; narrowed: number } {
  let narrowed = 0;
  const worlds = rows.w_worlds
    .filter((w) => boardOk(w.board_id as string))
    .map((w) => {
      const gm = map.homeMember(w.gm_id);
      const out: Raw = { ...w, name_key: worldNameKey(w.name as string), gm_id: gm, deleted_at: null, deleted_by: null };
      if (!gm && out.status === "live") out.status = "rest";
      const v = views?.(w.board_id as string);
      if (v && (VIEW_RANK[v.now] ?? 0) > (VIEW_RANK[v.then] ?? 0) && out.spec !== "no") {
        const next = v.then === "member" && out.spec === "guest" ? "member" : v.then === "co" ? "no" : out.spec;
        if (next !== out.spec) narrowed++;
        out.spec = next;
      }
      return out;
    });
  const ids = new Set(worlds.map((w) => w.id as string));
  const gmOf = new Map(worlds.map((w) => [w.id as string, w.gm_id as string | null]));
  const seen = new Set<string>();
  const people = rows.w_world_people.flatMap((p) => {
    const who = map.person(p.member_id);
    if (!who || !ids.has(p.world_id as string) || seen.has(`${p.world_id}\u0000${who}`)) return [];
    const co = p.co_gm === true && map.homeMember(p.member_id) !== null && gmOf.get(p.world_id as string) !== who;
    if (!co && (p.part ?? "none") === "none") return [];
    seen.add(`${p.world_id}\u0000${who}`);
    return [{ ...p, member_id: who, co_gm: co, co_at: co ? (p.co_at ?? p.created_at ?? new Date(0).toISOString()) : null, invited_by: map.person(p.invited_by) }];
  });
  // 캐릭터: 주인을 이 홈의 사람으로 이어요. 못 이으면 승인된 것은 "나간 캐릭터"로 남고, 기다리던 · 거절된 것은 빼요(볼 사람이 없어요 — D7 Q7)
  const names = new Set<string>();
  const chars = rows.w_characters.flatMap((c) => {
    if (!ids.has(c.world_id as string)) return [];
    const who = map.person(c.owner_id);
    if (!who && c.state !== "ok") return [];
    const name_key = worldNameKey(c.name as string);
    const k = `${c.world_id}\u0000${name_key}`;
    if (who && names.has(k)) return [];
    if (who) names.add(k);
    return [{ ...c, name_key, owner_id: who, approved_by: map.person(c.approved_by) } as Raw];
  });
  // 승인된 캐릭터가 있는 사람은 꼭 "참여"예요(손으로 고친 묶음이 인원 밖의 참여자를 만들지 못하게)
  const row = new Map<string, Raw>((people as Raw[]).map((p) => [`${p.world_id}\u0000${p.member_id}`, p]));
  for (const c of chars) {
    if (c.state !== "ok" || !c.owner_id) continue;
    const k = `${c.world_id}\u0000${c.owner_id}`;
    const p = row.get(k);
    if (p) p.part = "in";
    else {
      const add: Raw = { world_id: c.world_id, member_id: c.owner_id, co_gm: false, co_at: null, part: "in", joined_at: c.approved_at, invited_by: null };
      row.set(k, add);
      (people as Raw[]).push(add);
    }
  }
  const priv = rows.w_world_private.filter((x) => ids.has(x.world_id as string));
  const have = new Set(priv.map((x) => x.world_id as string));
  for (const id of ids) if (!have.has(id)) priv.push({ world_id: id });
  const places = planPlaces(rows, ids);
  const keep = keepPlace(places.w_places);
  const rooms = planRooms(rows, ids, chars, map);
  rooms.w_rooms = rooms.w_rooms.map(keep);
  const state = planState(rows, ids, chars);
  // 심은 칸(W7-①) — 붙은 베이스캠프가 같은 세계의 장소일 때만
  const placeWorld = new Map(places.w_places.map((x) => [x.id as string, x.world_id]));
  state.w_farm_slots = state.w_farm_slots.filter((x) => !x.place_id || placeWorld.get(x.place_id as string) === x.world_id);
  // 시설 레벨(W7-②)도 같은 세계의 장소만
  state.w_facility_levels = state.w_facility_levels.filter((x) => placeWorld.get(x.place_id as string) === x.world_id);
  // 다음 시간대를 기다리던 편지(W7-③) — 기다리던 방이 같은 세계에 없으면(지운 방 · 손으로 고친 파일) 보낸 때에 도착한 것으로
  const roomWorld = new Map(rooms.w_rooms.map((x) => [x.id as string, x.world_id]));
  state.w_letters = state.w_letters.map((x) => letterRoom(x, (id) => roomWorld.get(id) === x.world_id));
  const play = planPlay(rows, ids, rooms.w_rooms, chars, rooms.w_messages, state.w_list_items);
  play.w_entries = play.w_entries.map(keep);
  return {
    rows: {
      w_worlds: worlds, w_world_private: priv, w_world_people: people, w_characters: chars, ...places, ...rooms, ...state,
      w_gm_log: rows.w_gm_log.filter((x) => ids.has(x.world_id as string)).map((x) => ({ ...x, actor_id: map.person(x.actor_id) })),
      ...play,
    },
    ids, narrowed,
  };
}

/**
 * 방과 글: 들여놓는 세계의 것만 · 사람은 이 홈의 사람으로 이어요(만든 사람 · 쓴 계정 — 못 이으면 비움 = GM 쪽이 맡음).
 * 방에는 **주인이 이어진** 캐릭터만 남아요 — 주인 없는 캐릭터는 이미 방에서 빠진 사람이에요(chars.ts의 leaveRooms와 같은 규칙).
 * 세계에 없는 캐릭터를 가리키는 글은 이름만 남기고 · 받는 이는 빼요(받는 이가 0명이 된 글은 GM 쪽만 봐요 — 넓어지는 일 0).
 */
function planRooms(rows: WorldRows, worlds: Set<string>, chars: Raw[], map: WorldMap): Pick<WorldRows, "w_rooms" | "w_room_chars" | "w_messages" | "w_message_targets"> {
  const charWorld = new Map(chars.map((c) => [c.id as string, c]));
  const roomWorld = new Map<string, string>();
  const rooms = rows.w_rooms.filter((r) => worlds.has(r.world_id as string)).map((r) => {
    roomWorld.set(r.id as string, r.world_id as string);
    return { ...r, made_by: map.person(r.made_by), ...(r.deleted_at ? { deleted_by: map.person(r.deleted_by ?? null) } : {}) } as Raw;
  });
  const here = (room: unknown, char: unknown) => {
    const c = charWorld.get(char as string);
    return c !== undefined && c.world_id === roomWorld.get(room as string) ? c : null;
  };
  const inRoom = rows.w_room_chars.filter((x) => {
    const c = here(x.room_id, x.character_id);
    return c !== null && c.state === "ok" && c.owner_id !== null;
  });
  const msgRoom = new Map<string, string>();
  const seqs = new Set<string>();
  const messages = rows.w_messages.flatMap((m) => {
    const k = `${m.room_id}\u0000${m.seq}`;
    if (!roomWorld.has(m.room_id as string) || seqs.has(k)) return [];
    seqs.add(k);
    msgRoom.set(m.id as string, m.room_id as string);
    return [{ ...m, author_id: map.person(m.author_id), character_id: here(m.room_id, m.character_id) ? m.character_id : null } as Raw];
  });
  const targets = rows.w_message_targets.filter((t) => msgRoom.get(t.message_id as string) === t.room_id && here(t.room_id, t.character_id) !== null);
  // 방의 차례 번호 · 마지막 때는 실제 글에서 다시 세요(손으로 고친 묶음이 다음 글의 번호를 겹치게 하지 못하게)
  const top = new Map<string, { seq: number; at: string }>();
  for (const m of messages) {
    const t = top.get(m.room_id as string);
    const [seq, at] = [Number(m.seq), String(m.created_at ?? "")];
    top.set(m.room_id as string, t ? { seq: Math.max(t.seq, seq), at: Date.parse(at) > Date.parse(t.at) ? at : t.at } : { seq, at });
  }
  return {
    w_rooms: rooms.map((r) => ({ ...r, seq: top.get(r.id as string)?.seq ?? 0, last_at: top.get(r.id as string)?.at || null })),
    w_room_chars: inRoom, w_messages: messages, w_message_targets: targets,
  };
}

type Put = (table: WorldTable, rows: Raw[], conflict: "none" | "nothing" | string[]) => Promise<void>;

/** 들여놓는 차례(방 → 든 사람 → 글 → 받는 이) */
const ROOM_TABLES = ["w_rooms", "w_room_chars", "w_messages", "w_message_targets"] as const;

/** 바꾸기 · 되돌리기: 백업에 없는 세계는 사라지고(휴지통에 있는 것도) · 남는 세계는 백업의 모습으로 */
export async function replaceWorlds(tx: Tx, plan: WorldRows, ids: Set<string>, put: Put): Promise<void> {
  await tx`delete from app.w_worlds where id <> all(${[...ids]})`;
  await tx`delete from app.w_world_people`;
  await tx`delete from app.w_world_private`;
  // 살아 있는 세계의 이름은 겹칠 수 없어서 잠깐 비켜 둬요(게시판과 같은 길)
  await tx`update app.w_worlds set name_key = chr(1) || substr(md5(id), 1, 32)`;
  await put("w_worlds", plan.w_worlds, ["id"]);
  await put("w_world_private", plan.w_world_private, "none");
  await put("w_world_people", plan.w_world_people, "none");
  await tx`delete from app.w_characters where id <> all(${plan.w_characters.map((c) => c.id as string)})`;
  await tx`update app.w_characters set name_key = chr(1) || substr(md5(id), 1, 32)`; // 같은 이름을 잠깐 비켜 둬요(세계 이름과 같은 길)
  await put("w_characters", plan.w_characters, ["id"]);
  // 목록 · 상태 · 가방 · 효과 · 받을 것도 통째로(가방이 목록을 가리켜서 지울 때는 거꾸로 · 걸려 있던 교환은 가방 · 방과 같이 지워져요)
  for (const t of [...STATE_TABLES].reverse()) await tx`delete from ${tx(`app.${t}`)}`;
  for (const t of STATE_TABLES) if (!AFTER_PLACES.includes(t) && !AFTER_ROOMS.includes(t)) await put(t, plan[t], "none"); // 심은 칸 · 시설 레벨은 장소(베이스캠프)를 가리켜서 장소 뒤에
  // 방과 글은 통째로 백업의 모습으로(든 사람 · 글 · 받는 이는 방을 지우면 같이 지워져요).
  // 장소(W5-①)는 방 · 진입이 가리켜서: 방 · 진입을 먼저 지우고 → 장소 · 연결을 백업의 모습으로 → 방
  await tx`delete from app.w_rooms`;
  await tx`delete from app.w_entries`;
  await tx`delete from app.w_place_links`;
  await tx`delete from app.w_places`;
  for (const t of PLACE_TABLES) await put(t, plan[t], "none");
  for (const t of AFTER_PLACES) await put(t, plan[t], "none");
  for (const t of ROOM_TABLES) await put(t, plan[t], "none");
  for (const t of AFTER_ROOMS) await put(t, plan[t], "none");
  await tx`delete from app.w_recent_edits`; // 되돌린 세계의 모습과 안 맞는 줄이라 비워요(백업에도 안 담겨요 — W9-①)
  await tx`delete from app.w_import_undo`; // 표 붙여넣기의 되돌리기 묶음도(W9-②-다)
  await tx`delete from app.w_gm_log`;
  await put("w_gm_log", plan.w_gm_log, "none");
  // 블록 엔진(W4-①) — 진입 · 플래그 · 횟수 · GM 덧칸도 백업의 모습으로. 도는 흐름 · 제한시간은 비워요(백업에 없어요 — 기다리던 카드는 "끝난 진행" · W4-③)
  await tx`delete from app.w_runs`;
  await tx`delete from app.w_timers`;
  for (const t of [...PLAY_TABLES].reverse()) await tx`delete from ${tx(`app.${t}`)}`;
  for (const t of PLAY_TABLES) await put(t, plan[t], "none");
  // 생존 게이지 · 펫의 배고픔은 들여놓은 때부터 세요(백업을 만든 뒤의 며칠 치가 한꺼번에 깎이지 않게 — W7-④)
  await restartClock(tx, [...ids], new Date(), { all: true });
  // 만들던 캐릭터는 백업에 없어서 그대로 둬요(사라진 세계의 것은 세계 줄과 같이 지워졌어요) — 고치던 캐릭터가 없어진 것만 정리
  await tx`delete from app.w_char_drafts d where d.redo_of <> '' and not exists (select 1 from app.w_characters c where c.id = d.redo_of and c.state = 'rejected' and c.owner_id = d.member_id)`;
}

/** 더하기: 이 홈에 없는 세계만(같은 이름이면 뒤에 2 · 3 …). 답 = 새로 들인 세계 번호 */
export async function mergeWorlds(tx: Tx, plan: WorldRows, put: Put): Promise<Set<string>> {
  const all = plan.w_worlds.map((w) => w.id as string);
  if (!all.length) return new Set();
  const have = new Set(((await tx`select id from app.w_worlds where id = any(${all})`) as unknown as Raw[]).map((r) => r.id as string));
  const taken = new Set(((await tx`select name_key from app.w_worlds where deleted_at is null`) as unknown as Raw[]).map((r) => r.name_key as string));
  const fresh = plan.w_worlds.filter((w) => !have.has(w.id as string)).map((w) => {
    const base = w.name as string;
    let name = base;
    for (let i = 2; taken.has(worldNameKey(name)); i++) name = `${[...base].slice(0, WORLD_LIMITS.name - 1 - String(i).length).join("").trim()} ${i}`;
    taken.add(worldNameKey(name));
    return { ...w, name, name_key: worldNameKey(name) };
  });
  const ids = new Set(fresh.map((w) => (w as Raw).id as string));
  await put("w_worlds", fresh, "nothing");
  await put("w_world_private", plan.w_world_private.filter((x) => ids.has(x.world_id as string)), "nothing");
  await put("w_world_people", plan.w_world_people.filter((x) => ids.has(x.world_id as string)), "nothing");
  await put("w_characters", plan.w_characters.filter((x) => ids.has(x.world_id as string)), "nothing");
  await put("w_gm_log", plan.w_gm_log.filter((x) => ids.has(x.world_id as string)), "nothing");
  // 놀이 상태: 새로 들인 세계의 것만 — 캐릭터 · 아이템 번호가 이미 다른 세계에 있으면(손으로 고친 파일) 그 줄은 안 들여요
  const own = new Set(((await tx`select id from app.w_characters where world_id = any(${[...ids]})`) as unknown as Raw[]).map((r) => r.id as string));
  const here = (x: Raw) => ids.has(x.world_id as string) && own.has(x.character_id as string);
  // 스킬(W7-⑤)은 이번에 들인 캐릭터의 것만
  await put("w_list_items", plan.w_list_items.filter((x) => ids.has(x.world_id as string) && (!x.owner_char || own.has(x.owner_char as string))), "nothing");
  const items = new Set(((await tx`select id from app.w_list_items where world_id = any(${[...ids]})`) as unknown as Raw[]).map((r) => r.id as string));
  await put("w_char_state", plan.w_char_state.filter(here), "nothing");
  // 도감 · 받은 핸드아웃(W10-①-가) — 가방보다 먼저(가방에 넣는 순간 방아쇠가 도감에 적어서, 나중이면 처음 얻은 때가 지금으로 바뀌어요)
  await put("w_dex", plan.w_dex.filter((x) => here(x) && (!["item", "enemy", "tracker"].includes(x.kind as string) || items.has(x.ref_id as string))), "nothing");
  await put("w_handouts", plan.w_handouts.filter((x) => here(x) && items.has(x.handout_id as string)), "nothing");
  await put("w_inventory", plan.w_inventory.filter((x) => here(x) && items.has(x.item_id as string)), "nothing");
  await put("w_effects", plan.w_effects.filter(here), "nothing");
  await put("w_claims", plan.w_claims.filter((x) => here(x) && items.has(x.item_id as string)), "nothing");
  // 호감도 · 상점 재고(W6-①) — 이번에 들인 캐릭터 · MPC · 아이템만
  await put("w_favor", plan.w_favor.filter((x) => here(x) && items.has(x.mpc_id as string)), "nothing");
  await put("w_shop_stock", plan.w_shop_stock.filter((x) => ids.has(x.world_id as string) && items.has(x.mpc_id as string) && items.has(x.item_id as string)), "nothing");
  // 퀘스트(W6-②) — 이번에 들인 캐릭터 · 퀘스트만
  await put("w_quests", plan.w_quests.filter((x) => here(x) && items.has(x.quest_id as string)), "nothing");
  // 배운 레시피 · 만드는 중(W7-①) — 이번에 들인 캐릭터 · 레시피 · 아이템만(심은 칸은 장소를 가리켜서 장소 뒤에)
  await put("w_recipes", plan.w_recipes.filter((x) => here(x) && items.has(x.recipe_id as string)), "nothing");
  await put("w_crafting", plan.w_crafting.filter((x) => here(x) && items.has(x.item_id as string)).map((x) => ({ ...x, recipe_id: items.has(x.recipe_id as string) ? x.recipe_id : null })), "nothing");
  // 펫(W7-④) — 이번에 들인 캐릭터 · 펫 종류만 · 버프 줄 사람이 안 들어갔으면 주인에게로
  await put("w_pets", plan.w_pets.filter((x) => here(x) && items.has(x.pet_id as string)).map((x) => ({ ...x, buff_to: own.has(x.buff_to as string) ? x.buff_to : null })), "nothing");
  // 유대 · 뽑기 천장(W7-⑤) — 이번에 들인 캐릭터 · 뽑기 표만
  await put("w_bonds", plan.w_bonds.filter((x) => ids.has(x.world_id as string) && own.has(x.a as string) && own.has(x.b as string)), "nothing");
  await put("w_pairs", plan.w_pairs.filter((x) => ids.has(x.world_id as string) && own.has(x.a as string) && own.has(x.b as string)), "nothing"); // 페어(W8-③-가)
  await put("w_gacha_pity", plan.w_gacha_pity.filter((x) => here(x) && items.has(x.table_id as string)), "nothing");
  // 걸린 상태이상(W8-①-나) — 이번에 들인 캐릭터 · 상태이상만
  await put("w_char_ails", plan.w_char_ails.filter((x) => here(x) && items.has(x.ail_id as string)), "nothing");
  // 방과 글: 새로 들인 세계의, **이 홈에 없던** 방만 — 손으로 고친 파일이 이미 있는 방에 글이나 사람을 끼워 넣지 못하게
  const want = plan.w_rooms.filter((x) => ids.has(x.world_id as string)).map((x) => x.id as string);
  const old = new Set(((await tx`select id from app.w_rooms where id = any(${want})`) as unknown as Raw[]).map((r) => r.id as string));
  const rooms = new Set(want.filter((id) => !old.has(id)));
  const mine = new Set(((await tx`select id from app.w_characters where world_id = any(${[...ids]})`) as unknown as Raw[]).map((r) => r.id as string));
  const msgs = plan.w_messages.filter((x) => rooms.has(x.room_id as string)).map((x): Raw => ({ ...x, character_id: mine.has(x.character_id as string) ? x.character_id : null }));
  // 장소 · 연결(W5-①) — 새로 들인 세계의, 이 홈에 없던 장소만 · 방 · 진입이 가리키는 장소가 안 들어갔으면 그 칸은 비워요
  await put("w_places", plan.w_places.filter((x) => ids.has(x.world_id as string)), "nothing");
  const placeIds = new Set(((await tx`select id from app.w_places where world_id = any(${[...ids]})`) as unknown as Raw[]).map((r) => r.id as string));
  await put("w_place_links", plan.w_place_links.filter((x) => ids.has(x.world_id as string) && placeIds.has(x.a as string) && placeIds.has(x.b as string)), "nothing");
  // 심은 칸(W7-①) — 붙은 베이스캠프가 안 들어갔으면 그 칸은 안 들여요
  await put("w_farm_slots", plan.w_farm_slots.filter((x) => here(x) && items.has(x.farm_id as string) && (!x.place_id || placeIds.has(x.place_id as string))), "nothing");
  // 거점 · 공동 창고(W7-②) — 이번에 들인 시설 · 장소 · 아이템만
  await put("w_facility_levels", plan.w_facility_levels.filter((x) => ids.has(x.world_id as string) && items.has(x.facility_id as string) && placeIds.has(x.place_id as string)), "nothing");
  await put("w_storage", plan.w_storage.filter((x) => ids.has(x.world_id as string) && items.has(x.item_id as string)), "nothing");
  await put("w_storage_log", plan.w_storage_log.filter((x) => ids.has(x.world_id as string)), "nothing");
  await put("w_growth_log", plan.w_growth_log.filter(here), "nothing");
  const placed = (x: Raw): Raw => (x.place_id && !placeIds.has(x.place_id as string) ? { ...x, place_id: null } : x);
  await put("w_rooms", plan.w_rooms.filter((x) => rooms.has(x.id as string)).map(placed), "nothing");
  await put("w_messages", msgs, "nothing");
  // 편지(W7-③) — 이번에 들인 받는 캐릭터의 것만 · 보낸 캐릭터 · 물건 · 기다리던 방이 안 들어갔으면 그 칸은 비워요
  await put("w_letters", plan.w_letters.filter((x) => ids.has(x.world_id as string) && own.has(x.to_char as string)).map((x) => letterRoom({ ...x, from_char: own.has(x.from_char as string) ? x.from_char : null, item_id: items.has(x.item_id as string) ? x.item_id : null }, (id) => rooms.has(id))), "nothing");
  const got = new Map(((await tx`select id, room_id from app.w_messages where room_id = any(${[...rooms]})`) as unknown as Raw[]).map((r) => [r.id as string, r.room_id as string]));
  const ok = (x: Raw) => rooms.has(x.room_id as string) && mine.has(x.character_id as string);
  await put("w_room_chars", plan.w_room_chars.filter(ok), "nothing");
  await put("w_message_targets", plan.w_message_targets.filter((x) => ok(x) && got.get(x.message_id as string) === x.room_id), "nothing");
  // 블록 엔진(W4-①): 새로 들인 세계의 것만 · 방 · 캐릭터 · 글은 이번에 들인 것만 가리켜요(손으로 고친 파일이 남의 방에 플래그를 꽂지 못하게)
  const inWorld = (x: Raw) => ids.has(x.world_id as string);
  const mineOk = (x: Raw) => (!x.room_id || rooms.has(x.room_id as string)) && (!x.character_id || own.has(x.character_id as string));
  await put("w_entries", plan.w_entries.filter(inWorld).map(placed), "nothing");
  await put("w_flag_defs", plan.w_flag_defs.filter(inWorld), "nothing");
  const flags = new Set(((await tx`select id from app.w_flag_defs where world_id = any(${[...ids]})`) as unknown as Raw[]).map((r) => r.id as string));
  await put("w_flag_values", plan.w_flag_values.filter((x) => inWorld(x) && flags.has(x.flag_id as string) && mineOk(x)), "nothing");
  await put("w_counters", plan.w_counters.filter((x) => inWorld(x) && mineOk(x)), "nothing");
  await put("w_message_gm", plan.w_message_gm.filter((x) => inWorld(x) && got.has(x.message_id as string)), "nothing");
  // 블록이 바꾼 브금(W4-②) — 새로 들인 세계 · 이번에 들인 방만
  await put("w_world_state", plan.w_world_state.filter(inWorld), "nothing");
  await put("w_room_marks", plan.w_room_marks.filter((x) => inWorld(x) && rooms.has(x.room_id as string)), "nothing");
  // 본 엔딩(W4-③) — 이번에 들인 캐릭터 · 엔딩 목록만
  await put("w_endings", plan.w_endings.filter((x) => inWorld(x) && own.has(x.character_id as string) && items.has(x.ending_id as string)).map((x) => ({ ...x, room_id: x.room_id && rooms.has(x.room_id as string) ? x.room_id : null })), "nothing");
  await restartClock(tx, [...ids], new Date(), { all: true }); // 생존 게이지 · 펫은 들여놓은 때부터(W7-④)
  return ids;
}
