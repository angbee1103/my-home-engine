"use client";
/** 블록에만 있는 칸들(W9-④ — lib/world/blockEdit/spec.ts의 Own) — 갈래와 엮인 줄 · 굵게와 색 · 개수 · 그림이나 영상 */
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { VIDEO_ACCEPT, uploadVideo, videoNote } from "@/components/common/media/video";
import { cntText } from "@/lib/world/blockEdit/check";
import { count, dropFork, fork, type EBlock } from "@/lib/world/blockEdit/form";
import { paint, retext } from "@/lib/world/blockEdit/rich";
import { rest } from "@/lib/world/blockEdit/say";
import type { Own } from "@/lib/world/blockEdit/spec";
import { RICH_COLORS, readRich, richText } from "@/lib/world/engine/blocks";
import { ENTRY_LIMITS as L, FLOW as FL, HAPPEN as H } from "@/lib/world/limits";
import { options } from "@/lib/world/lists/check";
import { labelOf, type ListCtx, type Raw } from "@/lib/world/lists/spec";
import { dieText } from "@/lib/world/rollRules";
import { BE } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import { PickBox } from "../fx/EffectLine";
import fx from "../fx/fx.module.css";
import { CondField } from "../lists/CondField";
import type { Make } from "../lists/FieldView";
import styles from "../lists/lists.module.css";
import { NamePick } from "../lists/NamePick";
import { mkOf } from "../lists/RowsField";
import { NumBox } from "../NumBox";
import { RichText } from "../play/RunCards";
import { Media } from "../play/Media";
import { ShotField, withFit } from "../ShotField";
import world from "../world.module.css";
import css from "./blockEdit.module.css";

const B = BE.b;
export type AskThen = (say: string, ok: string, go: () => void) => void;
type Props = { f: Own; b: EBlock; c: ListCtx; set: (b: EBlock, key?: string) => void; make: Make; ask: AskThen; err?: string; soft?: string };
const rowsOf = (x: unknown): Raw[] => (Array.isArray(x) ? (x as Raw[]) : []);
const str = (x: unknown) => (typeof x === "string" ? x : "");

