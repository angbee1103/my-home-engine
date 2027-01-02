import "server-only";
import { readBgmNow } from "../bgm";
import { entryData, readEntry } from "../engine/blocks";
import { ENTRY_KINDS } from "../keys";
import { ENTRY_LIMITS as L, WORLD_SIZE } from "../limits";
import { readChoice, readGive, readGmNote, readJudge, readRichCard, shownPart } from "../runCards";
import { readFlow } from "../flowCards";
import { FLOW } from "../limits";
import { lineText } from "../text-clean";
import type { Raw } from "./common";

/**
 * 홈 백업의 세계 몫 가운데 블록 엔진의 것(W4-① · D6b 15-5) — 진입 · 플래그 정의 · 켜진 플래그 · 횟수 기록 · GM 덧칸 ·
 * 블록이 바꾼 브금(W4-② — 세계 전체 · 방마다: D6b 15-5 "세계 놀이 상태 · 방 기록").
 * 도는 흐름(w_runs)은 그 순간의 상태라 안 넣어요 — 기다리던 선택지 · 판정 카드는 "끝난 진행"으로 들어와요(cleanRunCard).
 * 진입의 블록 묶음은 **읽을 때마다** lib/world/engine/blocks.ts의 readEntry가 다시 검사해서, 여기서는 모양과 크기만 봐요.
 */
export const PLAY_TABLES = ["w_entries", "w_flag_defs", "w_flag_values", "w_counters", "w_message_gm", "w_world_state", "w_room_marks", "w_endings"] as const;
export type PlayTable = (typeof PLAY_TABLES)[number];
export type PlayRows = Record<PlayTable, Raw[]>;

const uniq = (list: readonly Raw[], key: (r: Raw) => string): Raw[] => {
  const seen = new Set<string>();
  return list.filter((r) => !seen.has(key(r)) && !!seen.add(key(r)));
};
const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120;
const orNullId = (x: unknown) => x === null || x === undefined || okId(x);
const isObj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
const size = (x: unknown) => JSON.stringify(x ?? null).length;

export const PLAY_ROW_OK: Record<PlayTable, (r: Raw) => boolean> = {
  w_entries: (r) =>
    okId(r.id) && okId(r.world_id) && orNullId(r.place_id) && !!lineText(r.name, L.name) && (ENTRY_KINDS as readonly unknown[]).includes(r.kind) && isObj(r.data) && size(r.data) <= L.snap,
  w_flag_defs: (r) => okId(r.id) && okId(r.world_id) && !!lineText(r.name, WORLD_SIZE.flagName) && ["world", "room", "char"].includes(r.scope as string),
  w_flag_values: (r) => okId(r.world_id) && okId(r.flag_id) && orNullId(r.room_id) && orNullId(r.character_id) && !(r.room_id && r.character_id),
  w_counters: (r) => okId(r.world_id) && typeof r.k === "string" && r.k.length <= 300 && /^[a-z]:[A-Za-z0-9_:-]+$/.test(r.k) && Number.isInteger(r.n) && Number(r.n) >= 0 && Number(r.n) <= 1_000_000 && orNullId(r.room_id) && orNullId(r.character_id),
  w_message_gm: (r) => okId(r.message_id) && okId(r.world_id) && readGmNote(r.data) !== null,
  // 일차(W4-③): 없으면 처음 값(1) · 있으면 정수 1 ~ 끝
  w_world_state: (r) => okId(r.world_id) && (r.hunt_off === undefined || typeof r.hunt_off === "boolean") && (r.bgm === null || r.bgm === undefined || readBgmNow(r.bgm) !== null) && (r.day === undefined || (Number.isInteger(r.day) && Number(r.day) >= 1 && Number(r.day) <= FLOW.time.dayMax)) && (r.day_n === undefined || (Number.isInteger(r.day_n) && Number(r.day_n) >= 0 && Number(r.day_n) <= 1_000_000)),
  w_room_marks: (r) => okId(r.room_id) && okId(r.world_id) && (r.bgm === null || r.bgm === undefined || readBgmNow(r.bgm) !== null),
  // 본 엔딩(W4-③ — 엔딩 블록이 기록 · D6b 15-5 "도감")
  w_endings: (r) => okId(r.world_id) && okId(r.character_id) && okId(r.ending_id) && orNullId(r.room_id) && (r.day === undefined || (Number.isInteger(r.day) && Number(r.day) >= 0 && Number(r.day) <= 99_999)) && (r.place === undefined || lineText(r.place, 60) !== null),
};
/** 브금 값은 화면과 같은 함수로 다시 읽은 모양으로(모르는 칸은 떨어져 나가요) */
const cleanBgm = (r: Raw): Raw => ({ ...r, bgm: readBgmNow(r.bgm) });

