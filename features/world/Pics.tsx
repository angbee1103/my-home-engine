/** 소개 칸의 그림 둘 — 대표 그림(맨 위) · 소개 그림(소개 글 위). 소개 칸과 세계 설정의 미리보기가 같이 써요 */
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { ImageRef } from "@/lib/media/refs";
import { INTRO_RATIO, PIC_RATIO, type IntroFit } from "@/lib/world/fit";
import { WT } from "@/lib/world/text";
import type { WorldCard } from "@/lib/world/types";
import styles from "./world.module.css";

export function HeroPic({ w }: { w: Pick<WorldCard, "name" | "pic" | "pic_fit"> }) {
  return w.pic ? <CroppedImage img={w.pic} ratio={PIC_RATIO} crop={w.pic_fit.hero} alt={WT.picAlt(w.name)} className={styles.hero} /> : null;
}
export function IntroPic({ name, img, fit }: { name: string; img: ImageRef | null; fit: IntroFit }) {
  const ratio = INTRO_RATIO[fit.shape];
  return img ? <CroppedImage img={img} ratio={ratio} crop={fit.crop} alt={WT.introPicAlt(name)} className={ratio ? styles.hero : styles.introPic} /> : null;
}
