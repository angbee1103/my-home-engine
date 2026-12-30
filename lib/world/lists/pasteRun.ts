/**
 * 붙여넣은 줄들 → 무엇이 어떻게 들어가나(W9-②-다) — DB 없이 셈만. [확인]과 [넣기]가 이 함수 하나를 지나요(서버 server/paste.ts).
 *
 * - **못 읽은 칸이 있는 줄은 절대 안 들어가요**(D6b 13장). 꼭 필요한 칸이 비면 〈덜 채움〉으로 들어가고, 뒤에 채워지면 저절로 풀려요.
 * - 같은 이름: 건너뛰기 / 덮어쓰기(적은 칸만) / 둘 다 두기. 여러 줄짜리 칸 · 효과의 표는 뒤에 더하기 / 바꾸기.
 */
import { BOND, GAUGE, SKILL } from "../limits";
import type { ListKind } from "../keys";
import { worldNameKey } from "../input";
import { LK } from "../textKinds";
import { KIND_NAME, LT } from "../textList";
import { PA } from "../textPaste";
import { len } from "../text-clean";
import { blocks, checkOne, fieldsOfKind, fill, newData, reachName, type Fault } from "./check";
import { KINDS, maxOf } from "./kinds";
import { effectFrom, readRow, rowFrom, type PasteTable, type RowRead } from "./paste";
import { at, put, shown, type Field, type ListCtx, type Raw } from "./spec";

export const SAME = ["skip", "over", "both"] as const;
export const MODE = ["add", "replace"] as const;
export type PasteAsk = { kind: ListKind; table: string; same: (typeof SAME)[number]; mode: (typeof MODE)[number]; rows: string[][] };
/** 줄의 모습 — new 새로 · draft 새로(덜 채움) · over 덮어쓰기 · both 새 이름으로 · skip 건너뜀 · add 더하기 · full 한도 초과 · bad 고칠 것 */
export type RowSt = "new" | "draft" | "over" | "both" | "skip" | "add" | "full" | "bad";
export type PasteLook = {
  st: RowSt[];
  /** 고칠 칸 — [줄, 칸(-1 = 줄 전체), 까닭] */
  bad: [number, number, string][];
  /** 알려 줄 것 — 무시되는 칸 */
  note: [number, number, string][];
  /** 같은 이름이 있는 줄의 수(고르는 칸을 보일지) */
  same: number;
  /** 들어갈 줄 */
  ok: number;
};
/** 지금 있는 항목 — 이름으로 찾은 것만 */
export type Had = { id: string; n: string; d: Raw; draft: boolean; hidden: boolean; rev: number; owner: string | null };
export type PastePut = { id: string; was: Had | null; n: string; d: Raw; draft: boolean; owner: string | null };
type Env = {
  c: ListCtx;
  /** 이름(스킬이면 주인 + 이름) → 있는 항목. 도달 문구는 reachKey로 */
  had: ReadonlyMap<string, Had>;
  /** 이 목록의 수 · 숨기지 않은 게이지의 수 · 캐릭터마다의 스킬 수 */
  n: number;
  live: number;
  per: ReadonlyMap<string, number>;
  newId: () => string;
};
export const nameOf = (kind: ListKind, n: string, owner: string | null): string => (kind === "skill" ? `${owner ?? ""}\n${worldNameKey(n)}` : worldNameKey(n));
export const reachKey = (d: Raw): string => `${String(d.bar)} ${String(d.at)} ${String(d.dir)}`;

