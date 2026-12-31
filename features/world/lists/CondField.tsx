"use client";
/**
 * 조건 줄(시안 11-3 `CR` · W9-②-나) — "무엇이 · 어떤 상태거나 · 얼마 이상이면". 여러 줄이면 모두 맞아야 해요. 줄의 뜻은 lib/world/engine/cond.ts 하나예요.
 * 고를 수 있는 종류는 그 세계에서 되는 것만 나와요(꺼진 시스템 · 고를 것이 없는 종류는 빼고). 전에 적어 둔 줄은 그대로 보여요.
 */
import { Button } from "@/components/common/Button";
import { BOND_ROOM, CHAR_CONDS, CMPS, COND_SYS, COND_WHAT, type CondWhat } from "@/lib/world/engine/cond";
import { BARS, type ListKind } from "@/lib/world/keys";
import { ENTRY_LIMITS } from "@/lib/world/limits";
import { KINDS } from "@/lib/world/lists/kinds";
import type { ListCtx, Raw } from "@/lib/world/lists/spec";
import { LK } from "@/lib/world/textKinds";
import { LT } from "@/lib/world/textList";
import { PickBox } from "../fx/EffectLine";
import fx from "../fx/fx.module.css";
import { NumBox } from "../NumBox";
import world from "../world.module.css";
import type { Make } from "./FieldView";
import { NamePick } from "./NamePick";
import { mkOf } from "./RowsField";
import styles from "./lists.module.css";

const C = LK.cond;
type Opt = { id: string; n: string; hidden?: boolean };
const LISTS: Partial<Record<CondWhat, ListKind>> = { fac: "facility", item: "item", quest: "quest", end: "ending", pet: "pet" };
const STATES: Partial<Record<CondWhat, readonly (keyof typeof C.states)[]>> = { flag: ["on", "off"], quest: ["none", "got", "done"], pet: ["has", "no"] };
const COUNTS: readonly CondWhat[] = ["day", "room", "fac", "item", "coin", "stat", "bar", "bond", "trait"];

/** 그 종류가 고르는 이름들(고르는 것이 없는 종류는 null) */
function namesOf(what: CondWhat, c: ListCtx): Opt[] | null {
  const k = LISTS[what];
  const of = (x: ListKind): Opt[] => [...c.names[x]].map(([id, v]) => ({ id, n: v.n, hidden: v.hidden }));
  if (k) return what === "pet" ? [{ id: "", n: C.anyPet }, ...of(k)] : of(k);
  switch (what) {
    case "flag": return c.flags;
    case "tz": return c.tz.map((n, i) => ({ id: String(i), n }));
    case "place": return c.places;
    case "stat": return c.rules.stats;
    case "trait": return c.rules.traits;
    case "bar": return BARS.filter((b) => c.rules.bars[b].on).map((b) => ({ id: b, n: c.rules.bars[b].n }));
    case "bond": return [...(c.sys.bond ? [{ id: BOND_ROOM, n: C.room }] : []), ...(c.lists.loveW ? of("mpc").map((x) => ({ ...x, n: C.love(x.n) })) : [])];
    default: return null;
  }
}
const live = (what: CondWhat, c: ListCtx) => !COND_SYS[what] || c.sys[COND_SYS[what]!];
/** 새 줄 · 종류를 바꾼 줄 */
export function freshCond(what: CondWhat, c: ListCtx): Raw {
  const names = namesOf(what, c);
  const few = names && !["flag", "item", "quest", "end", "place", "fac"].includes(what);
  return { what, name: names ? (few ? (names[0]?.id ?? "") : "") : "", st: STATES[what]?.[0] ?? "", cmp: "ge", val: COUNTS.includes(what) ? 1 : 0, ...(what === "fac" ? { at: "here" } : {}) };
}

