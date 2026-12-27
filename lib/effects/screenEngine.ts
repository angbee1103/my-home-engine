/**
 * 화면 효과의 입자(시안 8-25 Screen-FX의 make · frame · draw를 옮김 — Canvas 한 장 + requestAnimationFrame).
 *
 * - 입자 수 = 종류마다 기준 × 양 ÷ 5 × (넓이 ÷ 900 × 700) — 폰은 절반(FX_ENGINE.mobileShare) · 끝 FX_ENGINE.maxParticles.
 * - 설정이 바뀌면(종류 · 색 · 방향 · 크기 · 속도) 입자를 새로 깔아요.
 * - 마우스가 다가가면 "살짝 비켜 감"(avoidPx 안에서 밀려남).
 * - "진짜 눈(overlay)"은 입자가 아니라 사진 · 영상 겹(ScreenFx.tsx)이라 여기서는 그리지 않아요.
 * 화면 상태(React)에 입자를 두지 않아요 — 수백 개를 매 장면 그리므로(시안 메모 그대로).
 */

import { FX_ENGINE } from "@/lib/config/limits";
import type { ScreenFxCfg } from "./config";
import { drawShape } from "./draw";
import { mixHex } from "./shapes";

type P = {
  k: string;
  x: number;
  y: number;
  s: number;
  c: string;
  ph: number;
  rot: number;
  vr: number;
  vx: number;
  vy: number;
  a: number;
  depth?: number;
  blur?: boolean;
  len?: number;
  ground?: number;
  wait?: number;
  tw?: number;
};

type Ripple = { x: number; y: number; r: number; a: number; c: string };

/** 종류마다 입자 수 기준(시안 값) */
const BASE: Record<string, number> = { meteor: 6, night: 70, firefly: 22, rain: 90, rainslant: 90, snowreal: 110, rise: 60 };

export function particleCount(p: string, amt: number, w: number, h: number, mobile: boolean): number {
  let n = Math.round((((BASE[p] ?? 40) * amt) / 5) * ((w * h) / (900 * 700)));
  if (mobile) n = Math.round(n * FX_ENGINE.mobileShare);
  return Math.max(3, Math.min(n, FX_ENGINE.maxParticles));
}

export class ScreenEngine {
  private ps: P[] = [];
  private rip: Ripple[] = [];
  private key = "";
  mouse: [number, number] | null = null;
  img: HTMLImageElement | null = null;

  constructor(private rand: () => number = Math.random) {}

  /** 지금 입자 수(시험용) */
  get count(): number {
    return this.ps.length;
  }

  private color(c: ScreenFxCfg, ac: string): string {
    return c.col === "grad" ? mixHex(c.c1, c.c2, this.rand()) : ac;
  }

