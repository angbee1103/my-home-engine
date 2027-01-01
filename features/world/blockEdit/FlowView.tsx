"use client";
/** 흐름도(시안 10-1) — 같은 블록을 상자와 선으로. 누르면 그 블록의 칸이 열려요. 갈래 이름을 누르면 그 갈래 맨 앞에 넣어요. 자리 셈은 lib/world/blockEdit/flow.ts */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { BOX, layout } from "@/lib/world/blockEdit/flow";
import { ROOT } from "@/lib/world/blockEdit/form";
import { forkSay, sumBlock, waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS } from "@/lib/world/blockEdit/spec";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import { BlockTools, Ghost, Grip } from "./BlockTools";
import type { ViewProps } from "./BlockRows";
import base from "./blockEdit.module.css";
import css from "./blockView.module.css";
import { isOver, useBlockDrag } from "./useBlockDrag";

const ZOOM = [0.5, 0.75, 1, 1.25] as const;
export function FlowView({ list, c, marks, sel, pick, add, act, drop }: ViewProps) {
  const f = useMemo(() => layout(list), [list]);
  const [z, setZ] = useState(2);
  const k = ZOOM[z]!;
  const box = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  // 넓은 흐름도는 가운데(첫 블록이 있는 자리)부터
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);
  const d = useBlockDrag(box, ghost, list, drop);
  return (
    <div ref={box} className={css.flow} data-view-box="1" data-drag={d.id ? "1" : undefined} data-testid="block-flow" {...d.on}>
      <div className={css.zoom}>
        <Button aria-label={BE.zoomOut} disabled={z === 0} onClick={() => setZ(z - 1)}>−</Button>
        <output>{Math.round(k * 100)}%</output>
        <Button aria-label={BE.zoomIn} disabled={z === ZOOM.length - 1} onClick={() => setZ(z + 1)}>+</Button>
      </div>
      <div className={css.sheetIn} style={{ width: f.w * k, height: f.h * k }}>
        <div className={css.board} style={{ width: f.w, height: f.h, transform: `scale(${k})` }}>
          {f.lines.map((l, i) => <i key={i} className={css.wire} style={{ left: l.x, top: l.y, width: l.w, height: l.h }} />)}
          {f.heads.map((h, i) => <i key={i} className={css.head} style={{ left: h.x - 5, top: h.y - 8 }} />)}
          {f.chips.map((x, i) => {
            const at = { left: x.x, top: x.y, width: x.w, height: BOX.chip };
            if (!x.of) return <span key={i} className={css.chip} data-dead="1" style={at}>{BE.deadBelow}</span>;
            const s = { in: x.of.b.id, k: x.of.k };
            const n = forkSay(x.of.b, x.of.k);
            return (
              <button key={i} type="button" className={css.chip} aria-label={BE.pick.in(n)} style={at} onClick={() => add(s, 0)} data-drop="at" data-in={s.in} data-k={s.k} data-i={0} data-here={isOver(d.over, s, 0) ? "1" : undefined} data-testid="flow-fork">
                <span>{n}</span>
                <Icon name="plus" size={14} />
              </button>
            );
          })}
          {f.nodes.map(({ b, x, y, dead, s, i, n }) => {
            const m = marks.get(b.id) ?? [];
            // 줄의 맨 끝에 놓을 때는 마지막 상자의 아래에(맨 바깥 줄은 아래 [+ 블록 넣기]에)
            const here = isOver(d.over, s, i) ? "top" : s.in && i === n - 1 && isOver(d.over, s, n) ? "end" : undefined;
            return (
              <div key={b.id} className={css.node} data-bid={b.id} data-drop="half" data-in={s.in} data-k={s.k} data-i={i} data-on={sel === b.id ? "1" : undefined} data-dead={dead ? "1" : undefined} data-bad={m.some((q) => !q.ask) ? "1" : undefined} data-here={here} data-held={d.id === b.id ? "1" : undefined} style={{ left: x, top: y, width: BOX.w, height: BOX.h }}>
                <i className={base.cat} data-cat={BLOCKS[b.t].cat} aria-hidden="true" />
                <div className={css.nodeTop}>
                  <button type="button" className={css.nodeIn} aria-pressed={sel === b.id} data-ask={m.length ? "1" : undefined} onClick={() => pick(b.id)} data-testid="block-node" data-t={b.t}>
                    <b>{BLOCK_NAME[b.t][0]}{waitSay(b) ? <em>{b.t === "pause" ? BE.badge.rest : BE.badge.wait}</em> : null}{m.length ? <em data-bad="1">{BE.badge.ask}</em> : null}</b>
                    <span>{sumBlock(b, c)}</span>
                  </button>
                  <Grip />
                </div>
                <BlockTools b={b} first={i === 0} last={i === n - 1} act={act} />
              </div>
            );
          })}
        </div>
      </div>
      <div className={css.flowAdd} data-drop="at" data-in="" data-k="" data-i={list.length} data-here={isOver(d.over, ROOT, list.length) ? "1" : undefined}>
        <button type="button" className={css.addr} data-main="1" onClick={() => add(ROOT, list.length)} data-testid="flow-add">{BE.add}</button>
      </div>
      <Ghost at={ghost} list={list} id={d.id} over={d.over} />
    </div>
  );
}
