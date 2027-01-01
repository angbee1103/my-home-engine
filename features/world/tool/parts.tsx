"use client";
/** GM 도구의 칸 부품(W9-⑤ · 시안 11-7) — 숫자 한 줄 · 켜고 끄기 한 줄 · 쪽으로 나눈 목록 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { worldNameKey } from "@/lib/world/input";
import { TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { keyOf, type ToolVal } from "@/lib/world/tool/form";
import { NumBox } from "../NumBox";
import world from "../world.module.css";
import css from "./tool.module.css";
import type { Spot, ToolDraft } from "./useToolDraft";

/** 고치는 칸이 같이 받는 것 — 바꿀 것 모음 · 지금 값 */
export type Cell = { dr: ToolDraft; vals: Record<string, ToolVal> };

/** 이름 · 원래 값 · − 숫자 + */
export function NumRow({ c, p, label, min, max, off, step = 1 }: { c: Cell; p: Spot; label: string; min: number; max: number; off?: boolean; step?: number }) {
  const v = Number(c.dr.val(p, c.vals));
  const held = c.dr.puts[keyOf(p)];
  const set = (n: number) => void c.dr.put(p, c.vals, Math.max(min, Math.min(max, n)));
  return (
    <div className={css.row} data-on={held ? "1" : undefined} data-testid={`put-${p.k}`}>
      <span>
        {label}
        {held ? <small>{TL.was(Number(held.was).toLocaleString("ko-KR"))}</small> : null}
      </span>
      <Button aria-label={TL.less(label)} disabled={off || v <= min} onClick={() => set(v - step)}>−</Button>
      {off ? <b className={css.fixed}>{v.toLocaleString("ko-KR")}</b> : <NumBox label={label} value={v} min={min} max={max} onSet={set} />}
      <Button aria-label={TL.more(label)} disabled={off || v >= max} onClick={() => set(v + step)}>+</Button>
    </div>
  );
}
/** 켜짐 / 꺼짐 한 줄 */
export function OnRow({ c, p, label, say, off, children }: { c: Cell; p: Spot; label: string; say: readonly [on: string, off: string]; off?: boolean; children?: ReactNode }) {
  const on = c.dr.val(p, c.vals) === true;
  const held = c.dr.puts[keyOf(p)];
  return (
    <div className={css.row} data-on={held ? "1" : undefined} data-testid={`put-${p.k}`}>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={off} className={css.sw} onClick={() => c.dr.put(p, c.vals, !on)}>
        <i aria-hidden="true" />
        <span>
          {label}
          <small>{[on ? say[0] : say[1], held ? TL.was(held.was ? say[0] : say[1]) : ""].filter(Boolean).join(" · ")}</small>
        </span>
      </button>
      {children}
    </div>
  );
}
/** 길어질 수 있는 목록 — 한 쪽에 TOOL.rows줄 · find를 주면 이름 찾기 */
export function Paged<T extends { n: string }>({ items, each, none, find }: { items: readonly T[]; each: (x: T) => ReactNode; none: string; find?: string }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const key = worldNameKey(q);
  const rows = key ? items.filter((x) => worldNameKey(x.n).includes(key)) : items;
  const pages = Math.max(1, Math.ceil(rows.length / TOOL.rows));
  const page = Math.min(at, pages);
  return (
    <>
      {find && items.length > TOOL.rows ? <input type="search" className={world.input} value={q} placeholder={find} aria-label={find} onChange={(e) => (setQ(e.target.value), setAt(1))} /> : null}
      {rows.length ? <div>{rows.slice((page - 1) * TOOL.rows, page * TOOL.rows).map(each)}</div> : <p className={world.small}>{none}</p>}
      <Pager page={page} pages={pages} onGo={setAt} />
    </>
  );
}