/**
 * 들여놓을 것: 들이는 세계의 것만 · 플래그 값은 그 세계의 정의 · 방 · 주인이 이어진 캐릭터를 가리킬 때만 ·
 * 횟수 기록도 방 · 캐릭터가 있을 때만 · GM 덧칸은 들여놓는 글에만(같은 세계).
 */
export function planPlay(rows: PlayRows, worlds: ReadonlySet<string>, rooms: readonly Raw[], chars: readonly Raw[], msgs: readonly Raw[], items: readonly Raw[]): PlayRows {
  const room = new Map(rooms.map((r) => [r.id as string, r.world_id as string]));
  const char = new Map(chars.filter((c) => c.state === "ok" && c.owner_id).map((c) => [c.id as string, c.world_id as string]));
  const msgWorld = new Map(msgs.map((m) => [m.id as string, room.get(m.room_id as string)]));
  const names = new Set<string>();
  const defs = rows.w_flag_defs.filter((d) => {
    const k = `${d.world_id}\u0000${d.name}`;
    if (!worlds.has(d.world_id as string) || names.has(k)) return false;
    return !!names.add(k);
  });
  const def = new Map(defs.map((d) => [d.id as string, d]));
  const owned = (r: Raw) => (!r.room_id || room.get(r.room_id as string) === r.world_id) && (!r.character_id || char.get(r.character_id as string) === r.world_id);
  const seenFlag = new Set<string>();
  // 본 엔딩은 같은 세계의 엔딩 목록 · 주인이 이어진 캐릭터만 · 캐릭터 × 엔딩마다 하나
  const ending = new Map(items.filter((i) => i.kind === "ending").map((i) => [i.id as string, i.world_id as string]));
  const seenEnd = new Set<string>();
  return {
    w_entries: rows.w_entries.filter((e) => worlds.has(e.world_id as string)),
    w_flag_defs: defs,
    w_flag_values: rows.w_flag_values.filter((v) => {
      const d = def.get(v.flag_id as string);
      if (!d || d.world_id !== v.world_id || !owned(v)) return false;
      // 범위와 맞는 줄만(세계 = 둘 다 비움 · 방 = 방만 · 캐릭터 = 캐릭터만) · 같은 줄은 하나
      const ok = d.scope === "world" ? !v.room_id && !v.character_id : d.scope === "room" ? !!v.room_id : !!v.character_id;
      const k = `${v.flag_id}\u0000${v.room_id ?? ""}\u0000${v.character_id ?? ""}`;
      return ok && !seenFlag.has(k) && !!seenFlag.add(k);
    }),
    w_counters: rows.w_counters.filter((c) => worlds.has(c.world_id as string) && owned(c)),
    // 브금(W4-②): 세계마다 한 줄 · 그 세계의 방마다 한 줄
    w_world_state: uniq(rows.w_world_state.filter((x) => worlds.has(x.world_id as string)), (x) => x.world_id as string).map(cleanBgm),
    w_room_marks: uniq(rows.w_room_marks.filter((x) => room.get(x.room_id as string) === x.world_id && worlds.has(x.world_id as string)), (x) => x.room_id as string).map(cleanBgm),
    w_message_gm: rows.w_message_gm.filter((g) => worlds.has(g.world_id as string) && msgWorld.get(g.message_id as string) === g.world_id),
    w_endings: rows.w_endings
      .filter((e) => {
        const k = `${e.character_id}\u0000${e.ending_id}`;
        return worlds.has(e.world_id as string) && char.get(e.character_id as string) === e.world_id && ending.get(e.ending_id as string) === e.world_id && !seenEnd.has(k) && !!seenEnd.add(k);
      })
      .map((e) => ({ ...e, room_id: room.get(e.room_id as string) === e.world_id ? e.room_id : null })),
  };
}

