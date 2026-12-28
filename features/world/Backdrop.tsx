"use client";
/**
 * 플레이 화면의 배경(W9-① · 시안 10-9 — 배경 그림 + 그 위에 배경색을 덮음). 세계 설정의 미리보기도 같은 것을 써요.
 * 누르기를 받지 않고 화면 읽기에서도 빠져요. 그림을 못 읽으면(지워짐 · 끊김) 배경색만 남아요.
 */
import { useImageUrl } from "@/components/common/media/useImageUrl";
import css from "./backdrop.module.css";

export function Backdrop({ img, dim }: { img: { file: string } | null; /** 덮는 정도(%) */ dim: number }) {
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url.replace(/["\\\n]/g, "") : null;
  return (
    <div className={css.back} aria-hidden="true" data-testid="world-backdrop" data-img={url ? "1" : undefined}>
      {url ? (
        <>
          <i style={{ backgroundImage: `url("${url}")` }} />
          <i className={css.dim} style={{ opacity: dim / 100 }} />
        </>
      ) : null}
    </div>
  );
}
