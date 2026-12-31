/**
 * 장소 · 연결 · 이동의 규칙(W5-① · 기획서 7장 · 시안 11-5 `KD.pl` · D6b 5-1 · 22장 C · D11 9장 · D11-W5-1).
 *
 * - 장소 하나 = 표의 칸(이름 · 종류 · 차례) + 칸 묶음(`data`). 읽기(readPlace)는 저장 · 연습실 · 백업 · (W9-③ 편집 · W10-③ 세계관 파일)이 다 지나는 문이에요.
 * - **보이나(placeLook) · 갈 수 있나(moveCheck) · 비용(payCost)은 이 파일의 함수 하나씩**이에요. 지도 이동 · 방 들어가기 · 새 방 열기 · 방 목록 · [이동] 블록이 같이 써요.
 * - DB · 시계 · 사람을 몰라요. 조건은 조건 엔진(cond.ts) 하나로 봐요.
 */
import { backPic, shotOf, type BackPic, type Shot } from "../fit";
import { PLACE } from "../limits";
import { lineText } from "../text-clean";
import { check, CHAR_CONDS, readConds, type Cond, type CondCtx } from "./cond";
import { isEffect } from "./effects";
import type { Effect, Kit, Sheet } from "./types";
import { gaugeV, moveGauge } from "./lively";
import { actLeft, isAct, spendAct, type ActKind } from "./acts";
import { ACT_NAME } from "../textTime";

/** ★ 배포 뒤 못 바꾸는 열쇠(D6b 22장 C · D11-W5-1 3장) */
export const PLACE_KINDS = ["normal", "camp", "danger"] as const;
export const PIN_MODES = ["always", "cond", "none"] as const;
export const PIN_SHAPES = ["circle", "cross", "square", "heart", "diamond"] as const;
export const PLACE_WHEN = ["first", "every"] as const;
export const PLACE_UNLOCK = ["open", "flag"] as const;
export const PLACE_WHO = ["any", "all"] as const;
export const LINK_DIRS = ["both", "one"] as const;
/** 이동 비용 — 행동 횟수(W5-③) · 생존 게이지(W7) · 화폐 · 아이템 */
export const COST_KINDS = ["act", "gauge", "coin", "item"] as const;
/** 아직 이 세계에서 쓰지 않는 비용(그 묶음 전까지 칸 읽기 · 검사만 — D11-W5-1 6장 8번 · 행동 횟수는 W5-③-가부터 씀) */
export const COST_LATER: readonly (typeof COST_KINDS)[number][] = [];
/**
 * 행동 횟수 비용을 셈하는 데 드는 것(W5-③-가) — kit = 캐릭터 규칙 · on = 그 종류의 시스템이 켜졌나.
 * 없으면(옛 부르는 곳) 행동 횟수 비용은 건너뛴 것으로 셈해요 — 꺼진 시스템 · 무제한(0)인 종류도 건너뛰어요
 */
export type ActCtx = { kit: Pick<Kit, "rules" | "now" | "actAt" | "stay" | "where" | "item" | "live" | "skillFx">; on: (k: ActKind) => boolean };

