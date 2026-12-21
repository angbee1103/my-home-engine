"use client";

/**
 * 프로필 보기의 무대(시안 6-3 왼쪽 · 6-4 위) — 전신 그림 · 뒷배경 · 다른 버전 줄 · 캐릭터 브금.
 *
 * - 전신 그림은 원본 비율 그대로(잘리지 않음 · 사방 여백 같게). 뒷배경 = 전신 흐리게(흐리게 · 확대 · 좌우 · 위아래) / 단색 / 사진.
 * - 다른 버전: 그림 위에 뜬 동그라미 줄 · 접기 버튼(폰은 처음에 접혀 있음). 동그라미를 누르면 그 버전의 카드로.
 *   **읽을 수 있는 카드만** 와요(문이 걸러 줌 — D7 G7). 이어진 카드가 없으면 아무것도 안 보여요.
 * - 캐릭터 브금(`live`일 때만 — 보기 화면): 카드에 들어오면 바로 나와요 · 홈 브금은 멈추고, 카드에서 나가면 홈 브금이
 *   멈췄던 곡 · 초부터 이어서(포스팅 글 브금과 같음 — `useBgm().requestPost` · 확정 2026-12-02).
 *   ♪ = 멈추기 / 틀기 · 옆 줄에 곡 이름. 브라우저가 처음 누르기 전에는 소리를 막아서 그때는 "♪을 누르면 …"(D4 6장).
 *   쓰기 화면의 미리보기에서는 틀지 않아요.
 * - 그림이 마우스를 피하는 효과(시안 6-3 · `dodge`): 마우스를 전신 위에서 움직이면 그림이 반대쪽으로 천천히 조금 비켜요
 *   (좌우 29px · 위아래 17px까지 · 0.5초). 마우스에서만 · 편집 중 · 동작 줄이기 · 모션 끄기면 가만히.
 * - 편집 중(쓴 사람): 전신 그림 바꾸기 · 다른 버전 이어붙이기(+) · 이 카드의 동그라미 그림 바꾸기 · 무대 위 칸(`tools` — 뒷배경 · 캐릭터 브금).
 */

