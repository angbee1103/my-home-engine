"use client";
/** 진입 하나 — 가운데(설정 · 순서 목록 · 흐름도)와 오른쪽(고른 블록의 칸). 블록 넣기 · 복사 · 옮기기 · 지우기가 여기서 일어나요 */
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { Mark } from "@/lib/world/blockEdit/check";
import { count, cut, has, inner, insert, locate, mapBlock, mapSlot, moveTo, renew, type EBlock, type EntryOpen, type Slot } from "@/lib/world/blockEdit/form";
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
import { BlockRows, type ViewProps } from "./BlockRows";
import type { Act } from "./BlockTools";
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
    return b ? BE.pick.in(forkSay(b, s.k)) : i >= e.blocks.length ? BE.pick.end : BE.pick.top;
  };
  const open = (s: Slot, i: number, say = where(s, i)) => setSlot({ s, i, say });
  const addOne = (t: BlockKind) => {
    if (!slot) return;
    const b = newBlock(t, newId(), dr.ctx);
    put(insert(e.blocks, slot.s, slot.i, b));
    setSlot(null);
    pick(b.id);
  };
  /** 붙인 것 고르기 — 한 칸씩 보는 폭에서는 아래 판이 올라와 가리니 고르지 않아요 */
  const pasted = (id: string) => (matchMedia("(max-width: 900px)").matches ? undefined : pick(id));
  const paste = (s: Slot, i: number) => {
    if (!clip) return;
    setSlot(null);
    if (clip.how === "copy") {
      const b = renew(clip.b, newId);
      put(insert(e.blocks, s, i, b));
      toast.show(BE.pasted);
      return pasted(b.id);
    }
    const from = clip.from === e.id ? e : dr.list.find((x) => x.id === clip.from);
    const was = from && locate(from.blocks, clip.b.id);
    setClip(null);
    if (!from || !was) return toast.show(BE.clip.lost);
    if (from === e) {
      if (s.in && has(was.b, s.in)) return toast.show(BE.clip.inSelf);
      const next = moveTo(e.blocks, was.b.id, s, i);
      if (next) put(next);
    } else dr.putAll([{ open: from, patch: { blocks: cut(from.blocks, was.b.id) } }, { open: e, patch: { blocks: insert(e.blocks, s, i, was.b) } }]);
    toast.show(BE.moved);
    pasted(was.b.id);
  };
  const del = (b: EBlock) => {
    const run = () => (put(cut(e.blocks, b.id)), sel && has(b, sel) ? pick("") : null, toast.show(BE.deleted));
    if (inner(b)) ask(BE.ask.del(BLOCK_NAME[b.t][0], inner(b)), BE.ask.yes, run);
    else run();
  };
  const body = useRef<HTMLElement>(null);
  /** 방금 ↑ ↓로 옮긴 블록의 단추 — 줄이 옮겨 가도 같은 단추를 이어서 누를 수 있게 */
  const again = useRef<{ id: string; how: Act } | null>(null);
  const clipIt = (how: Clip["how"], b: EBlock) => {
    setClip({ how, b, from: e.id });
    toast.show(how === "copy" ? BE.clip.copied : BE.clip.picked);
  };
  const act = (b: EBlock, how: Act) => {
    const x = locate(e.blocks, b.id);
    if (!x) return;
    if (how === "after") return open(x.slot, x.i + 1, BE.pick.after(BLOCK_NAME[b.t][0]));
    if (how === "del") return del(b);
    if (how === "copy") return clipIt("copy", b);
    again.current = { id: b.id, how };
    const by = how === "up" ? -1 : 1;
    put(shifted(e.blocks, x.slot, x.i, by));
  };
  const drop: ViewProps["drop"] = (id, o) => {
    const next = moveTo(e.blocks, id, o.s, o.i);
    if (!next) return;
    put(next);
    toast.show(BE.moved);
  };
  useEffect(() => {
    const a = again.current;
    again.current = null;
    if (!a) return;
    const card = body.current?.querySelector(`[data-bid="${CSS.escape(a.id)}"]`);
    void card?.scrollIntoView({ block: "nearest", inline: "nearest" });
    card?.querySelector<HTMLElement>(`[data-how="${a.how}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }, [e.blocks]);
  // 고른 블록이 칸 밖에 있으면(확인할 것에서 왔을 때) 보이게
  useEffect(() => {
    if (sel) void body.current?.querySelector(`[data-bid="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [sel, view]);
  const fold = (id: string) => setFolded((f) => new Set(f.has(id) ? [...f].filter((x) => x !== id) : [...f, id]));
  /** 문제로 바로 — 설정의 것이면 설정을 펴요 */
  const see = (m: Mark) => {
    setSeeAll(false);
    if (m.b) {
      // 접은 갈래 안에 있으면 펴요
      setFolded((f) => new Set([...f].filter((id) => { const b = locate(e.blocks, id)?.b; return b && !(id !== m.b && has(b, m.b!)); })));
      return pick(m.b);
    }
    setOpenSet(true);
  };
  const delE = () => ask(BE.ask.delE(e.n, count(e.blocks)), BE.ask.yes, () => (dr.del(e), ed && !ed.was ? go(null) : null));
  const full = dr.list.length >= WORLD_SIZE.entries;
  const views: ViewProps = { list: e.blocks, c: dr.ctx, marks: byB, sel, pick, add: open, act, drop };

  return (
    <>
      <section ref={body} className={gm.item} aria-label={BE.title} data-testid="entry-pane">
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
          <div className={`${gm.scroll} ${openSet ? "" : css.fit}`}>
            {e.draft ? (
              <div className={`${gm.strip} ${styles.draft}`} data-testid="entry-draft">
                <p>{BE.draftSay}</p>
                <Button onClick={() => dr.put(e, { draft: false })} data-testid="entry-draft-off">{BE.draftDone}</Button>
              </div>
            ) : null}
            <EntryForm dr={dr} e={e} marks={marks} make={make} open={openSet} setOpen={setOpenSet} />
            <div className={css.deck} data-testid="block-deck">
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
            </div>
            {view === "list" ? <BlockRows {...views} paste={clip ? paste : null} folded={folded} fold={fold} /> : <FlowView {...views} />}
          </div>
        )}
      </section>
      {ed?.del || e.lazy ? null : (
        <BlockPanel
          key={at?.b.id ?? ""} b={at?.b ?? null} c={dr.ctx} marks={marks} make={make} ask={ask} close={() => pick("")}
          set={(b, key) => put(mapBlock(e.blocks, b.id, () => b), key)}
          mv={{
            first: !at || at.i === 0, last: !at || at.i === at.list.length - 1,
            shift: (by) => at && put(shifted(e.blocks, at.slot, at.i, by)),
            clip: (how) => at && (clipIt(how, at.b), pick("")),
            after: () => at && act(at.b, "after"),
            del: () => at && del(at.b),
          }}
        />
      )}
      {slot ? <BlockPick where={slot.say} c={dr.ctx} paste={clip ? () => paste(slot.s, slot.i) : null} onPick={addOne} onClose={() => setSlot(null)} /> : null}
    </>
  );
}

/** 그 줄의 i번째를 위나 아래로 한 칸 */
const shifted = (l: readonly EBlock[], s: Slot, i: number, by: number) =>
  mapSlot(l, s, (ch) => {
    const x = ch.filter((_, j) => j !== i);
    return [...x.slice(0, i + by), ch[i]!, ...x.slice(i + by)];
  });

/** 블록이 아주 많은 세계 — 진입을 열 때 받아요 */
function Lazy({ load }: { load: () => Promise<boolean> }) {
  const [fail, setFail] = useState(false);
  const get = useEffectEvent(() => void load().then((ok) => setFail(!ok)));
  useEffect(() => get(), []);
  return fail ? <div className={gm.none}><Button onClick={() => (setFail(false), void load().then((ok) => setFail(!ok)))}>{BE.lazyFail}</Button></div> : <p className={gm.none}>{BE.lazy}</p>;
}
