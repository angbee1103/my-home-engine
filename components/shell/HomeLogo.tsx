"use client";

/**
 * 메뉴줄 · 폰 머리줄의 로고(F20 · 시안 12-1 "위 메뉴줄 로고") — 홈 이름 글자(테마의 제목 글꼴) 또는 올린 로고 그림.
 * 그림 모양인데 그림이 없거나 못 받으면 홈 이름 글자로 보여요. 그림에는 홈 이름을 대체 글로 붙여요.
 */

import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { HomeInfo } from "@/lib/data/types";
import { logoImage, readHomeLook } from "@/lib/shell/homeLook";
import styles from "./shell.module.css";

export function HomeLogo({ home, fallback }: { home: HomeInfo | null; fallback: string }) {
  const img = home ? logoImage(readHomeLook(home)) : null;
  const u = useImageUrl(img);
  const name = home?.name || fallback;
  if (img && u.status === "ok") {
    // eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 그림 주소(가짜) · 서명 주소(진짜)라 next/image를 못 써요
    return <img className={styles.logoImg} src={u.image.url} alt={name} data-testid="home-logo-img" />;
  }
  return <span className={styles.logoText}>{home?.name || "\u00a0"}</span>;
}