/** 선택지 · 판정 카드: 기다리던 것은 "끝난 진행"으로(도는 흐름은 백업에 없어서) · 이야기 블록의 글 조각은 다시 읽은 것으로 · 모르는 모양은 비움 */
export function cleanRunCard(kind: unknown, card: unknown): unknown {
  if (kind === "choice") {
    const c = readChoice(card);
    return c ? { ...c, st: c.st === "wait" ? "void" : c.st } : null;
  }
  if (kind === "judge") {
    const c = readJudge(card);
    return c ? { ...c, st: c.st === "wait" ? "void" : c.st } : null;
  }
  if (kind === "item") {
    const c = readGive(card);
    return c ? { ...c, st: c.st === "wait" ? "void" : c.st } : null;
  }
  // 흐름 블록(W4-③): 기다리던 투표 · 퍼즐은 무효 · 돌던 제한시간도 무효(제한시간 표는 백업에 없어요)
  if (kind === "vote" || kind === "puzzle" || kind === "timer") {
    const c = readFlow(kind, card);
    if (!c) return null;
    if (c.t === "vote") return { ...c, st: c.st === "wait" || c.st === "gm" ? "void" : c.st, picks: c.open ? c.picks : [] };
    if (c.t === "puzzle") return { ...c, st: c.st === "wait" ? "void" : c.st };
    if (c.t === "timer") return { ...c, st: c.st === "run" ? "void" : c.st };
  }
  // 떼어 보낼 사람 정하기(W5-①): 기다리던 것은 무효
  if (kind === "send") {
    const c = readFlow(kind, card);
    return c && c.t === "send" ? { ...c, st: c.st === "wait" ? "void" : c.st } : null;
  }
  // 전투 · 도주 판정 · 변이 전투 신청(W8-① · W8-②): 진행 중이던 카드는 "중단"으로(도는 흐름은 백업에 없어요 — 안 그러면 누를 수 없는 전투가 진행 중으로 남아요)
  if (kind === "battle" || kind === "hunt" || kind === "mutask" || kind === "sparask") {
    const c = readFlow(kind, card);
    if (c?.t === "battle") return { ...c, st: c.st === "wait" || c.st === "pause" ? "void" : c.st, ends: null, left: null };
    if (c?.t === "sparask") return { ...c, st: c.st === "wait" || c.st === "on" ? "void" : c.st, ends: null }; // 대련 신청(W8-③-나)
    if (c?.t === "mutask") return { ...c, st: c.st === "wait" ? "void" : c.st, ends: null };
    return c?.t === "hunt" ? { ...c, st: c.st === "wait" ? "void" : c.st, ends: null } : null;
  }
  // GM의 승인을 기다리던 부탁(W7-②): 부탁 표는 백업에 없어서 무효
  if (kind === "ask") {
    const c = readFlow(kind, card);
    return c && c.t === "ask" ? { ...c, st: c.st === "wait" ? "void" : c.st } : null;
  }
  if (kind === "info" || kind === "handout" || kind === "ending" || kind === "day" || kind === "pause" || kind === "mpc" || kind === "quest" || kind === "board" || kind === "base" || kind === "letter" || kind === "radio" || kind === "gacha" || kind === "skill") return readFlow(kind, card); // MPC 창 카드(W6-①) · 퀘스트 · 게시판 카드(W6-②) · 시설 카드(W7-②)는 겉만 — 다시 읽은 모양으로
  if (kind === "acct") {
    const c = readRichCard(card);
    return c ? { v: 1, rich: c.rich, ...(c.notice ? { notice: true } : {}), ...(c.pic ? { pic: c.pic, ...(c.fit ? { fit: c.fit } : {}) } : {}), ...shownPart(c) } : null;
  }
  return undefined;
}

/** 안 믿는 묶음의 진입: 화면 · 엔진과 같은 함수로 다시 읽은 모양(모르는 칸 · 틀린 블록은 떨어져 나가요) · GM 덧칸도 다시 읽은 것 */
export const cleanEntryRow = (r: Raw): Raw => {
  const e = readEntry({ id: r.id as string, place_id: (r.place_id as string | null) ?? null, name: String(r.name ?? ""), kind: String(r.kind ?? ""), ord: Number(r.ord) || 0, rev: Number(r.rev) || 1, data: r.data });
  return { ...r, name: e.name, kind: e.kind, data: entryData(e) };
};
export const cleanGmRow = (r: Raw): Raw => ({ ...r, data: readGmNote(r.data) });
