"use client";

/**
 * 그릴 것 목록(Op) → SVG(F15 미리보기). PDF(lib/book/pdf.ts)와 같은 목록 · 같은 좌표(mm)를 그대로 그려요 —
 * 그래서 미리보기의 줄 바꿈 · 쪽 나누기가 PDF와 같아요. 미리보기에만 그리는 것(po)도 여기서는 그려요.
 */

import { memo } from "react";
import { cropMarks, verticalChars } from "@/lib/book/cover";
import { visibleRect } from "@/lib/book/images";
import type { CoverImage, PieceKey } from "@/lib/book/settings";
import type { Op } from "@/lib/book/types";
import { BOOK_MARKS } from "@/lib/config/limits";

export type Fonts = { body: string; sans: string };
export type Images = Partial<Record<PieceKey, CoverImage | null>>;

function OpEl({ o, fonts, images }: { o: Op; fonts: Fonts; images: Images }) {
  if (o.t === "rect")
    return (
      <rect
        x={o.x}
        y={o.y}
        width={o.w}
        height={o.h}
        rx={o.r}
        fill={o.fill ?? "none"}
        fillOpacity={o.fillOpacity}
        stroke={o.stroke}
        strokeOpacity={o.strokeOpacity}
        strokeWidth={o.stroke ? (o.sw ?? 0.2) : undefined}
        strokeDasharray={o.dash?.join(" ")}
      />
    );
  if (o.t === "line") return <line x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={o.sw} strokeDasharray={o.dash?.join(" ")} />;
  if (o.t === "circle") return <circle cx={o.cx} cy={o.cy} r={o.r} fill="none" stroke={o.stroke} strokeWidth={o.sw} strokeDasharray={o.dash?.join(" ")} />;
  if (o.t === "image") {
    const img = images[o.key as PieceKey];
    if (!img) return null;
    const r = visibleRect(img.w, img.h, o.w, o.h, o.zoom, o.px, o.py);
    return (
      <svg x={o.x} y={o.y} width={o.w} height={o.h} viewBox={`0 0 ${o.w} ${o.h}`} preserveAspectRatio="none" overflow="hidden">
        <image href={img.url} x={r.dx} y={r.dy} width={r.dw} height={r.dh} preserveAspectRatio="none" style={o.gray ? { filter: "grayscale(1)" } : undefined} />
      </svg>
    );
  }
  const common = { fontSize: o.size, fill: o.color, fontFamily: o.fam === "sans" ? fonts.sans : fonts.body, fontWeight: o.bold ? 700 : 400, opacity: o.opacity };
  if (o.vertical)
    return (
      <g {...common}>
        {verticalChars(o.s, o.x, o.y, o.size).map((c, i) => (
          <text key={i} x={c.x} y={c.y} textAnchor="middle">
            {c.ch}
          </text>
        ))}
      </g>
    );
  return (
    <text
      x={o.x}
      y={o.y}
      textAnchor={o.anchor ?? "start"}
      transform={o.skew ? `translate(${o.x} ${o.y}) skewX(${-o.skew}) translate(${-o.x} ${-o.y})` : undefined}
      style={{ whiteSpace: "pre" }}
      {...common}
    >
      {o.s}
    </text>
  );
}

export type SheetPart = { dx: number; ops: Op[]; paper: boolean; safe?: { x: number; y: number; w: number; h: number } | null };

/** 시트 한 장(낱장 · 스프레드 · 표지) — 둘레 여유 · 재단 여백 선 · 재단선 · 안전영역까지 */
export const SheetSvg = memo(function SheetSvg(p: {
  w: number;
  h: number;
  parts: SheetPart[];
  scale: number;
  bleed: number;
  marks: boolean;
  fonts: Fonts;
  images: Images;
  bg?: string;
  overlay?: Op[];
  overlayImg?: { url: string; x: number; y: number; w: number; h: number } | null;
  label: string;
  testId?: string;
}) {
  const pad = Math.max(p.bleed, BOOK_MARKS.offsetMin) + 7;
  const W = p.w + 2 * pad;
  const H = p.h + 2 * pad;
  return (
    <svg width={W * p.scale} height={H * p.scale} viewBox={`${-pad} ${-pad} ${W} ${H}`} role="img" aria-label={p.label} data-testid={p.testId} style={{ display: "block", flex: "none" }}>
      {p.parts.map((part, i) => (part.paper ? <rect key={`pp${i}`} x={part.dx} y={0} width={p.w / p.parts.length} height={p.h} fill="#ffffff" /> : null))}
      {p.parts.map((part, i) => (
        <g key={i} transform={part.dx ? `translate(${part.dx} 0)` : undefined}>
          {part.ops.map((o, j) => (
            <OpEl key={j} o={o} fonts={p.fonts} images={p.images} />
          ))}
          {part.safe ? <rect x={part.safe.x} y={part.safe.y} width={part.safe.w} height={part.safe.h} fill="none" stroke="#3a8fd9" strokeWidth={0.25} strokeDasharray="0.6 0.6" /> : null}
        </g>
      ))}
      {p.overlayImg ? <image href={p.overlayImg.url} x={p.overlayImg.x} y={p.overlayImg.y} width={p.overlayImg.w} height={p.overlayImg.h} preserveAspectRatio="none" opacity={0.5} /> : null}
      {p.overlay?.map((o, j) => (
        <OpEl key={`ov${j}`} o={o} fonts={p.fonts} images={p.images} />
      ))}
      {p.marks && p.bleed > 0 ? <rect x={-p.bleed} y={-p.bleed} width={p.w + 2 * p.bleed} height={p.h + 2 * p.bleed} fill="none" stroke="#d8566f" strokeWidth={0.25} strokeDasharray="1 0.8" /> : null}
      {p.marks ? cropMarks(0, 0, p.w, p.h, p.bleed, BOOK_MARKS.offsetMin, BOOK_MARKS.len).map((o, j) => <OpEl key={`m${j}`} o={o} fonts={p.fonts} images={p.images} />) : null}
    </svg>
  );
});