export type PlaceKind = (typeof PLACE_KINDS)[number];
export type PinMode = (typeof PIN_MODES)[number];
export type CostRow = { k: (typeof COST_KINDS)[number]; x: string; n: number };
/** 배경 그림을 PC · 폰에서 어디로 맞추나(손대지 않은 쪽은 칸이 없어요 — W9-③) */
export type BackAt = Omit<BackPic, "file">;
export type PlaceDef = {
  id: string; name: string; kind: PlaceKind; ord: number; rev: number;
  /** 덜 채움(★ `draft` — W9-③) — 편집 화면에만 있고 노는 화면에는 없는 장소와 같아요(server/places.ts의 placeSet이 빼요) */
  draft: boolean;
  /** 들어갈 때 지문 · 그림(재료 그림 번호) · 나오는 때(첫 방문만 · 매번) */
  text: string; pic: string | null; /** 지문 그림의 맞춤(★ `pic_fit`) */ picFit?: Shot; when: (typeof PLACE_WHEN)[number];
  /** 배경 그림(재료 그림 번호) · 시간대마다(시간대 번호 → 그림) · 그 그림들의 맞춤(★ `bg_at` · `bg_tz_at`) */
  bg: string | null; bgAt: BackAt; bgTz: Record<string, string>; bgTzAt: Record<string, BackAt>;
  /** 해금: 처음부터 열림 / 플래그가 켜지면 */
  unlock: (typeof PLACE_UNLOCK)[number]; unlockFlag: string;
  /** 들어가는 조건 · 누구를 보나 · 막혔을 때 문구 */
  conds: Cond[]; who: (typeof PLACE_WHO)[number]; lock: string;
  cost: { on: boolean; rows: CostRow[] };
  /** 장소 효과(칸만 — 도는 것은 W5-③ · 확정 2026-12-19 · D11-W5-1 2장 ③) */
  eff: { on: boolean; list: Effect[] };
  /** 지도 핀 — c · s = 이 장소만 따로(없으면 종류 기본) · 자리 · 크기는 %(그리는 것은 W5-③) */
  pin: { m: PinMode; conds: Cond[]; x: number; y: number; c: string | null; s: (typeof PIN_SHAPES)[number] | null; z: number };
  /**
   * 지역(W5-② · D6c · D11 9-1) — isArea = 지역 줄(표의 칸 ★ `is_area`) · area = 안쪽 장소가 속한 지역(표의 칸 ★ `area_id` · 바깥이면 null).
   * 지역 줄만: areaStart(★ `area_start` 처음 장소) · areaMap(★ `area_map` 지역 지도 그림 — 그리는 것은 W5-③) · nearOnly(★ `near_only` 연결된 곳만 지도에).
   * 안쪽 장소만: canExit(★ `can_exit` 바깥으로 나갈 수 있음). 지역 줄이 아닌 곳만: kick · kickTo(★ `kick` · `kick_to` 내보내기 — D11 9-3)
   */
  isArea: boolean; area: string | null; areaStart: string; areaMap: string | null; nearOnly: boolean; canExit: boolean; kick: boolean; kickTo: string;
};
export type PlaceLink = { a: string; b: string; dir: (typeof LINK_DIRS)[number] };
/** 세계 설정 › 지도(★ `rules.map`) — linkOnly = 지도를 켠 세계에서도 연결된 곳만 · start = 처음 장소 */
export type MapRules = { linkOnly: boolean; start: string; nearOnly: boolean };
export const MAP_RULES_0: MapRules = { linkOnly: false, start: "", nearOnly: false };
/** 핀 모양 · 색(W5-③-나 · 시안 World-Place "지도 · 공통" · 09-3 2차) */
export type PinShape = (typeof PIN_SHAPES)[number];
export type PinLook = { c: string; s: PinShape };
/** 종류마다의 기본 핀(시안 PINK0 — 일반 청록 원 · 베이스캠프 초록 네모 · 위험 지역 빨강 마름모). 색만으로 구분하면 헷갈려서 모양도 달라요 */
export const PIN_KIND_0: Readonly<Record<PlaceKind, PinLook>> = { normal: { c: "#3fb8c8", s: "circle" }, camp: { c: "#3c8d5a", s: "square" }, danger: { c: "#c0563f", s: "diamond" } };
/**
 * 세계 설정 › 지도의 "보이는 것"(W5-③-나 · ★ `rules.map.pic` · `rules.map.pins` — D11-W5-3 8장).
 * pic = 지도 그림(파일 번호 · 파일 상태 w_design · 세계에 한 장 — 없으면 자동 지도) · pins = 종류마다 기본 핀
 */
export type MapLook = { pic: string | null; pins: Record<PlaceKind, PinLook> };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const int = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : d);
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? "") : "");
/** 여러 줄 글(지문) — 줄바꿈은 남기고 조작 글자는 빼요 */
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const body = (x: unknown, max: number): string => (typeof x === "string" ? x.replace(/\r\n?/g, "\n").replace(CTRL, "").slice(0, max).trim() : "");

/** 세계 설정 › 지도 읽기 */
export function readMapRules(raw: unknown): MapRules {
  const m = obj(obj(raw).map);
  return { linkOnly: m.link_only === true, start: id(m.start), nearOnly: m.near_only === true };
}

/** 세계 설정 › 지도의 그림 · 종류 기본 핀 읽기 — 틀린 값은 처음 값 */
export function readMapLook(raw: unknown): MapLook {
  const m = obj(obj(raw).map);
  const pins = obj(m.pins);
  const kind = (k: PlaceKind): PinLook => {
    const x = obj(pins[k]);
    return { c: typeof x.c === "string" && COLOR.test(x.c) ? x.c.toLowerCase() : PIN_KIND_0[k].c, s: one(x.s, PIN_SHAPES, PIN_KIND_0[k].s) };
  };
  const pic = obj(m.pic).file;
  return { pic: typeof pic === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(pic) ? pic : null, pins: { normal: kind("normal"), camp: kind("camp"), danger: kind("danger") } };
}
/** 세계 설정 화면의 지도 칸(연결된 곳만 · 처음 장소 · 연결된 곳만 지도에 + 그림 · 종류 기본 핀) */
export function mapFieldsOf(raw: unknown): { linkOnly: boolean; start: string; nearOnly: boolean; pic: { file: string } | null; pins: MapLook["pins"] } {
  const l = readMapLook(raw);
  return { ...readMapRules(raw), pic: l.pic ? { file: l.pic } : null, pins: l.pins };
}
/** 장소 하나의 핀 겉 — 이 장소만 따로 정한 색 · 모양이 있으면 그것, 없으면 종류 기본 */
export const pinLookOf = (p: PlaceDef, pins: MapLook["pins"]): PinLook => ({ c: p.pin.c ?? pins[p.kind].c, s: p.pin.s ?? pins[p.kind].s });

const atOf = (raw: unknown): BackAt => {
  const { file: _f, ...at } = backPic("", raw);
  void _f;
  return at;
};
/** 배경 칸 넷만 읽기 */
export function readBack(raw: unknown): Pick<PlaceDef, "bg" | "bgAt" | "bgTz" | "bgTzAt"> {
  const d = obj(raw);
  const bgTz: Record<string, string> = {};
  const bgTzAt: Record<string, BackAt> = {};
  for (const [k, v] of Object.entries(obj(d.bg_tz)).slice(0, 6)) {
    if (!ID.test(k) || !id(v)) continue;
    bgTz[k] = id(v);
    const x = atOf(obj(d.bg_tz_at)[k]);
    if (Object.keys(x).length) bgTzAt[k] = x;
  }
  return { bg: id(d.bg) || null, bgAt: id(d.bg) ? atOf(d.bg_at) : {}, bgTz, bgTzAt };
}
/** 그 장소에 깔리는 배경(W9-③) — 지금 시간대의 그림 → 장소의 기본 그림 → 없음(세계의 배경). tz = 방의 지금 시간대 번호(끈 세계는 null) */
export function placeBack(p: Pick<PlaceDef, "bg" | "bgAt" | "bgTz" | "bgTzAt">, tz: number | null): BackPic | null {
  const k = tz === null ? "" : String(tz);
  const own = k ? p.bgTz[k] : undefined;
  return own ? { file: own, ...p.bgTzAt[k] } : p.bg ? { file: p.bg, ...p.bgAt } : null;
}

