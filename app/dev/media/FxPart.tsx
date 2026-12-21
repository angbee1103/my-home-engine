"use client";

import { useState } from "react";
import { FxField } from "@/components/common/FxField";
import { DEFAULT_FX, type PostFx } from "@/lib/fx";
import { FX_FILTER_LABEL, FX_MODE_LABEL, FX_PARTICLE_LABEL } from "@/lib/text/editor";
import styles from "./media.module.css";

const PLACES = [
  { key: "posting", title: "포스팅 글 설정", note: "시안 2-5에 있는 칸이에요." },
  { key: "pair", title: "페어 편집 설정", note: "시안에 없어서 같은 칸을 넣어요(D4 3-12 · F11에서 놓아요)." },
  { key: "card", title: "프로필 쓰기", note: "시안에 없어서 같은 칸을 넣어요(D4 3-12 · F10에서 놓아요)." },
] as const;

const summary = (v: PostFx) =>
  v.mode === "custom"
    ? `직접 고르기 · ${FX_PARTICLE_LABEL[v.p ?? "none"]} + ${FX_FILTER_LABEL[v.f ?? "none"]} · 양 ${v.amt} · 속도 ${v.speed} · ${v.col === "grad" ? `${v.c1} → ${v.c2}` : "테마 색"}`
    : FX_MODE_LABEL[v.mode];

export function FxPart() {
  const [values, setValues] = useState<Record<string, PostFx>>({});
  return (
    <div className={styles.stackWrap}>
      <p className={styles.note}>고른 값만 확인해요. 효과는 글 · 프로필 · 페어 화면에 그려요(F19 ②).</p>
      <div className={styles.grid}>
        {PLACES.map((p) => {
          const v = values[p.key] ?? DEFAULT_FX;
          return (
            <section key={p.key} className={styles.box} aria-labelledby={`fx-${p.key}`} data-testid={`fx-${p.key}`}>
              <h2 id={`fx-${p.key}`} className={styles.h2}>
                {p.title}
              </h2>
              <p className={styles.note}>{p.note}</p>
              <FxField value={v} onChange={(x) => setValues((all) => ({ ...all, [p.key]: x }))} />
              <p className={styles.note} data-testid={`fx-${p.key}-value`}>
                고른 것: {summary(v)}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
