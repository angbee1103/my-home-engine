"use client";
/** 고른 블록의 칸(시안 10-1 오른쪽 · 폰은 아래에서 올라오는 판) — 목록 관리와 같은 칸(FieldView) + 블록에만 있는 칸(OwnField) */
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { Mark } from "@/lib/world/blockEdit/check";
import { count, fork, inner, type EBlock } from "@/lib/world/blockEdit/form";
import { waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS, isOwn, liveFields } from "@/lib/world/blockEdit/spec";
import type { ListCtx, Raw } from "@/lib/world/lists/spec";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import gm from "../gm/gm.module.css";
import { FieldView, type Make } from "../lists/FieldView";
import styles from "../lists/lists.module.css";
import world from "../world.module.css";
import css from "./blockEdit.module.css";
import { OwnField, type AskThen } from "./OwnFields";

export type Moves = { first: boolean; last: boolean; shift: (by: number) => void; clip: (how: "copy" | "move") => void; after: () => void; del: () => void };
type Props = { b: EBlock | null; c: ListCtx; marks: readonly Mark[]; set: (b: EBlock, key?: string) => void; make: Make; ask: AskThen; mv: Moves; close: () => void };

export function BlockPanel({ b, c, marks, set, make, ask, mv, close }: Props) {
  if (!b) return <aside className={css.side} aria-label={BE.panel}><p className={gm.none}>{BE.pickBlock}</p></aside>;
  const [name, say] = BLOCK_NAME[b.t];
  const wait = waitSay(b);
  const mine = marks.filter((m) => m.b === b.id);
  const live = liveFields(b.t, b.v, c);
  // 같은 열쇠의 칸이 갈릴 때(무엇을 → 아이템 · 탐색 표) 앞에서 고른 것이 남지 않게 비워요
  const to = (v: Raw, key: string) => {
    const next = { ...v };
    if ((b.t === "gain" || b.t === "lose") && v.kind !== b.v.kind) next.name = "";
    if (v.tw !== b.v.tw) next.twn = "";
    if (b.t === "vote" && v.cand !== b.v.cand) {
      const go = () => set(fork({ ...b, v: next, br: [] }));
      return inner(b) ? ask(BE.ask.cand(count(b.br.flatMap((x) => x.ch))), BE.ask.change, go) : go();
    }
    set({ ...b, v: next }, key);
  };
  return (
    <aside className={css.side} data-on="1" aria-label={BE.panel} data-testid="block-panel" onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof Element && e.target.matches('[aria-expanded="true"]')) && close()}>
      <button type="button" className={css.veil} aria-label={BE.close} tabIndex={-1} onClick={close} />
      <div className={css.sheet}>
        <div className={css.sideHead}>
          <div className={css.sideName}>
            <i className={css.cat} data-cat={BLOCKS[b.t].cat} aria-hidden="true" />
            <h2>{name}</h2>
            <button type="button" className={gm.ib} aria-label={BE.close} onClick={close} data-testid="block-close"><Icon name="close" size={18} /></button>
          </div>
          <div className={styles.btns}>
            <Button aria-label={BE.up} disabled={mv.first} onClick={() => mv.shift(-1)} data-testid="block-up">↑</Button>
            <Button aria-label={BE.down} disabled={mv.last} onClick={() => mv.shift(1)} data-testid="block-down">↓</Button>
            <Button onClick={() => mv.clip("copy")} data-testid="block-copy">{BE.copy}</Button>
            <Button onClick={() => mv.clip("move")} data-testid="block-move">{BE.move}</Button>
            <Button onClick={mv.after} data-testid="block-after">{BE.after}</Button>
            <Button tone="danger" onClick={mv.del} data-testid="block-del">{BE.del}</Button>
          </div>
        </div>
        <div className={`${css.sideBody} ${styles.form}`}>
          <p className={world.small}>{say}</p>
          {wait ? <p className={gm.strip}>{wait}</p> : null}
          {mine.filter((m) => !m.k || !live.some((f) => f.t !== "note" && f.k === m.k)).map((m) => <p key={m.why} className={gm.strip} data-bad={m.ask ? undefined : "1"} data-testid="block-mark">{m.why}</p>)}
          {live.map((f, i) => {
            const at = f.t === "note" ? [] : mine.filter((m) => m.k === f.k);
            const err = at.find((m) => !m.ask)?.why;
            const soft = at.find((m) => m.ask)?.why;
            if (isOwn(f)) return <OwnField key={`${f.t}${f.k}`} f={f} b={b} c={c} set={set} make={make} ask={ask} err={err} soft={soft} />;
            return (
              <div key={f.t === "note" ? `n${i}` : `${f.k}${f.t === "dd" ? f.src : ""}`} data-soft={soft && !err ? "1" : undefined}>
                <FieldView f={f} d={b.v} c={c} id={b.id} fresh={false} err={err} set={(v) => to(v, f.t === "note" ? "" : `${b.id}:${f.k}`)} make={make} />
                {soft && !err ? <p className={css.soft} data-testid="block-soft">{soft}</p> : null}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
