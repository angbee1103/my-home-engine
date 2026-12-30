"use client";

/**
 * 커서 이펙트 설정 패널(시안 8-23 · 8-24 오른쪽 패널) — 탭 넷: 커서 모양 · 따라다니기 · 누를 때 · 색 · 크기.
 * 고르면 미리보기 판 · 홈에 바로, 저장은 0.4초 뒤 한 번(useEffectDraft).
 */

import { useState } from "react";
import { CURSOR_SHAPES, CURSOR_STATES, CURSOR_TRAILS, CURSOR_CLICKS, type CursorState } from "@/lib/config/keys";
import { CURSOR_RANGE, mineHotOf, type CursorCfg } from "@/lib/effects/config";
import { mixHex, PATHS } from "@/lib/effects/shapes";
import { EFFECTS as T } from "@/lib/text/effects";
import { cursorBox, cursorLook } from "@/components/effects/CursorFx";
import type { FxColors } from "@/components/effects/ScreenFx";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { ColorRow, Group, ImageSlot, onOff, Range, Segs } from "./parts";
import styles from "./effects.module.css";

type Props = { value: CursorCfg; set: (p: Partial<CursorCfg>) => void; colors: FxColors; mobile: boolean; /** "어디서 나올까" 칸을 빼요(세계의 커서 — 늘 플레이 화면) */ noScope?: boolean };

export function CursorPanel({ value: c, set, colors, mobile, noScope }: Props) {
  const [tab, setTab] = useState<"s" | "t" | "k" | "c">("s");
  return (
    <>
      <div className={styles.ptabs}>
        {(["s", "t", "k", "c"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} className={styles.ptab} onClick={() => setTab(k)}>
            {T.cTabs[k]}
          </button>
        ))}
      </div>
      <div className={styles.tabBody}>
        {tab === "s" && <ShapeTab c={c} set={set} colors={colors} mobile={mobile} />}
        {tab === "t" && <TrailTab c={c} set={set} />}
        {tab === "k" && <ClickTab c={c} set={set} />}
        {tab === "c" && <ColorTab c={c} set={set} noScope={noScope} />}
      </div>
    </>
  );
}

function ShapeTab({ c, set, colors, mobile }: { c: CursorCfg; set: Props["set"]; colors: FxColors; mobile: boolean }) {
  const [st, setSt] = useState<CursorState>("n");
  return (
    <>
      {mobile && <p className={styles.hint}>{T.shapeMobile}</p>}
      <Group label={T.shape}>
        <Segs items={onOff(T.on, T.off)} value={c.shape_on} onPick={(v) => set({ shape_on: v })} testId="cursor-shape-on" />
      </Group>
      {c.shape_on && (
        <>
          <Group label={T.editing}>
            <div className={styles.st3}>
              {CURSOR_STATES.map((s) => (
                <StateButton key={s} c={c} s={s} on={st === s} colors={colors} onPick={() => setSt(s)} />
              ))}
            </div>
          </Group>
          <Group label={T.shapeOf(T.states[st] ?? "")}>
            <Segs items={CURSOR_SHAPES.map((k) => [k, T.shapes[k]])} value={c.sh[st]} onPick={(v) => set({ sh: { ...c.sh, [st]: v } })} testId="cursor-shape-pick" />
          </Group>
          {c.sh[st] === "mine" && (
            <ImageSlot
              label={T.mineLab}
              value={c.mine[st]}
              cursor
              onPick={(v, hot) => set({ mine: { ...c.mine, [st]: v }, ...(hot ? { mine_hot: { ...allHot(c), [st]: hot } } : {}) })}
              empty={T.picNone}
            >
              <HotPicker c={c} st={st} set={set} />
            </ImageSlot>
          )}
          <Range label={T.csz} value={c.csz} min={CURSOR_RANGE.csz.min} max={CURSOR_RANGE.csz.max} onChange={(v) => set({ csz: v })} />
          <p className={styles.hint}>{T.textNote}</p>
        </>
      )}
    </>
  );
}

