"use client";
/** 순서 목록(시안 10-1 가운데) — 위에서 아래로 · 갈래는 들여 써요. 번호는 이 진입 안의 차례예요 */
import { Icon } from "@/components/icons/Icon";
import type { Mark } from "@/lib/world/blockEdit/check";
import { count, ends, inner, type EBlock, type Slot, ROOT } from "@/lib/world/blockEdit/form";
import { forkSay, sumBlock, waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS } from "@/lib/world/blockEdit/spec";
import type { ListCtx } from "@/lib/world/lists/spec";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import css from "./blockEdit.module.css";

type Props = { list: readonly EBlock[]; c: ListCtx; marks: ReadonlyMap<string, Mark[]>; sel: string; pick: (id: string) => void; add: (s: Slot, i: number) => void; paste: ((s: Slot, i: number) => void) | null; folded: ReadonlySet<string>; fold: (id: string) => void };

export function BlockRows(p: Props) {
  return (
    <div className={css.rows} data-testid="block-rows">
      {p.list.length ? null : <p className={css.none}>{BE.empty}</p>}
      <Chain {...p} slot={ROOT} from={1} depth={0} />
    </div>
  );
}
function Chain({ slot, from, depth, ...p }: Props & { slot: Slot; from: number; depth: number }) {
  const nums = p.list.map((_, i) => from + count(p.list.slice(0, i)));
  return (
    <>
      <ol className={css.chain}>
        {p.list.map((b, i) => <Row key={b.id} {...p} b={b} no={nums[i]!} depth={depth} />)}
      </ol>
      <div className={css.adds}>
        <button type="button" className={css.addr} data-main={slot.in ? undefined : "1"} onClick={() => p.add(slot, p.list.length)} data-testid="block-add-here">{slot.in ? BE.addHere : BE.add}</button>
        {p.paste ? <button type="button" className={css.addr} data-paste="1" onClick={() => p.paste!(slot, p.list.length)} data-testid="block-paste">{BE.pasteHere}</button> : null}
      </div>
    </>
  );
}
function Row({ b, no, depth, ...p }: Props & { b: EBlock; no: number; depth: number }) {
  const marks = p.marks.get(b.id) ?? [];
  const bad = marks.some((m) => !m.ask);
  const shut = p.folded.has(b.id);
  let n = no + 1;
  return (
    <li>
      <div className={css.line}>
        <span className={css.no}>{no}</span>
        <button type="button" className={css.block} aria-pressed={p.sel === b.id} data-bad={bad ? "1" : undefined} data-ask={marks.length && !bad ? "1" : undefined} onClick={() => p.pick(b.id)} data-testid="block-row" data-t={b.t}>
          <i className={css.cat} data-cat={BLOCKS[b.t].cat} aria-hidden="true" />
          <b>{BLOCK_NAME[b.t][0]}</b>
          <span>{sumBlock(b, p.c)}</span>
          {waitSay(b) ? <em>{b.t === "pause" ? BE.badge.rest : BE.badge.wait}</em> : null}
          {marks.length ? <em data-bad="1" title={marks[0]!.why}>{bad ? BE.badge.bad : BE.badge.ask}</em> : null}
        </button>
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
                <p className={css.forkName}>{forkSay(b, x.k)}</p>
                <Chain {...p} list={x.ch} slot={{ in: b.id, k: x.k }} from={from} depth={depth + 1} />
                <p className={css.tail} data-end={over ? "1" : undefined}>{over ? BE.tail.end : b.t === "timer" ? BE.tail.after : BE.tail.join}</p>
              </div>
            );
          })
        : null}
    </li>
  );
}
