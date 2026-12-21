/**
 * 커서 이펙트의 따라다니는 효과 · 누를 때 효과(F19 ② · 시안 8-23 Cursor-FX의 spawn · move · press를 옮김).
 *
 * 시안은 입자마다 DOM 칸을 붙였다 지웠는데(CSS 움직임), 여기서는 화면 효과와 같은 Canvas 한 장에 그려요(시안 메모 "실제 구현에선 같은 Canvas 방식").
 * 입자 하나 = 생긴 자리에서 (dx, dy)만큼 미끄러지며 크기 → s2배 · 돌기 rt° · 점점 투명(ease-out) — 시안 @keyframes ptA 그대로.
 * 동그란 물결 = 두 겹 고리가 0.6초 동안 커지며 사라짐(둘째는 0.12초 늦게) — 시안 rpA.
 */

import { FX_ENGINE } from "@/lib/config/limits";
import type { CursorCfg } from "./config";
import { drawShape } from "./draw";
import { mixHex, TRAIL_SHAPE } from "./shapes";

type Bit = { k: string; x: number; y: number; dx: number; dy: number; rt: number; s: number; s2: number; life: number; t0: number; c: string };
type Ring = { x: number; y: number; rs: number; t0: number; c: string };

const RING_SEC = 0.6;
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

export class CursorEngine {
  private bits: Bit[] = [];
  private rings: Ring[] = [];
  private last: [number, number] | null = null;
  img: HTMLImageElement | null = null;

  constructor(private rand: () => number = Math.random) {}

  get busy(): boolean {
    return this.bits.length > 0 || this.rings.length > 0;
  }

  get count(): number {
    return this.bits.length + this.rings.length;
  }

  reset(): void {
    this.bits = [];
    this.rings = [];
    this.last = null;
  }

  /** 마우스가 나가면 다음 자국은 새로 시작 */
  lift(): void {
    this.last = null;
  }

  private color(c: CursorCfg, ac: string): string {
    return c.col === "grad" ? mixHex(c.c1, c.c2, this.rand()) : ac;
  }

  private push(b: Bit) {
    this.bits.push(b);
    if (this.bits.length > FX_ENGINE.maxCursorParticles) this.bits.shift();
  }

  /** 움직일 때 — 일정 거리마다 자국 하나(양이 많을수록 촘촘 · 테마 색 선은 3px마다) */
  move(c: CursorCfg, ac: string, x: number, y: number, now: number): boolean {
    const R = this.rand;
    const gap = c.tr === "line" ? 3 : 46 - c.amt * 4;
    if (this.last && Math.hypot(x - this.last[0], y - this.last[1]) < gap) return false;
    this.last = [x, y];
    const dy = c.dir === "up" ? -(40 + R() * 50) : c.dir === "down" ? 40 + R() * 60 : 0;
    const k = TRAIL_SHAPE[c.tr] ?? "star4";
    if (c.tr === "line") {
      this.push({ k, x, y, dx: 0, dy: dy * 0.2, rt: 0, s: Math.max(3, c.size / 3), s2: 0.1, life: c.life / 25, t0: now, c: this.color(c, ac) });
      return true;
    }
    const spin = c.tr === "snow" || c.tr === "petal" ? 260 : 120;
    this.push({ k, x: x + (R() - 0.5) * 10, y: y + (R() - 0.5) * 10, dx: (R() - 0.5) * 40, dy, rt: (R() - 0.5) * spin, s: c.size * (0.7 + R() * 0.6), s2: 0.3, life: c.life / 10, t0: now, c: this.color(c, ac) });
    return true;
  }

  /** 누를 때 — 별 팡 · 하트 팡(아홉 개가 둥글게 퍼짐) · 동그란 물결(두 겹 고리) */
  press(c: CursorCfg, ac: string, x: number, y: number, now: number): void {
    const R = this.rand;
    if (c.ck === "ripple") {
      for (let i = 0; i < 2; i++) this.rings.push({ x, y, rs: c.size * 5 + i * 30, t0: now + i * 120, c: this.color(c, ac) });
      return;
    }
    const n = 9;
    const dist = 40 + c.size * 2.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R() * 0.3;
      this.push({ k: c.ck === "heart" ? "heart" : "star4", x, y, dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, rt: (R() - 0.5) * 90, s: c.size * (0.8 + R() * 0.5), s2: 0.2, life: 0.7, t0: now, c: this.color(c, ac) });
    }
  }

  /** 한 장면(now = ms) — ctx가 없으면 지난 것만 치워요(시험) */
  frame(ctx: CanvasRenderingContext2D | null, now: number, W: number, H: number): void {
    if (ctx) ctx.clearRect(0, 0, W, H);
    this.bits = this.bits.filter((b) => (now - b.t0) / 1000 < b.life);
    this.rings = this.rings.filter((r) => now - r.t0 < RING_SEC * 1000);
    if (!ctx) return;
    for (const b of this.bits) {
      const p = Math.max(0, (now - b.t0) / 1000 / b.life);
      const e = b.k === "dot" ? p : easeOut(p);
      const sc = 1 + (b.s2 - 1) * e;
      drawShape(ctx, b.k, { x: b.x + b.dx * e, y: b.y + b.dy * e, s: b.s * sc, rot: ((b.rt * Math.PI) / 180) * e, color: b.c, alpha: 1 - e, img: this.img });
    }
    for (const r of this.rings) {
      const p = (now - r.t0) / (RING_SEC * 1000);
      if (p < 0) continue;
      const e = easeOut(p);
      ctx.globalAlpha = 1 - e;
      ctx.strokeStyle = r.c;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, (6 + (r.rs - 6) * e) / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