function StateButton({ c, s, on, colors, onPick }: { c: CursorCfg; s: CursorState; on: boolean; colors: FxColors; onPick: () => void }) {
  const st = useImageUrl(c.sh[s] === "mine" ? c.mine[s] : null);
  const look = cursorLook(c, colors, s, st.status === "ok" ? st.image : null);
  return (
    <button type="button" aria-pressed={on} onClick={onPick}>
      <span className={styles.pv} style={{ backgroundImage: look.bg }} aria-hidden="true" />
      {T.states[s]}
    </button>
  );
}

const allHot = (c: CursorCfg): Record<CursorState, [number, number]> => ({ n: mineHotOf(c, "n"), h: mineHotOf(c, "h"), p: mineHotOf(c, "p") });

/** 아홉 칸(왼쪽 위 → 오른쪽 아래) */
const SPOTS: [number, number][] = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x): [number, number] => [x, y]));
/** 미리보기 그림의 긴 변(px) */
const HOT_PV = 88;

/**
 * 내 그림의 누르는 점 고르기(B10 뒤 커서 고침 · 확정 2026-12-12 · 25-B10 기록 9장) — 왼쪽: 그림 + 지금 점 · 오른쪽: 아홉 칸.
 * 커서 파일(.cur · .ani)에 적힌 점이 아홉 칸 밖이면 한 줄로 알려요. 미리보기 판에서 바로 눌러 보며 맞춰요.
 */
function HotPicker({ c, st, set }: { c: CursorCfg; st: CursorState; set: Props["set"] }) {
  const img = useImageUrl(c.mine[st]);
  const hot = mineHotOf(c, st);
  const at = SPOTS.findIndex(([x, y]) => x === hot[0] && y === hot[1]);
  const ar = img.status === "ok" && img.image.w > 0 && img.image.h > 0 ? img.image.w / img.image.h : 1;
  const [bw, bh] = cursorBox(HOT_PV, ar);
  return (
    <div className={styles.hotBox} data-testid="cursor-hot">
      <p className={styles.lab}>{T.hot}</p>
      <div className={styles.hotRow}>
        <span className={styles.hotPv} style={{ width: HOT_PV, height: HOT_PV }} aria-hidden="true">
          <span className={styles.hotPic} style={{ width: bw, height: bh, backgroundImage: img.status === "ok" ? `url("${img.image.url.replace(/["\\\n]/g, "")}")` : undefined }}>
            <i className={styles.hotDot} style={{ left: `${hot[0] * 100}%`, top: `${hot[1] * 100}%` }} data-testid="cursor-hot-dot" />
          </span>
        </span>
        <div className={styles.hotGrid} role="group" aria-label={T.hot}>
          {SPOTS.map(([x, y], i) => (
            <button
              key={i}
              type="button"
              className={styles.hotCell}
              aria-pressed={i === at}
              aria-label={T.hotPick(T.hotSpots[i] ?? "")}
              title={T.hotSpots[i]}
              onClick={() => set({ mine_hot: { ...allHot(c), [st]: [x, y] } })}
            >
              <i style={{ left: `calc(10px + ${x} * (100% - 20px))`, top: `calc(10px + ${y} * (100% - 20px))` }} />
            </button>
          ))}
        </div>
      </div>
      <p className={styles.hint}>{at < 0 ? T.hotFile : T.hotHint}</p>
    </div>
  );
}

/** 따라다니는 효과 모양 단추의 작은 그림(시안 8-23 그대로 — 포인트 색) */
function TrailIcon({ k }: { k: string }) {
  if (k === "line") return <svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="currentColor" /></svg>;
  if (k === "bubble")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5.5 7.5a5 5 0 0 1 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  if (k === "mine")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="3" y="3" width="14" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="8" cy="8" r="1.8" fill="currentColor" />
        <path d="M4 15l4-4 3 3 2-2 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  const key = k === "snow" ? "snowflake" : k === "heartline" ? "heart" : k;
  const d = (PATHS as Record<string, string>)[key] ?? PATHS.star4;
  const vb = k === "heartdot" ? "0 0 9 8" : "0 0 20 20";
  const stroke = k === "snow" || k === "heartline";
  return (
    <svg viewBox={vb} aria-hidden="true">
      <path d={d} fill={stroke ? "none" : "currentColor"} stroke={stroke ? "currentColor" : undefined} strokeWidth={stroke ? 1.6 : undefined} strokeLinecap="round" />
    </svg>
  );
}

