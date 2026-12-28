"use client";

/**
 * 화면 효과 그리기(F19 ② · 시안 8-25 · 8-26 · D4 3-12 · 5-7) — 입자 하나 + 필터 하나(FX_STACK).
 *
 * 놓이는 곳(where):
 * - home: 홈 바탕화면(테마의 화면 효과) — 화면 크기 판에 붙어 따라와요.
 * - page: 포스팅 글 · 프로필 보기 · 페어틀 화면(글마다의 화면 효과 — 테마 따라가기 / 끄기 / 직접 고르기).
 * - preview: 효과 설정 화면의 미리보기 판.
 *
 * 지키는 것:
 * - 기기의 "동작 줄이기"를 켠 사람에게는 아무것도 그리지 않아요(시안 8-25 · CLAUDE.md 6장).
 *   홈의 "모션 끄기"는 따르지 않아요(R4-55 ① — 화면 효과는 제 설정으로 꺼요).
 * - 폰(좁은 화면)에서는 "모바일 켜기"일 때만 · 입자 양 절반.
 * - 모든 겹은 누르기를 받지 않아요. 화면 읽기에서도 빠져요(aria-hidden).
 * - 흔드는 필터(가끔 글리치 · VHS 띠 · 글리치 2)는 host 칸(그 화면)에 표시를 달아 그 화면을 흔들어요.
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useReducedMotion } from "@/lib/shell/motion";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { FX_ENGINE } from "@/lib/config/limits";
import type { ScreenFxCfg } from "@/lib/effects/config";
import { imageFor } from "@/lib/effects/draw";
import { ScreenEngine } from "@/lib/effects/screenEngine";
import { brightness, hueOf } from "@/lib/effects/shapes";
import { useNarrow } from "@/lib/shell/useNarrow";
import styles from "./screenFx.module.css";

export type FxColors = { bg: string; sf: string; tx: string; ac: string };
export type FxWhere = "home" | "page" | "preview";

type Props = {
  cfg: ScreenFxCfg | null;
  colors: FxColors;
  where: FxWhere;
  /** 흔드는 필터를 받을 화면(없으면 흔들지 않아요) */
  host?: RefObject<HTMLElement | null>;
  /** 미리보기에서 폰 모습을 보일 때 */
  mobile?: boolean;
  /** 늘어날 때마다 "지금 한 번 보기"(CRT 가끔 전환 · 글리치 2 — 설정 화면) */
  nudge?: number;
};

const CRT_HUE: Record<string, number> = { green: 75, amber: 0, blue: 170 };
const CRT_COLOR: Record<string, string> = { green: "#39ff7a", amber: "#ffb347", blue: "#7ec8ff" };
const TRACK_COLOR: Record<string, string> = { white: "#ffffff", black: "#111111" };

/** 흔드는 필터 · 신호 끊김 · 트래킹은 rAF가 필요해요 */
const needsLoop = (c: ScreenFxCfg, mobile: boolean) =>
  ((c.p !== "none" && c.p !== "overlay" && (!mobile || c.mob)) || c.f === "sig" || c.f === "track" || (c.f === "crt" && c.crt_mode === "flash"));

export function ScreenFx({ cfg, colors, where, host, mobile: forceMobile, nudge = 0 }: Props) {
  const reduced = useReducedMotion();
  const narrow = useNarrow();
  const mobile = forceMobile ?? narrow;
  if (!cfg || reduced) return null;
  if (cfg.p === "none" && cfg.f === "none") return null;
  if (mobile && !cfg.mob) return null;
  return <FxLayers cfg={cfg} colors={colors} where={where} host={host} mobile={mobile} nudge={nudge} />;
}

