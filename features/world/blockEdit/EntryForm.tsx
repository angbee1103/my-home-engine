"use client";
/** 진입 설정(시안 10-1 "지금 쓰는 곳") — 버튼 글 · 종류 · 언제 보이나 · 몇 번. 접으면 한 줄 요약 */
import { Button } from "@/components/common/Button";
import { ACTS } from "@/lib/world/engine/effects";
import type { Mark } from "@/lib/world/blockEdit/check";
import type { EntryOpen } from "@/lib/world/blockEdit/form";
import { sumEntry } from "@/lib/world/blockEdit/say";
import { ENTRY_KINDS, ENTRY_SYS, type EntryKind } from "@/lib/world/keys";
import { ENTRY_LIMITS as L } from "@/lib/world/limits";
import { options } from "@/lib/world/lists/check";
import type { Raw } from "@/lib/world/lists/spec";
import { BE, KIND_SAY } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import { ACT_NAME } from "@/lib/world/textTime";
import { CountField } from "../Field";
import { PickBox } from "../fx/EffectLine";
import gm from "../gm/gm.module.css";
import { CondField } from "../lists/CondField";
import type { Make } from "../lists/FieldView";
import styles from "../lists/lists.module.css";
import { NamePick } from "../lists/NamePick";
import { mkOf } from "../lists/RowsField";
import { Segs, Step } from "../set/parts";
import world from "../world.module.css";
import css from "./blockEdit.module.css";
import type { BlockDraft } from "./useBlockDraft";