/** w_places의 한 줄을 읽어요 — 모르는 칸은 떨어져 나가고 틀린 값은 처음 값이 돼요 */
export function readPlace(row: { id: string; name: string; kind: string; ord: number; rev: number; data: unknown; is_area?: unknown; area_id?: unknown }): PlaceDef {
  const d = obj(row.data);
  const isArea = row.is_area === true;
  const area = isArea ? null : id(row.area_id) || null;
  const cost = obj(d.cost);
  const eff = obj(d.eff);
  const pin = obj(d.pin);
  const fit = shotOf(d.pic_fit);
  const rows = (Array.isArray(cost.rows) ? cost.rows : []).slice(0, PLACE.cost.rows).flatMap((x): CostRow[] => {
    const r = obj(x);
    const k = one(r.k, COST_KINDS, "coin");
    const n = int(r.n, PLACE.cost.min, PLACE.cost.max, 0);
    const xx = k === "coin" ? "" : id(r.x);
    return n && (k === "coin" || xx) ? [{ k, x: xx, n }] : [];
  });
  const conds = readConds(d.conds, PLACE.conds);
  const kick = !isArea && d.kick === true;
  return {
    id: row.id, name: text(row.name, PLACE.name) || "?", kind: one(row.kind, PLACE_KINDS, "normal"), ord: row.ord, rev: row.rev, draft: d.draft === true,
    // 지역 줄에는 들어갈 때 지문 · 배경 · 이동 비용 · 장소 효과가 없어요(D6c 2장 3 · 8장)
    text: isArea ? "" : body(d.text, PLACE.text), pic: isArea ? null : id(d.pic) || null, ...(!isArea && fit && id(d.pic) ? { picFit: fit } : {}), when: one(d.when, PLACE_WHEN, "first"),
    ...readBack(isArea ? null : d),
    unlock: d.unlock === "flag" && id(d.unlock_flag) ? "flag" : "open", unlockFlag: d.unlock === "flag" ? id(d.unlock_flag) : "",
    conds, who: one(d.who, PLACE_WHO, "any"), lock: conds.length ? text(d.lock, PLACE.lock) : "",
    cost: { on: !isArea && cost.on === true && rows.length > 0, rows: isArea ? [] : rows },
    eff: { on: !isArea && eff.on === true, list: (Array.isArray(eff.list) ? eff.list : []).slice(0, 8).filter((e) => isEffect(obj(e).k) && JSON.stringify(e).length <= 2000).map((e) => JSON.parse(JSON.stringify(e)) as Effect) },
    pin: {
      m: one(pin.m, PIN_MODES, "always"), conds: pin.m === "cond" ? readConds(pin.conds, PLACE.conds) : [],
      x: int(pin.x, PLACE.pin.x.min, PLACE.pin.x.max, 50), y: int(pin.y, PLACE.pin.y.min, PLACE.pin.y.max, 50),
      c: typeof pin.c === "string" && COLOR.test(pin.c) ? pin.c : null, s: pin.s === undefined || pin.s === null ? null : one(pin.s, PIN_SHAPES, "circle"), z: int(pin.z, PLACE.pin.z.min, PLACE.pin.z.max, 100),
    },
    isArea, area,
    areaStart: isArea ? id(d.area_start) : "", areaMap: isArea ? id(d.area_map) || null : null, nearOnly: isArea && d.near_only === true,
    canExit: area !== null && d.can_exit === true, kick, kickTo: kick ? id(d.kick_to) : "",
  };
}
/** 저장할 칸 묶음(w_places.data) — 이름 · 종류 · 차례는 표의 칸이라 빼요 */
export const placeData = (p: PlaceDef): Record<string, unknown> => ({
  text: p.text, pic: p.pic, ...(p.picFit ? { pic_fit: p.picFit } : {}), when: p.when, bg: p.bg, ...(Object.keys(p.bgAt).length ? { bg_at: p.bgAt } : {}), bg_tz: p.bgTz, ...(Object.keys(p.bgTzAt).length ? { bg_tz_at: p.bgTzAt } : {}), ...(p.draft ? { draft: true } : {}), unlock: p.unlock, unlock_flag: p.unlockFlag,
  conds: p.conds, who: p.who, lock: p.lock, cost: p.cost, eff: p.eff, pin: p.pin,
  ...(p.isArea ? { area_start: p.areaStart, area_map: p.areaMap, near_only: p.nearOnly } : { can_exit: p.canExit, kick: p.kick, kick_to: p.kickTo }),
});
export function readLink(row: { a: string; b: string; dir: string }): PlaceLink | null {
  return ID.test(row.a) && ID.test(row.b) && row.a !== row.b ? { a: row.a, b: row.b, dir: row.dir === "one" ? "one" : "both" } : null;
}

