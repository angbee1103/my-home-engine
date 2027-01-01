"use client";
/** 저장 줄 · 바뀐 것 · 그사이 바뀐 진입 — 목록 관리의 것과 같은 약속(D6b 13장). 진입은 〈내 것을 복제로 남기기〉도 줘요 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { count, type EntryOpen } from "@/lib/world/blockEdit/form";
import { sumBlock } from "@/lib/world/blockEdit/say";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import { TY } from "@/lib/world/textTry";
import gm from "../gm/gm.module.css";
import set from "../set/set.module.css";
import world from "../world.module.css";
import css from "./blockEdit.module.css";
import type { BlockDraft } from "./useBlockDraft";

const W = BE.what;
export function BlockSaveBar({ dr, live, onGo, onFlags, onSave, onTry }: { dr: BlockDraft; /** 진행 중인 세계 */ live: boolean; onGo: (id: string) => void; onFlags: () => void; onSave: () => void; /** 시험 플레이(저장 안 한 모습 그대로) */ onTry: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.selectBar = "1";
    return () => {
      delete root.dataset.selectBar;
    };
  }, []);
  const [badId] = dr.faults;
  const bad = badId !== undefined || !!dr.badFlag;
  const stubs = dr.list.filter((e) => e.draft);
  const place = (k: string) => (k ? (dr.ctx.places.find((p) => p.id === k)?.n ?? LT.lost) : BE.all);
  const nameF = (id: string) => dr.base.flags.find((f) => f.id === id)?.n ?? "";
  const rows = [
    ...Object.values(dr.edits).map((e) => ({ id: e.now.id, n: e.now.n || LT.why.empty, s: e.del ? W.del : e.was ? W.edit : W.new, undo: () => dr.drop(e.now.id) })),
    ...Object.keys(dr.order).map((k) => ({ id: `o${k}`, n: place(k), s: W.order, undo: () => dr.dropOrder(k) })),
    ...dr.fl.add.map((f) => ({ id: f.id, n: f.n, s: W.flagNew, undo: () => dr.flag.drop(f.id) })),
    ...Object.entries(dr.fl.name).map(([id, n]) => ({ id, n: `${nameF(id)} → ${n}`, s: W.flagName, undo: () => dr.flag.drop(id) })),
    ...dr.fl.del.map((id) => ({ id, n: nameF(id), s: W.flagDel, undo: () => dr.flag.drop(id) })),
  ];
  return (
    <div className={gm.foot} role="region" aria-label={LT.save} data-testid="block-savebar">
      {bad ? (
        <Button tone="danger" data-bad="1" onClick={() => (badId === undefined ? onFlags() : onGo(badId))} data-testid="block-fix">
          {LT.fix(badId === undefined ? BE.flags.btn : dr.edits[badId]?.now.n || BE.title)}
        </Button>
      ) : stubs.length ? (
        <Button onClick={() => onGo(stubs[0]!.id)} data-testid="block-stub">{LT.stubs(stubs.length)}</Button>
      ) : (
        <small>{live ? LT.live : LT.prep}</small>
      )}
      <span className={world.space} />
      <Button onClick={onTry} data-testid="block-try">{TY.open}</Button>
      <Button disabled={!dr.canUndo} onClick={dr.back} data-testid="block-undo">{BE.undo}</Button>
      <Button disabled={!dr.n} onClick={() => setOpen(true)} aria-live="polite" data-testid="block-changes">{LT.count(dr.n)}</Button>
      <Button tone="solid" disabled={!dr.n || bad || dr.busy} onClick={onSave} data-testid="block-save">{LT.save}</Button>
      <Dialog
        open={open && dr.n > 0} onClose={() => setOpen(false)} title={LT.changes} testId="block-changes-dialog"
        footer={<><Button onClick={() => (dr.dropAll(), setOpen(false))}>{LT.revertAll}</Button><Button tone="solid" onClick={() => setOpen(false)}>{LT.close}</Button></>}
      >
        <ul className={set.rows}>
          {rows.map((x) => (
            <li key={x.id}>
              <span><b>{x.n}</b><small>{x.s}</small></span>
              <Button onClick={x.undo} aria-label={`${x.n} ${LT.undoOne}`}>{LT.undoOne}</Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

type How = "keep" | "drop" | "copy";
/** 겹친 진입마다 지금 저장된 것 · 내 것을 보고 골라요. 다 고르기 전에는 아무것도 저장되지 않아요 */
export function EntryClashBox({ dr, onSettle }: { dr: BlockDraft; onSettle: (how: Record<string, How>) => Promise<void> }) {
  const [how, setHow] = useState<Record<string, How>>({});
  const [see, setSee] = useState("");
  const K = LT.clash;
  const say = (o: EntryOpen) => BE.clash.say(o.n, count(o.blocks));
  const list = dr.clash ?? [];
  const pick = (id: string, h: How) => setHow((s) => ({ ...s, [id]: h }));
  return (
    <Dialog
      open={list.length > 0} onClose={() => (setHow({}), dr.closeClash())} title={BE.clash.title} alert wide testId="block-clash"
      footer={<><Button onClick={() => (setHow({}), dr.closeClash())}>{K.stay}</Button><Button tone="solid" disabled={dr.busy || list.some((x) => !how[x.id])} onClick={() => void onSettle(how).then(() => setHow({}))} data-testid="clash-ok">{K.go}</Button></>}
    >
      <p>{K.body}</p>
      <ul className={css.clash}>
        {list.map((x) => {
          const mine = dr.edits[x.id];
          return (
            <li key={x.id}>
              <p><small>{K.now}</small> {x.now ? say(x.now) : K.gone}</p>
              <p><small>{K.mine}</small> {mine ? (mine.del ? W.del : say(mine.now)) : ""}</p>
              {x.now ? <Button aria-expanded={see === x.id} onClick={() => setSee(see === x.id ? "" : x.id)}>{K.now}</Button> : null}
              {see === x.id && x.now ? <pre className={css.see}>{outline(x.now)}</pre> : null}
              <div className={css.how} role="group" aria-label={mine?.now.n}>
                <Button aria-pressed={how[x.id] === "keep"} onClick={() => pick(x.id, "keep")} data-testid="clash-keep">{K.keep}</Button>
                <Button aria-pressed={how[x.id] === "drop"} onClick={() => pick(x.id, "drop")} data-testid="clash-drop">{K.drop}</Button>
                {mine && !mine.del && x.now ? <Button aria-pressed={how[x.id] === "copy"} onClick={() => pick(x.id, "copy")} data-testid="clash-copy">{BE.clash.copy}</Button> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );

  function outline(o: EntryOpen): string {
    const out: string[] = [];
    const go = (l: EntryOpen["blocks"], n: number): void => l.forEach((b) => (out.push(`${"　".repeat(n)}${[BLOCK_NAME[b.t][0], sumBlock(b, dr.ctx)].filter(Boolean).join(" · ")}`), b.br.forEach((x) => go(x.ch, n + 1))));
    go(o.blocks, 0);
    return out.join("\n");
  }
}
