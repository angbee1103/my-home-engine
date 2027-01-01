"use client";
/** 한꺼번에 주기(시안 11-7 둘째 칸) — 누구에게(모두 · 대화방 · 골라서) 무엇을(아이템 · 화폐 · 상태 · 행동 횟수). 못 받는 사람은 빠지고 까닭이 보여요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useDoor } from "@/lib/data/useDoor";
import { w_tool_lines } from "@/lib/world/data";
import { BAG, BAR, TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { MANY_WHAT, type ToolBase, type ToolLine, type ToolMany, type ToolWhy } from "@/lib/world/tool/form";
import { Pv } from "../gm/Pv";
import { PickName } from "../PickName";
import { Segs, Step } from "../set/parts";
import set from "../set/set.module.css";
import { Paged } from "./parts";
import css from "./tool.module.css";
import type { ToolDraft } from "./useToolDraft";

type How = ToolMany["how"];
type What = ToolMany["what"];
export type BulkForm = { how: How; room: string; pick: string[]; what: What; item: string; g: string; n: number; coin: number; bar: string; d: number; act: string };
export const BULK_0: BulkForm = { how: "all", room: "", pick: [], what: "item", item: "", g: "0", n: 1, coin: 10, bar: "", d: 10, act: "" };

type Got = { id: string; n: string; say: string; why: ToolWhy | null };
/** 받는 사람마다 어떻게 되나 — 서버가 적용할 때 다시 봐요(여기는 미리보기) */
function rowsOf(b: ToolBase, lines: readonly ToolLine[], f: BulkForm): Got[] {
  const who = f.how === "all" ? b.chars.map((c) => c.id) : f.how === "room" ? (b.rooms.find((r) => r.id === f.room)?.chars ?? []) : f.pick;
  const move = (a: number, d: number, max: number) => {
    const to = Math.max(0, Math.min(max, a + d));
    return `${a.toLocaleString("ko-KR")} → ${to.toLocaleString("ko-KR")}${to === a + d ? "" : ` · ${TL.end}`}`;
  };
  return who.flatMap((id): Got[] => {
    const c = b.chars.find((x) => x.id === id);
    const l = lines.find((x) => x.id === id);
    if (!c || !l) return [];
    const row = (say: string, why: ToolWhy | null = null): Got[] => [{ id, n: c.n, say, why }];
    if (l.dead) return row("", "dead");
    if (f.what === "coin") return row(move(l.coin, f.coin, BAG.moneyMax));
    if (f.what === "act") return row("");
    if (f.what === "bar") return l.fight ? row("", "battle") : row(move(l.bars[f.bar as "hp"] ?? 0, f.d, BAR.max));
    return b.bag && !l.free && !l.has[f.item] ? row("", "full") : row("");
  });
}
const ready = (b: ToolBase, f: BulkForm): boolean => (f.what === "item" ? b.items.some((i) => i.id === f.item) : f.what === "bar" ? b.bars.some((x) => x.k === f.bar) && f.d !== 0 : f.what === "coin" ? f.coin !== 0 : b.acts.length > 0);

export function useBulk(worldId: string, b: ToolBase, on: boolean) {
  const [f, setF] = useState<BulkForm>({ ...BULK_0, bar: b.bars[0]?.k ?? "" });
  const q = useDoor("w_tool_lines", [worldId], () => w_tool_lines(worldId), on, true);
  return { f, set: (p: Partial<BulkForm>) => setF((s) => ({ ...s, ...p })), rows: q.data?.ok ? rowsOf(b, q.data.data, f) : [] };
}
type Bulk = ReturnType<typeof useBulk>;