/** 늘 보이고 처음부터 열린 장소 — 이 장소의 방은 누구에게나 보여요(DB의 app.w_place_open과 같은 셈 · D11-W5-1 6장 2번) */
export const placeOpen = (p: PlaceDef, by?: ReadonlyMap<string, PlaceDef>): boolean => {
  if (p.pin.m !== "always" || p.unlock !== "open") return false;
  if (!p.area) return true;
  const a = by?.get(p.area);
  return !!a && a.pin.m === "always" && a.unlock === "open";
};

/* ── 지역(W5-② · D6c) ── */

/** 그 장소가 놓인 겹 — 바깥(null) · 지역 안(지역 번호). 지역 줄은 바깥 지도에 찍혀요 */
export const layerOf = (p: PlaceDef): string | null => (p.isArea ? null : p.area);
/**
 * 그 지역의 처음 장소. 안 골랐거나 고른 곳이 그 지역 밖으로 옮겨졌으면 **안쪽 첫 장소**(핀 없는 곳은 빼고 · 확인 2026-12-31 — 지역만 먼저 저장하면 비어 있어요).
 * 고른 곳이 덜 채움이라 노는 화면에 없으면 undefined — GM이 정한 들머리를 두고 딴 곳으로 보내지 않아요
 */
export const startOf = (a: PlaceDef, by: ReadonlyMap<string, PlaceDef>): PlaceDef | undefined => {
  if (!a.isArea) return undefined;
  const s = a.areaStart ? by.get(a.areaStart) : undefined;
  if (s?.area === a.id) return s;
  if (a.areaStart && !s) return undefined;
  for (const p of by.values()) if (p.area === a.id && p.pin.m !== "none") return p;
  return undefined;
};
/** 노는 화면에 있는 장소만 — 덜 채운 장소와 **덜 채운 지역의 안쪽 장소**를 빼요(지역만 빼면 안쪽 장소가 바깥 지도로 나와요 — W9-③) */
export function inPlay(list: readonly PlaceDef[]): PlaceDef[] {
  const off = new Set(list.filter((p) => p.draft).map((p) => p.id));
  return off.size ? list.filter((p) => !off.has(p.id) && !(p.area && off.has(p.area))) : [...list];
}
/**
 * 읽을 때 지역 칸을 맞춰요 — 없는 지역 · 지역이 아닌 줄을 가리키는 안쪽 장소는 바깥으로 · 지역 안의 지역은 못 만들어요(두 겹).
 * 다른 겹끼리의 연결(바깥 장소 ↔ 안쪽 장소 · 다른 지역의 안쪽끼리)은 버려요(P24 · D6c 3장)
 */
export function tidyAreas(list: readonly PlaceDef[], links: readonly PlaceLink[]): { list: PlaceDef[]; links: PlaceLink[] } {
  const areas = new Set(list.filter((p) => p.isArea).map((p) => p.id));
  const fixed = list.map((p) => (p.area && !areas.has(p.area) ? { ...p, area: null, canExit: false } : p));
  const by = new Map(fixed.map((p) => [p.id, p]));
  const ok = links.filter((l) => {
    const a = by.get(l.a);
    const b = by.get(l.b);
    return !!a && !!b && layerOf(a) === layerOf(b);
  });
  return { list: fixed, links: ok };
}

/* ── 보이나 ── */

/**
 * 장소를 보는 세상 — chars = 보는 캐릭터들(방의 캐릭터 · 내 캐릭터 · 옮겨지는 사람 — 하나라도 맞으면) · roomN = 그 방의 인원.
 * cond = 그 캐릭터로 조건을 볼 때의 세상(조건 엔진의 CondCtx — 부르는 쪽이 플래그의 범위 · 일차 · 본 엔딩을 채워요)
 */
export type LookCtx = { chars: readonly Sheet[]; cond: (char: Sheet | null) => CondCtx };
/** yes = 보이고 들어갈 수 있는지 볼 수 있음 · q = 있는 줄은 앎(해금 전 "?") · no = 아예 안 보임(핀 없음 · 핀 조건이 안 맞음) */
export type Look = "yes" | "q" | "no";

const anyChar = (x: LookCtx, f: (c: CondCtx) => boolean): boolean => (x.chars.length ? x.chars.some((s) => f(x.cond(s))) : f(x.cond(null)));

/**
 * 그 장소가 보이나(D6b 5-1 · D11 9-2 · 시안 11-5 \"핀 등장 조건\"). spectator = 구경꾼 · 캐릭터가 없는 사람 — 좁은 쪽:
 * 핀이 \"늘 보임\"이고 처음부터 열렸거나 세계 범위 플래그로 해금된 곳만(D11 9-2 · D11-W5-1 6장 3번)
 */
export function placeLook(p: PlaceDef, x: LookCtx, spectator = false, flagScope?: (flag: string) => "world" | "room" | "char" | undefined): Look {
  if (p.pin.m === "none") return "no";
  if (spectator) {
    if (p.pin.m !== "always") return "no";
    if (p.unlock === "open") return "yes";
    return flagScope?.(p.unlockFlag) === "world" && x.cond(null).flagOn(p.unlockFlag, null) ? "yes" : "q";
  }
  if (p.pin.m === "cond" && !anyChar(x, (c) => check(p.pin.conds, c))) return "no";
  if (p.unlock === "open") return "yes";
  return anyChar(x, (c) => c.flagOn(p.unlockFlag, c.char?.id ?? null)) ? "yes" : "q";
}

