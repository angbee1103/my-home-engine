"use client";
/** 목록 항목의 칸 하나를 그려요 — 칸의 종류는 lib/world/lists/spec.ts, 목록마다의 칸은 kinds.ts */
import { useState } from "react";
import type { FxPick } from "@/lib/world/engine/effDraft";
import { fxPicks } from "@/lib/world/lists/paste";
import { EFFECT, HAPPEN } from "@/lib/world/limits";
import type { ListKind } from "@/lib/world/keys";
import { at, labelOf, put, type Field, type ListCtx, type Raw } from "@/lib/world/lists/spec";
import { byName, options } from "@/lib/world/lists/check";
import { effectSay } from "@/lib/world/lists/sum";
import { DEFAULT_CROP, type Crop } from "@/lib/media/refs";
import { BACK_RATIO, backPic } from "@/lib/world/fit";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import { ST } from "@/lib/world/textSet";
import { ACT_NAME } from "@/lib/world/textTime";
import { CountField } from "../Field";
import { EffectList } from "../fx/EffectList";
import { PickBox, TextNum } from "../fx/EffectLine";
import { PicField, Segs, Step } from "../set/parts";
import { ShotField, withFit } from "../ShotField";
import world from "../world.module.css";
import { CondField } from "./CondField";
import { NamePick } from "./NamePick";
import { PartsField } from "./PartsField";
import { RowsField, mkOf } from "./RowsField";
import styles from "./lists.module.css";

/** 그 자리에서 이름만 만드는 것 — 목록 항목 · 장소 · 플래그(W9-③) */
export type MakeKind = ListKind | "place" | "flag";
export type Make = (kind: MakeKind, name: string, d?: Raw) => string | Promise<string>;
type Props = { f: Field; d: Raw; c: ListCtx; id: string; /** 목록의 종류(장소면 없음) */ kind?: ListKind; fresh: boolean; err?: string; set: (d: Raw) => void; make: Make };

