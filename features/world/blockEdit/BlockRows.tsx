"use client";
/** 순서 목록(시안 10-1 가운데) — 위에서 아래로 · 갈래는 들여 써요. 번호는 이 진입 안의 차례예요. 길어지면 이 칸 안에서 넘겨 봐요 */
import { useRef } from "react";
import { Icon } from "@/components/icons/Icon";
import type { Mark } from "@/lib/world/blockEdit/check";
import { count, ends, inner, type EBlock, type Slot, ROOT } from "@/lib/world/blockEdit/form";
import { forkSay, sumBlock, waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS } from "@/lib/world/blockEdit/spec";
import type { ListCtx } from "@/lib/world/lists/spec";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import { BlockTools, Ghost, Grip, type Act } from "./BlockTools";
import base from "./blockEdit.module.css";
import css from "./blockView.module.css";
import { isOver, useBlockDrag, type Over } from "./useBlockDrag";

/** 순서 목록과 흐름도가 똑같이 받는 것 */
export type ViewProps = { list: readonly EBlock[]; c: ListCtx; marks: ReadonlyMap<string, Mark[]>; sel: string; pick: (id: string) => void; add: (s: Slot, i: number) => void; act: (b: EBlock, how: Act) => void; drop: (id: string, o: Over) => void };
type Props = ViewProps & { paste: ((s: Slot, i: number) => void) | null; folded: ReadonlySet<string>; fold: (id: string) => void };
type Inner = Props & { held: string; over: Over | null };

export function BlockRows(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const d = useBlockDrag(box, ghost, p.list, p.drop);
  return (
    <div ref={box} className={css.rows} data-view-box="1" data-drag={d.id ? "1" : undefined} data-testid="block-rows" {...d.on}>
      {p.list.length ? null : <p className={css.none}>{BE.empty}</p>}
      <Chain {...p} held={d.id} over={d.over} slot={ROOT} from={1} depth={0} />
      <Ghost at={ghost} list={p.list} id={d.id} over={d.over} />
    </div>
  );
}
function Chain({ slot, from, depth, ...p }: Inner & { slot: Slot; from: number; depth: number }) {
  const nums = p.list.map((_, i) => from + count(p.list.slice(0, i)));
  const end = p.list.length;
  return (
    <>
      <ol className={css.chain}>
        {p.list.map((b, i) => <Row key={b.id} {...p} b={b} no={nums[i]!} depth={depth} slot={slot} i={i} n={end} />)}
      </ol>
      <div className={css.adds} data-drop="at" data-in={slot.in} data-k={slot.k} data-i={end} data-here={isOver(p.over, slot, end) ? "1" : undefined}>
        <button type="button" className={css.addr} data-main={slot.in ? undefined : "1"} onClick={() => p.add(slot, end)} data-testid="block-add-here">{slot.in ? BE.addHere : BE.add}</button>
        {p.paste ? <button type="button" className={css.addr} data-paste="1" onClick={() => p.paste!(slot, end)} data-testid="block-paste">{BE.pasteHere}</button> : null}
      </div>
    </>
  );
}
function Row({ b, no, depth, slot, i, n: len, ...p }: Inner & { b: EBlock; no: number; depth: number; slot: Slot; i: number; n: number }) {
  const marks = p.marks.get(b.id) ?? [];
  const bad = marks.some((m) => !m.ask);
  const shut = p.folded.has(b.id);
  let n = no + 1;
  return (
    <li data-here={isOver(p.over, slot, i) ? "1" : undefined} data-held={p.held === b.id ? "1" : undefined}>
      <div className={css.line}>
        <span className={css.no}>{no}</span>
        <div className={css.card} data-bid={b.id} data-drop="half" data-in={slot.in} data-k={slot.k} data-i={i} data-on={p.sel === b.id ? "1" : undefined} data-bad={bad ? "1" : undefined}>
          <i className={base.cat} data-cat={BLOCKS[b.t].cat} aria-hidden="true" />
          <Grip />
          <button type="button" className={css.block} aria-pressed={p.sel === b.id} data-bad={bad ? "1" : undefined} data-ask={marks.length && !bad ? "1" : undefined} onClick={() => p.pick(b.id)} data-testid="block-row" data-t={b.t}>
            <b>{BLOCK_NAME[b.t][0]}</b>
            <span>{sumBlock(b, p.c)}</span>
            {waitSay(b) ? <em>{b.t === "pause" ? BE.badge.rest : BE.badge.wait}</em> : null}
            {marks.length ? <em data-bad="1" title={marks[0]!.why}>{bad ? BE.badge.bad : BE.badge.ask}</em> : null}
          </button>
          <BlockTools b={b} first={i === 0} last={i === len - 1} act={p.act} />
        </div>
        {b.br.length ? <button type="button" className={css.foldBtn} aria-expanded={!shut} aria-label={shut ? BE.unfoldBr : BE.foldBr} onClick={() => p.fold(b.id)} data-testid="block-fold"><Icon name={shut ? "chevronDown" : "chevronUp"} size={16} /></button> : null}
      </div>
      {b.br.length && shut ? <button type="button" className={css.foldSay} onClick={() => p.fold(b.id)}>{BE.folded(b.br.length, inner(b))}</button> : null}
      {b.br.length && !shut
        ? b.br.map((x) => {
            const from = n;
            n += count(x.ch);
            const over = ends(x.ch);
            return (
              <div key={x.k} className={css.fork} data-deep={depth >= 3 ? "1" : undefined} data-testid="block-fork" data-k={x.k}>
                <p className={css.forkName} data-drop="at" data-in={b.id} data-k={x.k} data-i={0}>{forkSay(b, x.k)}</p>
                <Chain {...p} list={x.ch} slot={{ in: b.id, k: x.k }} from={from} depth={depth + 1} />
                <p className={css.tail} data-end={over ? "1" : undefined}>{over ? BE.tail.end : b.t === "timer" ? BE.tail.after : BE.tail.join}</p>
              </div>
            );
          })
        : null}
    </li>
  );
}
