"use client";

/**
 * 대표 이미지(시안 2-5 · 2-6 글 설정 "대표 이미지" · D4 3-11).
 * [사진 넣기]는 F4의 그림 넣기 창(올리기 / 앨범에서 고르기 → 확대 · 좌우 · 위아래)을 열어요.
 * PC 4:3과 폰 1:1은 맞춤을 따로 저장해요(F4 정한 것 ① — D4 3-11 · D5 15장 E cover.pc · cover.mob).
 * 없으면 목록에 "글자 카드"로 나와요.
 */

import { useState } from "react";
import { ImagePicker, type PickSlot } from "@/components/common/media/ImagePicker";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { Reach } from "@/lib/data/types";
import type { Cover } from "@/lib/data/posting";
import { DEFAULT_CROP } from "@/lib/media/refs";
import { SET } from "@/lib/text/posting";
import styles from "./settings.module.css";

const SLOTS: PickSlot[] = [
  { key: "pc", label: SET.coverSlots.pc, ratio: 4 / 3 },
  { key: "mob", label: SET.coverSlots.mob, ratio: 1 },
];

export function CoverField({ value, onChange, reach }: { value: Cover | null; onChange: (c: Cover | null) => void; reach: Reach }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"pc" | "mob">("pc");
  return (
    <div className={styles.card} data-testid="cover-field">
      <h3 className={styles.cardTitle}>{SET.cover}</h3>
      <div className={styles.coverRow}>
        <div className={styles.coverSide}>
          <div className={styles.rowBtns}>
            <button type="button" className={styles.btn} onClick={() => setOpen(true)}>
              {value ? SET.coverChange : SET.coverPick}
            </button>
            {value && (
              <button type="button" className={styles.lnk} onClick={() => onChange(null)}>
                {SET.coverRemove}
              </button>
            )}
          </div>
          <p className={styles.help}>{SET.coverHelp}</p>
        </div>
        <div className={styles.coverSide}>
          <div className={styles.seg} role="group" aria-label={SET.cover}>
            {(["pc", "mob"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>
                {SET.coverSlots[k]}
              </button>
            ))}
          </div>
          <div className={view === "pc" ? styles.coverPc : styles.coverMob}>
            {value ? (
              <CroppedImage img={value.img} ratio={view === "pc" ? 4 / 3 : 1} crop={view === "pc" ? value.pc : value.mob} />
            ) : (
              <span className={styles.coverNone}>{SET.coverNone}</span>
            )}
          </div>
          <p className={styles.help}>{SET.coverViewNote[view]}</p>
        </div>
      </div>
      <ImagePicker
        open={open}
        onClose={() => setOpen(false)}
        title={SET.cover}
        slots={SLOTS}
        value={value ? { img: value.img, crops: { pc: value.pc, mob: value.mob } } : null}
        reach={reach}
        onPick={(v) => {
          onChange({ img: v.img, pc: v.crops.pc ?? DEFAULT_CROP, mob: v.crops.mob ?? DEFAULT_CROP });
          setOpen(false);
        }}
      />
    </div>
  );
}
