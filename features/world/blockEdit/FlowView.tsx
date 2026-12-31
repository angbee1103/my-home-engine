"use client";
/** 흐름도(시안 10-1) — 같은 블록을 상자와 선으로. 누르면 그 블록의 칸이 열려요. 자리 셈은 lib/world/blockEdit/flow.ts */
import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import type { Mark } from "@/lib/world/blockEdit/check";
import { BOX, layout } from "@/lib/world/blockEdit/flow";
import type { EBlock } from "@/lib/world/blockEdit/form";
import { forkSay, sumBlock, waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS } from "@/lib/world/blockEdit/spec";
import type { ListCtx } from "@/lib/world/lists/spec";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import css from "./blockEdit.module.css";

const ZOOM = [0.5, 0.75, 1, 1.25] as const;
export function FlowView({ list, c, marks, sel, pick }: { list: readonly EBlock[]; c: ListCtx; marks: ReadonlyMap<string, Mark[]>; sel: string; pick: (id: string) => void }) {
  const f = useMemo(() => layout(list), [list]);
  const [z, setZ] = useState(2);
  const k = ZOOM[z]!;
  return (
    <div className={css.flow} data-testid="block-flow">
      <div className={css.zoom}>
        <Button aria-label={BE.zoomOut} disabled={z === 0} onClick={() => setZ(z - 1)}>−</Button>
        <output>{Math.round(k * 100)}%</output>
        <Button aria-label={BE.zoomIn} disabled={z === ZOOM.length - 1} onClick={() => setZ(z + 1)}>+</Button>
      </div>
      <div style={{ width: f.w * k, height: f.h * k }}>
        <div className={css.board} style={{ width: f.w, height: f.h, transform: `scale(${k})` }}>
          {f.lines.map((l, i) => <i key={i} className={css.wire} style={{ left: l.x, top: l.y, width: l.w, height: l.h }} />)}
          {f.heads.map((h, i) => <i key={i} className={css.head} style={{ left: h.x - 5, top: h.y - 8 }} />)}
          {f.chips.map((x, i) => <span key={i} className={css.chip} data-dead={x.of ? undefined : "1"} style={{ left: x.x, top: x.y, width: x.w, height: BOX.chip }}>{x.of ? forkSay(x.of.b, x.of.k) : BE.deadBelow}</span>)}
          {f.nodes.map(({ b, x, y, dead }) => {
            const m = marks.get(b.id) ?? [];
            return (
              <button key={b.id} type="button" className={css.node} aria-pressed={sel === b.id} data-dead={dead ? "1" : undefined} data-bad={m.some((q) => !q.ask) ? "1" : undefined} data-ask={m.length ? "1" : undefined} style={{ left: x, top: y, width: BOX.w, height: BOX.h }} onClick={() => pick(b.id)} data-testid="block-node">
                <i className={css.cat} data-cat={BLOCKS[b.t].cat} aria-hidden="true" />
                <b>{BLOCK_NAME[b.t][0]}{waitSay(b) ? <em>{b.t === "pause" ? BE.badge.rest : BE.badge.wait}</em> : null}{m.length ? <em data-bad="1">{BE.badge.ask}</em> : null}</b>
                <span>{sumBlock(b, c)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
