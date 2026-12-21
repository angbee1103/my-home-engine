"use client";

import { useState } from "react";
import { josa, type JosaPair } from "@/lib/text/josa";
import styles from "./parts.module.css";

const PAIRS: JosaPair[] = ["을/를", "이/가", "은/는", "와/과", "으로/로", "이에요/예요"];
const SAMPLES = ["사진첩", "메모", "일기장", "TRPG", "2026", "10", "Apple", "Room", "「봄」"];

/** 조사 붙이는 함수 */
export function JosaPart() {
  const [word, setWord] = useState("사진첩");
  return (
    <section className={styles.box} aria-labelledby="t-josa">
      <h2 id="t-josa" className={styles.h2}>
        조사 붙이기
      </h2>
      <p className={styles.note}>
        이름 뒤 조사는 받침을 보고 하나만 붙여요. &ldquo;(으)로&rdquo; · &ldquo;을(를)&rdquo;은 쓰지 않아요. 숫자 · 영어는 읽는 소리로 봐요.
      </p>
      <label className={styles.label}>
        <span>이름 써 보기</span>
        <input className={styles.field} value={word} onChange={(e) => setWord(e.target.value)} data-testid="josa-input" />
      </label>
      <div className={styles.seg} style={{ marginTop: 8 }} role="group" aria-label="예시 이름">
        {SAMPLES.map((s) => (
          <button key={s} type="button" aria-pressed={word === s} onClick={() => setWord(s)}>
            {s}
          </button>
        ))}
      </div>
      <table className={styles.table} style={{ marginTop: 12 }} data-testid="josa-table">
        <tbody>
          {PAIRS.map((p) => (
            <tr key={p}>
              <th scope="row">{p}</th>
              <td>
                <b>{word}</b>
                {josa(word, p)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
