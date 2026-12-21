/**
 * 칸을 꽉 채우는 그림 한 겹 — 칸의 비율이 조금 달라져도(글이 길어 카드가 커질 때) 맞춘 자리가 그대로예요.
 * 셈은 그림 넣기 창과 같아요: 칸의 zoom% 크기 판을 만들고, 그 판을 (100 - zoom) × 자리%만큼 밀면 "꽉 채움 × 확대 · 자리%"와 같은 모습.
 */
import type { Crop } from "@/lib/media/refs";
import styles from "./world.module.css";

export function CoverLayer({ url, crop }: { url: string; crop: Crop }) {
  const off = (p: number) => `${((100 - crop.zoom) * p) / 100}%`;
  return (
    <span className={styles.cover} aria-hidden="true">
      <span
        style={{
          width: `${crop.zoom}%`,
          height: `${crop.zoom}%`,
          left: off(crop.x),
          top: off(crop.y),
          backgroundImage: `url("${url.replace(/"/g, "%22")}")`,
          backgroundPosition: `${crop.x}% ${crop.y}%`,
        }}
      />
    </span>
  );
}
