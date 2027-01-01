"use client";
/** 아래 적용 줄과 확인 창(시안 11-8) — 줄마다 되돌리기 · 같이 일어나는 일 · 그사이 바뀐 값 · 못 하는 까닭 · 까닭 60자 · 주인에게 알림 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Toggle } from "@/features/admin/home/parts";
import { TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { keyOf, type ToolBase } from "@/lib/world/tool/form";
import { bigOf, manyText, ownerOf, textOf, valText } from "@/lib/world/tool/names";
import { CountField } from "../Field";
import gm from "../gm/gm.module.css";
import world from "../world.module.css";
import css from "./tool.module.css";
import type { HeldMany, ToolDraft } from "./useToolDraft";

const whoOf = (b: ToolBase, m: HeldMany) => TL.many(m.how === "room" ? `"${b.rooms.find((r) => r.id === m.room)?.n ?? ""}"` : TL.tos[m.how], m.chars.length);
/** 바꿀 것 전부 — 확인 창과 오른쪽 칸이 같이 써요 */
export function HeldList({ b, dr, only }: { b: ToolBase; dr: ToolDraft; /** 이 캐릭터의 것만 */ only?: string }) {
  const puts = dr.list.filter((p) => !only || p.at === only || (p.k === "bond" && p.x === only));
  return (
    <ul className={css.logs}>
      {puts.map((p) => {
        const key = keyOf(p);
        const big = bigOf(b, p);
        const text = textOf(b, p);
        return (
          <li key={key} data-testid="held-row">
            <div>
              <p><b>{ownerOf(b, p.at) || TL.allWorld}</b> · {text}</p>
              {big ? <small data-warn="1">{big}</small> : null}
              {p.first === undefined ? null : <small data-warn="1">{TL.moved(valText(b, p.k, p.first), valText(b, p.k, p.was))}</small>}
              {p.stuck ? <small data-warn="1" role="alert">{TL.whys[p.stuck]}</small> : null}
            </div>
            <Button aria-label={`${text} ${TL.back}`} onClick={() => dr.drop(key)}>{TL.back}</Button>
          </li>
        );
      })}
      {only ? null : dr.many.map((m) => (
        <li key={m.id} data-testid="held-row">
          <div><p><b>{whoOf(b, m)}</b> · {manyText(b, m)}</p></div>
          <Button aria-label={`${manyText(b, m)} ${TL.back}`} onClick={() => dr.dropMany(m.id)}>{TL.back}</Button>
        </li>
      ))}
    </ul>
  );
}

export function ApplyBar({ b, dr }: { b: ToolBase; dr: ToolDraft }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const [tell, setTell] = useState(true);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.selectBar = "1";
    return () => {
      delete root.dataset.selectBar;
    };
  }, []);
  const go = async () => {
    if (!(await dr.save(why.trim(), tell))) return;
    setOpen(false);
    setWhy("");
    setTell(true);
  };
  const note = dr.list.some((p) => p.stuck) ? TL.stuckTop : dr.list.some((p) => p.first !== undefined) ? TL.movedTop : "";
  // 주인이 알게 되는 것이 하나라도 있을 때만 물어요(플래그 · 진입 횟수 · 세계의 것은 안 알려요)
  const mine = dr.many.length > 0 || dr.list.some((p) => !["flag", "cnt", "day", "tz"].includes(p.k));
  return (
    <div className={gm.foot} role="region" aria-label={TL.bar.go} data-testid="tool-bar">
      <span aria-live="polite">{dr.n ? TL.bar.n(dr.n) : TL.bar.none}</span>
      <span className={world.space} />
      <Button tone="solid" disabled={!dr.n} onClick={() => setOpen(true)} data-testid="tool-apply-open">{TL.bar.go}</Button>
      <Dialog
        open={open && dr.n > 0} onClose={() => setOpen(false)} title={TL.apply} wide testId="tool-apply"
        footer={<><Button onClick={() => (dr.clear(), setOpen(false))}>{TL.dropAll}</Button><Button tone="solid" disabled={dr.busy} onClick={() => void go()} data-testid="tool-apply-ok">{TL.bar.go}</Button></>}
      >
        {note ? <p className={world.err} role="alert" data-testid="tool-note">{note}</p> : null}
        <HeldList b={b} dr={dr} />
        <div className={css.why}><CountField label={TL.why} value={why} max={TOOL.why} placeholder={TL.whyPh} onChange={setWhy} testId="tool-why" /></div>
        {mine ? <Toggle on={tell} onChange={setTell} label={TL.tell} sub={TL.tellSay} testId="tool-tell" /> : null}
      </Dialog>
    </div>
  );
}
