"use client";

/**
 * 글 배경 · 겉 테두리(시안 2-5 · 2-6 · D5 7-2 · 15장 E posting.bg · frame).
 * - 글 배경: 없음 / 단색(견본 다섯 + 직접 입력 #rrggbb) / 사진(그림 넣기 창 · 글자 흰 / 검 · 사진 덮는 정도 0 ~ 80%).
 * - 겉 테두리: 있음(네모 틀 안에만 배경) / 없음(틀 없이 페이지 안쪽 전체).
 * - 오른쪽 작은 그림이 "글 보기에서 이렇게 보여요"를 바로 보여 줘요. 본문 칸에도 같은 배경이 깔려요.
 */

import { useState } from "react";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { POST_BG_COLORS } from "@/lib/config/swatches";
import { DECO_RANGE } from "@/lib/config/limits";
import type { PostBg } from "@/lib/data/posting";
import type { Reach } from "@/lib/data/types";
import { isHex } from "@/lib/richtext/blocks";
import { SET } from "@/lib/text/posting";
import { BgPhoto, bgVars, hasBg } from "../look";
import styles from "./settings.module.css";

const DIM = DECO_RANGE.posting.bgDimPct;
const DIM_STEP = 10;

type Props = { bg: PostBg; frame: boolean; onBg: (b: PostBg) => void; onFrame: (f: boolean) => void; reach: Reach };

export function LookField({ bg, frame, onBg, onFrame, reach }: Props) {
  const [pick, setPick] = useState(false);
  const [hex, setHex] = useState(bg.color);
  const set = (p: Partial<PostBg>) => onBg({ ...bg, ...p });

  return (
    <div className={styles.card} data-testid="look-field">
      <h3 className={styles.cardTitle}>{SET.look}</h3>
      <div className={styles.lookRow}>
        <div className={styles.lookSide}>
          <fieldset className={styles.fs}>
            <legend className={styles.lab}>{SET.bg}</legend>
            <div className={styles.opts}>
              {(["none", "color", "photo"] as const).map((m) => (
                <label key={m} className={styles.opt}>
                  <input type="radio" name="post-bg" checked={bg.mode === m} onChange={() => set({ mode: m })} />
                  {SET.bgModes[m]}
                </label>
              ))}
            </div>
          </fieldset>
          {bg.mode === "color" && (
            <div className={styles.swRow}>
              {POST_BG_COLORS.map((c) => (
                <button key={c} type="button" className={styles.sw} style={{ background: c }} aria-label={c} aria-pressed={bg.color === c} onClick={() => { set({ color: c }); setHex(c); }} />
              ))}
              <label className={styles.hex}>
                {SET.bgHex}
                <input
                  value={hex}
                  onChange={(e) => {
                    setHex(e.target.value);
                    const v = e.target.value.trim();
                    if (isHex(v)) set({ color: v.toLowerCase() });
                  }}
                  maxLength={7}
                  spellCheck={false}
                />
              </label>
            </div>
          )}
          {bg.mode === "photo" && (
            <div className={styles.photoBox}>
              <button type="button" className={styles.btn} onClick={() => setPick(true)}>
                {bg.img ? SET.coverChange : SET.bgPhotoPick}
              </button>
              <div className={styles.prow}>
                <span className={styles.plab}>{SET.bgText}</span>
                <span className={styles.seg} role="group" aria-label={SET.bgText}>
                  {(["white", "black"] as const).map((t) => (
                    <button key={t} type="button" aria-pressed={bg.text === t} onClick={() => set({ text: t })}>
                      {SET.bgTextOpts[t]}
                    </button>
                  ))}
                </span>
              </div>
              <div className={styles.prow}>
                <span className={styles.plab}>{SET.bgDim}</span>
                <span className={styles.stepper}>
                  <button type="button" className={styles.step} aria-label={`${SET.bgDim} 줄이기`} onClick={() => set({ dim: Math.max(DIM.min, bg.dim - DIM_STEP) })} disabled={bg.dim <= DIM.min}>
                    −
                  </button>
                  <span className={styles.stv} aria-live="polite">
                    {bg.dim}%
                  </span>
                  <button type="button" className={styles.step} aria-label={`${SET.bgDim} 늘리기`} onClick={() => set({ dim: Math.min(DIM.max, bg.dim + DIM_STEP) })} disabled={bg.dim >= DIM.max}>
                    +
                  </button>
                </span>
              </div>
              <ImagePicker
                open={pick}
                onClose={() => setPick(false)}
                title={SET.bgPhoto}
                slots={[{ key: "bg", label: SET.bgPhoto, ratio: null }]}
                value={bg.img ? { img: bg.img, crops: {} } : null}
                reach={reach}
                onPick={(v) => {
                  set({ img: v.img });
                  setPick(false);
                }}
              />
            </div>
          )}
          <fieldset className={styles.fs}>
            <legend className={styles.lab}>{SET.frame}</legend>
            <div className={styles.optsCol}>
              {([true, false] as const).map((f) => (
                <label key={String(f)} className={styles.opt}>
                  <input type="radio" name="post-frame" checked={frame === f} onChange={() => onFrame(f)} />
                  {f ? SET.frameOpts.on : SET.frameOpts.off}
                </label>
              ))}
            </div>
          </fieldset>
          <p className={styles.help}>{SET.frameNote(frame, hasBg(bg))}</p>
        </div>
        <div className={styles.lookSide}>
          <span className={styles.lab}>{SET.miniLabel}</span>
          <Mini bg={bg} frame={frame} />
          <p className={styles.help}>{SET.miniNote}</p>
        </div>
      </div>
    </div>
  );
}

/** 작은 미리보기 — 메뉴줄 + 글 판(틀 있음 = 네모 안 / 없음 = 페이지 전체) */
function Mini({ bg, frame }: { bg: PostBg; frame: boolean }) {
  const outer = !frame && hasBg(bg);
  return (
    <div className={styles.mini} style={outer ? bgVars(bg) : undefined} aria-hidden="true" data-testid="look-mini">
      {outer && <BgPhoto bg={bg} />}
      <div className={styles.miniBar} />
      <div className={frame ? styles.miniBox : styles.miniBare} style={frame ? bgVars(bg) : undefined}>
        {frame && <BgPhoto bg={bg} />}
        <div className={styles.miniLines}>
          <i className={styles.miniT} />
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  );
}
