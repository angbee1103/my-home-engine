"use client";

/**
 * 글 배경 · 겉 테두리(시안 2-3 · 2-5 "글 배경 · 겉 테두리") — 글 보기 · 글쓰기의 본문 칸 · 작은 미리보기가 같이 써요.
 *
 * | 겉 테두리 | 글 배경 | 어디에 깔리나 |
 * |---|---|---|
 * | 있음 | 단색 · 사진 | 글을 감싼 네모 안에만 |
 * | 없음 | 단색 · 사진 | 메뉴줄 아래 페이지 안쪽 전체(네모가 사라짐) |
 *
 * 글자색: 단색이면 그 색의 밝기로 검정 / 흰색, 사진이면 고른 글자색(흰 · 검) + 사진 위에 덮는 막(dim %).
 * 색은 "#rrggbb"만 받아서(문이 검사) CSS에 그대로 넣어도 끼워 넣기가 안 돼요.
 */

import type { CSSProperties, ReactNode } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { PostBg } from "@/lib/data/posting";
import { luminance, safeHex } from "@/lib/shell/theme";
import styles from "./view.module.css";

export const hasBg = (bg: PostBg) => bg.mode === "color" || (bg.mode === "photo" && !!bg.img);

/** 배경 위의 글자 · 면 색(CSS 변수) — 배경이 없으면 테마 색 그대로 */
export function bgVars(bg: PostBg): CSSProperties {
  if (!hasBg(bg)) return {};
  const base = bg.mode === "color" ? safeHex(bg.color, "#ffffff") : bg.text === "white" ? "#111111" : "#ffffff";
  const tx = bg.mode === "color" ? (luminance(base) > 0.4 ? "#111111" : "#f2f2f2") : bg.text === "white" ? "#f2f2f2" : "#111111";
  return {
    "--c-sf": base,
    "--c-tx": tx,
    "--c-tx-soft": `color-mix(in srgb, ${tx} 62%, ${base})`,
    "--c-line-soft": `color-mix(in srgb, ${tx} 16%, ${base})`,
    background: base,
    color: tx,
  } as CSSProperties;
}

/** 사진 배경 + 덮는 막 — 사진을 못 읽으면(지워짐 · 좁게 열린 앨범 사진) 막만 남아요 */
export function BgPhoto({ bg }: { bg: PostBg }) {
  const st = useImageUrl(bg.mode === "photo" ? bg.img : null);
  if (bg.mode !== "photo") return null;
  const dim = `rgba(${bg.text === "white" ? "0,0,0" : "255,255,255"},${Math.min(80, Math.max(0, bg.dim)) / 100})`;
  return (
    <>
      {st.status === "ok" && <span className={styles.layer} style={{ backgroundImage: `url("${st.image.url.replace(/"/g, "%22")}")` }} aria-hidden="true" />}
      <span className={styles.layer} style={{ background: dim }} aria-hidden="true" />
    </>
  );
}

/** 글을 감싸는 판 — frame이면 네모 틀 안에, 아니면 판이 없이(배경은 바깥 area가 깔아요) */
export function LookBox({ bg, frame, className, children, testId }: { bg: PostBg; frame: boolean; className?: string; children: ReactNode; testId?: string }) {
  return (
    <div className={[frame ? styles.framed : styles.bare, className].filter(Boolean).join(" ")} style={frame ? bgVars(bg) : undefined} data-testid={testId} data-frame={frame ? "1" : "0"} data-bg={bg.mode}>
      {frame && <BgPhoto bg={bg} />}
      <div className={styles.lookInner}>{children}</div>
    </div>
  );
}
