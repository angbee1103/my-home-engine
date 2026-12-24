"use client";
/**
 * 상태 칸의 게이지(확정 2026-12-24 · D11-W7-4 12-7-2) — 상태 게이지는 선 막대, 생존 게이지는 테마마다 다른 숫자 고리(고딕은 마름모).
 * 배치는 네 테마가 같고 꾸밈만 달라요. 색과 글꼴은 세계 설정을 그대로 따라가요.
 * 생존 게이지가 적으면(GAUGE.ring 미만) 고리 대신 상태 게이지 아래에 같은 막대로, 많으면(GAUGE.page 넘게) 쪽으로 넘겨요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import type { WorldStyle } from "@/lib/world/keys";
import { BAR, GAUGE } from "@/lib/world/limits";
import { barsOn } from "@/lib/world/rules";
import { BT } from "@/lib/world/textBag";
import type { PlayChar, PlayView } from "@/lib/world/types";
import bagCss from "./bag.module.css";
import css from "./gauges.module.css";
import { ditherOf } from "./dither";

type One = { id: string; kind: "hp" | "pol" | "men" | "gauge"; n: string; v: number };

/** 막대든 고리든 같은 것을 알려 줘요 — 오염도만 높을 때가 위험해요 */
const meter = (g: One) => ({
  role: "meter",
  "aria-label": g.n,
  "aria-valuemin": BAR.min,
  "aria-valuemax": BAR.max,
  "aria-valuenow": g.v,
  "data-b": g.kind,
  "data-bad": (g.kind === "pol" ? g.v >= BAR.high : g.v <= BAR.low) ? "1" : undefined,
  "data-none": g.v <= BAR.min ? "1" : undefined,
  "data-zero": g.kind === "gauge" && g.v <= BAR.min ? "1" : undefined,
  "data-testid": g.kind === "gauge" ? "gauge" : `bar-${g.kind}`,
});

function Line({ g }: { g: One }) {
  return (
    <div className={`${css.one} ${css.line}`} data-k="gline" {...meter(g)}>
      <span>{g.n}</span>
      <b>{g.v}</b>
      <div className={css.track} data-k="gtrack" aria-hidden="true">
        <div className={css.edge} data-k="gedge">
          <div className={css.well} data-k="gwell">
            <i style={{ width: `${g.v}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 68×68 안에 그려요. 둘레 = 2πr */
const C = 34;
const around = (r: number, v: number) => `${(2 * Math.PI * r * v) / BAR.max} 999`;

function Shape({ look, v }: { look: WorldStyle; v: number }) {
  if (look === "gothic") return <path className={css.dia} d="M34 2.5L65.5 34L34 65.5L2.5 34Z" />;
  if (look === "sf")
    return (
      <>
        <circle className={css.scope} cx={C} cy={C} r={32.5} strokeDasharray="34 17.05" transform="rotate(-30 34 34)" />
        <circle className={css.disc} cx={C} cy={C} r={21} />
        <g transform="rotate(135 34 34)" strokeWidth={5}>
          <circle className={css.rest} cx={C} cy={C} r={26.5} strokeDasharray={around(26.5, BAR.max * 0.75)} />
          <circle className={css.arc} data-k="garc" cx={C} cy={C} r={26.5} strokeDasharray={around(26.5, v * 0.75)} />
        </g>
        <path className={css.tip} d="M34 3.5V11.5" transform={`rotate(${225 + 2.7 * v} 34 34)`} />
        <path className={css.foot} d="M28 60h12l-2.5 4h-7z" />
      </>
    );
  if (look === "retro")
    return (
      <>
        <circle className={css.disc} cx={C} cy={C} r={22} />
        <g transform="rotate(-90 34 34)" strokeWidth={9}>
          <circle className={css.rest} cx={C} cy={C} r={27} />
          <circle className={css.arc} data-k="garc" cx={C} cy={C} r={27} strokeDasharray={around(27, v)} />
        </g>
        <path className={css.dots} d={ditherOf(v)} shapeRendering="crispEdges" />
        <circle className={css.rim} cx={C} cy={C} r={32} />
        <circle className={css.rim} cx={C} cy={C} r={22} />
      </>
    );
  return (
    <>
      <circle className={css.disc} cx={C} cy={C} r={22} />
      <g transform="rotate(-90 34 34)" strokeWidth={7}>
        <circle className={css.rest} cx={C} cy={C} r={28} />
        <circle className={css.arc} data-k="garc" cx={C} cy={C} r={28} strokeDasharray={around(28, v)} strokeLinecap="round" />
      </g>
    </>
  );
}

function Ring({ g, look }: { g: One; look: WorldStyle }) {
  return (
    <div className={`${css.one} ${css.ring}`} data-k="gring" {...meter(g)}>
      <div className={css.face}>
        <svg viewBox="0 0 68 68" aria-hidden="true">
          <Shape look={look} v={g.v} />
        </svg>
        <b>{g.v}</b>
      </div>
      <span>{g.n}</span>
    </div>
  );
}

/** 이름과 개수는 GM이 정하고, 체력처럼 모두가 봐요. 캐릭터가 바뀌면 첫 쪽부터(부르는 쪽이 key를 줘요) */
export function Gauges({ v, c }: { v: PlayView; c: PlayChar }) {
  const [page, setPage] = useState(1);
  const look = v.world.design.style;
  const bars = barsOn(v.rules).map((k): One => ({ id: k, kind: k, n: v.rules.bars[k].n, v: c.face.bars[k] ?? v.rules.bars[k].start }));
  const live = (c.face.gauges ?? []).map((g): One => ({ id: g.id, kind: "gauge", n: g.n, v: g.v }));
  const rings = live.length >= GAUGE.ring ? live : [];
  const lines = rings.length ? bars : [...bars, ...live];
  const pages = Math.max(1, Math.ceil(rings.length / GAUGE.page));
  const at = Math.min(page, pages);
  return (
    <div className={css.box} data-testid="bars">
      {lines.length ? (
        <div className={css.lines}>
          {lines.map((g) => (
            <Line key={g.id} g={g} />
          ))}
        </div>
      ) : null}
      {rings.length ? (
        <div className={css.rings} style={{ gridTemplateColumns: `repeat(${Math.min(GAUGE.row, rings.length)}, minmax(0, 1fr))` }}>
          {rings.slice((at - 1) * GAUGE.page, at * GAUGE.page).map((g) => (
            <Ring key={g.id} g={g} look={look} />
          ))}
        </div>
      ) : null}
      {pages > 1 ? (
        <div className={bagCss.pgr}>
          <Button data-k="btn" aria-label={BT.gaugePrev} disabled={at <= 1} onClick={() => setPage(at - 1)}>
            ‹
          </Button>
          <span>{BT.page(at, pages)}</span>
          <Button data-k="btn" aria-label={BT.gaugeNext} disabled={at >= pages} onClick={() => setPage(at + 1)} data-testid="gauge-next">
            ›
          </Button>
        </div>
      ) : null}
    </div>
  );
}