export function BulkPane({ b, dr, bulk }: { b: ToolBase; dr: ToolDraft; bulk: Bulk }) {
  const { f, set: put, rows } = bulk;
  const it = b.items.find((i) => i.id === f.item);
  const grades = it?.g ? b.grades.slice(0, it.g) : [];
  const ok = rows.filter((r) => !r.why);
  const add = () => {
    const x = f.what === "item" ? f.item : f.what === "bar" ? f.bar : f.what === "act" ? f.act : "";
    const n = f.what === "item" ? f.n : f.what === "coin" ? f.coin : f.what === "bar" ? f.d : 0;
    dr.addMany({ how: f.how, room: f.how === "room" ? f.room : "", chars: ok.map((r) => r.id).slice(0, TOOL.chars), what: f.what, x, g: grades.length ? Number(f.g) : null, n });
  };
  const left = b.chars.filter((c) => !f.pick.includes(c.id));
  return (
    <>
      <h3>{TL.to}</h3>
      <Segs label={TL.to} items={(["all", "room", "pick"] as const).map((k) => [k, TL.tos[k]] as const)} value={f.how} onPick={(how) => put({ how })} testId="bulk-to" />
      {f.how === "room" ? <PickName label={TL.toRoom} value={f.room} options={b.rooms.map((r) => ({ id: r.id, n: r.n, sub: r.place }))} onPick={(room) => put({ room })} testId="bulk-room" /> : null}
      {f.how === "pick" ? (
        <>
          <PickName key={f.pick.length} label={TL.toPick} value="" options={left.map((c) => ({ id: c.id, n: c.n, sub: c.by }))} onPick={(id) => put({ pick: [...f.pick, id] })} testId="bulk-pick" />
          <div className={css.chips}>
            {f.pick.map((id) => {
              const n = b.chars.find((c) => c.id === id)?.n ?? "";
              return <Button key={id} aria-label={TL.pickOut(n)} onClick={() => put({ pick: f.pick.filter((x) => x !== id) })}>{n} ✕</Button>;
            })}
          </div>
        </>
      ) : null}
      <h3>{TL.what}</h3>
      <Segs label={TL.what} items={MANY_WHAT.map((k) => [k, TL.whats[k]] as const)} value={f.what} off={(k) => (k === "act" && !b.acts.length) || (k === "item" && !b.items.length)} onPick={(what) => put({ what })} testId="bulk-what" />
      {f.what === "item" ? (
        <>
          <PickName label={TL.whats.item} value={f.item} options={b.items.map((i) => ({ id: i.id, n: i.n, sub: i.cat }))} onPick={(item) => put({ item, g: "0" })} testId="bulk-item" />
          {grades.length ? <Segs label={TL.giveG} items={grades.map((l, i) => [String(i), l] as const)} value={f.g} onPick={(g) => put({ g })} /> : null}
          <Step label={TL.giveN} value={f.n} min={TOOL.give.min} max={TOOL.give.max} unit={TL.unit} onChange={(n) => put({ n })} testId="bulk-n" />
        </>
      ) : null}
      {f.what === "coin" ? <Signed value={f.coin} max={TOOL.coin} step={10} unit={b.coin} onChange={(coin) => put({ coin })} /> : null}
      {f.what === "bar" ? (
        <>
          <Segs label={TL.which} items={b.bars.map((x) => [x.k as string, x.n] as const)} value={f.bar} onPick={(bar) => put({ bar })} testId="bulk-bar" />
          <Signed value={f.d} max={BAR.max} step={5} unit="" onChange={(d) => put({ d })} />
        </>
      ) : null}
      {f.what === "act" ? <Segs label={TL.actWhich} items={[["", TL.actAll] as const, ...b.acts.map((a) => [a.k, a.n] as const)]} value={f.act} onPick={(act) => put({ act })} testId="bulk-act" /> : null}
      <Button tone="solid" disabled={!ok.length || !ready(b, f)} onClick={add} data-testid="bulk-go">{TL.put}</Button>
    </>
  );
}
/** 더하기 / 빼기와 양 — 숫자 칸은 늘 0보다 큰 수만 */
function Signed({ value, max, step, unit, onChange }: { value: number; max: number; step: number; unit: string; onChange: (n: number) => void }) {
  const neg = value < 0;
  return (
    <>
      <Segs label={TL.amount} items={[["+", TL.plus], ["-", TL.minus]] as const} value={neg ? "-" : "+"} onPick={(s) => onChange(s === "-" ? -Math.abs(value) : Math.abs(value))} testId="bulk-sign" />
      <Step label={TL.amount} value={Math.abs(value)} min={1} max={max} step={step} unit={unit} onChange={(n) => onChange(neg ? -n : n)} testId="bulk-amount" />
    </>
  );
}
function Who({ rows }: { rows: readonly Got[] }) {
  const out = rows.filter((r) => r.why).length;
  return (
    <div data-testid="bulk-who">
      <p className={set.lab}>{rows.length ? TL.okN(rows.length - out, out) : TL.noOne}</p>
      {rows.length ? <Paged items={rows} none="" each={(r) => <div key={r.id} className={css.who} data-off={r.why ? "1" : undefined}><b>{r.n}</b><span>{r.why ? TL.whys[r.why] : r.say}</span></div>} /> : null}
    </div>
  );
}
export const BulkPv = ({ rows }: { rows: readonly Got[] }) => <Pv where={TL.preview} testId="tool-pv"><Who rows={rows} /></Pv>;