import Link from "@/components/common/Link";
import { useEffect, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { Icon } from "@/components/icons/Icon";
import { useBgm } from "@/components/shell/bgm/BgmProvider";
import { CARD_LIMITS } from "@/lib/config/limits";
import type { CardData, CardVersion } from "@/lib/data/card";
import { bgmSource, youtubeWatch } from "@/lib/media/youtube";
import { ROUTES } from "@/lib/routes";
import { VIEW } from "@/lib/text/card";
import styles from "./view.module.css";

type Props = {
  card: CardData;
  title: string;
  postId: string;
  versions: CardVersion[];
  narrow: boolean;
  editing: boolean;
  onPickFull: () => void;
  onAddVersion: () => void;
  /** 보기 화면이면 true — 캐릭터 브금을 틀어요(쓰기 미리보기는 false) */
  live?: boolean;
  /** 그림이 마우스를 피하는 효과 */
  dodge?: boolean;
  /** 편집 중 무대 위에 뜨는 칸(뒷배경 · 캐릭터 브금 — StageEdit) */
  tools?: ReactNode;
  /** 편집 중 이 카드의 다른 버전 동그라미 그림 바꾸기 */
  onPickVerFace?: () => void;
};

/** 그림이 비키는 거리(시안 6-3 — 가운데에서 끝까지 움직이면 좌우 29px · 위아래 17px) */
const DODGE = { x: 58, y: 34 } as const;

export function bgmHref(url: string): string | null {
  const s = bgmSource(url);
  if (!s) return null;
  return s.kind === "video" ? youtubeWatch(s.id) : `https://www.youtube.com/playlist?list=${encodeURIComponent(s.list)}`;
}

export function CardStage({ card, title, postId, versions, narrow, editing, onPickFull, onAddVersion, live = false, dodge = false, tools, onPickVerFace }: Props) {
  const [fold, setFold] = useState<boolean | null>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const bgm = useBgm();
  const { requestPost } = bgm;
  const folded = fold ?? narrow; // 폰은 처음에 접혀 있어요(시안 6-4)
  const full = useImageUrl(card.full);
  const back = useImageUrl(card.back.mode === "photo" ? card.back.img : card.back.mode === "blur" ? card.full : null);
  const href = card.bgm.url ? bgmHref(card.bgm.url) : null;
  const bgmUrl = live && href ? card.bgm.url : "";

  // 이 카드를 보는 동안만 캐릭터 브금 — 떠나면 돌려받은 함수가 홈 브금으로 되돌려요(F7 PostBgm과 같음).
  // requestPost는 플레이어 상태가 바뀔 때마다 새 함수라서, 주소가 바뀔 때만 다시 불러요
  useEffect(() => {
    if (!bgmUrl) return;
    return requestPost(bgmUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgmUrl]);

  const moving = dodge && !editing;
  function onMove(e: PointerEvent<HTMLDivElement>) {
    if (!moving || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    setShift({ x: Math.round(-nx * DODGE.x), y: Math.round(-ny * DODGE.y) });
  }
  const shown = moving ? shift : { x: 0, y: 0 };
  const showDock = versions.length > 1 || editing;

  const backStyle: CSSProperties =
    card.back.mode === "color"
      ? { background: card.back.color }
      : back.status === "ok"
        ? card.back.mode === "blur"
          ? {
              backgroundImage: `url("${back.image.url}")`,
              backgroundSize: `${card.back.zoom}% auto`,
              backgroundPosition: `${card.back.x}% ${card.back.y}%`,
              filter: `blur(${card.back.blur}px)`,
            }
          : { backgroundImage: `url("${back.image.url}")`, backgroundSize: "cover", backgroundPosition: "center" }
        : {};

  return (
    <section className={styles.stage} aria-label={title} data-testid="card-stage" data-back={card.back.mode}>
      <div className={styles.backdrop} style={backStyle} aria-hidden="true" data-testid="card-backdrop" />
      <div className={styles.fullWrap} onPointerMove={onMove} onPointerLeave={() => setShift({ x: 0, y: 0 })}>
        <div className={styles.dodge} style={{ ["--dx" as string]: `${shown.x}px`, ["--dy" as string]: `${shown.y}px` }} data-testid="card-dodge">
          {full.status === "ok" ? (
            // eslint-disable-next-line @next/next/no-img-element -- 잠깐 쓰는 주소 · 바뀌는 그림이라 Next 그림 최적화를 쓰지 않아요
            <img src={full.image.url} alt={title} width={full.image.w} height={full.image.h} className={styles.full} decoding="async" draggable={false} data-testid="card-full" />
          ) : (
            <span className={styles.noFull}>{full.status === "loading" ? null : VIEW.noFull}</span>
          )}
        </div>
        {editing && (
          <button type="button" className={styles.editPic} onClick={onPickFull} aria-label={VIEW.fullPick} title={VIEW.fullPick}>
            <Icon name="image" size={20} />
          </button>
        )}
      </div>

      {showDock && (
        <div className={styles.dock} data-testid="version-dock">
          {versions.length > 1 && (
            <button type="button" className={styles.dockFold} aria-pressed={folded} aria-label={folded ? VIEW.dockOpen : VIEW.dockFold} onClick={() => setFold(!folded)}>
              <span>
                <Icon name={folded ? "chevronDown" : "chevronUp"} size={16} />
              </span>
            </button>
          )}
          {(!folded || versions.length <= 1) && (
            <div className={styles.dockList}>
              {versions.map((v) => {
                const now = v.id === postId;
                const name = v.name || VIEW.verUnnamed;
                return (
                  <span key={v.id} className={styles.verItem}>
                    <Link href={ROUTES.post(v.board_id, v.id)} className={styles.verCircle} aria-current={now ? "page" : undefined} aria-label={VIEW.verAria(name, now)} data-testid="version-circle">
                      <CroppedImage img={v.face?.img ?? null} ratio={1} crop={v.face?.crop} />
                    </Link>
                    {now && editing && onPickVerFace && (
                      <button type="button" className={styles.verPic} aria-label={VIEW.verPic} title={VIEW.verPic} onClick={onPickVerFace} data-testid="version-face-pick">
                        <Icon name="image" size={14} />
                      </button>
                    )}
                    <span className={styles.verLabel}>{name}</span>
                  </span>
                );
              })}
              {editing && (versions.length > 1 ? versions.length - 1 : 0) < CARD_LIMITS.versions && (
                <button type="button" className={[styles.verCircle, styles.verAdd].join(" ")} aria-label={VIEW.verAdd} title={VIEW.verAdd} onClick={onAddVersion}>
                  <Icon name="plus" size={28} />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {live && href && !editing && <StageBgm title={card.bgm.title} bgm={bgm} />}
      {editing && tools}
    </section>
  );
}

/** 캐릭터 브금 손잡이 — 플레이어는 앱 틀에 하나(F5) · 여기는 ♪ 멈추기 / 틀기와 곡 이름만 */
function StageBgm({ title, bgm }: { title: string; bgm: ReturnType<typeof useBgm> }) {
  const mine = bgm.source === "post";
  const playing = mine && bgm.status === "playing";
  const note = bgm.off ? VIEW.bgmOff : !mine || bgm.status === "waiting" || bgm.status === "none" ? VIEW.bgmWaiting : bgm.status === "loading" ? VIEW.bgmLoading : bgm.status === "error" ? VIEW.bgmError : null;
  const name = title || (mine && bgm.title) || VIEW.bgmUntitled;
  return (
    <div className={styles.bgm} data-testid="card-bgm" data-status={bgm.status} data-source={bgm.source ?? ""}>
      <button type="button" className={styles.bgmToggle} aria-pressed={playing} aria-label={playing ? VIEW.bgmPause : VIEW.bgmPlay} title={playing ? VIEW.bgmPause : VIEW.bgmPlay} disabled={bgm.off} onClick={() => (playing ? bgm.pause() : bgm.play())}>
        <Icon name="music" size={20} />
      </button>
      <span className={styles.bgmBar}>
        <span className={styles.bgmTitle}>{name}</span>
        {note && <span className={styles.bgmNote}>{note}</span>}
      </span>
    </div>
  );
}