/**
 * 지역을 따라 보이나(W5-② · D6c 2장 8 · 6장 · P21): 안쪽 장소는 **지역이 보여야** 보여요 — 지역이 해금 전("?")이거나 안 보이면 안쪽 장소는 아예 안 보임.
 * 지역 줄 · 바깥 장소는 placeLook 그대로
 */
export function lookIn(p: PlaceDef, by: ReadonlyMap<string, PlaceDef>, x: LookCtx, spectator = false, flagScope?: (flag: string) => "world" | "room" | "char" | undefined): Look {
  if (p.area) {
    const a = by.get(p.area);
    if (!a || placeLook(a, x, spectator, flagScope) !== "yes") return "no";
  }
  return placeLook(p, x, spectator, flagScope);
}

/* ── 갈 수 있나 ── */

/** 두 장소가 이어졌나 — from → to(오가기는 한 줄이 두 방향 · 여기서 가기만은 a → b만) */
export const linked = (links: readonly PlaceLink[], from: string, to: string): boolean =>
  links.some((l) => (l.a === from && l.b === to) || (l.dir === "both" && l.a === to && l.b === from));

/** 들어가는 조건 — 누구를 보나: 한 명이라도 / 전원(옮겨지는 사람 · 들어오는 캐릭터 혼자). 캐릭터가 없으면 캐릭터 없이 한 번 */
export function condsOk(p: PlaceDef, x: LookCtx): boolean {
  if (!p.conds.length) return true;
  if (!x.chars.length) return check(p.conds, x.cond(null));
  const ok = (s: Sheet) => check(p.conds, x.cond(s));
  return p.who === "all" ? x.chars.every(ok) : x.chars.some(ok);
}
/** 캐릭터를 보는 조건이 있나(\"누구를 보나\"가 뜻이 있을 때 — 시안 11-5) */
export const hasCharConds = (p: PlaceDef): boolean => p.conds.some((c) => CHAR_CONDS.includes(c.what) || c.what === "flag");

/** 비용이 모자란 사람 — 이름 · 무엇이 · 가진 것 / 내야 할 것 */
export type Lack = { id: string; name: string; k: CostRow["k"]; x: string; have: number; need: number };
/** 이동이 막힌 까닭(★ 화면은 이 낱말로 글을 골라요) */
export type MoveWhy =
  | "place_gone" /** 없는 장소 · 볼 수 없는 장소(같은 답 — 있는 줄도 모르게) */
  | "place_q" /** 해금 전 */
  | "same_place"
  | "no_link" /** 연결된 곳만 가는 세계에서 이어지지 않은 곳 */
  | "place_locked" /** 들어가는 조건 — msg = 막혔을 때 문구 */
  | "cost" /** 비용이 모자람 — lack */
  | "area_exit" /** 지역 안에서 "나갈 수 있음"이 아닌 곳에서 바깥으로(P23) — msg = 나갈 수 있는 곳 이름 */
  | "area_inside" /** 지역 밖에서 처음 장소가 아닌 안쪽 장소로(Y3 — 방 들어가기) */
  | "area_empty"; /** 보이는 지역인데 들어갈 안쪽 장소가 없음(안쪽이 빔 · 처음 장소가 덜 채움이거나 안 보임) */
/** to = 실제로 갈 장소(지역을 고르면 그 지역의 처음 장소 — D6c 5장) */
export type MoveCheck = { ok: true; skipped: CostRow[]; to: PlaceDef } | { ok: false; why: MoveWhy; msg?: string; lack?: Lack[] };

/**
 * 그 장소로 갈 수 있나(지도 이동 · 방 들어가기 · 새 방 열기가 같이 써요 — D11 9-2 · 9-4 · 시안 10-13 `moveWhy`).
 * from = 지금 장소(없으면 장소 없는 방 — 연결을 따지지 않아요 · D11-W5-1 6장 4번) · linkOnly = 지도를 끈 세계이거나 "연결된 곳만 갈 수 있음"
 * movers = 옮겨지는 · 들어오는 살아 있는 캐릭터(조건 "누구를 보나"와 비용은 이 사람들로) · by = 그 세계의 장소(지역을 셈하려고 — 없으면 지역 없이)
 *
 * 지역(W5-② · D6c 5장): 지역을 고르면 = 처음 장소로 · 들어갈 때 = 지역의 해금 · 조건 + 처음 장소의 해금 · 조건 · 비용 /
 * 안에서 = 보통 이동(지역 조건은 다시 안 봄) / 나갈 때 = "나갈 수 있음"인 곳에서만 · "연결된 곳만"이면 지역 줄에 이어진 바깥만
 */