const F = BE.f;
const O = BE.o;
type Props = { dr: BlockDraft; e: EntryOpen; marks: readonly Mark[]; make: Make; open: boolean; setOpen: (o: boolean) => void };
export function EntryForm({ dr, e, marks, make, open, setOpen }: Props) {
  const c = dr.ctx;
  const d = e.d;
  const mine = marks.filter((m) => !m.b);
  const at = (k: string) => mine.find((m) => m.k === k && !m.ask)?.why;
  const soft = (k: string) => (at(k) ? undefined : mine.find((m) => m.k === k && m.ask)?.why);
  const put = (o: Raw, key?: string) => dr.put(e, { d: { ...d, ...o } }, key);
  const note = (k: string) => { const s = at(k) ?? soft(k); return s ? <p className={at(k) ? world.err : css.soft} data-testid={`entry-mark-${k}`}>{s}</p> : null; };
  const acts = ACTS.filter((a) => c.rules.acts[a] > 0 || a === d.act);
  const kinds = ENTRY_KINDS.filter((k) => k === e.kind || !ENTRY_SYS[k] || c.sys[ENTRY_SYS[k]!]);
  const src = e.kind === "shop" ? ("shops" as const) : ("facs" as const);
  const opens = e.kind === "shop" || e.kind === "facility";
  const facN = c.names.facility.get(String(d.open))?.n;
  return (
    <section className={css.entry} aria-label={BE.set} data-testid="entry-form">
      <div className={css.entrySum}>
        <p>
          <small>{KIND_SAY[e.kind]} · {e.place ? (c.places.find((p) => p.id === e.place)?.n ?? LT.lost) : BE.all}</small>
          <span>{sumEntry(e, c)}</span>
        </p>
        {mine.some((m) => !m.ask) ? <em className={gm.mark} data-bad="1">{BE.badge.bad}</em> : mine.length ? <em className={gm.mark} data-bad="1">{BE.badge.ask}</em> : null}
        <Button aria-expanded={open} onClick={() => setOpen(!open)} data-testid="entry-set">{open ? BE.setClose : BE.setOpen}</Button>
      </div>
      {open ? (
        <div className={`${css.entryIn} ${styles.form}`}>
          <div className={styles.field} data-bad={at("n") ? "1" : undefined}>
            <CountField label={F.n} value={e.n} max={L.name} err={at("n")} onChange={(n) => dr.put(e, { n }, "n")} testId="entry-n" />
          </div>
          <div className={styles.field}>
            <p className={styles.lab}>{BE.moveTo}</p>
            <NamePick label={BE.moveTo} value={e.place ?? ""} options={options("places", c)} none={BE.all} clear onPick={(p) => dr.put(e, { place: p || null })} mk={mkOf("places", c, make)} bad={!!at("place")} testId="entry-place" />
            {note("place")}
          </div>
          <div className={`${styles.field} ${css.full}`}>
            <p className={styles.lab}>{F.kind}</p>
            <Segs label={F.kind} items={kinds.map((k) => [k, KIND_SAY[k]] as const)} value={e.kind} onPick={(k: EntryKind) => k !== e.kind && dr.put(e, { kind: k, d: { ...d, open: "" } })} testId="entry-kind" />
            <p className={world.small}>{BE.h.kind[e.kind]}</p>
            {note("kind")}
            {soft("gift") ? (
              <div className={css.giftRow}>
                <p className={css.soft}>{BE.gift}</p>
                <Button onClick={() => put({ noGift: true })} data-testid="entry-nogift">{BE.giftOff}</Button>
              </div>
            ) : null}
          </div>
          {opens ? (
            <div className={styles.field}>
              <p className={styles.lab}>{e.kind === "shop" ? F.openShop : F.openFac}</p>
              <NamePick label={e.kind === "shop" ? F.openShop : F.openFac} value={String(d.open ?? "")} options={options(src, c)} onPick={(x) => put({ open: x })} mk={mkOf(src, c, make)} bad={!!at("open")} testId="entry-open" />
              {note("open")}
            </div>
          ) : null}
          {c.tz.length ? (
            <div className={`${styles.field} ${styles.one}`}>
              <PickBox label={F.tod} value={String(d.tod ?? "")} onChange={(tod) => put({ tod })} testId="entry-tod">
                <option value="">{BE.anyTod}</option>
                {c.tz.map((n, i) => <option key={i} value={String(i)}>{n}</option>)}
              </PickBox>
              <p className={world.small}>{BE.h.tod}</p>
              {note("tod")}
            </div>
          ) : null}
          {acts.length ? (
            <div className={styles.field}>
              <div className={styles.one}>
                <PickBox label={F.act} value={String(d.act ?? "")} onChange={(act) => put({ act })} testId="entry-act">
                  <option value="">{BE.noAct}</option>
                  {acts.map((a) => <option key={a} value={a}>{ACT_NAME[a]}</option>)}
                </PickBox>
              </div>
              {d.act ? <Step label={F.actN} value={Number(d.actN) || 1} min={L.actN.min} max={L.actN.max} unit={BE.b.time1} onChange={(actN) => put({ actN }, "actN")} testId="entry-actn" /> : null}
              {note("act") ?? note("actN")}
            </div>
          ) : null}
          <div className={`${styles.field} ${css.full}`} data-bad={at("conds") ? "1" : undefined}>
            <CondField label={F.conds} list={d.conds} max={L.conds} char c={c} set={(conds) => put({ conds }, "conds")} make={make} testId="entry-conds" />
            {note("conds")}
          </div>
          {(Array.isArray(d.conds) && d.conds.length) || e.kind === "facility" ? (
            <div className={styles.field}>
              <p className={styles.lab}>{F.hide}</p>
              <Segs label={F.hide} items={O.hide} value={String(d.hide)} onPick={(hide) => put({ hide })} testId="entry-hide" />
              <p className={world.small}>{BE.h.hide}</p>
              {d.hide === "lock" ? <CountField label={F.lock} value={String(d.lock ?? "")} max={L.lock} placeholder={e.kind === "facility" && facN ? BE.h.lockFac(facN) : BE.b.lockPh} err={at("lock")} onChange={(lock) => put({ lock }, "lock")} testId="entry-lock" /> : null}
            </div>
          ) : null}
          <div className={styles.field}>
            <p className={styles.lab}>{F.cnt}</p>
            <Segs label={F.cnt} items={O.cnt} value={String(d.cnt)} onPick={(cnt) => put({ cnt })} testId="entry-cnt" />
            {d.cnt === "none" ? null : (
              <>
                <Step label={F.cntN} value={Number(d.cntN) || 1} min={L.cntN.min} max={L.cntN.max} unit={BE.b.time1} onChange={(cntN) => put({ cntN }, "cntN")} testId="entry-cntn" />
                <p className={styles.lab}>{F.cntBy}</p>
                <Segs label={F.cntBy} items={O.cntBy} value={String(d.cntBy)} onPick={(cntBy) => put({ cntBy })} testId="entry-cntby" />
              </>
            )}
            {d.cnt === "daily" ? (
              <>
                <p className={styles.lab}>{F.dayBase}</p>
                <Segs label={F.dayBase} items={O.dayBase} value={String(d.dayBase)} onPick={(dayBase) => put({ dayBase })} testId="entry-daybase" />
                <p className={world.small}>{BE.h.dayBase}</p>
              </>
            ) : null}
            {note("cntN")}
          </div>
        </div>
      ) : null}
    </section>
  );
}