export function runPaste(t: PasteTable, ask: PasteAsk, e: Env): { look: PasteLook; puts: PastePut[] } {
  const look: PasteLook = { st: [], bad: [], note: [], same: 0, ok: 0 };
  const colAt = (k: string) => t.cols.findIndex((x) => x.k === k);
  const say = (i: number, k: string, why: string) => void look.bad.push([i, colAt(k), colAt(k) < 0 && k !== "" ? `${labelIn(ask.kind, k)}: ${why}` : why]);
  const tell = (i: number, r: RowRead) => { for (const x of r.bad) say(i, x.k, x.why); for (const x of r.note) look.note.push([i, colAt(x.k), x.why]); };
  const puts = t.to.t === "main" ? mainRows(t, ask, e, look, say, tell) : subRows(t, ask, e, look, say, tell);
  look.ok = look.st.filter((s) => s !== "bad" && s !== "full" && s !== "skip").length;
  return { look, puts };
}
const labelIn = (kind: ListKind, k: string): string => { const f = fieldsOfKind(kind).find((x) => x.f.t !== "note" && x.f.k === k)?.f; return f && f.t !== "note" ? f.l.split(" (")[0]! : LT.f.name; };
type Say = (i: number, k: string, why: string) => void;
type Tell = (i: number, r: RowRead) => void;
/** 새로 생긴 〈고칠 것〉만 — 전부터 있던 것은 이 붙여넣기의 탓이 아니라서 막지 않아요 */
const fresh = (now: readonly Fault[], was: readonly Fault[]): Fault[] => now.filter((f) => !was.some((w) => w.k === f.k && w.why === f.why));

function mainRows(t: PasteTable, ask: PasteAsk, e: Env, look: PasteLook, say: Say, tell: Tell): PastePut[] {
  const { kind } = ask;
  const { c } = e;
  const puts: PastePut[] = [];
  const base = newData(kind, c);
  // 위의 줄이 만들 이름까지 — 같은 이름이 두 번 들어가지 않게
  const taken = new Map<string, Had | null>(e.had);
  let [n, live] = [e.n, e.live];
  const per = new Map(e.per);
  ask.rows.forEach((cells, i) => {
    const got = readRow(t.cols, cells, c, base);
    tell(i, got);
    if (got.bad.length) return void look.st.push("bad");
    const { n: name0, ...vals } = got.r;
    let name = String(name0 ?? "");
    const owner = kind === "skill" ? (typeof vals.owner === "string" ? vals.owner : "") : null;
    if (kind === "skill" && !owner) return say(i, "owner", PA.why.empty), void look.st.push("bad");
    let k = kind === "threshold" ? reachKey({ ...base, ...vals }) : nameOf(kind, name, owner);
    const hit = taken.has(k);
    const was = taken.get(k) ?? null;
    if (hit) look.same += 1;
    let st: RowSt = "new";
    if (hit && ask.same === "skip") return void look.st.push("skip");
    if (hit && ask.same === "over") {
      if (!was) return say(i, kind === "threshold" ? "at" : "n", PA.why.twice), void look.st.push("bad");
      st = "over";
    }
    if (hit && ask.same === "both") {
      // 도달 문구는 상태 · 수치 · 방향이 이름이라 둘 다 둘 수 없어요
      if (kind === "threshold") return say(i, "at", LT.why.same), void look.st.push("bad");
      const max = KINDS[kind]!.name;
      for (let j = 2; ; j++) {
        const tail = ` (${j})`;
        const next = len(name) + tail.length > max ? `${[...name].slice(0, max - tail.length).join("").trimEnd()}${tail}` : `${name}${tail}`;
        if (taken.has(nameOf(kind, next, owner))) continue;
        name = next;
        k = nameOf(kind, name, owner);
        break;
      }
      st = "both";
    }
    const over = st === "over" ? was : null;
    if (!over) {
      const mine = owner ? (per.get(owner) ?? 0) : 0;
      const full = n >= maxOf(kind) || (kind === "bond_stage" && n >= BOND.stages) || (kind === "gauge" && live >= GAUGE.max) || (kind === "skill" && mine >= SKILL.per);
      if (full) {
        say(i, "", kind === "gauge" && live >= GAUGE.max ? LT.why.gauge(GAUGE.max) : kind === "bond_stage" ? LK.why.bond(BOND.stages) : kind === "skill" && mine >= SKILL.per ? LT.why.perChar : LT.why.full);
        return void look.st.push("full");
      }
    }
    let d: Raw = over ? over.d : base;
    for (const [key, v] of Object.entries(vals)) if (got.set.has(key) && key !== "owner") d = put(d, key, v);
    // 켜면 같이 채워지는 것(기본 값을 단계마다 복사 …)
    for (const { f } of fieldsOfKind(kind)) if (f.t === "tgl" && f.fill && vals[f.k] === true && (over ? at(over.d, f.k) !== true : true)) d = { ...d, ...f.fill(d, c) };
    d = fill(kind, d, c);
    const id = over?.id ?? e.newId();
    const with1 = owner === null ? d : { ...d, owner };
    const now = checkOne(kind, id, name, with1, c);
    const old = over ? checkOne(kind, id, over.n, owner === null ? over.d : { ...over.d, owner }, c).faults : [];
    const add = fresh(now.faults, old);
    // 새 항목은 비어 있는 칸이 있으면 〈덜 채움〉으로 · 덮어쓰기는 전에 없던 것이 비게 되면 막아요
    const stop = blocks(add, !over || over.draft);
    if (stop.length) return stop.forEach((f) => say(i, f.k, f.why)), void look.st.push("bad");
    const lacks = now.faults.some((f) => f.soft);
    const draft = over ? over.draft && lacks : lacks;
    const { owner: _o, ...out } = now.d;
    void _o;
    puts.push({ id, was: over, n: now.n, d: owner === null ? now.d : out, draft, owner });
    taken.set(k, null);
    if (!over) {
      n += 1;
      live += 1;
      if (owner) per.set(owner, (per.get(owner) ?? 0) + 1);
    }
    look.st.push(st === "new" && draft ? "draft" : st);
  });
  return puts;
}

