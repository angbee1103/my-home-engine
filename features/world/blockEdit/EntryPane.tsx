"use client";
/** 진입 하나 — 가운데(설정 · 순서 목록 · 흐름도)와 오른쪽(고른 블록의 칸). 블록 넣기 · 복사 · 옮기기 · 지우기가 여기서 일어나요 */
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { Mark } from "@/lib/world/blockEdit/check";
import { count, cut, has, inner, insert, locate, mapBlock, mapSlot, renew, type EBlock, type EntryOpen, type Slot } from "@/lib/world/blockEdit/form";
import { forkSay } from "@/lib/world/blockEdit/say";
import { newBlock } from "@/lib/world/blockEdit/spec";
import type { BlockKind } from "@/lib/world/engine/blocks";
import { WORLD_SIZE } from "@/lib/world/limits";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import gm from "../gm/gm.module.css";
import { BackBar } from "../lists/EditPane";
import type { Make } from "../lists/FieldView";
import styles from "../lists/lists.module.css";
import css from "./blockEdit.module.css";
import { BlockPanel } from "./BlockPanel";
import { BlockPick } from "./BlockPick";
import { BlockRows } from "./BlockRows";
import { EntryForm } from "./EntryForm";
import { FlowView } from "./FlowView";
import type { AskThen } from "./OwnFields";
import { newId, type BlockDraft } from "./useBlockDraft";

/** 복사한 것은 그때의 모양 그대로 · 옮길 것은 어디에 있는 무엇인지만(붙일 때 그 자리에서 빼요) */
export type Clip = { how: "copy" | "move"; b: EBlock; from: string };
type Props = { dr: BlockDraft; e: EntryOpen; view: "list" | "flow"; setView: (v: "list" | "flow") => void; sel: string; pick: (id: string) => void; go: (id: string | null) => void; clip: Clip | null; setClip: (c: Clip | null) => void; make: Make; ask: AskThen; /** 설정 칸을 펴 둔 채로(새 진입 · 고칠 것이 설정에 있을 때) */ openSet: boolean; setOpenSet: (o: boolean) => void };

