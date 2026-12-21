"use client";

/**
 * 스트리밍풍 페어틀의 [상세 정보] 창 안(시안 5-7 · 5-8) — 메인 그림 위 인물 고르기 · 전신 · 흉상 · 이름 · 키 · 성별 · 특징 · 메모 · 대사.
 * Stream.tsx가 창(Dialog)을 열고 이 안쪽만 그려요(한 파일 500줄 안팎 — F23 가-10에서 떼어 냄).
 */

import { PAIR_LIMITS } from "@/lib/config/limits";
import { charName, PAIR_RATIO, type CharKey, type PairChar, type PairData } from "@/lib/data/pair";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FULL, STREAM } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { FeatRows } from "../shared";
import type { FrameEdit } from "../useFrameEdit";
import styles from "./stream.module.css";

type Props = { cur: PairChar; pair: PairData; editing: boolean; fx: FrameEdit; onPick: (k: CharKey) => void; viewAt: (label: string) => void };

export function StreamInfo({ cur, pair: p, editing, fx, onPick: setInfo, viewAt }: Props) {
  return (
    <div className={styles.info2}>
      <div className={styles.infoHero}>
        <FramePic
          img={p.main?.img}
          ratio={PAIR_RATIO.mainPc}
          crop={p.main?.crops.pc}
          fill
          label={FRAME_PIC.main}
          editing={false}
          className={styles.heroPic}
        />
        <div className={styles.infoShade} aria-hidden="true" />
        <div className={styles.infoChars}>
          {p.chars.map((c) => (
            <button
              key={c.key}
              type="button"
              className={styles.infoChar}
              aria-pressed={c.key === cur.key}
              onClick={() => setInfo(c.key)}
            >
              {c.name.trim() || `[캐릭터 ${c.key}]`}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.infoBody}>
        <FramePic
          img={cur.full?.img}
          ratio={PAIR_RATIO.full}
          crop={cur.full?.crop}
          label={FRAME_PIC.full(charName(cur))}
          editing={editing}
          onEdit={() => fx.pickChar(cur.key, "full")}
          onView={() => viewAt(FRAME_PIC.full(charName(cur)))}
          emptyText={PAIRTAB.fullEmpty(cur.key)}
          className={styles.infoFull}
          style={{ borderTopColor: cur.point }}
        />
        <div className={styles.infoText}>
          <div className={styles.infoWho}>
            <FramePic
              img={cur.bust?.img}
              ratio={1}
              crop={cur.bust?.crop}
              label={FRAME_PIC.bust(charName(cur))}
              editing={editing}
              onEdit={() => fx.pickChar(cur.key, "bust")}
              onView={() => viewAt(FRAME_PIC.bust(charName(cur)))}
              className={styles.infoBust}
            />
            <div>
              <strong className={styles.infoName}>
                <Field
                  value={cur.name}
                  onCommit={(v) => fx.setChar(cur.key, { name: v })}
                  label={`${PAIRTAB.charPh(cur.key)} 이름`}
                  placeholder={PAIRTAB.charPh(cur.key)}
                  editing={editing}
                  size={7}
                  maxLength={PAIR_LIMITS.field}
                />
                {!editing && !cur.name.trim() && PAIRTAB.charPh(cur.key)}
              </strong>
              <div className={styles.dim}>
                <Field
                  value={cur.h}
                  onCommit={(v) => fx.setChar(cur.key, { h: v.trim() })}
                  label={FULL.heightAria}
                  editing={editing}
                  size={3}
                  maxLength={PAIR_LIMITS.short}
                />
                cm ·{" "}
                <Field
                  value={cur.sex}
                  onCommit={(v) => fx.setChar(cur.key, { sex: v })}
                  label={FULL.sex}
                  placeholder={PAIRTAB.sex}
                  editing={editing}
                  size={5}
                  maxLength={PAIR_LIMITS.field}
                />
              </div>
            </div>
          </div>
          <table className={styles.tb}>
            <tbody>
              <tr>
                <th>{FULL.feats}</th>
                <td style={{ lineHeight: 1.7 }}>
                  <FeatRows c={cur} editing={editing} fx={fx} />
                </td>
              </tr>
              {(editing || cur.note.trim()) && (
                <tr>
                  <th>{STREAM.note}</th>
                  <td>
                    <Field
                      value={cur.note}
                      onCommit={(v) => fx.setChar(cur.key, { note: v })}
                      label={FULL.note}
                      placeholder={PAIRTAB.notePh}
                      editing={editing}
                      multiline
                      maxLength={PAIR_LIMITS.field}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {(editing || cur.line.trim()) && (
            <div
              className={styles.infoLine}
              style={{ borderLeftColor: cur.point }}
            >
              &quot;
              <Field
                value={cur.line}
                onCommit={(v) => fx.setChar(cur.key, { line: v })}
                label={FULL.lineAria}
                placeholder={PAIRTAB.line}
                editing={editing}
                multiline
                maxLength={PAIR_LIMITS.field}
              />
              &quot;
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
