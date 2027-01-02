/**
 * 시험의 세계(W9-⑤-나) — 받은 자료(TryBase)와 지금 고치는 중인 진입 · 플래그로, 엔진이 쓰는 모양을 한 번만 만들어 둬요.
 * 줄 → 엔진의 모양은 **서버와 같은 셈**(lib/world/kit/*)이에요. 요청마다 달라지는 것(시각 · 일차 · 시설 레벨 · 주사위)은 kitNow에서.
 */
import { entryOf, type EntryOpen, type FlagRow } from "../blockEdit/form";
import type { Entry } from "../engine/blocks";
import type { PlaceDef } from "../engine/places";
import type { Board } from "../engine/run";
import type { BaseKit, Kit } from "../engine/types";
import { baseOf, noBase, type BaseRows } from "../kit/base";
import { endingsOf } from "../kit/board";
import { addItems, defsOf, kitOf, readInfos, type Defs, type WorldKit } from "../kit/make";
import { placeSetOf, type PlaceSet } from "../kit/places";
import type { Raw } from "../kit/raw";
import { trackersOf } from "../kit/refs";
import { readRoll } from "../rollRules";
import type { TrackerDef } from "../trackers";
import type { TryBase, TryRow } from "./form";

export type TryWorld = {
  id: string; sysName: string; raw: Raw; rows: readonly TryRow[]; defs: Defs; set: PlaceSet; /** 덜 채운 장소까지(고르는 칸에는 안 나와요) */ allPlaces: Map<string, PlaceDef>;
  trackers: TrackerDef[]; endings: Board["endings"]; roll: Board["roll"];
  open: Map<string, EntryOpen>; /** 엔진의 진입(쓸 때 한 번 만들어요) */ entry: (id: string) => Entry | undefined; order: string[];
  flags: readonly FlagRow[]; scope: Map<string, FlagRow["scope"]>; names: Map<string, string>;
  /** 덜 채운 항목(번호 → 이름 · 종류) */ drafts: Map<string, { n: string; kind: TryRow["kind"] | "place" }>;
  base: BaseRows; lvs: [string, string, number][];
  /** 그 블록이 든 진입 */ holder: (block: string) => string | null;
};

export function tryWorld(t: TryBase, entries: readonly EntryOpen[], flags: readonly FlagRow[]): TryWorld {
  const rows = t.list as unknown as readonly Raw[];
  const rules = (t.rules ?? {}) as Raw;
  const defs = defsOf(rules, rows.filter((r) => r.kind !== "item" && r.kind !== "mpc" && (r.hidden !== true || KEEP.has(r.kind as string))), rows.filter((r) => r.kind === "mpc" && r.hidden !== true));
  addItems(defs, rows.filter((r) => r.kind === "item"));
  defs.infos = new Map(entries.flatMap((e) => readInfos(entryOf(e).blocks))); // 정보(W10-①-가)
  const open = new Map(entries.map((e) => [e.id, e]));
  const made = new Map<string, { of: EntryOpen; e: Entry }>();
  const held = new Map<string, string>();
  const entry = (id: string): Entry | undefined => {
    const o = open.get(id);
    if (!o) return undefined;
    const had = made.get(id);
    if (had?.of === o) return had.e;
    const e = entryOf(o);
    made.set(id, { of: o, e });
    const walk = (l: Entry["blocks"]) => l.forEach((b) => (held.set(b.id, id), b.br.forEach((x) => walk(x.ch))));
    walk(e.blocks);
    return e;
  };
  const uses = rows.flatMap((r): [string, string, string | null][] => {
    const d = (r.data ?? {}) as Raw;
    return (r.kind === "farm" || r.kind === "recipe") && r.hidden !== true && d.where === "fac" && typeof d.fac === "string" ? [[r.kind, d.fac, typeof d.fk === "string" ? d.fk : null]] : [];
  });
  return {
    id: t.id, sysName: t.sysName, raw: rules, rows: t.list, defs, set: placeSetOf(t.places, t.links, rules), allPlaces: placeSetOf(t.places, t.links, rules, true).by,
    trackers: defs.sys.battle ? trackersOf(rows.filter((r) => r.kind === "tracker" && r.hidden !== true)) : [], endings: endingsOf(rows.filter((r) => r.kind === "ending" && r.hidden !== true)), roll: readRoll(rules),
    open, entry, order: entries.map((e) => e.id), flags, scope: new Map(flags.map((f) => [f.id, f.scope])), names: new Map(flags.map((f) => [f.id, f.n])),
    drafts: new Map<string, { n: string; kind: TryRow["kind"] | "place" }>([...t.list.filter((r) => r.draft).map((r) => [r.id, { n: r.name, kind: r.kind }] as const), ...t.places.filter((p) => (p.data as Raw | null)?.draft === true).map((p) => [p.id as string, { n: p.name as string, kind: "place" as const }] as const)]),
    base: { facs: rows.filter((r) => r.kind === "facility").map((r) => [r.id as string, r.name as string, r.data, r.hidden === true]), lvs: [], camps: t.places.filter((p) => p.kind === "camp" && p.is_area !== true).map((p) => p.id as string), uses }, lvs: t.lvs,
    holder: (b) => held.get(b) ?? null,
  };
}
/** 숨겨도 아는 것 — 서버의 worldKit이 숨긴 것까지 읽는 종류와 같아요(이미 받은 · 걸린 사람은 끝까지 · 블록이 가리키면 알려 줘요) */
const KEEP = new Set(["quest", "recipe", "farm", "pet", "gacha", "explore", "enemy", "ailment", "madness", "threshold", "training", "facility"]);

/** 이번 요청의 Kit — 시각 · 일차 · 시설 레벨 · 주사위 */
export function kitNow(w: TryWorld, s: { now: number; day: number; dayN: number; lv: ReadonlyMap<string, number>; from: number; pairs: readonly (readonly [string, string])[] }, skills: readonly Raw[], by: Pick<Kit, "roll" | "id" | "rig">): WorldKit {
  const { sys } = w.defs;
  const on = sys.base || sys.storage;
  const base: BaseKit = on ? { ...baseOf(sys.base, w.base), lv: new Map(s.lv) } : noBase(sys.base);
  const defs = skills.length ? { ...w.defs, skills: defsOf(w.raw, skills, []).skills } : w.defs;
  const k = kitOf(w.id, defs, base, { status: "live", day: s.day, day_n: s.dayN, rest_ms: 0, live_from: new Date(s.from) }, new Date(s.now), by);
  const of = new Map<string, Set<string>>();
  for (const [a, b] of s.pairs) for (const [x, y] of [[a, b], [b, a]] as const) of.set(x, (of.get(x) ?? new Set()).add(y));
  return { ...k, kit: { ...k.kit, ...(k.kit.pair ? { pair: { ...k.kit.pair, of } } : {}), rig: by.rig, trackers: w.trackers } };
}