export function EntryPane({ dr, e, view, setView, sel, pick, go, clip, setClip, make, ask, openSet, setOpenSet }: Props) {
  const toast = useToast();
  const ed = dr.edits[e.id];
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [slot, setSlot] = useState<{ s: Slot; i: number; say: string } | null>(null);
  const [seeAll, setSeeAll] = useState(false);
  const marks = dr.marksOf(e);
  const byB = useMemo(() => {
    const m = new Map<string, Mark[]>();
    for (const x of marks) if (x.b) m.set(x.b, [...(m.get(x.b) ?? []), x]);
    return m;
  }, [marks]);
  const at = sel ? locate(e.blocks, sel) : null;
  const put = (blocks: EBlock[], key?: string) => dr.put(e, { blocks }, key);

  const where = (s: Slot, i: number): string => {
    const b = s.in ? locate(e.blocks, s.in)?.b : null;
    return b ? BE.pick.in(forkSay(b, s.k)) : i >= e.blocks.length ? BE.pick.end : BE.pick.after;
  };
  const open = (s: Slot, i: number, say = where(s, i)) => setSlot({ s, i, say });
  const addOne = (t: BlockKind) => {
    if (!slot) return;
    const b = newBlock(t, newId(), dr.ctx);
    put(insert(e.blocks, slot.s, slot.i, b));
    setSlot(null);
    pick(b.id);
  };
  const paste = (s: Slot, i: number) => {
    if (!clip) return;
    setSlot(null);
    if (clip.how === "copy") {
      const b = renew(clip.b, newId);
      put(insert(e.blocks, s, i, b));
      toast.show(BE.pasted);
      return pick(b.id);
    }
    const from = clip.from === e.id ? e : dr.list.find((x) => x.id === clip.from);
    const was = from && locate(from.blocks, clip.b.id);
    setClip(null);
    if (!from || !was) return toast.show(BE.clip.lost);
    if (from === e) {
      if (s.in && has(was.b, s.in)) return toast.show(BE.clip.inSelf);
      // 같은 줄에서 앞의 것을 빼면 자리가 하나 당겨져요
      const to = was.slot.in === s.in && was.slot.k === s.k && was.i < i ? i - 1 : i;
      put(insert(cut(e.blocks, was.b.id), s, to, was.b));
    } else dr.putAll([{ open: from, patch: { blocks: cut(from.blocks, was.b.id) } }, { open: e, patch: { blocks: insert(e.blocks, s, i, was.b) } }]);
    toast.show(BE.moved);
    pick(was.b.id);
  };
  const del = (b: EBlock) => {
    const run = () => (put(cut(e.blocks, b.id)), pick(""), toast.show(BE.deleted));
    if (inner(b)) ask(BE.ask.del(BLOCK_NAME[b.t][0], inner(b)), BE.ask.yes, run);
    else run();
  };
  const fold = (id: string) => setFolded((f) => new Set(f.has(id) ? [...f].filter((x) => x !== id) : [...f, id]));
  /** 문제로 바로 — 설정의 것이면 설정을 펴요 */
  const see = (m: Mark) => {
    setSeeAll(false);
    if (m.b) return pick(m.b);
    setOpenSet(true);
  };
  const delE = () => ask(BE.ask.delE(e.n, count(e.blocks)), BE.ask.yes, () => (dr.del(e), ed && !ed.was ? go(null) : null));
  const full = dr.list.length >= WORLD_SIZE.entries;

  return (
    <>
      <section className={gm.item} aria-label={BE.title} data-testid="entry-pane">
        <BackBar title={e.n || LT.why.empty} back={() => go(null)}>
          {ed?.del ? <Button onClick={() => dr.undel(e.id)} data-testid="entry-undo">{BE.undo}</Button> : e.lazy ? null : (
            <>
              <Button disabled={full} onClick={() => go(dr.copy(e))} data-testid="entry-copy">{BE.copyE}</Button>
              {e.draft ? null : <Button onClick={() => dr.put(e, { draft: true })} data-testid="entry-draft-on">{BE.draftOn}</Button>}
              <Button tone="danger" onClick={delE} data-testid="entry-del">{BE.delE}</Button>
            </>
          )}
        </BackBar>
        {ed?.del ? <p className={gm.strip} data-bad="1">{BE.goneSay}</p> : e.lazy ? <Lazy key={e.id} load={() => dr.load(e.id)} /> : (
          <div className={gm.scroll}>
            {e.draft ? (
              <div className={`${gm.strip} ${styles.draft}`} data-testid="entry-draft">
                <p>{BE.draftSay}</p>
                <Button onClick={() => dr.put(e, { draft: false })} data-testid="entry-draft-off">{BE.draftDone}</Button>
              </div>
            ) : null}
            <EntryForm dr={dr} e={e} marks={marks} make={make} open={openSet} setOpen={setOpenSet} />
            <div className={css.bar}>
              <b>{BE.blocks(count(e.blocks))}</b>
              {marks.length ? <Button aria-expanded={seeAll} onClick={() => setSeeAll(!seeAll)} data-testid="block-issues">{(marks.some((m) => !m.ask) ? BE.fixes : BE.asks)(marks.length)}</Button> : null}
              <i className={gm.sp} aria-hidden="true" />
              <div className={styles.btns} role="group" aria-label={BE.blocks(count(e.blocks))}>
                {(["list", "flow"] as const).map((k) => <Button key={k} aria-pressed={view === k} onClick={() => setView(k)} data-testid={`view-${k}`}>{BE.view[k]}</Button>)}
              </div>
            </div>
            {seeAll && marks.length ? (
              <ul className={css.issues} data-testid="block-issue-list">
                {marks.map((m, i) => {
                  const b = m.b ? locate(e.blocks, m.b)?.b : null;
                  return <li key={i}><Button data-bad={m.ask ? undefined : "1"} onClick={() => see(m)}>{b ? BLOCK_NAME[b.t][0] : BE.set} — {m.why}</Button></li>;
                })}
              </ul>
            ) : null}
            {clip ? (
              <div className={`${gm.strip} ${styles.draft}`} data-testid="block-clip">
                <p>{BE.clip[clip.how](BLOCK_NAME[clip.b.t][0], count([clip.b]))}</p>
                <Button onClick={() => setClip(null)}>{BE.clip.stop}</Button>
              </div>
            ) : null}
            {view === "list" ? <BlockRows list={e.blocks} c={dr.ctx} marks={byB} sel={sel} pick={pick} add={open} paste={clip ? paste : null} folded={folded} fold={fold} /> : <FlowView list={e.blocks} c={dr.ctx} marks={byB} sel={sel} pick={pick} />}
          </div>
        )}
      </section>
      {ed?.del || e.lazy ? null : (
        <BlockPanel
          key={at?.b.id ?? ""} b={at?.b ?? null} c={dr.ctx} marks={marks} make={make} ask={ask} close={() => pick("")}
          set={(b, key) => put(mapBlock(e.blocks, b.id, () => b), key)}
          mv={{
            first: !at || at.i === 0, last: !at || at.i === at.list.length - 1,
            shift: (by) => at && put(mapSlot(e.blocks, at.slot, (ch) => { const l = [...ch]; const [x] = l.splice(at.i, 1); l.splice(at.i + by, 0, x!); return l; })),
            clip: (how) => at && (setClip({ how, b: at.b, from: e.id }), pick(""), toast.show(how === "copy" ? BE.clip.copied : BE.clip.picked)),
            after: () => at && open(at.slot, at.i + 1, BE.pick.after),
            del: () => at && del(at.b),
          }}
        />
      )}
      {slot ? <BlockPick where={slot.say} c={dr.ctx} paste={clip ? () => paste(slot.s, slot.i) : null} onPick={addOne} onClose={() => setSlot(null)} /> : null}
    </>
  );
}

/** 블록이 아주 많은 세계 — 진입을 열 때 받아요 */
function Lazy({ load }: { load: () => Promise<boolean> }) {
  const [fail, setFail] = useState(false);
  const get = useEffectEvent(() => void load().then((ok) => setFail(!ok)));
  useEffect(() => get(), []);
  return fail ? <div className={gm.none}><Button onClick={() => (setFail(false), void load().then((ok) => setFail(!ok)))}>{BE.lazyFail}</Button></div> : <p className={gm.none}>{BE.lazy}</p>;
}
