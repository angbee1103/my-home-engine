"use client";

import { useRef, useState } from "react";
import { SaveBar } from "@/components/common/SaveBar";
import { HOME_NAME_MAX, PER_PAGE } from "@/lib/config/limits";
import styles from "./parts.module.css";

const START = { name: "예시 홈", per: 8 };

/** 제어판 [저장] 줄(예시 — 저장은 이 화면 안에서만) */
export function SaveBarPart() {
  const [saved, setSaved] = useState(START);
  const [name, setName] = useState(START.name);
  const [per, setPer] = useState(START.per);
  const nameRef = useRef<HTMLInputElement>(null);

  const changed = (name !== saved.name ? 1 : 0) + (per !== saved.per ? 1 : 0);
  const fixes = name.trim() === "" ? [{ label: "홈 이름이 비었어요", onGo: () => nameRef.current?.focus() }] : [];

  return (
    <section className={styles.box} aria-labelledby="t-save">
      <h2 id="t-save" className={styles.h2}>
        제어판 [저장] 줄
      </h2>
      <p className={styles.note}>
        고친 값은 [저장]을 눌러야 적용돼요. 홈 이름을 비우면 저장이 막히고 &ldquo;고칠 곳&rdquo;이 떠요(누르면 그 칸으로). 예시라 이 화면 안에서만 저장돼요.
      </p>
      <div className={styles.stack} style={{ maxWidth: 420 }}>
        <label className={styles.label}>
          <span>홈 이름 ({HOME_NAME_MAX}자까지)</span>
          <input
            ref={nameRef}
            className={styles.field}
            value={name}
            maxLength={HOME_NAME_MAX}
            aria-invalid={name.trim() === ""}
            onChange={(e) => setName(e.target.value)}
          />
          {name.trim() === "" && <span className={styles.err}>홈 이름이 비었어요</span>}
        </label>
        <label className={styles.label}>
          <span>한 쪽에 보일 개수</span>
          <input
            className={styles.field}
            type="number"
            min={PER_PAGE.min}
            max={PER_PAGE.max}
            value={per}
            onChange={(e) => setPer(Math.min(PER_PAGE.max, Math.max(PER_PAGE.min, Number(e.target.value) || PER_PAGE.min)))}
          />
        </label>
        <p className={styles.small} data-testid="saved-now">
          지금 홈에 적용된 값: {saved.name} · {saved.per}개
        </p>
      </div>
      <div className={styles.saveHost}>
        <SaveBar
          changed={changed}
          fixes={fixes}
          onRevert={() => {
            setName(saved.name);
            setPer(saved.per);
          }}
          onSave={() => {
            setSaved({ name: name.trim(), per });
            return true;
          }}
        />
      </div>
    </section>
  );
}