export function CondField({ label, list, max, char, c, set, make, testId, solo }: { label: string; list: unknown; max: number; char: boolean; c: ListCtx; set: (l: Raw[]) => void; make: Make; testId: string; /** 늘 한 줄([조건] 블록) — 더하기 · 빼기가 없어요 */ solo?: boolean }) {
  const rows = Array.isArray(list) ? (list as Raw[]) : [];
  const mkFor = (w: CondWhat) => (w === "flag" ? mkOf("flags", c, make) : w === "place" ? mkOf("places", c, make) : LISTS[w] && !c.pl && KINDS[LISTS[w]!]?.on(c) ? { kind: LISTS[w]!, make: (n: string) => make(LISTS[w]!, n) } : undefined);
  const kinds = COND_WHAT.filter((w) => live(w, c) && (char || !CHAR_CONDS.includes(w)) && (namesOf(w, c)?.length !== 0 || ((w === "flag" || w === "place") && !!mkFor(w))));
  const put = (i: number, o: Raw) => set(rows.map((r, j) => (j === i ? { ...r, ...o } : r)));
  return (
    <div data-testid={testId}>
      <p className={styles.lab}>{label}</p>
      {rows.length ? (
        <ul className={`${styles.rows} ${styles.cells}`}>
          {rows.map((r, i) => {
            const what = (COND_WHAT as readonly unknown[]).includes(r.what) ? (r.what as CondWhat) : "flag";
            const names = namesOf(what, c);
            const now = String(r.name ?? "");
            const kind = LISTS[what];
            const long = !!kind || what === "flag" || what === "place" || what === "bond";
            const states = STATES[what];
            return (
              <li key={i} data-testid={`${testId}-row`}>
                <PickBox label={C.what} value={what} onChange={(w) => set(rows.map((x, j) => (j === i ? freshCond(w as CondWhat, c) : x)))} testId={`${testId}-what`}>
                  {(kinds.includes(what) ? kinds : [...kinds, what]).map((w) => (
                    <option key={w} value={w}>
                      {w === "coin" ? c.lists.coin : C.kinds[w]}
                    </option>
                  ))}
                </PickBox>
                {names && long ? (
                  <div className={fx.f}>
                    <small>{C.name}</small>
                    <NamePick label={`${C.name} ${i + 1}`} value={now} options={names} onPick={(name) => put(i, { name })} mk={mkFor(what)} testId={`${testId}-name`} />
                  </div>
                ) : names ? (
                  <PickBox label={C.name} value={now} onChange={(name) => put(i, { name })} testId={`${testId}-name`}>
                    {names.some((x) => x.id === now) ? null : <option value={now}>{now ? LT.lost : LT.choose}</option>}
                    {names.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.n}
                      </option>
                    ))}
                  </PickBox>
                ) : null}
                {states ? (
                  <PickBox label={C.st} value={String(r.st ?? states[0])} onChange={(st) => put(i, { st })} testId={`${testId}-st`}>
                    {states.map((s) => (
                      <option key={s} value={s}>
                        {C.states[s]}
                      </option>
                    ))}
                  </PickBox>
                ) : null}
                {COUNTS.includes(what) ? (
                  <>
                    <label className={fx.f}>
                      <small>{C.val}</small>
                      <NumBox label={`${C.val} ${i + 1}`} value={typeof r.val === "number" ? r.val : 0} min={0} max={ENTRY_LIMITS.val} onSet={(val) => put(i, { val })} testId={`${testId}-val`} />
                    </label>
                    <PickBox label={C.cmp} value={String(r.cmp ?? "ge")} onChange={(cmp) => put(i, { cmp })} testId={`${testId}-cmp`}>
                      {CMPS.map((x) => (
                        <option key={x} value={x}>
                          {C.cmps[x]}
                        </option>
                      ))}
                    </PickBox>
                  </>
                ) : null}
                {what === "fac" ? (
                  <PickBox label={C.at} value={String(r.at ?? "here")} onChange={(at) => put(i, { at })} testId={`${testId}-at`}>
                    <option value="here">{C.here}</option>
                    {c.places.filter((p) => p.k === "c" || p.id === r.at).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.n}
                      </option>
                    ))}
                  </PickBox>
                ) : null}
                {live(what, c) ? null : <p className={world.small}>{C.off}</p>}
                {solo ? null : <span className={styles.btns}>
                  <Button aria-label={LT.rowDel(C.line, i + 1)} onClick={() => set(rows.filter((_, j) => j !== i))}>
                    {LT.eff.del}
                  </Button>
                </span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={world.small}>{C.none}</p>
      )}
      {!solo && rows.length < max && kinds.length ? (
        <Button onClick={() => set([...rows, freshCond(kinds[0]!, c)])} data-testid={`${testId}-add`}>
          {C.add}
        </Button>
      ) : null}
    </div>
  );
}