export function OwnField({ f, b, c, set, make, ask, err, soft }: Props) {
  const v = b.v;
  const put = (o: Raw, key?: string) => set({ ...b, v: { ...v, ...o } }, key);
  const l = labelOf(f, c, v);
  const id = `bf-${f.k}`;
  /** 갈래가 딸린 줄 하나 빼기 — 안에 블록이 있으면 먼저 물어요 */
  const outRow = (k: string, i: number) => {
    const go = () => set(fork({ ...b, v: { ...v, [k]: (v[k] as unknown[]).filter((_, j) => j !== i), ...(b.t === "choice" ? { tdef: Math.max(0, Number(v.tdef) - (Number(v.tdef) >= i && Number(v.tdef) > 0 ? 1 : 0)) } : {}) }, br: dropFork(b, i) }));
    const n = count(b.br.find((x) => x.k === String(i))?.ch ?? []);
    if (n) ask(BE.ask.row(n), BE.ask.out, go);
    else go();
  };
  const addRow = (k: string, one: unknown) => set(fork({ ...b, v: { ...v, [k]: [...((v[k] as unknown[]) ?? []), one] } }));
  const row = (i: number, k: string, min: number, name: string, body: ReactNode) => (
    <li key={i} data-testid={`${id}-row`}>
      {body}
      <span className={styles.btns}>
        <Button aria-label={LT.rowDel(name, i + 1)} disabled={((v[k] as unknown[]) ?? []).length <= min} onClick={() => outRow(k, i)}>
          {LT.eff.del}
        </Button>
      </span>
    </li>
  );
  const body = (() => {
    switch (f.t) {
      case "rich": return <RichBox label={l} v={v.body} set={(x, key) => put({ body: x }, key)} />;
      case "shown": return <ShownBox label={l} v={v} set={put} />;
      case "opts": {
        const o = rowsOf(v.opts);
        const at = (i: number, x: Raw, key?: string) => put({ opts: o.map((y, j) => (j === i ? { ...y, ...x } : y)) }, key);
        return (
          <>
            <ul className={`${styles.rows} ${styles.cells}`}>
              {o.map((x, i) => {
                const cond = (x.c ?? null) as Raw | null;
                return row(i, "opts", 1, l, (
                  <>
                    <div className={styles.wide}>
                      <CountField label={B.opt(i + 1)} value={str(x.t)} max={L.opt} onChange={(t) => at(i, { t }, `opt${i}`)} testId={`${id}-t`} />
                    </div>
                    <div className={fx.f}>
                      <small>{B.optC}</small>
                      <NamePick label={`${B.optC} ${i + 1}`} value={str(cond?.name)} options={options("flags", c)} none={B.optAlways} clear onPick={(name) => at(i, { c: name ? { what: "flag", name, st: cond?.st ?? "on", cmp: "eq", val: 0 } : null })} mk={mkOf("flags", c, make)} testId={`${id}-c`} />
                    </div>
                    {cond ? <StPick v={str(cond.st)} set={(st) => at(i, { c: { ...cond, st } })} /> : null}
                  </>
                ));
              })}
            </ul>
            {o.length < L.opts.max ? <Button onClick={() => addRow("opts", { t: B.opt(o.length + 1), c: null })} data-testid={`${id}-add`}>{B.optAdd}</Button> : null}
          </>
        );
      }
      case "votes": {
        const o = (Array.isArray(v.opts) ? v.opts : []).map(str);
        return (
          <>
            <ul className={styles.rows}>
              {o.map((x, i) => row(i, "opts", 1, l, <CountField label={B.cand(i + 1)} value={x} max={FL.vote.opt} onChange={(t) => put({ opts: o.map((y, j) => (j === i ? t : y)) }, `cand${i}`)} testId={`${id}-t`} />))}
            </ul>
            {o.length < FL.vote.opts.max ? <Button onClick={() => addRow("opts", B.cand(o.length + 1))} data-testid={`${id}-add`}>{B.voteAdd}</Button> : null}
          </>
        );
      }
      case "probs": {
        const o = rowsOf(v.rows);
        return (
          <>
            <ul className={`${styles.rows} ${styles.cells}`}>
              {o.map((x, i) => row(i, "rows", 1, l, (
                <label className={fx.f}>
                  <small>{B.prob(i + 1)}</small>
                  <NumBox label={B.prob(i + 1)} value={Number(x.p) || 0} min={0} max={100} onSet={(p) => put({ rows: o.map((y, j) => (j === i ? { p } : y)) }, `p${i}`)} testId={`${id}-p`} />
                </label>
              )))}
            </ul>
            <p className={world.small}>{B.rest(rest(v))}</p>
            {o.length < L.probs.max ? <Button onClick={() => addRow("rows", { p: 10 })} data-testid={`${id}-add`}>{B.probAdd}</Button> : null}
          </>
        );
      }
      case "ans": {
        const o = (Array.isArray(v.ans) ? v.ans : []).map(str);
        const list = o.length ? o : [""];
        const to = (x: string[], key?: string) => put({ ans: x }, key);
        return (
          <>
            <ul className={styles.rows}>
              {list.map((x, i) => (
                <li key={i} data-testid={`${id}-row`}>
                  <CountField label={B.ans1(i + 1)} value={x} max={FL.puzzle.ansLen} onChange={(t) => to(list.map((y, j) => (j === i ? t : y)), `ans${i}`)} testId={`${id}-t`} />
                  {list.length > 1 ? <span className={styles.btns}><Button aria-label={LT.rowDel(l, i + 1)} onClick={() => to(list.filter((_, j) => j !== i))}>{LT.eff.del}</Button></span> : null}
                </li>
              ))}
            </ul>
            {list.length < FL.puzzle.ans.max ? <Button onClick={() => to([...list, ""])} data-testid={`${id}-add`}>{B.ansAdd}</Button> : null}
          </>
        );
      }
      case "foes": {
        const o = rowsOf(v.foes);
        const at = (i: number, x: Raw, key?: string) => put({ foes: o.map((y, j) => (j === i ? { ...y, ...x } : y)) }, key);
        return (
          <>
            <ul className={`${styles.rows} ${styles.cells}`}>
              {o.map((x, i) => (
                <li key={i} data-testid={`${id}-row`}>
                  <div className={fx.f}>
                    <small>{B.foe}</small>
                    <NamePick label={`${B.foe} ${i + 1}`} value={str(x.n)} options={options("foes", c)} onPick={(n) => at(i, { n })} mk={mkOf("foes", c, make)} testId={`${id}-n`} />
                  </div>
                  <CntBox label={B.foeN} aria={`${B.foeN} ${i + 1}`} v={x.c} set={(t) => at(i, { c: t }, `foe${i}`)} testId={`${id}-c`} />
                  <span className={styles.btns}>
                    <Button aria-label={LT.rowDel(l, i + 1)} onClick={() => put({ foes: o.filter((_, j) => j !== i) })}>{LT.eff.del}</Button>
                  </span>
                </li>
              ))}
            </ul>
            {o.length < H.foes ? <Button onClick={() => put({ foes: [...o, { n: "", c: "1" }] })} data-testid={`${id}-add`}>{B.foeAdd}</Button> : null}
          </>
        );
      }
      case "cnt": return <div className={styles.one}><CntBox label={l} v={v[f.k]} set={(t) => put({ [f.k]: t }, f.k)} testId={id} /></div>;
      case "die": return <div className={styles.one}><CntBox label={l} ph={B.diePh} v={v.dice && typeof v.dice === "object" ? dieText(v.dice as { n: number; m: number }) : str(v.dice)} set={(t) => put({ dice: t.trim() ? t : null }, f.k)} testId={id} /></div>;
      case "yt": return <CountField label={l} value={str(v.url)} max={H.bgmUrl} placeholder={B.urlPh} onChange={(url) => put({ url }, "url")} testId={id} />;
      case "clock":
        return (
          <label className={`${fx.f} ${styles.one}`}>
            <small>{l}</small>
            <input type="time" className={world.input} value={str(v.at)} onChange={(e) => put({ at: e.target.value }, "at")} data-testid={id} />
          </label>
        );
      case "cond": {
        const { memo, once, ...r } = v;
        return <CondField label={l} list={[r]} max={1} char solo c={c} set={(x) => set({ ...b, v: { memo, once, ...x[0] } }, "cond")} make={make} testId={id} />;
      }
      case "crit":
        return (
          <div className={styles.btns}>
            {(["great", "fumble"] as const).map((k) => {
              const br = b.br.find((x) => x.k === k);
              const flip = () => {
                const next = br ? b.br.filter((x) => x.k !== k) : [...b.br, { k, ch: [] }];
                set(fork({ ...b, v: { ...v, crit: next.some((x) => x.k === "great" || x.k === "fumble") }, br: next }));
              };
              return (
                <Button key={k} aria-pressed={!!br} disabled={!br && !c.be?.crit} onClick={() => (br && br.ch.length ? ask(BE.ask.crit(count(br.ch)), BE.ask.off, flip) : flip())} data-testid={`${id}-${k}`}>
                  {B[k]}
                </Button>
              );
            })}
          </div>
        );
      case "tdef":
        return (
          <div className={styles.one}>
            <PickBox label={l} value={String(v.tdef ?? 0)} onChange={(x) => put({ tdef: Number(x) })} testId={id}>
              {rowsOf(v.opts).map((o, i) => <option key={i} value={i}>{str(o.t) || B.opt(i + 1)}</option>)}
            </PickBox>
          </div>
        );
      case "face":
        return (
          <div className={styles.one}>
            <PickBox label={l} value={str(v.face)} onChange={(face) => put({ face })} testId={id}>
              <option value="">{B.faceNone}</option>
              {(c.be?.mpcs[str(v.mpc)]?.faces ?? []).map((n) => <option key={n} value={n}>{n}</option>)}
            </PickBox>
          </div>
        );
    }
  })();
  const named = ["rich", "yt", "clock", "cnt", "die", "cond", "tdef", "face", "shown"].includes(f.t);
  return (
    <div className={styles.field} data-bad={err ? "1" : undefined} data-ask={soft && !err ? "1" : undefined}>
      {named ? null : <p className={styles.lab}>{l}</p>}
      {body}
      {f.t === "crit" ? <p className={world.small}>{c.be?.crit ? B.critH : B.critOff}</p> : null}
      {f.hint ? <p className={world.small}>{f.hint}</p> : null}
      {err || soft ? <p className={err ? world.err : css.soft}>{err ?? soft}</p> : null}
    </div>
  );
}

