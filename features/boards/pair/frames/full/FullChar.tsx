"use client";

/**
 * 기본형 페어틀의 캐릭터 한 칸(시안 5-3 · 5-4) — 전신 3:5 · CHARACTER · 이름 · 키 · 성별 · 특징 · 머리 / 눈 / 포인트 색 · 대사 · 그릴 때 참고.
 * Full.tsx가 캐릭터마다 하나씩 그려요(한 파일 500줄 안팎 — F23 가-10에서 떼어 냄).
 */

import { PAIR_LIMITS } from "@/lib/config/limits";
import { charName, PAIR_RATIO, type PairChar } from "@/lib/data/pair";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FULL } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { FeatRows, RemoveChar } from "../shared";
import type { FrameEdit } from "../useFrameEdit";
import styles from "./full.module.css";

type Props = { c: PairChar; editing: boolean; narrow: boolean; fx: FrameEdit; viewAt: (label: string) => void };

export function FullChar({ c, editing, narrow, fx, viewAt }: Props) {
  return (
    <section
      className={styles.char}
      aria-label={FULL.profile(charName(c))}
      style={{ borderTopColor: c.point }}
      data-testid="frame-full-char"
    >
      <RemoveChar
        c={c}
        fx={fx}
        editing={editing}
        className={styles.charRm}
      />
      <FramePic
        img={c.full?.img}
        ratio={PAIR_RATIO.full}
        crop={c.full?.crop}
        label={FRAME_PIC.full(charName(c))}
        editing={editing}
        onEdit={() => fx.pickChar(c.key, "full")}
        onView={() => viewAt(FRAME_PIC.full(charName(c)))}
        emptyText={PAIRTAB.fullEmpty(c.key)}
        className={styles.full}
      />
      <div className={styles.charText}>
        <span className={styles.lab}>{FULL.character(c.key)}</span>
        {narrow && (
          <FramePic
            img={c.bust?.img}
            ratio={1}
            crop={c.bust?.crop}
            label={FRAME_PIC.bust(charName(c))}
            editing={editing}
            onEdit={() => fx.pickChar(c.key, "bust")}
            onView={() => viewAt(FRAME_PIC.bust(charName(c)))}
            emptyText={PAIRTAB.bustEmpty}
            className={styles.bustM}
          />
        )}
        <strong className={styles.charName}>
          <Field
            value={c.name}
            onCommit={(v) => fx.setChar(c.key, { name: v })}
            label={`${PAIRTAB.charPh(c.key)} 이름`}
            placeholder={PAIRTAB.charPh(c.key)}
            editing={editing}
            size={7}
            maxLength={PAIR_LIMITS.field}
          />
          {!editing && !c.name.trim() && PAIRTAB.charPh(c.key)}
        </strong>
        <table className={styles.tb}>
          <tbody>
            <tr>
              <th>{FULL.height}</th>
              <td>
                <Field
                  value={c.h}
                  onCommit={(v) => fx.setChar(c.key, { h: v.trim() })}
                  label={FULL.heightAria}
                  editing={editing}
                  size={3}
                  maxLength={PAIR_LIMITS.short}
                />
                cm
              </td>
            </tr>
            <tr>
              <th>{FULL.sex}</th>
              <td>
                <Field
                  value={c.sex}
                  onCommit={(v) => fx.setChar(c.key, { sex: v })}
                  label={FULL.sex}
                  placeholder={PAIRTAB.sex}
                  editing={editing}
                  size={6}
                  maxLength={PAIR_LIMITS.field}
                />
              </td>
            </tr>
            <tr>
              <th>{FULL.feats}</th>
              <td style={{ lineHeight: 1.7 }}>
                <FeatRows c={c} editing={editing} fx={fx} />
              </td>
            </tr>
          </tbody>
        </table>
        <div className={styles.chips}>
          {(
            [
              ["hair", FULL.hair, FULL.hairAria],
              ["eye", FULL.eye, FULL.eyeAria],
              ["point", FULL.point, FULL.pointAria],
            ] as const
          ).map(([k, label, aria]) => (
            <span key={k} className={styles.chip}>
              {editing ? (
                <input
                  type="color"
                  className={styles.colorIn}
                  value={c[k]}
                  aria-label={`${charName(c)} ${aria}`}
                  onChange={(e) =>
                    fx.setChar(c.key, { [k]: e.target.value })
                  }
                />
              ) : (
                <i style={{ background: c[k] }} />
              )}
              {label}
            </span>
          ))}
        </div>
        {(editing || c.line.trim()) && (
          <div className={styles.bub}>
            &quot;
            <Field
              value={c.line}
              onCommit={(v) => fx.setChar(c.key, { line: v })}
              label={FULL.lineAria}
              placeholder={PAIRTAB.line}
              editing={editing}
              multiline
              maxLength={PAIR_LIMITS.field}
            />
            &quot;
          </div>
        )}
        {(editing || c.note.trim()) && (
          <div className={styles.note}>
            <span className={styles.lab}>{FULL.note}</span>
            <br />
            <Field
              value={c.note}
              onCommit={(v) => fx.setChar(c.key, { note: v })}
              label={FULL.note}
              placeholder={PAIRTAB.notePh}
              editing={editing}
              multiline
              maxLength={PAIR_LIMITS.field}
            />
          </div>
        )}
      </div>
    </section>
  );
}
