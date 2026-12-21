"use client";

/**
 * 글마다의 화면 효과 › 직접 고르기 › 필터 상세(2026-12-08).
 * 홈 화면 효과 설정(features/admin/effects/FxPanel.tsx)의 필터 칸과 같은 칸 · 같은 범위 · 같은 글이에요:
 * - CRT 모니터: 모니터 색 · 나오는 방식(계속 켜 두기 / 가끔 전환됐다 돌아오기) · 가끔이면 전환 길이 · 얼마마다
 * - 글리치 2: 왜곡 정도 · 길이 · 얼마마다
 * - 트래킹 박스: 박스 개수 · 하나는 마우스 따라감 · 박스 색
 * 고르지 않은 칸은 보는 테마의 값을 보여 주고 그대로 따라가요(값은 글에 안 적힘 — lib/fx.ts FilterDetail).
 */

import { useThemeEffects } from "@/components/effects/ThemeEffects";
import { CRT_COLORS, CRT_MODES, TRACK_COLORS } from "@/lib/config/keys";
import { FX_RANGE, SCREEN_FX_0 } from "@/lib/effects/config";
import type { CustomFx } from "@/lib/fx";
import { EFFECTS as E } from "@/lib/text/effects";
import { FX_CUSTOM as T } from "@/lib/text/editor";
import styles from "./fx.module.css";

type Props = { v: CustomFx; set: (o: Partial<CustomFx>) => void };

export function FxFilterDetail({ v, set }: Props) {
  const theme = useThemeEffects().fx ?? SCREEN_FX_0;
  if (v.f !== "crt" && v.f !== "sig" && v.f !== "track") return null;
  const crt = v.crt ?? theme.crt;
  const crtMode = v.crt_mode ?? theme.crt_mode;
  const crtLen = v.crt_len ?? theme.crt_len;
  const crtGap = v.crt_gap ?? theme.crt_gap;
  const sigAmt = v.sig_amt ?? theme.sig_amt;
  const sigLen = v.sig_len ?? theme.sig_len;
  const sigGap = v.sig_gap ?? theme.sig_gap;
  const tbN = v.tb_n ?? theme.tb_n;
  const tbMouse = v.tb_mouse ?? theme.tb_mouse;
  const tbCol = v.tb_col ?? theme.tb_col;
  const tbC = v.tb_c ?? theme.tb_c;
  return (
    <div className={styles.detail} data-testid="fx-filter-detail">
      <p className={styles.detailHead}>{T.detail}</p>
      {v.f === "crt" && (
        <>
          <div className={styles.two}>
            <Pick label={E.crtColor} value={crt} items={CRT_COLORS} names={E.crtColors} onPick={(x) => set({ crt: x })} />
            <Pick label={E.crtMode} value={crtMode} items={CRT_MODES} names={E.crtModes} onPick={(x) => set({ crt_mode: x })} testId="fx-post-crt-mode" />
          </div>
          {crtMode === "flash" && (
            <>
              <div className={styles.two}>
                <Range label={E.crtLen} aria={E.crtLenAria} value={crtLen} range={FX_RANGE.crt_len} show={E.sec(crtLen / 10)} onChange={(x) => set({ crt_len: x })} />
                <Range label={E.every} aria={E.everyAria} value={crtGap} range={FX_RANGE.crt_gap} show={E.secInt(crtGap)} onChange={(x) => set({ crt_gap: x })} />
              </div>
              <p className={styles.help}>{E.crtHint}</p>
            </>
          )}
        </>
      )}
      {v.f === "sig" && (
        <>
          <Range label={E.sigAmt} value={sigAmt} range={FX_RANGE.sig_amt} show={String(sigAmt)} onChange={(x) => set({ sig_amt: x })} />
          <div className={styles.two}>
            <Range label={E.sigLen} aria={E.sigLenAria} value={sigLen} range={FX_RANGE.sig_len} show={E.sec(sigLen / 10)} onChange={(x) => set({ sig_len: x })} />
            <Range label={E.every} aria={E.everyAria} value={sigGap} range={FX_RANGE.sig_gap} show={E.secInt(sigGap)} onChange={(x) => set({ sig_gap: x })} />
          </div>
          <p className={styles.help}>{T.sigHint}</p>
        </>
      )}
      {v.f === "track" && (
        <>
          <div className={styles.two}>
            <Range label={E.tbN} value={tbN} range={FX_RANGE.tb_n} show={String(tbN)} onChange={(x) => set({ tb_n: x })} />
            <Pick label={T.tbMouse} value={tbMouse ? "on" : "off"} items={["on", "off"] as const} names={E.tbMouse} onPick={(x) => set({ tb_mouse: x === "on" })} />
          </div>
          <Pick label={E.tbColor} value={tbCol} items={TRACK_COLORS} names={E.tbColors} onPick={(x) => set({ tb_col: x })} />
          {tbCol === "custom" && (
            <label className={styles.colorCell}>
              <input type="color" className={styles.color} value={tbC} aria-label={E.tbCAria} onChange={(e) => set({ tb_c: e.target.value.toLowerCase() })} />
              <span className={styles.help}>{E.tbC}</span>
            </label>
          )}
        </>
      )}
      <p className={styles.help}>{T.detailHelp}</p>
    </div>
  );
}

function Pick<K extends string>({ label, value, items, names, onPick, testId }: { label: string; value: K; items: readonly K[]; names: Record<string, string>; onPick: (k: K) => void; testId?: string }) {
  return (
    <label className={styles.cell}>
      <span className={styles.help}>{label}</span>
      <select className={styles.sel} aria-label={label} value={value} onChange={(e) => onPick(e.target.value as K)} data-testid={testId}>
        {items.map((k) => (
          <option key={k} value={k}>
            {names[k] ?? k}
          </option>
        ))}
      </select>
    </label>
  );
}

function Range({ label, aria, value, range, show, onChange }: { label: string; aria?: string; value: number; range: { min: number; max: number }; show: string; onChange: (n: number) => void }) {
  return (
    <label className={styles.cell}>
      <span className={styles.rangeHead}>
        <span className={styles.help}>{label}</span>
        <span className={styles.num}>{show}</span>
      </span>
      <input type="range" className={styles.range} min={range.min} max={range.max} step={1} value={value} aria-label={aria ?? label} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