function StPick({ v, set }: { v: string; set: (x: string) => void }) {
  return (
    <PickBox label={BE.turn.st} value={v === "off" ? "off" : "on"} onChange={set}>
      <option value="on">{BE.turn.isOn}</option>
      <option value="off">{BE.turn.isOff}</option>
    </PickBox>
  );
}
/** 숫자나 주사위(2 · 1d3 · 2d6+1) — 적는 글자 그대로 들고 있다가 저장할 때 읽어요 */
function CntBox({ label, aria, v, set, ph, testId }: { label: string; aria?: string; v: unknown; set: (t: string) => void; ph?: string; testId: string }) {
  return (
    <label className={fx.f}>
      <small>{label}</small>
      <input className={world.input} value={cntText(v)} placeholder={ph} aria-label={aria ?? label} autoComplete="off" maxLength={12} onChange={(e) => set(e.target.value)} data-testid={testId} />
    </label>
  );
}

/** 굵게 · 색 — 글은 보통 글 칸에서, 서식은 고른 글자에. 아래에 보이는 모양 */
function RichBox({ label, v, set }: { label: string; v: unknown; set: (x: unknown, key?: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const runs = readRich(v);
  const text = richText(runs);
  const mark = () => box.current && setSel([box.current.selectionStart, box.current.selectionEnd]);
  const dye = (how: Parameters<typeof paint>[3]) => {
    set(paint(runs, sel[0], sel[1], how));
    requestAnimationFrame(() => (box.current?.focus(), box.current?.setSelectionRange(sel[0], sel[1])));
  };
  const none = sel[0] === sel[1];
  return (
    <div className={css.rich}>
      <div className={css.richHead}>
        <span className={styles.lab}>{label}</span>
        <small>{[...text].length} / {L.body}</small>
      </div>
      <textarea
        ref={box} className={world.input} rows={5} aria-label={label} value={text} placeholder={B.bodyPh}
        onChange={(e) => (set(retext(runs, e.target.value.slice(0, L.body)), "body"), mark())} onSelect={mark} onKeyUp={mark} onPointerUp={mark} data-testid="bf-body"
      />
      <div className={styles.btns} role="group" aria-label={B.colors.point}>
        <Button disabled={none} onClick={() => dye({ b: true })} data-testid="bf-bold"><b>{B.bold}</b></Button>
        {RICH_COLORS.map((k) => <Button key={k} disabled={none} onClick={() => dye({ c: k })} data-testid={`bf-c-${k}`}><i className={css.dye} data-c={k} aria-hidden="true" /> {B.colors[k]}</Button>)}
        <Button disabled={none} onClick={() => dye(null)}>{B.plain}</Button>
      </div>
      {runs.some((r) => r.b || r.c) ? <div className={css.richSee} data-testid="bf-see"><small>{B.see}</small><p><RichText runs={runs} /></p></div> : null}
    </div>
  );
}

/** 그림 한 장이나 영상 하나 */
function ShownBox({ label, v, set }: { label: string; v: Raw; set: (o: Raw, key?: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const clip = v.clip as { file: string; w: number; h: number } | null | undefined;
  const pick = async (x: File | undefined) => {
    if (!x) return;
    setBusy(true);
    setErr("");
    const r = await uploadVideo(x).catch(() => ({ err: LT.fail }));
    setBusy(false);
    if ("err" in r) return setErr(r.err);
    if ("file" in r.ref) set({ pic: null, pic_fit: undefined, clip: { file: r.ref.file, w: r.w, h: r.h } });
  };
  return (
    <div className={css.shown} data-testid="bf-shown">
      {clip ? (
        <>
          <p className={styles.lab}>{label}</p>
          <Media list={[{ t: "video", ...clip }]} who={label} />
          <div className={styles.btns}><Button onClick={() => set({ clip: null })} data-testid="bf-clip-drop">{B.drop}</Button></div>
        </>
      ) : (
        <>
          <ShotField label={label} empty="" file={str(v.pic) || null} fit={v.pic_fit} set={(x, fit) => set({ pic_fit: undefined, ...withFit({}, "pic", x, fit) })} testId="bf-pic" />
          {v.pic ? null : (
            <div className={styles.btns}>
              <Button disabled={busy} onClick={() => file.current?.click()} data-testid="bf-clip">{busy ? B.clipUp : B.clip}</Button>
              <input ref={file} type="file" accept={VIDEO_ACCEPT} hidden onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ""))} data-testid="bf-clip-file" />
              <small>{videoNote()}</small>
            </div>
          )}
          {err ? <p className={world.err}>{err}</p> : null}
        </>
      )}
    </div>
  );
}
