"use client";

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker, type PickSlot, type PickValue } from "@/components/common/media/ImagePicker";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import type { Reach } from "@/lib/data/types";
import styles from "./media.module.css";

/** 시안의 그림 칸 세 가지 — 칸이 둘인 것(PC · 폰 따로) · 하나인 것 · 원본 비율 그대로 */
const DEMOS: { key: string; title: string; note: string; slots: (PickSlot & { w: number })[] }[] = [
  {
    key: "cover",
    title: "대표 이미지",
    note: "시안 2-5 · 컴퓨터 목록 4:3과 폰 목록 1:1을 탭으로 따로 맞춰요.",
    slots: [
      { key: "pc", label: "컴퓨터 목록 4:3", ratio: 4 / 3, w: 192 },
      { key: "mob", label: "폰 목록 1:1", ratio: 1, w: 144 },
    ],
  },
  {
    key: "main",
    title: "메인 페어 그림",
    note: "시안 5-15 · PC 가로 16:9와 폰 세로 9:16을 따로 잘라요.",
    slots: [
      { key: "pc", label: "PC 가로 16:9", ratio: 16 / 9, w: 220 },
      { key: "mob", label: "폰 세로 9:16", ratio: 9 / 16, w: 90 },
    ],
  },
  {
    key: "bust",
    title: "흉상",
    note: "시안 5-15 · 한 칸(1:1)만 맞춰요.",
    slots: [{ key: "one", label: "흉상 1:1", ratio: 1, w: 144 }],
  },
  {
    key: "extra",
    title: "추가 그림",
    note: "시안 5-15 · 원본 비율 그대로 넣어요(맞출 것이 없어요).",
    slots: [{ key: "one", label: "원본 비율 그대로", ratio: null, w: 200 }],
  },
];

const REACHES: { key: Reach; label: string }[] = [
  { key: "all", label: "전체 공개" },
  { key: "member", label: "멤버 공개" },
  { key: "password", label: "비밀번호" },
  { key: "private", label: "비공개" },
];

export function PickerPart() {
  const [values, setValues] = useState<Record<string, PickValue | null>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [reach, setReach] = useState<Reach>("all");
  const [viewAt, setViewAt] = useState<number | null>(null);
  const picked = DEMOS.flatMap((d) => (values[d.key] ? [{ img: values[d.key]!.img, label: d.title }] : []));
  const demo = DEMOS.find((d) => d.key === open);

  return (
    <div className={styles.stackWrap}>
      <section className={styles.box} aria-labelledby="reach-h">
        <h2 id="reach-h" className={styles.h2}>
          붙일 곳의 공개 범위
        </h2>
        <p className={styles.note}>
          그림을 붙일 글이 누구에게 보이는지 골라요. 이보다 좁게 열린 앨범 사진을 고르면 그림 넣기 창에 한 줄로 알려요(사진첩은 멤버부터 보는
          게시판이에요).
        </p>
        <div className={styles.seg} role="group" aria-label="붙일 곳의 공개 범위">
          {REACHES.map((r) => (
            <button key={r.key} type="button" className={styles.segBtn} aria-pressed={reach === r.key} onClick={() => setReach(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
      </section>

      <div className={styles.grid}>
        {DEMOS.map((d) => {
          const v = values[d.key] ?? null;
          return (
            <section key={d.key} className={styles.box} aria-labelledby={`demo-${d.key}`} data-testid={`demo-${d.key}`}>
              <h2 id={`demo-${d.key}`} className={styles.h2}>
                {d.title}
              </h2>
              <p className={styles.note}>{d.note}</p>
              <div className={styles.previews}>
                {d.slots.map((s) => (
                  <span key={s.key} className={styles.prev} style={{ width: s.w }}>
                    <CroppedImage img={v?.img} ratio={s.ratio} crop={v?.crops[s.key]} emptyText="[사진 없음]" alt={`${d.title} · ${s.label}`} />
                    <span>{s.label}</span>
                  </span>
                ))}
              </div>
              <div className={styles.row}>
                <Button tone="solid" onClick={() => setOpen(d.key)}>
                  {v ? "그림 바꾸기 · 자르기" : "그림 넣기"}
                </Button>
                {v && (
                  <Button onClick={() => setViewAt(picked.findIndex((p) => p.label === d.title))}>원본 보기</Button>
                )}
                {v && (
                  <Button tone="text" onClick={() => setValues((x) => ({ ...x, [d.key]: null }))}>
                    이 그림 빼기
                  </Button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <ImagePicker
        open={!!demo}
        onClose={() => setOpen(null)}
        title={demo ? `${demo.title} 넣기` : ""}
        slots={demo?.slots ?? []}
        value={demo ? values[demo.key] : null}
        reach={reach}
        onPick={(v) => {
          if (demo) setValues((x) => ({ ...x, [demo.key]: v }));
          setOpen(null);
        }}
      />
      <OriginalViewer open={viewAt !== null} start={viewAt ?? 0} images={picked} onClose={() => setViewAt(null)} />
    </div>
  );
}
