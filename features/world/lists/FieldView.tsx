"use client";
/** 목록 항목의 칸 하나를 그려요 — 칸의 종류는 lib/world/lists/spec.ts, 목록마다의 칸은 kinds.ts */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import type { FxPick } from "@/lib/world/engine/effDraft";
import { EFFECT, HAPPEN } from "@/lib/world/limits";
import type { ListKind } from "@/lib/world/keys";
import { at, put, type Col, type Field, type ListCtx, type Raw } from "@/lib/world/lists/spec";
import { options } from "@/lib/world/lists/check";
import { effectSay } from "@/lib/world/lists/sum";
import { LT } from "@/lib/world/textList";
import { ACT_NAME } from "@/lib/world/textTime";
import { CountField } from "../Field";
import { EffectList } from "../fx/EffectList";
import { PickBox, TextNum } from "../fx/EffectLine";
import { PicField, Segs, Step } from "../set/parts";
import world from "../world.module.css";
import { NamePick } from "./NamePick";
import styles from "./lists.module.css";

export type Make = (kind: ListKind, name: string, d?: Raw) => string;
type Props = { f: Field; d: Raw; c: ListCtx; id: string; kind: ListKind; fresh: boolean; err?: string; set: (d: Raw) => void; make: Make };

/** 창이 고르는 목록들 — 숨긴 것은 새로 안 고르게 뺌 */
export function fxPickOf(c: ListCtx, make?: Make): FxPick {
  const of = (k: ListKind) => [...c.names[k]].filter(([, x]) => !x.hidden).map(([id, x]) => ({ id, n: x.n }));
  return { rules: c.rules, w: c.fx, of: { ail: of("ailment"), gauge: c.sys.gauge ? of("gauge") : [], recipe: c.sys.craft ? of("recipe") : [], pet: c.sys.pet ? of("pet") : [], mpc: of("mpc"), flag: c.flags, place: c.places }, tz: c.tz,
    ...(make ? { make: { ...(c.sys.ailment ? { ail: (n: string) => make("ailment", n) } : {}), ...(c.sys.gauge ? { gauge: (n: string) => make("gauge", n) } : {}) } } : {}),
  };
}
const unit = (u: string | undefined, c: ListCtx) => (u === "coin" ? c.lists.coin : (u ?? ""));

