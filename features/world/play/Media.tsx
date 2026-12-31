"use client";
/** 대화에 올린 사진 · 영상(시안 10-11 "사진 · 영상 보내기") — 주소는 볼 때마다 문이 권한을 보고 줘요. 사진은 누르면 원본 창 · 영상은 **눌러야** 받아 와서 재생하고 소리는 꺼진 채 시작해요 */
import { useState } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { Icon } from "@/components/icons/Icon";
import { VIDEO } from "@/lib/text/media";
import { PT } from "@/lib/world/textPlay";
import type { LineMedia } from "@/lib/world/types";
import type { ShownCard } from "@/lib/world/runCards";
import { FitPic } from "../FitPic";
import styles from "./lines.module.css";

/** 한 장이면 원본 비율대로(너무 길거나 넓으면 이 안에서) · 여러 장이면 정사각 칸 */
const RATIO = { min: 0.6, max: 2.2 };

export function Media({ list, who }: { list: LineMedia[]; who: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const clip = list.find((m) => m.t === "video");
  if (clip) return <Clip m={clip} who={who} />;
  const one = list.length === 1 ? list[0]! : null;
  const ratio = one ? Math.min(RATIO.max, Math.max(RATIO.min, one.w && one.h ? one.w / one.h : 4 / 3)) : 1;
  return (
    <div className={styles.photos} data-n={list.length} data-k="media" data-testid="photos">
      {list.map((m, i) => (
        <button key={m.file} type="button" className={styles.photo} aria-label={PT.photoAlt(who, i + 1)} onClick={() => setOpen(i)}>
          <CroppedImage img={{ file: m.file }} ratio={ratio} />
        </button>
      ))}
      <OriginalViewer open={open !== null} start={open ?? 0} onClose={() => setOpen(null)} images={list.map((m, i) => ({ img: { file: m.file }, label: PT.photoAlt(who, i + 1) }))} big />
    </div>
  );
}

function Clip({ m, who }: { m: LineMedia; who: string }) {
  const [on, setOn] = useState(false);
  const st = useImageUrl(on ? { file: m.file } : null);
  const ratio = { aspectRatio: String(m.w && m.h ? Math.min(RATIO.max, Math.max(RATIO.min, m.w / m.h)) : 16 / 9) };
  if (st.status === "ok")
    return <video className={styles.clip} style={ratio} src={st.image.url} controls autoPlay muted playsInline aria-label={PT.videoAlt(who)} data-k="media" data-testid="clip" />;
  return (
    <button type="button" className={`${styles.clip} ${styles.poster}`} style={ratio} onClick={() => setOn(true)} disabled={on} data-k="media" data-testid="clip-play">
      {st.status === "none" ? (
        <span>{VIDEO.none}</span>
      ) : (
        <>
          <Icon name="play" size={28} />
          <b>{on ? VIDEO.loading : PT.videoPlay}</b>
          <small>{PT.videoNote}</small>
        </>
      )}
    </button>
  );
}

/** 블록이 덧붙인 그림이나 영상(W9-④ — [글] · [엔딩]) · 영상은 대화의 영상과 같이 눌러야 재생돼요 */
export function Shown({ c, who }: { c: ShownCard; who: string }) {
  if (c.clip) return <Clip m={{ t: "video", ...c.clip }} who={who} />;
  return c.shot ? <FitPic file={c.shot} fit={c.sfit} max={320} className={styles.shot} /> : null;
}
