"use client";
/** 세계 설정의 칸 부품(11-1) — 고르기 줄 · 줄이기 / 늘리기 · 그림 한 장 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker, type PickSlot } from "@/components/common/media/ImagePicker";
import type { Crop, ImageRef } from "@/lib/media/refs";
import { WT } from "@/lib/world/text";
import { NumBox } from "../NumBox";
import styles from "../world.module.css";
import set from "./set.module.css";

export function Segs<V extends string>({ label, items, value, onPick, off, testId }: { label: string; items: readonly (readonly [V, string])[]; value: V; onPick: (v: V) => void; off?: (v: V) => boolean; testId?: string }) {
  return (
    <div className={styles.segs} role="group" aria-label={label} data-testid={testId}>
      {items.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={k === value} disabled={off?.(k)} onClick={() => onPick(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Step({ label, value, min, max, onChange, unit = WT.set.people1, testId, step = 1 }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; /** 숫자 뒤의 말(처음 값 "명") */ unit?: string; testId?: string; /** 한 번 누를 때 바뀌는 만큼(처음 값 1) */ step?: number }) {
  return (
    <div className={set.step} data-testid={testId}>
      <span>{label}</span>
      <Button aria-label={WT.set.less(label)} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </Button>
      <NumBox label={label} value={value} min={min} max={max} onSet={onChange} />
      {unit ? <b>{unit}</b> : null}
      <Button aria-label={WT.set.more(label)} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </Button>
    </div>
  );
}

/** 그림 한 장 — 직접 올린 그림만(앨범에서 고르기는 안 돼요: 세계의 그림은 세계에 딸린 파일) · 맞추기 창은 홈의 그림 넣기 창 그대로 */
type PicFieldProps = {
  label: string;
  hint: string;
  value: ImageRef | null;
  /** 맞출 칸(비율이 null이면 맞출 것이 없어서 [맞추기]가 안 보여요) */
  slots: PickSlot[];
  crops: Record<string, Crop>;
  onPick: (img: ImageRef, crops: Record<string, Crop>) => void;
  onDrop: () => void;
  testId?: string;
  /** 그림이 없을 때 그림 자리 옆의 글(주면 빈 그림 자리도 보여요 — 시안 11-3) */
  empty?: string;
};
export function PicField({ label, hint, value, slots, crops, onPick, onDrop, testId, empty }: PicFieldProps) {
  const [open, setOpen] = useState<"pick" | "fit" | null>(null);
  const first = slots[0]!;
  return (
    <div className={set.pic} data-testid={testId}>
      <p className={set.lab}>{label}</p>
      <div className={set.picRow}>
        {value ? <CroppedImage img={value} ratio={first.ratio} crop={crops[first.key]} alt={label} className={first.ratio ? set.thumb : set.thumbFree} /> : null}
        {!value && empty ? (
          <>
            <i className={set.noPic} aria-hidden="true" />
            <span className={styles.small}>{empty}</span>
          </>
        ) : null}
        {value && first.ratio ? <Button onClick={() => setOpen("fit")}>{WT.set.fit}</Button> : null}
        <Button onClick={() => setOpen("pick")}>{value ? WT.set.change : WT.set.pick}</Button>
        {value ? <Button onClick={onDrop}>{WT.set.drop}</Button> : null}
      </div>
      <p className={styles.small}>{hint}</p>
      <ImagePicker
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open === "fit" ? WT.set.fitTitle(label) : label}
        slots={slots}
        value={open === "fit" && value ? { img: value, crops } : null}
        album={false}
        onPick={(v) => {
          onPick(v.img, v.crops);
          setOpen(null);
        }}
      />
    </div>
  );
}

/** 얼굴 자리(1:1)의 그림 고르기 · 맞추기(시스템 계정 그림) — value를 주면 그 그림의 맞추기로 열려요 */
export function PicPicker({ open, title, value = null, onClose, onPick }: { open: boolean; title: string; value?: { img: ImageRef; crop?: Crop } | null; onClose: () => void; onPick: (v: ImageRef, crop?: Crop) => void }) {
  return (
    <ImagePicker
      open={open}
      onClose={onClose}
      title={title}
      slots={[{ key: "pic", label: title, ratio: 1 }]}
      value={value ? { img: value.img, crops: value.crop ? { pic: value.crop } : {} } : null}
      album={false}
      onPick={(v) => {
        onPick(v.img, v.crops.pic);
        onClose();
      }}
    />
  );
}
