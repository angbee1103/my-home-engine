/** 흐름도의 자리 셈(시안 `placeChain`) — 상자 · 선 · 이름표의 자리만 정해요. 그리는 것은 features/world/blockEdit/FlowView.tsx */
import { ROOT, shut, type EBlock, type Slot } from "./form";

/** h = 이름과 요약(64) + 누르는 단추 줄(44) */
export const BOX = { w: 232, h: 112, gx: 28, gy: 30, chip: 32, bus: 18, empty: 156 } as const;
export type Node = { b: EBlock; x: number; y: number; /** 앞이 다 끝나서 안 오는 블록 */ dead: boolean; /** 든 줄 · 그 줄의 몇 번째 · 그 줄의 블록 수 */ s: Slot; i: number; n: number };
export type Line = { x: number; y: number; w: number; h: number };
export type Chip = { x: number; y: number; w: number; /** 갈래면 그 블록과 열쇠 · 없으면 "아래는 안 와요" */ of?: { b: EBlock; k: string; n: number } };
export type Flow = { nodes: Node[]; lines: Line[]; chips: Chip[]; heads: { x: number; y: number }[]; w: number; h: number };

const widths = new WeakMap<EBlock, number>();
const wide = (l: readonly EBlock[]): number => l.reduce((n, b) => Math.max(n, boxW(b)), l.length ? 0 : BOX.w);
function boxW(b: EBlock): number {
  let w = widths.get(b);
  if (w === undefined) widths.set(b, (w = b.br.length ? Math.max(BOX.w, b.br.reduce((s, x) => s + Math.max(wide(x.ch), BOX.empty), 0) + BOX.gx * (b.br.length - 1)) : BOX.w));
  return w;
}
const T = 1.5;
export function layout(list: readonly EBlock[]): Flow {
  const out: Flow = { nodes: [], lines: [], chips: [], heads: [], w: wide(list) + 40, h: 0 };
  const v = (x: number, y: number, h: number) => h > 0 && out.lines.push({ x: x - T / 2, y, w: T, h });
  const hz = (a: number, b: number, y: number) => b > a && out.lines.push({ x: a, y: y - T / 2, w: b - a, h: T });
  const chain = (l: readonly EBlock[], s: Slot, x0: number, w: number, y0: number, gone: boolean): { y: number; open: boolean } => {
    let y = y0;
    let dead = gone;
    const cx = x0 + w / 2;
    let open = true;
    l.forEach((b, i) => {
      if (!dead && out.nodes.length) out.heads.push({ x: cx, y });
      out.nodes.push({ b, x: cx - BOX.w / 2, y, dead, s, i, n: l.length });
      y += BOX.h;
      const more = i < l.length - 1;
      if (!b.br.length) {
        if (b.t === "end") { open = false; dead = true; }
        if (more) { if (!dead) v(cx, y, BOX.gy); y += BOX.gy; }
        return;
      }
      const cols = b.br.map((x) => Math.max(wide(x.ch), BOX.empty));
      const total = cols.reduce((s, c) => s + c, 0) + BOX.gx * (cols.length - 1);
      v(cx, y, BOX.bus);
      const bus = y + BOX.bus;
      const top = bus + BOX.bus;
      let x = cx - total / 2;
      const ends = b.br.map((br, j) => {
        const mid = x + cols[j]! / 2;
        v(mid, bus, BOX.bus);
        out.chips.push({ x: mid - 76, y: top, w: 152, of: { b, k: br.k, n: br.ch.length } });
        let e = { y: top + BOX.chip, open: true };
        if (br.ch.length) {
          v(mid, e.y, BOX.bus);
          e = chain(br.ch, { in: b.id, k: br.k }, x, cols[j]!, e.y + BOX.bus, dead);
        }
        x += cols[j]! + BOX.gx;
        return { mid, ...e, open: e.open && b.t !== "timer" };
      });
      if (ends.length > 1) hz(ends[0]!.mid, ends.at(-1)!.mid, bus);
      const rejoin = Math.max(...ends.map((e) => e.y)) + BOX.bus;
      const joins = ends.filter((e) => e.open);
      for (const e of joins) v(e.mid, e.y, rejoin - e.y);
      if (joins.length) hz(Math.min(cx, ...joins.map((e) => e.mid)), Math.max(cx, ...joins.map((e) => e.mid)), rejoin);
      y = rejoin;
      if (shut(b)) {
        open = false;
        if (more) { out.chips.push({ x: cx - 100, y: y + 4, w: 200 }); y += BOX.chip + BOX.gy; dead = true; }
      } else if (more) { if (!dead) v(cx, y, BOX.gy); y += BOX.gy; }
    });
    return { y, open };
  };
  out.h = chain(list, ROOT, 20, out.w - 40, 20, false).y + 20;
  return out;
}