  private make(c: ScreenFxCfg, ac: string, W: number, H: number, init: boolean): P {
    const R = this.rand;
    const k = c.p;
    const sp = c.speed / 4;
    const sz = c.size;
    const p: P = { k, x: R() * W, y: init ? R() * H : -20, s: sz * (0.6 + R() * 0.8), c: this.color(c, ac), ph: R() * 6.28, rot: R() * 6.28, vr: (R() - 0.5) * 0.04, a: 1, vx: 0, vy: 0 };
    const up = c.dir === "up" || k === "bubble" || k === "rise";
    const wind = c.dir === "wl" ? -1 : c.dir === "wr" ? 1 : 0;
    p.vy = (0.4 + R() * 0.6) * sp * (up ? -1 : 1);
    p.vx = wind * (0.4 + R() * 0.5) * sp;
    if (up && !init) p.y = H + 20;
    if (k === "snowreal") {
      const d = R();
      p.depth = d;
      p.s = sz * (0.25 + d * d * 1.3);
      p.vy = (0.25 + d * 0.9) * sp * (up ? -1 : 1); // "위로"면 위로 — 부호가 없으면 떨어진 뒤 다시 안 채워져요(2026-12-28)
      p.a = 0.35 + d * 0.6;
      p.blur = d > 0.8;
    }
    if (k === "snowdot") p.s = sz * (0.3 + R() * 0.5);
    if (k === "rain" || k === "rainslant") {
      p.vy = (7 + R() * 5) * sp;
      p.vx = k === "rainslant" ? (wind || 1) * p.vy * 0.35 : 0;
      p.len = sz * 1.2 + R() * sz;
      p.ground = H * (0.72 + R() * 0.27);
      p.a = 0.5 + R() * 0.4;
    }
    if (k === "rise") {
      p.s = 2.5 + R() * sz * 0.4;
      p.vy = -(0.3 + R() * 0.8) * sp;
      p.vx = (R() - 0.5) * 0.3;
    }
    if (k === "meteor") {
      p.x = W * (0.2 + R());
      p.y = -R() * H * 0.4;
      const v = (7 + R() * 6) * sp;
      p.vx = -v * 0.75;
      p.vy = v * 0.55;
      p.len = 60 + R() * 90;
      p.wait = init ? R() * 200 : 40 + R() * 220;
      p.s = 1 + R() * 1.5;
    }
    if (k === "night") {
      p.y = R() * H;
      p.s = 0.6 + R() * sz * 0.12;
      p.tw = 0.01 + R() * 0.04;
    }
    if (k === "firefly") {
      p.y = R() * H;
      p.s = 2 + R() * sz * 0.25;
      p.vx = (R() - 0.5) * 0.6 * sp;
      p.vy = (R() - 0.5) * 0.6 * sp;
      p.tw = 0.02 + R() * 0.03;
    }
    if (k === "bubble") p.s = sz * (0.7 + R() * 1.1);
    return p;
  }

