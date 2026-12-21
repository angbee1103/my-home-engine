"use client";

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { UploadList } from "@/components/common/media/UploadList";
import { useUploader } from "@/components/common/media/useUploader";
import { IMG_TYPES } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { TOO_BIG } from "@/lib/text/media";
import { fakeTypeFile, samplePng, tooBigFile } from "./sample";
import styles from "./media.module.css";

export function UploadPart() {
  const [done, setDone] = useState<{ img: ImageRef; label: string }[]>([]);
  const [over, setOver] = useState(false);
  const [viewAt, setViewAt] = useState<number | null>(null);
  const up = useUploader((item) => {
    if (item.result) setDone((d) => [...d, { img: item.result!.ref, label: item.name }]);
  });

  const addSamples = async (count: number) => {
    const files: File[] = [];
    for (let i = 0; i < count; i++) {
      const f = await samplePng(i % 2 ? 800 : 1200, i % 2 ? 1000 : 800);
      if (f) files.push(f);
    }
    up.add(files);
  };

  return (
    <div className={styles.stackWrap}>
      <section className={styles.box} aria-labelledby="up-h">
        <h2 id="up-h" className={styles.h2}>
          사진 올리기
        </h2>
        <p className={styles.note}>
          여러 장을 고르면 한 장씩 차례로 올라가요. 올리기 전에 형식 · 크기를 먼저 보고({TOO_BIG}), 올린 뒤에는 문이 파일의 진짜 내용을 한 번 더 봐요.
          올린 사진은 글에 붙기 전까지 올린 사람만 볼 수 있어요.
        </p>
        <div
          className={styles.drop}
          data-over={over ? "1" : "0"}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            up.add(e.dataTransfer.files);
          }}
        >
          사진을 여기로 끌어다 놓거나 아래 [파일 고르기]를 눌러요
        </div>
        <div className={styles.row}>
          <label className={styles.fileBtn}>
            파일 고르기
            <input
              type="file"
              multiple
              accept={IMG_TYPES.join(",")}
              className="sr-only"
              data-testid="upload-input"
              onChange={(e) => {
                if (e.target.files) up.add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <Button onClick={() => void addSamples(3)}>예시 사진 3장 만들어 올리기</Button>
          <Button onClick={() => up.add([tooBigFile()])}>너무 큰 사진 시험</Button>
          <Button onClick={() => up.add([fakeTypeFile()])}>이름표만 사진인 파일 시험</Button>
          <span className={styles.push} />
          <Button tone="text" disabled={up.busy} onClick={up.clear}>
            올리기 줄 비우기
          </Button>
        </div>
        <UploadList items={up.items} testId="upload-list" />
      </section>

      <section className={styles.box} aria-labelledby="done-h">
        <h2 id="done-h" className={styles.h2}>
          올린 사진 {done.length}장
        </h2>
        <p className={styles.note}>누르면 원본 보기 창이 열려요. 보는 사람을 바꾸면 남이 올린(아직 아무 글에도 안 붙은) 사진은 빈칸이에요.</p>
        {done.length === 0 ? (
          <p className={styles.note}>아직 올린 사진이 없어요.</p>
        ) : (
          <div className={styles.thumbs}>
            {done.map((d, i) => (
              <button key={i} type="button" className={styles.thumb} onClick={() => setViewAt(i)} aria-label={`${d.label} 원본 보기`}>
                <CroppedImage img={d.img} ratio={1} emptyText="[볼 수 없음]" />
                <span>{d.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      <OriginalViewer open={viewAt !== null} start={viewAt ?? 0} images={done} onClose={() => setViewAt(null)} />
    </div>
  );
}