export function moveCheck(m: { from: string | null; to: PlaceDef | undefined; links: readonly PlaceLink[]; linkOnly: boolean; look: LookCtx; movers: readonly Sheet[]; by?: ReadonlyMap<string, PlaceDef>; act?: ActCtx }): MoveCheck {
  const by = m.by ?? new Map<string, PlaceDef>(m.to ? [[m.to.id, m.to]] : []);
  let p = m.to;
  if (!p) return { ok: false, why: "place_gone" };
  let area: PlaceDef | undefined;
  if (p.isArea) {
    area = p;
    p = startOf(p, by);
  } else if (p.area) {
    area = by.get(p.area);
    if (!area) return { ok: false, why: "place_gone" };
  }
  if (area) {
    // 지역 줄을 골랐으면 그 지역의 "?" 그대로 · 안쪽 장소를 골랐으면 지역이 보여야 있는 줄도 알아요(P21 — 안 보이면 없는 것과 같은 답)
    const la = placeLook(area, m.look);
    if (la === "no" || (la === "q" && !m.to!.isArea)) return { ok: false, why: "place_gone" };
    if (la === "q") return { ok: false, why: "place_q" };
  }
  if (!p) return { ok: false, why: "area_empty" };
  const fromP = m.from ? by.get(m.from) : undefined;
  const fromArea = fromP?.area ?? null;
  const entering = area !== undefined && area.id !== fromArea;
  const leaving = fromArea !== null && p.area !== fromArea;
  if (m.from === p.id) return { ok: false, why: "same_place" };
  const look = placeLook(p, m.look);
  if (look === "no") return { ok: false, why: m.to!.isArea ? "area_empty" : "place_gone" };
  if (look === "q") return { ok: false, why: "place_q" };
  if (entering && area && p.id !== startOf(area, by)?.id) return { ok: false, why: "area_inside" };
  if (leaving && fromP && !fromP.canExit) {
    const exits = [...by.values()].filter((x) => x.area === fromArea && x.canExit).map((x) => x.name);
    return { ok: false, why: "area_exit", msg: exits.join(" · ") };
  }
  if (m.linkOnly && m.from !== null) {
    // 겹이 다르면 지역 줄을 끝점으로 셈해요(바깥 ↔ 지역 · 지역 ↔ 지역)
    const a = leaving ? fromArea! : m.from;
    const b = entering ? area!.id : p.id;
    if (a !== b && !linked(m.links, a, b)) return { ok: false, why: "no_link" };
  }
  if (entering && area && !condsOk(area, { ...m.look, chars: m.movers })) return { ok: false, why: "place_locked", msg: area.lock };
  if (!condsOk(p, { ...m.look, chars: m.movers })) return { ok: false, why: "place_locked", msg: p.lock };
  const lack = costLack(p, m.movers, m.act);
  if (lack.length) return { ok: false, why: "cost", lack };
  return { ok: true, skipped: p.cost.on ? p.cost.rows.filter((r) => COST_LATER.includes(r.k) || (r.k === "act" && !m.act) || (r.k === "gauge" && !gaugeOf(r, m.act))) : [], to: p };
}
/** 그 아이템의 쓸 수 있는 개수(걸어 둔 교환이 잠근 개수는 빼요 — W3-②) */
const freeItem = (s: Sheet, item: string): number => s.bag.filter((b) => b.item === item).reduce((a, b) => a + Math.max(0, b.n - (s.held[b.id] ?? 0)), 0);
/** 행동 횟수 비용 줄의 남은 수 — null = 안 셈(꺼짐 · 무제한 · 셈할 것이 없음) */
function actHave(r: CostRow, s: Sheet, act: ActCtx | undefined): number | null {
  if (r.k !== "act" || !act || !isAct(r.x) || !act.on(r.x)) return null;
  return actLeft(s, act.kit as Kit, r.x);
}
/** 생존 게이지 비용 줄의 게이지(W7-④) — 끈 시스템 · 없는 게이지면 undefined(그 줄은 안 받아요) */
const gaugeOf = (r: CostRow, act: ActCtx | undefined) => (r.k === "gauge" ? act?.kit.live?.gauges.find((g) => g.id === r.x) : undefined);
export const gaugeNames = (kit: Pick<Kit, "live">) => (id: string): string => kit.live?.gauges.find((g) => g.id === id)?.n ?? "";
/** 비용이 모자란 사람(화폐 · 아이템 — 교환에 걸어 둔 개수는 못 써요 · 행동 횟수 — W5-③-가) */
export function costLack(p: PlaceDef, movers: readonly Sheet[], act?: ActCtx): Lack[] {
  if (!p.cost.on) return [];
  const out: Lack[] = [];
  for (const s of movers)
    for (const r of p.cost.rows) {
      if (COST_LATER.includes(r.k)) continue;
      const g = gaugeOf(r, act);
      const have = r.k === "gauge" ? (g ? gaugeV(s, g) : null) : r.k === "act" ? actHave(r, s, act) : r.k === "coin" ? s.money : freeItem(s, r.x);
      if (have !== null && have < r.n) out.push({ id: s.id, name: s.name, k: r.k, x: r.x, have: Math.max(0, have), need: r.n });
    }
  return out;
}
/** 비용을 내요(모두 가진 것을 확인한 뒤 — D6b 12장 "한 명이라도 모자라면 아무도 안 빠져요"). 아이템은 잠기지 않은 개수에서만 */
export function payCost(p: PlaceDef, s: Sheet, act?: ActCtx): Sheet {
  if (!p.cost.on) return s;
  let t = s;
  for (const r of p.cost.rows) {
    if (r.k === "coin") t = { ...t, money: Math.max(0, t.money - r.n) };
    else if (r.k === "item") t = takeFree(t, r.x, r.n);
    else if (r.k === "gauge") t = (gaugeOf(r, act) && moveGauge(t, act!.kit as Kit, r.x, -r.n)?.s) || t;
    else if (r.k === "act" && actHave(r, t, act) !== null && isAct(r.x)) t = spendAct(t, act!.kit as Kit, r.x, r.n) ?? t;
  }
  return t;
}
function takeFree(s: Sheet, item: string, want: number): Sheet {
  // 잠긴 개수만큼은 남기고 가져가요 — 가져갈 개수를 줄마다 정한 뒤 같은 차례로 빼는 함수(takeItem)에 맡겨요
  let left = want;
  let t = s;
  for (const b of [...s.bag].filter((x) => x.item === item).sort((a, c) => a.ord - c.ord)) {
    if (left <= 0) break;
    const n = Math.min(left, Math.max(0, b.n - (s.held[b.id] ?? 0)));
    if (n <= 0) continue;
    const row = t.bag.find((x) => x.id === b.id);
    if (!row) continue;
    const bag = n >= row.n ? t.bag.filter((x) => x.id !== b.id) : t.bag.map((x) => (x.id === b.id ? { ...x, n: x.n - n } : x));
    const fx = n >= row.n ? t.fx.filter((f) => !(f.ends === "worn" && f.ref === b.id)) : t.fx;
    t = { ...t, bag, fx };
    left -= n;
  }
  return t;
}
/** 비용을 글로(확인 창 · 카드) — "코인 5 · 녹슨 열쇠 1 · 행동 횟수(탐색) 1". act = 켜진 행동 횟수 종류(없으면 행동 횟수 줄은 빼요) */
export function costText(p: PlaceDef, coin: string, itemName: (id: string) => string, act?: (k: ActKind) => boolean, gauge: (id: string) => string = () => ""): string {
  if (!p.cost.on) return "";
  return p.cost.rows
    .filter((r) => !COST_LATER.includes(r.k) && (r.k !== "act" || (isAct(r.x) && act?.(r.x) === true)) && (r.k !== "gauge" || gauge(r.x) !== ""))
    .map((r) => `${r.k === "coin" ? coin : r.k === "act" ? `행동 횟수(${ACT_NAME[r.x as ActKind]})` : r.k === "gauge" ? gauge(r.x) : itemName(r.x)} ${r.n}`)
    .join(" · ");
}

