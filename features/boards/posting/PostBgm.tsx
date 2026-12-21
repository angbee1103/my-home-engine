"use client";

/**
 * 글 브금(시안 2-3 · 2-4 · D4 6장 · 21 문서).
 *
 * - 글에 브금 주소가 있으면 그 글을 보는 동안 글 브금이 나와요(글 브금 > 홈 브금). 글에서 나가면 홈 브금이
 *   멈췄던 곡 · 초부터 이어서 나와요 — 앱 틀의 플레이어 하나(useBgm)가 해요. 이 화면은 손잡이만 그려요.
 * - "글에 플레이어 보이기"가 켜져 있으면 본문 위에 작은 플레이어(곡 이름 · 이전 · 재생 / 일시정지 · 다음 · ×).
 *   ×로 숨겨도 소리는 이어지고, 그 자리의 "♪ 글 브금 플레이어 보이기"로 다시 보여요.
 * - 브라우저는 처음 누르기 전에는 소리를 막아서, 그 전에는 멈춘 모습이에요(D4 6장).
 * - 이 기기에서 브금을 껐으면(♪ › 소리) 소리를 내지 않아요.
 */

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { useBgm } from "@/components/shell/bgm/BgmProvider";
import { BGM } from "@/lib/text/posting";
import styles from "./view.module.css";

export function PostBgm({ url, show }: { url: string; show: boolean }) {
  const bgm = useBgm();
  const [hidden, setHidden] = useState(false);
  const { requestPost } = bgm;

  // 이 글을 보는 동안만 글 브금 — 떠나면(화면 옮김 · 다른 글) 돌려받은 함수가 홈 브금으로 되돌려요.
  // requestPost는 플레이어 상태가 바뀔 때마다 새 함수라서, 주소가 바뀔 때만 다시 불러요(같은 곡을 다시 걸지 않게)
  useEffect(() => {
    if (!url) return;
    return requestPost(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  if (!url || !show) return null;
  if (hidden)
    return (
      <p className={styles.bgmShow}>
        <button type="button" className={styles.lnkBtn} onClick={() => setHidden(false)}>
          ♪ {BGM.show}
        </button>
      </p>
    );

  const mine = bgm.source === "post";
  const playing = mine && bgm.status === "playing";
  const note = bgm.off ? BGM.off : !mine || bgm.status === "waiting" || bgm.status === "none" ? BGM.waiting : bgm.status === "loading" ? BGM.loading : bgm.status === "error" ? BGM.error : null;

  return (
    <section className={styles.bgm} aria-label={BGM.region} data-testid="post-bgm" data-status={bgm.status} data-source={bgm.source ?? ""}>
      <div className={styles.bgmTop}>
        <Icon name="music" size={16} />
        <strong className={styles.bgmTitle}>{(mine && bgm.title) || BGM.untitled}</strong>
        <button type="button" className={styles.bgmX} aria-label={BGM.hide} onClick={() => setHidden(true)}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {note && <p className={styles.bgmNote}>{note}</p>}
      <div className={styles.bgmBtns}>
        <button type="button" className={styles.bgmBtn} aria-label={BGM.prev} onClick={() => bgm.prev()} disabled={bgm.off || !mine}>
          <Icon name="prev" size={22} />
        </button>
        <button type="button" className={[styles.bgmBtn, styles.bgmPlay].join(" ")} aria-label={playing ? BGM.pause : BGM.play} onClick={() => (playing ? bgm.pause() : bgm.play())} disabled={bgm.off}>
          <Icon name={playing ? "pause" : "play"} size={28} />
        </button>
        <button type="button" className={styles.bgmBtn} aria-label={BGM.next} onClick={() => bgm.next()} disabled={bgm.off || !mine}>
          <Icon name="next" size={22} />
        </button>
      </div>
    </section>
  );
}