/** 창이 고르는 목록들 — 숨긴 것은 새로 안 고르게 뺌 */
export function fxPickOf(c: ListCtx, make?: Make): FxPick {
  const mk = make && !c.pl ? { ...(c.sys.ailment ? { ail: "ailment" } : {}), ...(c.sys.gauge ? { gauge: "gauge" } : {}), ...(c.sys.craft ? { recipe: "recipe" } : {}), ...(c.sys.pet ? { pet: "pet" } : {}), mpc: "mpc", place: "place", ...(c.be ? { flag: "flag" } : {}) } as const : make ? ({ place: "place", flag: "flag" } as const) : null;
  return { ...fxPicks(c), ...(mk && make ? { make: Object.fromEntries(Object.entries(mk).map(([k, kind]) => [k, (n: string) => make(kind as MakeKind, n)])) } : {}) };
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
  const l = labelOf(f, c, d);
  const body = (() => {
    switch (f.t) {
      case "txt": case "area":
        return <CountField label={l} value={typeof v === "string" ? v : ""} max={f.max} onChange={to} rows={f.t === "area" ? 3 : undefined} placeholder={f.ph} hint={f.hint} err={err} testId={tid} />;
      case "num":
        return f.opt ? (
          <div className={styles.opt}>
            <TextNum label={`${l}${f.u ? ` (${unit(f.u, c)})` : ""}`} value={v === null || v === undefined ? "" : String(v)} max={String(f.max).length} onChange={(x) => to(x === "" ? null : Math.min(f.max, Number(x)))} testId={tid} />
          </div>
        ) : (
          <Step label={l} value={typeof v === "number" ? v : (f.d ?? f.min)} min={f.min} max={f.max} unit={unit(f.u, c)} onChange={to} testId={tid} />
        );
      case "seg":
        return (
          <div>
            <p className={styles.lab}>{l}</p>
            <Segs label={l} items={f.opts} value={String(v)} onPick={to} testId={tid} />
          </div>
        );
      case "tgl": {
        const off = f.off?.(d, c) ?? "";
        const on = off ? f.k === "noSell" : v === true;
        const yes = f.k === "give";
        const sub = typeof f.sub === "function" ? f.sub(d, c) : f.sub;
        return (
          <div>
            <p className={styles.lab}>{l}</p>
            <Segs label={l} items={[["1", yes ? LT.yes : LT.on], ["0", yes ? LT.no : LT.off]]} value={on ? "1" : "0"} off={() => !!off} onPick={(x) => (x === "1") !== on && set({ ...put(d, f.k, x === "1"), ...(x === "1" ? f.fill?.(d, c) : undefined) })} testId={tid} />
            {off || sub ? <p className={world.small}>{off || sub}</p> : null}
          </div>
        );
      }
      case "dd": {
        const list = options(f.src, c, d);
        if (byName(f.src))
          return (
            <div>
              <p className={styles.lab}>{l}</p>
              <NamePick label={l} value={String(v ?? "")} options={list} onPick={to} clear={!f.need} none={f.none} bad={!!err} mk={mkOf(f.src, c, make, d)} testId={tid} />
            </div>
          );
        const now = String(v ?? "");
        return (
          <div className={styles.one}>
            {/* 스킬의 주인은 만들 때 한 번만 */}
            <PickBox label={l} value={now} onChange={to} testId={tid} off={kind === "skill" && f.k === "owner" && !fresh}>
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
        // 탄환 분류가 없는 세계에는 고를 것이 없어요(장소는 없어도 그 자리에서 만들 수 있어요 — W9-③)
        const can = f.src === "ammo" ? c.lists.cats.some((x) => x.m === "ammo") : list.length > 0 || f.src === "places" || f.src === "places+" || f.src === "camps";
        const left = list.filter((o) => !on.includes(o.id));
        return (
          <div data-testid={tid}>
            <p className={styles.lab}>{l}</p>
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
            {can ? on.length < f.max ? <NamePick label={l} value="" options={left} onPick={(x) => x && to([...on, x])} mk={mkOf(f.src, c, make)} testId={`${tid}-pick`} /> : null : <p className={world.small}>{f.none}</p>}
          </div>
        );
      }
      case "amt":
        return <AmtField label={l} hint={f.hint} v={v} set={to} testId={tid} />;
      case "pic":
        return <ShotField label={l} empty={LT.noPic} hint={f.hint} file={typeof v === "string" ? v : null} fit={d[`${f.k}_fit`]} frame={f.frame} set={(file, fit) => set(withFit(d, f.k, file, fit))} testId={tid} />;
      case "back":
        return f.plain ? (
          <PicField label={l} empty={PE.noPic} hint={f.hint ?? ""} value={typeof v === "string" ? { file: v } : null} slots={[{ key: "pic", label: l, ratio: null }]} crops={{}} onPick={(img) => "file" in img && to(img.file)} onDrop={() => to(null)} testId={tid} />
        ) : (
          <BackField label={l} hint={f.hint} file={v} at={d[`${f.k}_at`]} set={(file, fit) => set({ ...d, [f.k]: file, [`${f.k}_at`]: fit })} testId={tid} />
        );
      case "backs": {
        const [files, fits] = [(v ?? {}) as Raw, (d[`${f.k}_at`] ?? {}) as Raw];
        return (
          <div className={styles.backs}>
            <p className={styles.lab}>{l}</p>
            {c.tz.map((n, i) => (
              <BackField key={i} label={n} file={files[i]} at={fits[i]} set={(file, fit) => set({ ...d, [f.k]: withKey(files, i, file), [`${f.k}_at`]: withKey(fits, i, file && Object.keys(fit).length ? fit : null) })} testId={`${tid}-${i}`} />
            ))}
          </div>
        );
      }
      case "col": {
        const now = typeof v === "string" ? v : null;
        return (
          <div data-testid={tid}>
            <p className={styles.lab}>{l}</p>
            <div className={styles.btns}>
              <Segs label={l} items={[["0", f.none], ["1", PE.ownColor]]} value={now ? "1" : "0"} onPick={(x) => (x === "1") !== !!now && to(x === "1" ? f.base(d, c) : null)} testId={`${tid}-own`} />
              {now ? <input type="color" className={styles.color} value={now} aria-label={l} onChange={(e) => to(e.target.value.toLowerCase())} data-testid={`${tid}-pick`} /> : null}
            </div>
          </div>
        );
      }
      case "rows":
        return <RowsField f={f} v={v} d={d} c={c} id={id} kind={kind} set={(x) => { const next = put(d, f.k, x); set(f.follow ? f.follow(d, next) : next); }} make={make} testId={tid} />;
      case "parts":
        return <PartsField label={l} v={v} set={to} testId={tid} />;
      case "conds":
        return <CondField label={l} list={v} max={f.max} char={f.char} c={c} set={to} make={make} testId={tid} />;
      case "eff":
        return <EffField f={f} d={d} c={c} id={id} kind={kind} set={set} make={make} testId={tid} />;
    }
  })();
  const own = f.t === "back" || f.t === "txt" || f.t === "area" || f.t === "pic" || f.t === "amt";
  return (
    <div className={styles.field} data-bad={err ? "1" : undefined}>
      {body}
      {!own && f.hint ? <p className={world.small}>{f.hint}</p> : null}
      {err && f.t !== "txt" && f.t !== "area" ? <p className={world.err}>{err}</p> : null}
    </div>
  );
}

/** 배경 그림 한 장 — PC · 폰 화면에 따로 맞춤(세계의 배경과 같은 창) */
function BackField({ label, hint, file, at: raw, set, testId }: { label: string; hint?: string; file: unknown; at: unknown; set: (file: string | null, fit: Raw) => void; testId: string }) {
  const now = typeof file === "string" && file ? file : null;
  const fit = backPic(now ?? "", raw);
  const to = (f: string, c: Record<string, Crop>) => {
    const { file: _f, ...rest } = backPic(f, c);
    void _f;
    set(f, rest);
  };
  return <PicField label={label} empty={PE.noPic} hint={hint ?? ""} value={now ? { file: now } : null} slots={[{ key: "pc", label: ST.back.pc, ratio: BACK_RATIO.pc }, { key: "mob", label: ST.back.mob, ratio: BACK_RATIO.mob }]} crops={{ pc: fit.pc ?? DEFAULT_CROP, mob: fit.mob ?? DEFAULT_CROP }} onPick={(img, c) => ("file" in img ? to(img.file, c) : undefined)} onDrop={() => set(null, {})} testId={testId} />;
}
/** 한 칸만 바꾼 묶음(null이면 그 칸을 빼요) */
const withKey = (o: Raw, k: number, v: unknown): Raw => {
  const { [String(k)]: _was, ...rest } = o;
  void _was;
  return v === null ? rest : { ...rest, [String(k)]: v };
};

function EffField({ f, d, c, id, kind, set, make, testId }: { f: Extract<Field, { t: "eff" }>; d: Raw; c: ListCtx; id: string; kind?: ListKind; set: (d: Raw) => void; make: Make; testId: string }) {
  const [g, setG] = useState(0);
  const own = at(d, f.k);
  const byG = f.byG && Array.isArray(d[f.byG]) ? (d[f.byG] as unknown[][]) : null;
  const names = c.grades.length ? c.grades : (byG?.map((_, i) => `${i + 1}`) ?? []);
  const at0 = Math.min(g, Math.max(0, names.length - 1));
  const list = byG ? (byG[at0] ?? []) : Array.isArray(own) ? own : [];
  // 등급은 제작 등급을 켠 세계에서만(이미 나눠 둔 것은 볼 수 있어요) · 배우기 아이템은 등급이 없어요
  const can = !!f.byG && (byG !== null || (c.grades.length > 0 && c.method(d.cat) !== "learn"));
  const put1 = (l: unknown[]) => (byG && f.byG ? set({ ...d, [f.byG]: names.map((_, i) => (i === at0 ? l : (byG[i] ?? []))) }) : set(put(d, f.k, l)));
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