  /** 한 장면 — ctx가 없으면 움직이기만(시험) */
  frame(ctx: CanvasRenderingContext2D | null, c: ScreenFxCfg, ac: string, W: number, H: number, mobile: boolean): void {
    if (ctx) ctx.clearRect(0, 0, W, H);
    if (c.p === "none" || c.p === "overlay" || (mobile && !c.mob)) {
      this.ps = [];
      this.rip = [];
      this.key = "";
      return;
    }
    const n = particleCount(c.p, c.amt, W, H, mobile);
    const key = [c.p, ac, c.col, c.c1, c.c2, c.dir, c.size, c.speed, W > 0 ? 1 : 0].join("|");
    if (key !== this.key) {
      this.key = key;
      this.ps = [];
      this.rip = [];
      for (let i = 0; i < n; i++) this.ps.push(this.make(c, ac, W, H, true));
    }
    while (this.ps.length < n) this.ps.push(this.make(c, ac, W, H, true));
    if (this.ps.length > n) this.ps.length = n;
    const sway = c.sway / 10;
    const m = this.mouse;
    const R = this.rand;
    for (let i = 0; i < this.ps.length; i++) {
      let p = this.ps[i];
      if (!p) continue;
      if (p.k === "meteor" && (p.wait ?? 0) > 0) {
        p.wait = (p.wait ?? 0) - 1;
        continue;
      }
      p.ph += 0.02;
      const straight = p.k === "rain" || p.k === "rainslant" || p.k === "meteor";
      if (p.k !== "night") {
        p.x += p.vx + (straight ? 0 : Math.sin(p.ph) * sway * (p.k === "snowreal" ? 0.3 + (p.depth ?? 0) : 1));
        p.y += p.vy;
      }
      if (p.k === "firefly") {
        p.vx = Math.max(-1, Math.min(1, p.vx + (R() - 0.5) * 0.05));
        p.vy = Math.max(-1, Math.min(1, p.vy + (R() - 0.5) * 0.05));
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
      }
      p.rot += p.vr;
      if (c.mouse === "avoid" && m) {
        const dx = p.x - m[0];
        const dy = p.y - m[1];
        const d = Math.hypot(dx, dy);
        const r = FX_ENGINE.avoidPx;
        if (d < r && d > 0.1) {
          const f = ((r - d) / r) * 3;
          p.x += (dx / d) * f;
          p.y += (dy / d) * f;
        }
      }
      const rain = p.k === "rain" || p.k === "rainslant";
      const gone = rain ? p.y > (p.ground ?? H) : (p.vy < 0 ? p.y < -40 : p.y > H + 40) || p.x < -80 || p.x > W + 80;
      if (gone && p.k !== "night" && p.k !== "firefly") {
        if (rain && c.ripple) this.rip.push({ x: p.x, y: p.ground ?? H, r: 1, a: 0.7, c: p.c });
        this.ps[i] = p = this.make(c, ac, W, H, false);
        if (p.k === "meteor") continue;
      }
      if (ctx) this.draw(ctx, p, H);
    }
    for (let i = this.rip.length - 1; i >= 0; i--) {
      const r = this.rip[i];
      if (!r) continue;
      r.r += 0.9;
      r.a -= 0.025;
      if (r.a <= 0) {
        this.rip.splice(i, 1);
        continue;
      }
      if (!ctx) continue;
      ctx.globalAlpha = r.a;
      ctx.strokeStyle = r.c;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r * 2, r.r * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (ctx) ctx.globalAlpha = 1;
  }

  private draw(x: CanvasRenderingContext2D, p: P, H: number): void {
    const k = p.k;
    if (k === "rise") {
      drawShape(x, "dot", { x: p.x, y: p.y, s: p.s, rot: 0, color: p.c, alpha: p.a * (0.3 + p.y / (H || 1)) });
      return;
    }
    if (k === "snowreal") {
      const r = p.s / 2 + 0.5;
      const rr = r * (p.blur ? 1.8 : 1.2);
      const g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
      g.addColorStop(0, p.c);
      g.addColorStop(p.blur ? 0.25 : 0.55, p.c);
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.globalAlpha = p.a;
      x.fillStyle = g;
      x.beginPath();
      x.arc(p.x, p.y, rr, 0, Math.PI * 2);
      x.fill();
      return;
    }
    if (k === "rain" || k === "rainslant") {
      x.globalAlpha = p.a;
      x.strokeStyle = p.c;
      x.lineWidth = 1.2;
      x.lineCap = "round";
      const l = (p.len ?? 10) / Math.hypot(p.vx, p.vy);
      x.beginPath();
      x.moveTo(p.x, p.y);
      x.lineTo(p.x - p.vx * l, p.y - p.vy * l);
      x.stroke();
      return;
    }
    if (k === "meteor") {
      const l = (p.len ?? 60) / Math.hypot(p.vx, p.vy);
      const tx = p.x - p.vx * l;
      const ty = p.y - p.vy * l;
      const g = x.createLinearGradient(p.x, p.y, tx, ty);
      g.addColorStop(0, p.c);
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.globalAlpha = 1;
      x.strokeStyle = g;
      x.lineWidth = p.s * 1.6;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(p.x, p.y);
      x.lineTo(tx, ty);
      x.stroke();
      drawShape(x, "dot", { x: p.x, y: p.y, s: p.s * 2.6, rot: 0, color: "#ffffff", alpha: 0.9 });
      return;
    }
    if (k === "night") {
      const a = 0.25 + 0.75 * Math.abs(Math.sin(p.ph * (p.tw ?? 0.02) * 50));
      drawShape(x, "dot", { x: p.x, y: p.y, s: p.s * 2, rot: 0, color: p.c, alpha: a });
      if (p.s > 1.6) {
        x.globalAlpha = a * 0.5;
        x.fillRect(p.x - p.s * 3, p.y - 0.4, p.s * 6, 0.8);
        x.fillRect(p.x - 0.4, p.y - p.s * 3, 0.8, p.s * 6);
      }
      return;
    }
    if (k === "firefly") {
      const a = 0.2 + 0.8 * Math.abs(Math.sin(p.ph * (p.tw ?? 0.02) * 40));
      const r = p.s * 4;
      const g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, p.c);
      g.addColorStop(0.25, p.c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.globalAlpha = a;
      x.fillStyle = g;
      x.beginPath();
      x.arc(p.x, p.y, r, 0, Math.PI * 2);
      x.fill();
      return;
    }
    const heartish = k === "heart" || k === "heartdot" || k === "heartline";
    const rot = k === "mine" ? Math.sin(p.ph) * 0.3 : heartish ? Math.sin(p.ph) * 0.25 : p.rot;
    drawShape(x, k, { x: p.x, y: p.y, s: p.s, rot, color: p.c, alpha: p.a, img: this.img });
  }
}
