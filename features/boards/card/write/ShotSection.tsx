"use client";

/**
 * 쓰기 화면의 "전신 그림" 칸(시안 6-5 · 6-6) — 전신 그림 · 뒷배경(전신 흐리게 · 단색 · 사진 + 옆에 미리보기) · 목록에 보일 흉상.
 *
 * - 전신 그림은 원본 비율 그대로 넣어요(보기 화면에서 잘리지 않음).
 * - 목록 흉상: "게시글 전신에서 자르기"(전신을 바꾸면 같이 바뀜) / "따로 올리기" · PC와 폰을 따로 맞춰요(D4 3-11 · 8장 F10).
 *   칸 비율은 게시판의 카드 비율(3:5 · 3:4 · 1:1).
 */

import { useState, type CSSProperties } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { DECO_RANGE } from "@/lib/config/limits";
import { bustImage, type CardBackMode, type CardData } from "@/lib/data/card";
import type { Reach } from "@/lib/data/types";
import { isHex } from "@/lib/richtext/blocks";
import { WRITE } from "@/lib/text/card";
import styles from "./write.module.css";

type Props = { card: CardData; onChange: (c: CardData) => void; ratio: number; reach: Reach };

export function ShotSection({ card, onChange, ratio, reach }: Props) {
  const [pick, setPick] = useState<"full" | "back" | "bust" | null>(null);
  const full = useImageUrl(card.full);
  const back = useImageUrl(card.back.mode === "photo" ? card.back.img : card.back.mode === "blur" ? card.full : null);
  const [hex, setHex] = useState(card.back.color);
  const b = card.back;
  const setBack = (p: Partial<CardData["back"]>) => onChange({ ...card, back: { ...b, ...p } });

  const prevStyle: CSSProperties =
    b.mode === "color"
      ? { background: b.color }
      : back.status === "ok"
        ? b.mode === "blur"
          ? { backgroundImage: `url("${back.image.url}")`, backgroundSize: `${b.zoom}% auto`, backgroundPosition: `${b.x}% ${b.y}%`, filter: `blur(${Math.round(b.blur / 3)}px)` }
          : { backgroundImage: `url("${back.image.url}")`, backgroundSize: "cover", backgroundPosition: "center" }
        : {};

  const range = (key: "blur" | "zoom" | "x" | "y", lo: number, hi: number) => (
    <label key={key}>
      {WRITE[key]}
      <input type="range" min={lo} max={hi} value={b[key]} onChange={(e) => setBack({ [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <section className={styles.card} aria-labelledby="card-full-h">
      <h2 id="card-full-h">{WRITE.full}</h2>
      <p className={styles.sub}>{WRITE.fullSub}</p>
      <div className={styles.shotRow}>
        <button type="button" className={styles.shot} aria-label={card.full ? WRITE.fullChange : WRITE.fullPick} onClick={() => setPick("full")} data-testid="card-full-pick">
          {full.status === "ok" ? (
            // eslint-disable-next-line @next/next/no-img-element -- 잠깐 쓰는 주소 · 바뀌는 그림이라 Next 그림 최적화를 쓰지 않아요
            <img src={full.image.url} alt="" />
          ) : (
            WRITE.fullPick
          )}
        </button>
        <div>
          <span className={styles.lab}>{WRITE.back2}</span>
          <div className={styles.seg} role="group" aria-label={WRITE.back2}>
            {(["blur", "color", "photo"] as CardBackMode[]).map((m) => (
              <button key={m} type="button" aria-pressed={b.mode === m} onClick={() => setBack({ mode: m })}>
                {WRITE.backModes[m]}
              </button>
            ))}
          </div>
          {b.mode === "color" && (
            <div className={styles.colorRow}>
              <label className={styles.cpk}>
                <span className="sr-only">{WRITE.color}</span>
                <input type="color" value={b.color} onChange={(e) => {
                    setHex(e.target.value);
                    setBack({ color: e.target.value });
                  }} />
              </label>
              <input
                className={[styles.inp, styles.hex].join(" ")}
                value={hex}
                maxLength={7}
                aria-label={WRITE.colorCode}
                onChange={(e) => {
                  setHex(e.target.value);
                  const v = e.target.value.trim();
                  const h = v.startsWith("#") ? v : `#${v}`;
                  if (isHex(h)) setBack({ color: h.toLowerCase() });
                }}
              />
            </div>
          )}
          {b.mode !== "color" && (
            <div className={styles.backRow}>
              <div className={styles.backPreview} aria-hidden="true">
                <div style={prevStyle} />
                <span>{WRITE.backPreview}</span>
              </div>
              {b.mode === "blur" ? (
                <div className={styles.sliders}>
                  {range("blur", DECO_RANGE.card.backBlur.min, DECO_RANGE.card.backBlur.max)}
                  {range("zoom", DECO_RANGE.card.zoom.min, DECO_RANGE.card.zoom.max)}
                  {range("x", 0, 100)}
                  {range("y", 0, 100)}
                </div>
              ) : (
                <button type="button" className={styles.add} onClick={() => setPick("back")}>
                  {b.img ? WRITE.backPhotoChange : WRITE.backPhoto}
                </button>
              )}
            </div>
          )}

          <span className={styles.lab}>{WRITE.bust}</span>
          <div className={styles.bustRow}>
            <button type="button" className={styles.bust} aria-label={WRITE.bustPick} onClick={() => setPick("bust")} data-testid="card-bust-pick">
              <CroppedImage img={bustImage(card)} ratio={ratio} crop={card.bust?.pc} />
            </button>
            <p className={styles.sub}>{WRITE.bustSub}</p>
          </div>
        </div>
      </div>

      <ImagePicker
        open={pick === "full"}
        onClose={() => setPick(null)}
        title={WRITE.full}
        slots={[{ key: "full", label: WRITE.full, ratio: null }]}
        value={card.full ? { img: card.full, crops: {} } : null}
        reach={reach}
        onPick={(v) => {
          onChange({ ...card, full: v.img });
          setPick(null);
        }}
      />
      <ImagePicker
        open={pick === "back"}
        onClose={() => setPick(null)}
        title={WRITE.backModes.photo}
        slots={[{ key: "back", label: WRITE.backModes.photo, ratio: null }]}
        value={b.img ? { img: b.img, crops: {} } : null}
        reach={reach}
        onPick={(v) => {
          setBack({ img: v.img });
          setPick(null);
        }}
      />
      <ImagePicker
        open={pick === "bust"}
        onClose={() => setPick(null)}
        title={WRITE.bust}
        slots={[{ key: "pc", label: WRITE.bust, ratio }]}
        value={card.bust && bustImage(card) ? { img: bustImage(card)!, crops: { pc: card.bust.pc }, from: card.bust.from } : null}
        source={{ label: WRITE.bustFrom, img: card.full, hint: WRITE.bustFromHint }}
        reach={reach}
        onPick={(v) => {
          onChange({ ...card, bust: { from: v.from === true, img: v.from ? null : v.img, pc: v.crops.pc!, mob: v.crops.pc! } });
          setPick(null);
        }}
      />
    </section>
  );
}
