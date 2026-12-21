"use client";

/**
 * 여러 페어틀이 같이 그리는 조각 — 키 막대(HEIGHT) · 관계(RELATION) · 특징 줄 · 캐릭터 빼기 단추.
 * 색은 틀의 CSS 변수(--fg · --ln · --phb)를 따라가요.
 */

import type { CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_LIMITS } from "@/lib/config/limits";
import {
  heightNum,
  heightScale,
  type PairChar,
  type PairData,
} from "@/lib/data/pair";
import { FULL } from "@/lib/text/pairFrames";
import { Field } from "../edit/parts";
import type { FrameEdit } from "./useFrameEdit";
import fs from "./frame.module.css";
import styles from "./shared.module.css";

/** 키 막대 — 키재기 눈금(F11 고침 · heightScale을 그대로) */
export function Heights({
  chars,
  editing,
  fx,
}: {
  chars: PairChar[];
  editing: boolean;
  fx: FrameEdit;
}) {
  const heights = chars.map((c) => heightNum(c.h));
  const hs = heightScale(heights);
  return (
    <div
      className={styles.heights}
      data-testid="frame-heights"
      data-floor={hs.floor}
    >
      <div className={styles.hplot}>
        {hs.ticks.map((t) => (
          <span
            key={t}
            className={styles.htick}
            style={{ bottom: `${Math.round((t - hs.floor) * hs.pxPerCm)}px` }}
            aria-hidden="true"
          >
            <span>{t}</span>
          </span>
        ))}
        {chars.map((c, i) => (
          <div key={c.key} className={styles.hcol}>
            <span className={styles.hval}>
              {editing ? (
                <Field
                  value={c.h}
                  onCommit={(v) => fx.setChar(c.key, { h: v.trim() })}
                  label={FULL.heightAria}
                  editing
                  size={3}
                  maxLength={PAIR_LIMITS.short}
                />
              ) : (
                c.h
              )}
              cm
            </span>
            <span
              className={styles.hbar}
              style={{ height: `${hs.bars[i]}px`, background: c.point }}
              data-h={heights[i]}
            />
          </div>
        ))}
      </div>
      <div className={styles.hnames}>
        {chars.map((c) => (
          <span key={c.key}>{c.name.trim() || `[캐릭터 ${c.key}]`}</span>
        ))}
      </div>
    </div>
  );
}

/** 관계 — 둘 사이 / 서로 사이 · 관계 줄(A → B · 호칭) · 메모(시안 5-3 · 5-7) */
export function Relations({
  p,
  editing,
  fx,
  memo = true,
}: {
  p: PairData;
  editing: boolean;
  fx: FrameEdit;
  memo?: boolean;
}) {
  return (
    <div className={styles.rels}>
      <table className={styles.tb}>
        <tbody>
          <tr>
            <th>{FULL.relSep(p.chars.length)}</th>
            <td>
              <Field
                value={p.rel_title}
                onCommit={(v) => fxSetPair(fx, { rel_title: v })}
                label={FULL.relSep(p.chars.length)}
                placeholder="[관계]"
                editing={editing}
                size={8}
                maxLength={PAIR_LIMITS.field}
              />
            </td>
          </tr>
        </tbody>
      </table>
      {p.rels.map((r, i) => (
        <div key={i} className={styles.rrow} data-testid="frame-rel">
          <span className={styles.rl}>
            {editing ? (
              <>
                <button
                  type="button"
                  className={fs.etx}
                  aria-label={FULL.relFrom}
                  onClick={() => fx.cycleRel(i, "a")}
                >
                  {r.a} ▾
                </button>
                →
                <button
                  type="button"
                  className={fs.etx}
                  aria-label={FULL.relTo}
                  onClick={() => fx.cycleRel(i, "b")}
                >
                  {r.b} ▾
                </button>
              </>
            ) : (
              `${r.a} → ${r.b}`
            )}
          </span>
          <span className={styles.rv}>
            <Field
              value={r.call}
              onCommit={(v) => fx.setRel(i, v)}
              label={FULL.callAria}
              placeholder="[호칭]"
              editing={editing}
              maxLength={PAIR_LIMITS.field}
            />
            {!editing && r.t ? <span className={styles.rt}>{r.t}</span> : null}
            {editing && (
              <button
                type="button"
                className={fs.erm}
                aria-label={FULL.relRemove}
                onClick={() => fx.removeRel(i)}
              >
                <Icon name="close" size={12} />
              </button>
            )}
          </span>
        </div>
      ))}
      {editing && p.rels.length < PAIR_LIMITS.rels && (
        <button
          type="button"
          className={fs.eadd}
          style={{ marginTop: 6, width: "100%" }}
          onClick={fx.addRel}
        >
          {FULL.addRel}
        </button>
      )}
      {memo && (editing || p.memo.trim()) && (
        <table className={styles.tb}>
          <tbody>
            <tr>
              <th>{FULL.memo}</th>
              <td style={{ lineHeight: 1.7 }}>
                <Field
                  value={p.memo}
                  onCommit={(v) => fxSetPair(fx, { memo: v })}
                  label={FULL.memo}
                  placeholder="[자유 글칸]"
                  editing={editing}
                  multiline
                  maxLength={PAIR_LIMITS.memo}
                />
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

function fxSetPair(fx: FrameEdit, patch: Partial<PairData>) {
  fx.patch(patch);
}

/** 특징 줄(보기 = 줄마다 · 편집 = 줄마다 칸 + 빼기 · [+ 특징]) */
export function FeatRows({
  c,
  editing,
  fx,
}: {
  c: PairChar;
  editing: boolean;
  fx: FrameEdit;
}) {
  if (!editing) {
    return (
      <>
        {c.feats
          .filter((f) => f.trim())
          .map((f, i) => (
            <div key={i}>{f}</div>
          ))}
      </>
    );
  }
  return (
    <>
      {c.feats.map((f, i) => (
        <div key={i} className={fs.erow} style={{ margin: "3px 0" }}>
          <Field
            value={f}
            onCommit={(v) => fx.setFeat(c.key, i, v)}
            label={FULL.featAria}
            placeholder="[특징]"
            editing
            maxLength={PAIR_LIMITS.field}
          />
          <button
            type="button"
            className={fs.erm}
            aria-label={FULL.featRemove}
            onClick={() => fx.removeFeat(c.key, i)}
          >
            <Icon name="minus" size={12} />
          </button>
        </div>
      ))}
      {c.feats.length < PAIR_LIMITS.feats && (
        <button
          type="button"
          className={fs.eadd}
          style={{ marginTop: 4 }}
          onClick={() => fx.addFeat(c.key)}
        >
          {FULL.addFeat}
        </button>
      )}
    </>
  );
}

/** 캐릭터 빼기(× · 편집 중 · 두 명보다 많을 때만) */
export function RemoveChar({
  c,
  fx,
  editing,
  className,
  style,
}: {
  c: PairChar;
  fx: FrameEdit;
  editing: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  if (!editing || !fx.canRemove) return null;
  return (
    <button
      type="button"
      className={[fs.erm, className].filter(Boolean).join(" ")}
      style={style}
      aria-label={FULL.removeChar(c.name.trim() || `[캐릭터 ${c.key}]`)}
      onClick={() => fx.removeChar(c.key)}
    >
      <Icon name="close" size={12} />
    </button>
  );
}