/* ── 갇힘 검사(확인 2026-12-19 · D11-W5-1 11장) ── 들어가면 나갈 길이 없는 장소 · 조건이 걸린 길만 있는 장소 */

/** 진입의 [이동] 블록 하나 — from = 그 진입의 장소(null = 어디서나 뜨는 진입) · cond = 진입 조건 · 횟수 제한이 있거나 갈래 안에 있음 */
export type ExitWay = { from: string | null; to: string; cond: boolean };
/** 갇힘 검사의 한 줄 — none = 나갈 길이 하나도 없음 · cond = 길이 다 조건에 걸림 · area = 지역에 들어가면 나올 길이 없음(W5-②) · kick = 들어가자마자 내보내짐(비용의 아이템이 조건에도 있음 — D11-W5-2 6장 7번) */
export type Stuck = { id: string; name: string; kind: "none" | "cond" | "area" | "kick" };
/** 아무 조건 없이 들어갈 수 있는 장소(늘 보임 · 처음부터 열림 · 들어가는 조건 · 비용 없음). 지역 줄이면 지역과 처음 장소 둘 다 */
function freeToEnter(p: PlaceDef, by: ReadonlyMap<string, PlaceDef>): boolean {
  const one = (x: PlaceDef) => x.pin.m === "always" && x.unlock === "open" && !x.conds.length && !x.cost.on;
  if (!p.isArea) return one(p);
  const s = startOf(p, by);
  return !!s && one(p) && one(s);
}
/**
 * 장소마다 나가는 길을 세요 — 연결(오가기 · 여기서 가기만) · 연결된 곳만이 아닌 세계의 지도 이동 · 진입의 [이동] 블록.
 * GM 비상구는 세지 않아요(GM이 꺼내 줄 수는 있어요). 지역(W5-②): 안쪽 장소의 바깥 길은 "나갈 수 있음"일 때만 · 지역 하나가 통째로 나올 길이 없으면 area
 */