function TrailTab({ c, set }: { c: CursorCfg; set: Props["set"] }) {
  return (
    <>
      <Group label={T.trail}>
        <Segs items={onOff(T.on, T.off)} value={c.trail_on} onPick={(v) => set({ trail_on: v })} testId="cursor-trail-on" />
      </Group>
      {c.trail_on && (
        <>
          <Group label={T.trailShape}>
            <Segs
              items={CURSOR_TRAILS.map((k) => [
                k,
                <span key={k} className={styles.ico}>
                  <i>
                    <TrailIcon k={k} />
                  </i>
                  {T.trails[k]}
                </span>,
              ])}
              value={c.tr}
              onPick={(v) => set({ tr: v })}
              testId="cursor-trail-pick"
            />
          </Group>
          {c.tr === "mine" && <ImageSlot label={T.trailMine} value={c.tr_mine} onPick={(v) => set({ tr_mine: v })} />}
        </>
      )}
    </>
  );
}

function ClickTab({ c, set }: { c: CursorCfg; set: Props["set"] }) {
  return (
    <>
      <Group label={T.click}>
        <Segs items={onOff(T.on, T.off)} value={c.click_on} onPick={(v) => set({ click_on: v })} testId="cursor-click-on" />
      </Group>
      {c.click_on && (
        <Group label={T.trailShape}>
          <Segs items={CURSOR_CLICKS.map((k) => [k, T.clicks[k]])} value={c.ck} onPick={(v) => set({ ck: v })} testId="cursor-click-pick" />
        </Group>
      )}
      <p className={styles.hint}>{T.clickMobile}</p>
    </>
  );
}

function ColorTab({ c, set, noScope }: { c: CursorCfg; set: Props["set"]; noScope?: boolean }) {
  return (
    <>
      <Group label={T.color}>
        <Segs items={[["theme", T.colorModes.theme], ["grad", T.colorModes.grad]]} value={c.col} onPick={(v) => set({ col: v as CursorCfg["col"] })} />
      </Group>
      {c.col === "grad" && <Grad c1={c.c1} c2={c.c2} onC1={(v) => set({ c1: v })} onC2={(v) => set({ c2: v })} dots />}
      <Range label={T.size} value={c.size} min={CURSOR_RANGE.size.min} max={CURSOR_RANGE.size.max} onChange={(v) => set({ size: v })} />
      <Range label={T.amount} value={c.amt} min={CURSOR_RANGE.amt.min} max={CURSOR_RANGE.amt.max} onChange={(v) => set({ amt: v })} />
      <Range label={T.life} aria={T.life} value={c.life} min={CURSOR_RANGE.life.min} max={CURSOR_RANGE.life.max} onChange={(v) => set({ life: v })} show={T.sec(c.life / 10)} />
      <Group label={T.dir}>
        <Segs items={(["up", "down", "none"] as const).map((k) => [k, T.cDirs[k]])} value={c.dir} onPick={(v) => set({ dir: v })} />
      </Group>
      {noScope ? null : (
        <Group label={T.scope} hint={T.scopeHint}>
          <Segs items={(["home", "all"] as const).map((k) => [k, T.scopes[k]])} value={c.scope} onPick={(v) => set({ scope: v })} testId="cursor-scope" />
        </Group>
      )}
    </>
  );
}

export function Grad({ c1, c2, onC1, onC2, dots }: { c1: string; c2: string; onC1: (v: string) => void; onC2: (v: string) => void; dots?: boolean }) {
  return (
    <div className={styles.gradBox}>
      <ColorRow label={T.c1} aria={T.c1Aria} value={c1} onChange={onC1} />
      <ColorRow label={T.c2} aria={T.c2Aria} value={c2} onChange={onC2} />
      <div className={styles.grad} style={{ background: `linear-gradient(90deg, ${c1}, ${c2})` }} aria-hidden="true" />
      {dots && (
        <div className={styles.gdots} aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <i key={i} style={{ background: mixHex(c1, c2, i / 6) }} />
          ))}
        </div>
      )}
      {dots && <p className={styles.hint}>{T.gradHint}</p>}
    </div>
  );
}
