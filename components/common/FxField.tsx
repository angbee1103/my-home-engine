"use client";

/**
 * 화면 효과 고르는 칸(D4 3-12 · 시안 2-5 글 설정 "화면 효과").
 * "테마 기본 따라가기 / 끄기 (읽기 편하게) / 직접 고르기" → 직접 고르기면 입자 하나 + 화면 필터 하나(FX_STACK)
 * + 양 · 속도 · 색(테마 색 / 두 색 그라데이션)도 이 글만 따로(2026-12-07 · lib/fx.ts).
 * + 필터 상세(CRT 색 · 가끔 전환 · 글리치 2 · 트래킹 박스)도 홈 화면 효과처럼(2026-12-08 · FxFilterDetail).
 * 포스팅 글 설정에 있고, 페어 편집 설정 · 프로필 쓰기 화면에도 같은 칸을 넣어요(시안에 없음 — 00 문서 13-12).
 * 효과를 그리는 곳은 components/effects(ThemeEffects `resolvePostFx`). 이 칸은 고른 값만 돌려줘요.
 */

import { useId } from "react";
import { FX_COLOR_MODES, FX_FILTERS, FX_MODES, FX_PARTICLES, type FxColorMode, type FxFilter, type FxMode, type FxParticle } from "@/lib/config/keys";
import { FX_RANGE } from "@/lib/effects/config";
import { CUSTOM_FX_0, normalizeFx, type CustomFx, type PostFx } from "@/lib/fx";
import { FX_CUSTOM as T, FX_FILTER_LABEL, FX_MODE_LABEL, FX_PARTICLE_LABEL } from "@/lib/text/editor";
import { FxFilterDetail } from "./FxFilterDetail";
import styles from "./fx.module.css";

type Props = { value: PostFx; onChange: (v: PostFx) => void; label?: string };

export function FxField({ value, onChange, label = "화면 효과" }: Props) {
  const v = normalizeFx(value);
  const id = useId();
  return (
    <fieldset className={styles.field} data-testid="fx-field">
      <legend className={styles.legend}>{label}</legend>
      <label className={styles.full}>
        <span className="sr-only">{label}</span>
        <select
          id={id}
          className={styles.sel}
          value={v.mode}
          onChange={(e) => {
            const mode = e.target.value as FxMode;
            onChange(mode === "custom" ? CUSTOM_FX_0 : { mode });
          }}
        >
          {FX_MODES.map((m) => (
            <option key={m} value={m}>
              {FX_MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </label>
      {v.mode === "custom" && <Custom v={v as CustomFx} onChange={onChange} />}
    </fieldset>
  );
}

function Custom({ v, onChange }: { v: CustomFx; onChange: (v: PostFx) => void }) {
  const set = (o: Partial<CustomFx>) => onChange({ ...v, ...o });
  return (
    <>
      <div className={styles.two}>
        <label className={styles.cell}>
          <span className={styles.help}>{T.particle}</span>
          <select className={styles.sel} aria-label={T.particleAria} value={v.p} onChange={(e) => set({ p: e.target.value as FxParticle })}>
            {FX_PARTICLES.map((p) => (
              <option key={p} value={p}>
                {FX_PARTICLE_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.cell}>
          <span className={styles.help}>{T.filter}</span>
          <select className={styles.sel} aria-label={T.filter} value={v.f} onChange={(e) => set({ f: e.target.value as FxFilter })}>
            {FX_FILTERS.map((f) => (
              <option key={f} value={f}>
                {FX_FILTER_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <FxFilterDetail v={v} set={set} />
      <div className={styles.two}>
        <Range label={T.amt} value={v.amt} range={FX_RANGE.amt} onChange={(amt) => set({ amt })} />
        <Range label={T.speed} value={v.speed} range={FX_RANGE.speed} onChange={(speed) => set({ speed })} />
      </div>
      <label className={styles.cell}>
        <span className={styles.help}>{T.col}</span>
        <select className={styles.sel} aria-label={T.col} value={v.col} onChange={(e) => set({ col: e.target.value as FxColorMode })}>
          {FX_COLOR_MODES.map((c) => (
            <option key={c} value={c}>
              {T.colLabel[c]}
            </option>
          ))}
        </select>
      </label>
      {v.col === "grad" && (
        <div className={styles.two}>
          <ColorPick label={T.c1} value={v.c1} onChange={(c1) => set({ c1 })} />
          <ColorPick label={T.c2} value={v.c2} onChange={(c2) => set({ c2 })} />
        </div>
      )}
      <p className={styles.help}>{T.help}</p>
    </>
  );
}

function Range({ label, value, range, onChange }: { label: string; value: number; range: { min: number; max: number }; onChange: (n: number) => void }) {
  return (
    <label className={styles.cell}>
      <span className={styles.rangeHead}>
        <span className={styles.help}>{label}</span>
        <span className={styles.num}>{value}</span>
      </span>
      <input type="range" className={styles.range} min={range.min} max={range.max} step={1} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <label className={styles.colorCell}>
      <input type="color" className={styles.color} value={value} aria-label={label} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      <span className={styles.help}>{label}</span>
    </label>
  );
}