function FxLayers({ cfg, colors, where, host, mobile, nudge }: { cfg: ScreenFxCfg; colors: FxColors; where: FxWhere; mobile: boolean; nudge: number; host?: RefObject<HTMLElement | null> }) {
  const nowRef = useRef(nudge);
  const wantNow = useRef(false);
  useEffect(() => {
    if (nudge !== nowRef.current) {
      nowRef.current = nudge;
      wantNow.current = true;
    }
  }, [nudge]);
  const cv = useRef<HTMLCanvasElement | null>(null);
  const trk = useRef<HTMLDivElement | null>(null);
  const engine = useRef(new ScreenEngine());
  const cfgRef = useRef(cfg);
  const colRef = useRef(colors);
  const [sigOn, setSigOn] = useState(false);
  const [crtOn, setCrtOn] = useState(false);
  const fid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const dispRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const turbRef = useRef<SVGFETurbulenceElement | null>(null);
  const mine = useImageUrl(cfg.p === "mine" ? cfg.mine : null);
  const mineUrl = mine.status === "ok" ? mine.image.url : null;

  useEffect(() => {
    cfgRef.current = cfg;
    colRef.current = colors;
  }, [cfg, colors]);

  useEffect(() => {
    engine.current.img = imageFor(mineUrl);
  }, [mineUrl]);

  // 흔드는 필터: host 화면에 표시(가끔 글리치 · VHS 띠)
  useEffect(() => {
    const el = host?.current ?? null;
    markDist(el, cfg.f === "glitch" || cfg.f === "vhs" ? cfg.f : null);
    return () => markDist(el, null);
  }, [host, cfg.f]);

  // 글리치 2 · 신호 끊김: 끊기는 동안 host 화면에 SVG 변위 필터
  useEffect(() => {
    const el = host?.current ?? null;
    markSig(el, sigOn ? fid : null);
    return () => markSig(el, null);
  }, [host, sigOn, fid]);

  // 마우스(손가락은 안 봐요 — 비켜 가기 · 트래킹 박스가 따라가기)
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const c = cv.current ?? trk.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      engine.current.mouse = inside ? [e.clientX - r.left, e.clientY - r.top] : null;
    };
    const out = () => {
      engine.current.mouse = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", out);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", out);
    };
  }, []);

  const loop = needsLoop(cfg, mobile);
  useEffect(() => {
    if (!loop) return;
    let raf = 0;
    const sig = { next: 0, end: 0 };
    const crt = { next: 0, end: 0 };
    const tk: { box: HTMLDivElement | null; n: number; at: number; placed: boolean; b: { el: HTMLSpanElement; x: number; y: number; s: number }[] } = {
      box: null,
      n: 0,
      at: 0,
      placed: false,
      b: [],
    };
    let start = -1;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (start < 0) {
        start = t;
        sig.next = t + 1200;
        crt.next = t + 800;
      }
      const c = cfgRef.current;
      const col = colRef.current;
      if (wantNow.current) {
        wantNow.current = false;
        if (!sig.end) sig.next = 0;
        if (!crt.end) crt.next = 0;
      }
      // 입자
      const canvas = cv.current;
      if (canvas) {
        const W = canvas.clientWidth;
        const H = canvas.clientHeight;
        if (W && H) {
          const dpr = Math.min(window.devicePixelRatio || 1, mobile ? FX_ENGINE.dprMaxMobile : FX_ENGINE.dprMax);
          const pw = Math.round(W * dpr);
          const ph = Math.round(H * dpr);
          if (canvas.width !== pw || canvas.height !== ph) {
            canvas.width = pw;
            canvas.height = ph;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            engine.current.frame(ctx, c, col.ac, W, H, mobile);
          }
        }
      }
      // 글리치 2
      if (c.f === "sig") {
        if (!sig.end && t > sig.next) {
          sig.end = t + c.sig_len * 100 * (0.75 + Math.random() * 0.5);
          setSigOn(true);
        }
        if (sig.end && t < sig.end) {
          const D = dispRef.current;
          const T = turbRef.current;
          if (D && T && Math.random() < 0.34) {
            D.setAttribute("scale", String(c.sig_amt * 16 * (0.5 + Math.random() * 0.7)));
            T.setAttribute("seed", String((Math.random() * 99) | 0));
            T.setAttribute("baseFrequency", `0.00001 ${(0.01 + Math.random() * 0.07).toFixed(3)}`);
          }
        } else if (sig.end) {
          sig.end = 0;
          sig.next = t + c.sig_gap * 1000 * (0.7 + Math.random() * 0.6);
          dispRef.current?.setAttribute("scale", "0");
          setSigOn(false);
        }
      } else if (sig.end) {
        // 끊기는 도중에 다른 필터로 바꾸면 바로 끝내요(화면에 걸어 둔 SVG 필터가 남지 않게)
        sig.end = 0;
        sig.next = 0;
        setSigOn(false);
      }
      // CRT 가끔 전환
      if (c.f === "crt" && c.crt_mode === "flash") {
        if (!crt.end && t > crt.next) {
          crt.end = t + c.crt_len * 100;
          setCrtOn(true);
        } else if (crt.end && t > crt.end) {
          crt.end = 0;
          crt.next = t + c.crt_gap * 1000 * (0.7 + Math.random() * 0.6);
          setCrtOn(false);
        }
      } else if (crt.end) {
        crt.end = 0;
        crt.next = 0;
        setCrtOn(false);
      }
      // 트래킹 박스
      const box = trk.current;
      if (c.f === "track" && box) {
        const W = box.clientWidth;
        const H = box.clientHeight;
        // 박스 수가 바뀌었거나 · 다른 필터에 갔다가 돌아와 칸이 새로 생겼으면 처음부터
        if (tk.n !== c.tb_n || tk.box !== box) {
          tk.box = box;
          box.innerHTML = '<svg aria-hidden="true"></svg>';
          tk.n = c.tb_n;
          tk.b = [];
          tk.placed = false;
          for (let i = 0; i < c.tb_n; i++) {
            const b = document.createElement("span");
            b.appendChild(document.createElement("i"));
            box.appendChild(b);
            tk.b.push({ el: b, x: Math.random() * W, y: Math.random() * H, s: 70 + Math.random() * 50 });
          }
        }
        const m = engine.current.mouse;
        if (t - tk.at > FX_ENGINE.trackHopMs + Math.random() * 300) {
          tk.at = t;
          tk.b.forEach((b, i) => {
            if (i === 0 && c.tb_mouse && m) {
              b.x = m[0];
              b.y = m[1];
            } else if (Math.random() < 0.6 || !tk.placed) {
              b.x = 60 + Math.random() * Math.max(1, W - 120);
              b.y = 60 + Math.random() * Math.max(1, H - 120);
              b.s = 60 + Math.random() * 60;
            }
            place(b);
            (b.el.firstChild as HTMLElement).textContent = (Math.random() * 1.25).toFixed(4);
          });
          tk.placed = true;
          lines(box, tk.b);
        } else if (c.tb_mouse && m && tk.b[0]) {
          const b = tk.b[0];
          b.x += (m[0] - b.x) * 0.25;
          b.y += (m[1] - b.y) * 0.25;
          place(b);
          lines(box, tk.b);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    const box = trk.current;
    return () => {
      cancelAnimationFrame(raf);
      setSigOn(false);
      setCrtOn(false);
      if (box) box.innerHTML = "";
    };
  }, [loop, mobile]);

  const dark = brightness(colors.bg) < 110;
  const particles = cfg.p !== "none";
  const filt = cfg.f !== "none";
  const crtColor = cfg.crt === "theme" ? colors.ac : (CRT_COLOR[cfg.crt] ?? "#39ff7a");
  const crtHue = cfg.crt === "theme" ? hueOf(colors.ac) - 38 : (CRT_HUE[cfg.crt] ?? 75);
  const tbc = cfg.tb_col === "theme" ? colors.ac : cfg.tb_col === "custom" ? cfg.tb_c : (TRACK_COLOR[cfg.tb_col] ?? "#ffffff");
  const filterVars = {
    "--crt": crtColor,
    "--crtf": `${dark ? "" : "invert(1) "}grayscale(1) contrast(1.5) brightness(.95) sepia(1) hue-rotate(${crtHue}deg) saturate(4.5) brightness(1.05)`,
    "--tbc": tbc,
    "--tbs": brightness(tbc) > 140 ? "rgba(0,0,0,.85)" : "rgba(255,255,255,.85)",
  } as CSSProperties;

  return (
    <>
      {particles && (
        <div className={styles.root} data-where={where} data-layer={cfg.layer} data-fx-skip="" aria-hidden="true" data-testid="screen-fx" data-p={cfg.p} data-amt={cfg.amt} data-speed={cfg.speed} data-col={cfg.col === "grad" ? `${cfg.c1}-${cfg.c2}` : "theme"}>
          <div className={styles.view}>{cfg.p === "overlay" ? <Overlay cfg={cfg} dark={dark} /> : <canvas ref={cv} className={styles.canvas} />}</div>
        </div>
      )}
      {filt && (
        <div className={styles.root} data-where={where} data-layer="filter" data-fx-skip="" aria-hidden="true" data-testid="screen-filter" data-f={cfg.f} style={filterVars}>
          <div className={styles.view}>
            {cfg.f === "track" ? (
              <div ref={trk} className={styles.trk} />
            ) : (
              <Filter key={cfg.f} f={cfg.f} dark={dark} flash={cfg.f === "crt" && cfg.crt_mode === "flash"} on={cfg.f === "sig" ? sigOn : crtOn} />
            )}
            {cfg.f === "sig" && (
              <svg className={styles.svgf} aria-hidden="true">
                <filter id={fid} x="-5%" y="0" width="110%" height="100%">
                  <feTurbulence ref={turbRef} type="fractalNoise" baseFrequency="0.00001 0.04" numOctaves={1} seed={1} />
                  <feDisplacementMap ref={dispRef} in="SourceGraphic" scale={0} xChannelSelector="R" yChannelSelector="A" />
                </filter>
              </svg>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** 흔드는 필터 표시(가끔 글리치 · VHS 띠 — screenFx.module.css의 [data-fx-dist]) */
function markDist(el: HTMLElement | null, dist: string | null) {
  if (!el) return;
  if (dist) el.setAttribute("data-fx-dist", dist);
  else el.removeAttribute("data-fx-dist");
}

/** 글리치 2: 끊기는 동안만 그 화면에 SVG 필터(id는 이 효과의 것 — 글자만 · 숫자만) */
function markSig(el: HTMLElement | null, id: string | null) {
  if (!el) return;
  if (id) el.style.setProperty("filter", `url(#${id}) contrast(1.4) brightness(1.15)`);
  else el.style.removeProperty("filter");
}

function place(b: { el: HTMLSpanElement; x: number; y: number; s: number }) {
  b.el.style.cssText = `left:${b.x - b.s / 2}px;top:${b.y - b.s / 2}px;width:${b.s}px;height:${b.s}px`;
}

function lines(box: HTMLDivElement, bs: { x: number; y: number }[]) {
  const svg = box.firstChild as SVGSVGElement | null;
  if (!svg) return;
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  for (let i = 1; i < bs.length; i++) {
    const a = bs[i - 1];
    const b = bs[i];
    if (!a || !b) continue;
    const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
    l.setAttribute("x1", String(a.x));
    l.setAttribute("y1", String(a.y));
    l.setAttribute("x2", String(b.x));
    l.setAttribute("y2", String(b.y));
    svg.appendChild(l);
  }
}

/** 필름 노이즈 그림(한 번 만들어 두고 위치만 흔들어요 — 시안 메모) · 글리치 2는 파란 잡티 */
let NOISE: { gray: string; blue: string } | null = null;
function noiseImages(): { gray: string; blue: string } {
  if (NOISE) return NOISE;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 180;
    const x = c.getContext("2d");
    if (!x) throw new Error("no 2d");
    const d = x.createImageData(180, 180);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    const gray = c.toDataURL();
    for (let i = 0; i < d.data.length; i += 4) {
      const on = Math.random() > 0.86;
      d.data[i] = on ? 120 + Math.random() * 135 : 10;
      d.data[i + 1] = on ? 90 + Math.random() * 80 : 10;
      d.data[i + 2] = on ? 220 + Math.random() * 35 : 40;
    }
    x.putImageData(d, 0, 0);
    NOISE = { gray, blue: c.toDataURL() };
  } catch {
    NOISE = { gray: "", blue: "" };
  }
  return NOISE;
}

/**
 * 필터 한 겹. 잡티 그림은 필름 노이즈 · 글리치 2에만 깔아요 — 다른 필터로 바꾸면 반드시 지워요
 * (2026-12-07: 글리치 2 → CRT 등으로 바꾸면 파란 잡티가 남아 화면이 보라 점으로 꽉 찼음 · 시안 noiseBg도 그 밖엔 none).
 * 그래서 부르는 쪽이 f마다 새로 그리고(key) · 여기서도 f가 아니면 바로 비워요.
 */
function Filter({ f, dark, flash, on }: { f: string; dark: boolean; flash: boolean; on: boolean }) {
  const noisy = f === "noise" || f === "sig";
  const [img, setImg] = useState<{ f: string; url: string } | null>(null);
  useEffect(() => {
    if (!noisy) return;
    const n = noiseImages();
    const u = f === "noise" ? n.gray : n.blue;
    // 그림 주소는 이 기기에서 만든 data: 주소뿐이에요
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setImg(u ? { f, url: u } : null);
  }, [f, noisy]);
  const bg = noisy && img && img.f === f ? `url("${img.url}")` : null;
  return (
    <div className={styles.flt} data-f={f} data-dark={dark ? "1" : undefined} data-flash={flash ? "1" : undefined} data-on={on ? "1" : undefined} style={bg ? { backgroundImage: bg } : undefined}>
      {f === "vhs" && (
        <>
          <span className={styles.band} />
          <span className={styles.band2} />
        </>
      )}
      {f === "crt" && (
        <>
          <span className={styles.crt1} />
          <span className={styles.crt3} />
          <span className={styles.crt4} />
          <span className={styles.crt5} />
          <span className={styles.crt6} />
        </>
      )}
    </div>
  );
}

/** 진짜 눈(눈 영상 · 사진 겹치기) — 그림이 없으면 아무것도 안 그려요(설정 화면에 안내) */
function Overlay({ cfg, dark }: { cfg: ScreenFxCfg; dark: boolean }) {
  const st = useImageUrl(cfg.ovl);
  if (st.status !== "ok") return null;
  const url = st.image.url;
  const vars = { "--ow": `${30 + cfg.size * 4.5}%`, "--od": `${Math.round(60 / cfg.speed)}s` } as CSSProperties;
  return (
    <div className={styles.ovl} data-light={dark || st.image.video ? undefined : "1"} data-video={st.image.video ? "1" : undefined} style={vars} data-testid="screen-ovl">
      {st.image.video ? (
        <video src={url} muted loop autoPlay playsInline aria-hidden="true" />
      ) : (
        <>
          <i style={{ backgroundImage: `url("${url.replace(/["\\\n]/g, "")}")` }} />
          <i style={{ backgroundImage: `url("${url.replace(/["\\\n]/g, "")}")` }} />
        </>
      )}
    </div>
  );
}
