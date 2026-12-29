/**
 * GM(스킬이면 주인)이 맞춘 그림(확정 2026-12-30) — 어디에 나오든 비율이 안 틀어지고, 고른 모양 · 자리 그대로예요.
 * - 모양을 고르지 않은 그림은 원본 비율 그대로 이 자리의 끝(max 높이) 안에서 줄어들어요.
 * - frame = 자리가 정해진 곳(전투 카드 16:9 · 얼굴 1:1 …)이면 그 모양으로, 맞춘 자리만 따라요.
 */
import type { CSSProperties } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { shotRatio, type Frame, type Shot } from "@/lib/world/fit";
import styles from "./fitPic.module.css";

type Props = { file: string; fit?: Shot; frame?: Frame; /** 가장 큰 높이(px) */ max: number; alt?: string; className?: string };
export function FitPic({ file, fit, frame = "free", max, alt = "", className }: Props) {
  const ratio = shotRatio(fit, frame);
  const box: CSSProperties = ratio ? { width: `min(100%, ${Math.round(max * ratio)}px)` } : ({ "--fit-h": `${max}px` } as CSSProperties);
  return (
    <span className={[styles.box, className].filter(Boolean).join(" ")} style={box} data-fit={ratio ? "crop" : "orig"} data-testid="fit-pic">
      <CroppedImage img={{ file }} ratio={ratio} crop={fit?.crop} alt={alt} className={ratio ? undefined : styles.orig} />
    </span>
  );
}