function subRows(t: PasteTable, ask: PasteAsk, e: Env, look: PasteLook, say: Say, tell: Tell): PastePut[] {
  const { kind } = ask;
  const { c } = e;
  const to = t.to as Exclude<PasteTable["to"], { t: "main" }>;
  const now = new Map<string, { was: Had; d: Raw; rows: number[] }>();
  const cleared = new Set<string>();
  const host = to.host;
  const listOf = (d: Raw, k: string): unknown[] => { const x = at(d, k); return Array.isArray(x) ? x : []; };
  const heads = t.cols.filter((x) => x.k === "@o" || x.k === "@p").length;
  ask.rows.forEach((cells, i) => {
    look.st.push("bad");
    // 먼저 누구의 줄인지 — 그 항목의 내용을 봐야 뒤 칸을 읽을 수 있어요
    const head = readRow(t.cols.slice(0, heads), cells, c, {});
    if (head.bad.length) return tell(i, head);
    const name = String(head.r["@p"]);
    const had = e.had.get(nameOf(kind, name, kind === "skill" ? String(head.r["@o"]) : null));
    if (!had) return say(i, "@p", PA.why.noPar(name, KIND_NAME[kind]));
    const cur = now.get(had.id) ?? { was: had, d: fill(kind, had.d, c), rows: [] };
    // 그 항목에서 안 보이는 칸(상점을 끈 MPC의 파는 물건 · 장비가 아닌 것의 …)에는 안 넣어요 — 넣어도 안 보여서
    const outerF = (host ?? to.f) as Field;
    if (!shown(outerF, cur.d, c)) return say(i, "@p", PA.why.noTable(had.n));
    const got = readRow(t.cols, cells, c, cur.d, head.r);
    tell(i, got);
    if (got.bad.length) return;
    let d = cur.d;
    // 바깥 줄(시설의 레벨 …) 하나를 꺼내 그 안에 넣어요
    const hi = host ? Number(got.r["@i"]) : -1;
    const wrap = host?.wrap === true;
    const outer = host ? hostRows(d, host, hi) : [];
    const box: Raw = host ? (wrap ? { rows: outer[hi] ?? [] } : ((outer[hi] ?? {}) as Raw)) : d;
    const f = to.f;
    const fixed = to.t === "rows" && to.f.fix !== undefined;
    const mark = `${had.id} ${hi} ${to.t === "eff" ? String(got.r.g ?? "") : ""}`;
    const clear = ask.mode === "replace" && !fixed && !cleared.has(mark);
    let inner = box;
    let count = 0;
    const max = to.t === "eff" || to.t === "ids" || to.t === "rows" ? to.f.max : 0;
    if (to.t === "ids") {
      const l = clear ? [] : listOf(box, f.k);
      const next = l.includes(got.r.v) ? l : [...l, got.r.v];
      count = next.length;
      inner = put(box, f.k, next);
    } else if (to.t === "eff") {
      const x = effectFrom(to.f, { c, d: host ? { ...d, ...box } : d, r: got.r }, had.id);
      if ("why" in x) return say(i, x.k, x.why);
      const byG = to.f.byG && Array.isArray(d[to.f.byG]) ? to.f.byG : null;
      if (byG) {
        const g = Number(got.r.g ?? 0);
        const all = c.grades.map((_, j) => ((d[byG] as unknown[])[j] as unknown[] | undefined) ?? []);
        all[g] = [...(clear ? [] : (all[g] ?? [])), x.v];
        count = all[g].length;
        inner = put(box, byG, all);
      } else {
        const next = [...(clear ? [] : listOf(box, f.k)), x.v];
        count = next.length;
        inner = put(box, f.k, next);
      }
    } else if (fixed) {
      // 줄 수가 정해진 표(시설의 레벨) — 그 자리의 칸만 바꿔요
      const j = Number(got.r["@i"]);
      const all = hostRows(d, to.f, j);
      const row = { ...((all[j] ?? {}) as Raw) };
      for (const k of got.set) if (!k.startsWith("@")) row[k] = got.r[k];
      all[j] = row;
      inner = put(box, f.k, all);
    } else {
      const l = (clear ? [] : listOf(box, f.k)) as Raw[];
      const next = [...l, rowFrom(to.f, got, d, c, l)];
      count = next.length;
      inner = put(box, f.k, next);
    }
    if (count > max && !fixed) return say(i, "", PA.why.rowsFull(max));
    if (clear) cleared.add(mark);
    if (host) {
      outer[hi] = wrap ? inner.rows : inner;
      d = put(d, host.k, outer);
    } else d = inner;
    now.set(had.id, { was: had, d, rows: [...cur.rows, i] });
    look.st[i] = "add";
  });

  const puts: PastePut[] = [];
  for (const { was, d, rows } of now.values()) {
    const own = (x: Raw) => (kind === "skill" ? { ...x, owner: was.owner ?? "" } : x);
    const old = checkOne(kind, was.id, was.n, own(was.d), c).faults;
    const got = checkOne(kind, was.id, was.n, own(d), c);
    const stop = blocks(fresh(got.faults, old), was.draft);
    if (stop.length) {
      // 줄 하나하나는 맞는데 모아 놓으면 안 되는 것(같은 것이 두 번 …) — 그 이름의 마지막 줄에 적고, 그 이름의 줄은 모두 빼요
      stop.forEach((f) => look.bad.push([rows[rows.length - 1]!, -1, `${was.n} · ${labelIn(kind, f.k)}: ${f.why}`]));
      rows.forEach((i) => (look.st[i] = "bad"));
      continue;
    }
    const { owner: _o, ...out } = got.d;
    void _o;
    // 비어 있던 것이 다 채워졌으면 〈덜 채움〉이 풀려요(비어 있는 것이 없는데도 GM이 덜 채움으로 둔 것은 그대로)
    const filled = was.draft && old.some((f) => f.soft) && !got.faults.some((f) => f.soft);
    puts.push({ id: was.id, was, n: got.n, d: kind === "skill" ? out : got.d, draft: was.draft && !filled, owner: was.owner });
  }
  return puts;
}
/** 줄 수가 정해진 표는 모자라면 채워서 */
function hostRows(d: Raw, h: { k: string; wrap?: true }, upTo: number): unknown[] {
  const x = d[h.k];
  const l = [...(Array.isArray(x) ? x : [])];
  while (l.length <= upTo) l.push(h.wrap ? [] : {});
  return l;
}
export { reachName };