export function stuckPlaces(list: readonly PlaceDef[], links: readonly PlaceLink[], linkOnly: boolean, ways: readonly ExitWay[]): Stuck[] {
  const by = new Map(list.map((p) => [p.id, p]));
  const out: Stuck[] = [];
  /** 그 겹(바깥 · 지역)에서 from이 갈 수 있는 곳 — true = 조건 없는 길 */
  const layerExits = (from: string, layer: string | null): boolean[] => {
    const exits: boolean[] = [];
    for (const l of links) {
      const to = l.a === from ? l.b : l.dir === "both" && l.b === from ? l.a : null;
      const t = to ? by.get(to) : undefined;
      if (t && t.id !== from && layerOf(t) === layer) exits.push(freeToEnter(t, by));
    }
    if (!linkOnly) for (const t of list) if (t.id !== from && layerOf(t) === layer && !(t.isArea && t.id === layer)) if (freeToEnter(t, by)) exits.push(true);
    return exits;
  };
  /** 지역 밖으로 가는 [이동] 블록이 있나(지역 안 어느 장소에서든) */
  const wayOut = (area: string) => ways.some((w) => (w.from === null || by.get(w.from)?.area === area) && by.has(w.to) && (by.get(w.to)!.area !== area || by.get(w.to)!.isArea) && w.to !== area);
  for (const p of list) {
    if (p.isArea) continue;
    const exits: boolean[] = [...layerExits(p.id, p.area)];
    if (p.area && p.canExit) exits.push(...layerExits(p.area, null));
    for (const w of ways) if ((w.from === null || w.from === p.id) && w.to !== p.id && by.has(w.to)) exits.push(!w.cond);
    if (!exits.length) out.push({ id: p.id, name: p.name, kind: "none" });
    else if (!exits.some(Boolean)) out.push({ id: p.id, name: p.name, kind: "cond" });
    if (p.kick && p.cost.on) {
      const need = new Set(p.cost.rows.filter((r) => r.k === "item").map((r) => r.x));
      if ([...p.conds, ...(p.pin.m === "cond" ? p.pin.conds : [])].some((c) => c.what === "item" && need.has(c.name))) out.push({ id: p.id, name: p.name, kind: "kick" });
    }
  }
  for (const a of list) {
    if (!a.isArea) continue;
    const inner = list.filter((p) => p.area === a.id);
    const door = inner.some((p) => p.canExit) && layerExits(a.id, null).length > 0;
    if (!door && !wayOut(a.id)) out.push({ id: a.id, name: a.name, kind: "area" });
  }
  return out;
}

/* ── 연결된 곳만 지도에(W5-② · D11 9-5 · Y7) ── */

/**
 * 그 겹의 지도에서 보여도 되는 장소 — here = 그 겹에서 "지금 장소"(지역 안의 방이 바깥 지도를 보면 그 지역) · mine = 내 방이 이미 있는 곳(그 겹으로 셈한 것).
 * 보임 = 지금 장소 + 지금 장소에서 갈 수 있게 이어진 곳(여기서 가기만은 가는 쪽에서만) + 내 방이 있는 곳. 연결된 곳만이 꺼져 있으면 부르지 않아요
 */
export function nearIds(here: string | null, links: readonly PlaceLink[], mine: Iterable<string>): Set<string> {
  const out = new Set<string>(mine);
  if (here === null) return out;
  out.add(here);
  for (const l of links) {
    if (l.a === here) out.add(l.b);
    else if (l.dir === "both" && l.b === here) out.add(l.a);
  }
  return out;
}
/** 그 겹(바깥 = null · 지역)에서 이 장소를 무엇으로 셈하나 — 지역 안이면 그 겹에서는 지역 줄로 */
export const inLayer = (p: PlaceDef | undefined, layer: string | null): string | null => (!p ? null : layerOf(p) === layer ? p.id : layer === null && p.area ? p.area : null);

/* ── 내보내기(W5-② · D11 9-3 · 2장 ⑧) ── */

/**
 * 그 캐릭터 혼자로 볼 때 그 장소에서 내보내지나 — 내보내기를 켠 장소에서, 핀 등장 조건 · 들어가는 조건 가운데 **플래그(그 캐릭터만 범위) · 아이템 보유** 줄이
 * 하나라도 안 맞으면. 화폐 · 스탯 · 상태 · 호감도 · 일차 · 시간대 · 인원은 들어올 때만 보는 조건이라 셈하지 않아요. 지역 줄은 내보내지 않아요(D6c 2장 10)
 */
export function kickedOut(p: PlaceDef, x: CondCtx, charFlag: (flag: string) => boolean): boolean {
  if (!p.kick || p.isArea) return false;
  const rows = [...(p.pin.m === "cond" ? p.pin.conds : []), ...p.conds].filter((c) => c.what === "item" || (c.what === "flag" && charFlag(c.name)));
  return rows.length > 0 && !check(rows, x);
}
/**
 * 내보낼 곳(D11 9-3): kick_to → 그 장소에서 "여기서 가기"로 이어진 곳 가운데 들어갈 수 있는 첫 곳 → 처음 장소.
 * 지역 안 장소면 같은 지역 안에서(비우면 그 지역의 처음 장소). enter = 그 캐릭터가 그곳에 들어갈 수 있나(부르는 쪽이 셈 — 보임 · 해금 · 조건 · 내보내기)
 */
export function kickDest(p: PlaceDef, by: ReadonlyMap<string, PlaceDef>, links: readonly PlaceLink[], start: string, enter: (q: PlaceDef) => boolean): PlaceDef | undefined {
  const same = (q: PlaceDef | undefined): q is PlaceDef => !!q && !q.isArea && q.id !== p.id && q.area === p.area;
  const to = by.get(p.kickTo);
  if (same(to)) return to;
  const near = links
    .filter((l) => l.a === p.id || (l.dir === "both" && l.b === p.id))
    .map((l) => by.get(l.a === p.id ? l.b : l.a))
    .sort((a, b) => (a?.ord ?? 0) - (b?.ord ?? 0) || (a?.id ?? "").localeCompare(b?.id ?? ""));
  for (const q of near) if (same(q) && enter(q)) return q;
  if (p.area) {
    const a = by.get(p.area);
    const s = a ? startOf(a, by) : undefined;
    if (s && s.id !== p.id) return s;
  }
  const s0 = by.get(start);
  if (s0 && !s0.isArea && s0.id !== p.id) return s0;
  return [...by.values()].filter((q) => !q.isArea && q.id !== p.id && q.area === null).sort((a, b) => a.ord - b.ord)[0];
}