export function FieldView({ f, d, c, id, kind, fresh, err, set, make }: Props) {
  if (f.t === "note") {
    const t = typeof f.text === "function" ? f.text(d, c) : f.text;
    return t ? <p className={world.small}>{t}</p> : null;
  }
  const v = at(d, f.k);
  const to = (x: unknown) => set(put(d, f.k, x));
  const tid = `lf-${f.k}`;
  const body = (() => {
    switch (f.t) {
      case "txt": case "area":
        return <CountField label={f.l} value={typeof v === "string" ? v : ""} max={f.max} onChange={to} rows={f.t === "area" ? 3 : undefined} placeholder={f.ph} hint={f.hint} err={err} testId={tid} />;
      case "num":
        return f.opt ? (
          <div className={styles.opt}>
            <TextNum label={`${f.l}${f.u ? ` (${unit(f.u, c)})` : ""}`} value={v === null || v === undefined ? "" : String(v)} max={String(f.max).length} onChange={(x) => to(x === "" ? null : Math.min(f.max, Number(x)))} testId={tid} />
          </div>
        ) : (
          <Step label={f.l} value={typeof v === "number" ? v : (f.d ?? f.min)} min={f.min} max={f.max} unit={unit(f.u, c)} onChange={to} testId={tid} />
        );
      case "seg":
        return (
          <div>
            <p className={styles.lab}>{f.l}</p>
            <Segs label={f.l} items={f.opts} value={String(v)} onPick={to} testId={tid} />
          </div>
        );
      case "tgl": {
        const off = f.off?.(d, c) ?? "";
        const on = off ? f.k === "noSell" : v === true;
        const yes = f.k === "give";
        return (
          <div>
            <p className={styles.lab}>{f.l}</p>
            <Segs label={f.l} items={[["1", yes ? LT.yes : LT.on], ["0", yes ? LT.no : LT.off]]} value={on ? "1" : "0"} off={() => !!off} onPick={(x) => to(x === "1")} testId={tid} />
            {off || f.sub ? <p className={world.small}>{off || f.sub}</p> : null}
          </div>
        );
      }
      case "dd": {
        const list = options(f.src, c);
        if (f.src === "items" || f.src === "items+" || f.src === "ammo")
          return (
            <div>
              <p className={styles.lab}>{f.l}</p>
              <NamePick label={f.l} value={String(v ?? "")} options={list} onPick={to} clear={!f.need} bad={!!err} mk={{ kind: "item", make: (n) => make("item", n) }} testId={tid} />
            </div>
          );
        const now = String(v ?? "");
        return (
          <div className={styles.one}>
            {/* 스킬의 주인은 만들 때 한 번만 */}
            <PickBox label={f.l} value={now} onChange={to} testId={tid} off={kind === "skill" && f.k === "owner" && !fresh}>
              {f.none !== undefined || !now ? <option value="">{f.none ?? LT.choose}</option> : null}
              {now && !list.some((o) => o.id === now) ? <option value={now}>{LT.lost}</option> : null}
              {list.map((o) => (
                <option key={o.id} value={o.id}>
                  {f.src === "acts" ? ACT_NAME[o.id as keyof typeof ACT_NAME] : o.n}
                </option>
              ))}
            </PickBox>
          </div>
        );
      }
      case "ids": {
        const list = options(f.src, c);
        const on = Array.isArray(v) ? (v as string[]) : [];
        const ammo = c.lists.cats.find((x) => x.m === "ammo");
        const left = list.filter((o) => !on.includes(o.id));
        return (
          <div data-testid={tid}>
            <p className={styles.lab}>{f.l}</p>
            <ul className={styles.chips}>
              {on.map((x) => {
                const n = list.find((o) => o.id === x)?.n ?? LT.lost;
                return (
                  <li key={x}>
                    <span>{n}</span>
                    <button type="button" aria-label={`${n} ${LT.eff.del}`} onClick={() => to(on.filter((y) => y !== x))}>
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
            {ammo ? on.length < f.max ? <NamePick label={f.l} value="" options={left} onPick={(x) => x && to([...on, x])} mk={{ kind: "item", make: (n) => make("item", n, { cat: ammo.id }) }} /> : null : <p className={world.small}>{f.none}</p>}
          </div>
        );
      }
      case "amt":
        return <AmtField label={f.l} hint={f.hint} v={v} set={to} testId={tid} />;
      case "pic":
        return <PicField label={f.l} empty={LT.noPic} hint={f.hint ?? ""} value={typeof v === "string" ? { file: v } : null} slots={[{ key: "pic", label: f.l, ratio: null }]} crops={{}} onPick={(img) => "file" in img && to(img.file)} onDrop={() => to(null)} testId={tid} />;
      case "rows":
        return <RowsField f={f} v={v} c={c} set={to} make={make} testId={tid} />;
      case "eff":
        return <EffField f={f} d={d} c={c} id={id} kind={kind} set={set} make={make} testId={tid} />;
    }
  })();
  const own = f.t === "txt" || f.t === "area" || f.t === "pic" || f.t === "amt";
  return (
    <div className={styles.field} data-bad={err ? "1" : undefined}>
      {body}
      {!own && f.hint ? <p className={world.small}>{f.hint}</p> : null}
      {err && f.t !== "txt" && f.t !== "area" ? <p className={world.err}>{err}</p> : null}
    </div>
  );
}

function EffField({ f, d, c, id, kind, set, make, testId }: { f: Extract<Field, { t: "eff" }>; d: Raw; c: ListCtx; id: string; kind: ListKind; set: (d: Raw) => void; make: Make; testId: string }) {
  const [g, setG] = useState(0);
  const byG = f.byG && Array.isArray(d[f.byG]) ? (d[f.byG] as unknown[][]) : null;
  const names = c.grades.length ? c.grades : (byG?.map((_, i) => `${i + 1}`) ?? []);
  const at0 = Math.min(g, Math.max(0, names.length - 1));
  const list = byG ? (byG[at0] ?? []) : Array.isArray(d[f.k]) ? (d[f.k] as unknown[]) : [];
  // 등급은 제작 등급을 켠 세계에서만(이미 나눠 둔 것은 볼 수 있어요) · 배우기 아이템은 등급이 없어요
  const can = !!f.byG && (byG !== null || (c.grades.length > 0 && c.method(d.cat) !== "learn"));
  const put1 = (l: unknown[]) => (byG && f.byG ? set({ ...d, [f.byG]: names.map((_, i) => (i === at0 ? l : (byG[i] ?? []))) }) : set({ ...d, [f.k]: l }));
  return (
    <div>
      <p className={styles.lab}>{f.l}</p>
      {can ? (
        <div className={styles.grade}>
          <Segs label={LT.byG} items={[["0", LT.off], ["1", LT.byG]]} value={byG ? "1" : "0"} onPick={(x) => (x === "1") !== !!byG && set(x === "1" ? { ...d, [f.byG!]: names.map((_, i) => (i ? [] : list)), [f.k]: [] } : { ...Object.fromEntries(Object.entries(d).filter(([k]) => k !== f.byG)), [f.k]: byG?.[0] ?? [] })} testId="lf-byg" />
          {byG ? <Segs label={LT.gradeNow} items={names.map((n, i) => [String(i), n] as const)} value={String(at0)} onPick={(x) => setG(Number(x))} testId="lf-grade" /> : null}
        </div>
      ) : null}
      <EffectList label={f.l} list={list} set={put1} ctx={f.ctx(d, c)} when={f.when?.(d)} self={id} max={f.max} p={fxPickOf(c, make)} say={(e) => effectSay(e, c, kind === "coop_skill")} coop={kind === "coop_skill"} testId={testId} />
    </div>
  );
}

function RowsField({ f, v, c, set, make, testId }: { f: Extract<Field, { t: "rows" }>; v: unknown; c: ListCtx; set: (x: unknown) => void; make: Make; testId: string }) {
  const rows = Array.isArray(v) ? (v as Raw[]) : [];
  const cell = (col: Col, r: Raw, i: number) =>
    col.t === "dd" ? (
      <NamePick key={col.k} label={`${col.l} ${i + 1}`} value={String(r[col.k] ?? "")} options={options(col.src, c)} onPick={(x) => set(rows.map((y, j) => (j === i ? { ...y, [col.k]: x } : y)))} mk={{ kind: "item", make: (n) => make("item", n) }} />
    ) : (
      <Step key={col.k} label={col.l} value={typeof r[col.k] === "number" ? (r[col.k] as number) : col.d} min={col.min} max={col.max} unit="" onChange={(x) => set(rows.map((y, j) => (j === i ? { ...y, [col.k]: x } : y)))} />
    );
  return (
    <div data-testid={testId}>
      <p className={styles.lab}>{f.l}</p>
      <ul className={styles.rows}>
        {rows.map((r, i) => (
          <li key={i}>
            {f.cols.map((col) => cell(col, r, i))}
            <Button aria-label={LT.rowDel(f.l, i + 1)} onClick={() => set(rows.filter((_, j) => j !== i))}>
              {LT.eff.del}
            </Button>
          </li>
        ))}
      </ul>
      {rows.length < f.max ? (
        <Button onClick={() => set([...rows, Object.fromEntries(f.cols.map((col) => [col.k, col.t === "num" ? col.d : ""]))])} data-testid={`${testId}-add`}>
          {f.add}
        </Button>
      ) : null}
    </div>
  );
}

/** 피해 — 숫자, 또는 주사위 + 숫자 */
function AmtField({ label, hint, v, set, testId }: { label: string; hint?: string; v: unknown; set: (x: unknown) => void; testId: string }) {
  const r = { n: 0, m: 0, add: 0, ...(v && typeof v === "object" ? (v as { n: number; m: number; add: number }) : {}) };
  const dice = r.m > 0;
  const H = HAPPEN.dice;
  return (
    <div data-testid={testId}>
      <p className={styles.lab}>{label}</p>
      <Segs label={LT.amt.how} items={[["num", LT.amt.num], ["dice", LT.amt.dice]]} value={dice ? "dice" : "num"} onPick={(x) => (x === "dice") !== dice && set(x === "dice" ? { n: 1, m: 6, add: 0 } : { n: 0, m: 0, add: Math.max(1, r.add) })} />
      {dice ? (
        <>
          <Step label={LT.amt.n} value={r.n} min={1} max={H.n} unit="" onChange={(n) => set({ ...r, n })} />
          <div className={styles.one}>
            <PickBox label={LT.amt.m} value={String(r.m)} onChange={(m) => set({ ...r, m: Number(m) })}>
              {EFFECT.sides.map((m) => (
                <option key={m} value={m}>
                  D{m}
                </option>
              ))}
            </PickBox>
          </div>
        </>
      ) : null}
      <Step label={dice ? LT.amt.add : LT.amt.num} value={dice ? r.add : r.n + r.add} min={dice ? 0 : 1} max={H.add} unit="" onChange={(add) => set({ ...r, n: dice ? r.n : 0, add })} />
      {hint ? <p className={world.small}>{hint}</p> : null}
    </div>
  );
}
