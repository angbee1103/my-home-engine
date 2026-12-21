"use client";

/**
 * 브금 플레이어 위젯의 안(F18 ① · 시안 8-9 · 8-10 · D4 6장 · 5-4) — 레이아웃 넷: 턴테이블 · 옛 플레이어 · 앨범 카드 · 작은 바.
 *
 * - 플레이어는 홈에 하나(F5 BgmProvider) — 이 위젯은 그 손잡이예요. 위젯을 여럿 꺼내도 같은 곡이 같이 움직여요(시안 그대로).
 *   유튜브 플레이어 틀은 숨긴 채로 둬요(확정 (나) — 23 문서 10장 N). 위젯은 판 · 곡 그림을 그려요.
 * - 재생 / 멈춤 · 이전 곡 · 다음 곡 · 진행 막대(누르면 그 자리로) · 곡 목록(누르면 그 곡으로).
 *   반복 · 섞어 듣기 · 좋아요는 **이 화면에서만**(모두에게 적용할 반복 · 처음 곡은 설정 › 플레이리스트 — 테마의 칸).
 * - 처음 누르기 전에는 멈춘 모습이고 유튜브에 아무것도 안 물어요(곡 목록 · 미리보기 사진은 재생을 누른 뒤에 보여요).
 * - 판 도는 속도(rpm) · 판 위 사진 · 플리 이름은 위젯 안 설정(D5 15장 D bgm). 동작 줄이기 · 모션 끄기면 판이 안 돌아요.
 */

import { useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BGM_W } from "@/lib/text/widgetF18";
import type { ImageRef } from "@/lib/media/refs";
import { readBgm, type PicLook } from "@/lib/widgets/f18Cfg";
import { picStyle } from "../content/WidgetPic";
import type { WidgetBodyProps } from "../registry";
import { IcEq, IcHeart, IcList, IcNext, IcNextBar, IcPause, IcPlay, IcPrev, IcPrevBar, IcRep, IcShuffle, IcYt } from "./BgmIcons";
import { mmss, useBgmView, type BgmTrackView } from "./useBgmView";
import styles from "./bgm.module.css";

const LAYOUTS = ["turn", "retro", "card", "pill"] as const;
const LAYOUT_NAME: Record<(typeof LAYOUTS)[number], string> = { turn: "턴테이블", retro: "옛 플레이어", card: "앨범 카드", pill: "작은 바" };
const REP_NEXT = { all: "one", one: "off", off: "all" } as const;
const SEEK_STEP = 5;

/** 곡 그림 한 칸 — 따로 넣은 그림 > 유튜브 미리보기 > 회색 바탕 + 빨간 재생 표시 */
function Cover({ cover, thumb, className, style }: { cover: ImageRef | null; thumb: string | null; className?: string; style?: CSSProperties }) {
  const st = useImageUrl(cover);
  const url = cover ? (st.status === "ok" ? st.image.url : null) : thumb;
  return <i className={`${styles.cv} ${className ?? ""}`} data-ytf={url ? undefined : "1"} style={{ ...style, ...(url ? { backgroundImage: `url(${JSON.stringify(url)})` } : null) }} aria-hidden="true" />;
}

export function BgmBody({ widget: w, mobile }: WidgetBodyProps) {
  const v = useBgmView();
  const { bgm } = v;
  const toast = useToast();
  const cfg = readBgm(w.cfg);
  const layout = (LAYOUTS as readonly string[]).includes(w.layout) ? (w.layout as (typeof LAYOUTS)[number]) : "turn";
  const [listOpen, setListOpen] = useState(false);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const playing = bgm.status === "playing";
  const none = bgm.status === "none";
  const plName = cfg.tx.plName?.trim() || BGM_W.plDefault;
  const title = v.cur.title ?? (none ? plName : v.peek ? BGM_W.unknownTrack((v.peek.index ?? 0) + 1) : plName);
  const author = v.cur.author ?? "";
  const playL = playing ? BGM_W.pause : BGM_W.play;
  const toggle = () => (playing ? bgm.pause() : bgm.play());
  const like = () =>
    setLiked((s) => {
      const n = new Set(s);
      const k = v.cur.vid ?? "";
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const rep = () => {
    const r = REP_NEXT[bgm.rep];
    bgm.setRep(r);
    toast.show(BGM_W.repSay[r]);
  };
  const shuf = () => {
    bgm.setShuffle(!bgm.shuffle);
    toast.show(bgm.shuffle ? BGM_W.shuffleOff : BGM_W.shuffleOn);
  };
  const ytHref = v.cur.vid ? `https://www.youtube.com/watch?v=${v.cur.vid}` : null;
  const isLiked = !!v.cur.vid && liked.has(v.cur.vid);
  const on = playing ? "1" : undefined;
  const dis = none || bgm.off;

  const seekTo = (e: MouseEvent<HTMLDivElement>) => {
    if (v.dur <= 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    bgm.seek(((e.clientX - r.left) / Math.max(1, r.width)) * v.dur);
  };
  const seekKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (v.dur <= 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      bgm.seek(v.time + (e.key === "ArrowRight" ? SEEK_STEP : -SEEK_STEP));
    }
  };
  const seek = (
    <div
      className={styles.sk}
      role="slider"
      tabIndex={dis ? -1 : 0}
      aria-label={BGM_W.seek}
      aria-valuemin={0}
      aria-valuemax={Math.round(v.dur)}
      aria-valuenow={Math.round(v.time)}
      aria-valuetext={mmss(v.time)}
      onClick={seekTo}
      onKeyDown={seekKey}
    >
      <i style={{ width: `${v.pct}%` }} />
      <b style={{ left: `${v.pct}%` }} />
    </div>
  );
  const btn = (label: string, onClick: () => void, icon: ReactNode, cls = styles.cb, extra?: Record<string, unknown>) => (
    <button type="button" className={cls} aria-label={label} onClick={onClick} disabled={dis} {...extra}>
      {icon}
    </button>
  );
  const ppBtn = btn(playL, toggle, playing ? <IcPause /> : <IcPlay />, styles.pp);
  const listBtn = btn(BGM_W.list, () => setListOpen((o) => !o), <IcList />, styles.cb, { "aria-expanded": listOpen });
  const repBtn = btn(BGM_W.rep, rep, <IcRep one={bgm.rep === "one"} />, layout === "retro" ? styles.rb : styles.cb, { "aria-pressed": bgm.rep !== "off" });
  const likeBtn = btn(BGM_W.like, like, <IcHeart on={isLiked} />, layout === "retro" ? styles.rb : styles.cb, { "aria-pressed": isLiked });
  const ytLink = ytHref ? (
    <a className={styles.yt} href={ytHref} target="_blank" rel="noopener noreferrer" aria-label={BGM_W.openYt}>
      <IcYt />
    </a>
  ) : null;

  return (
    <div className={styles.root} data-mobile={mobile ? "1" : undefined} data-testid="bgm-widget" data-status={bgm.status} aria-label={BGM_W.layoutAria(LAYOUT_NAME[layout])} role="group">
      {layout === "turn" && (
        <div className={`${styles.wb} ${styles.turn}`} data-on={on} style={{ ["--spd" as string]: `${(60 / cfg.rpm).toFixed(2)}s` }}>
          <div className={styles.deck} aria-hidden="true">
            <i className={styles.sld}>
              <i />
            </i>
            <div className={styles.plat}>
              <Disc mode={cfg.disc} img={w.view?.disc ?? null} look={cfg.disc_look} cover={v.cur.cover} thumb={v.peek ? v.cur.thumb : null} label={plName} />
            </div>
            <div className={styles.arm}>
              <i />
              <b />
            </div>
          </div>
          <div className={styles.glass}>
            <span className={styles.ttl}>{title}</span>
            <span className={styles.art}>{author}</span>
            {seek}
            <div className={styles.tm}>
              <span>{mmss(v.time)}</span>
              <span>-{mmss(Math.max(0, v.dur - v.time))}</span>
            </div>
            <div className={styles.ctl}>
              {btn(BGM_W.prev, bgm.prev, <IcPrev />)}
              {ppBtn}
              {btn(BGM_W.next, bgm.next, <IcNext />)}
              {listBtn}
            </div>
          </div>
        </div>
      )}
      {layout === "retro" && (
        <div className={`${styles.wb} ${styles.retro}`} data-on={on}>
          <div className={styles.lcd}>
            <div className={styles.top}>
              <Cover cover={v.cur.cover} thumb={v.peek ? v.cur.thumb : null} className={styles.cov} />
              <div style={{ minWidth: 0 }}>
                <div className={styles.mq} data-stop={playing ? undefined : "1"}>
                  <span>
                    <i>{title}</i>
                    <i aria-hidden="true">{title}</i>
                  </span>
                </div>
                <div className={styles.ar}>{author}</div>
              </div>
              <div className={styles.bars} aria-hidden="true">
                {Array.from({ length: 10 }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
            </div>
            {seek}
            <div className={styles.tm}>
              <span>{mmss(v.time)}</span>
              <span>{mmss(v.dur)}</span>
            </div>
          </div>
          <div className={styles.row}>
            <i className={styles.grill} aria-hidden="true" />
            {repBtn}
            {btn(BGM_W.shuffle, shuf, <IcShuffle />, styles.rb, { "aria-pressed": bgm.shuffle })}
            {btn(BGM_W.prev, bgm.prev, <IcPrevBar />, styles.rb)}
            {btn(playL, toggle, playing ? <IcPause /> : <IcPlay />, `${styles.rb} ${styles.big}`)}
            {btn(BGM_W.next, bgm.next, <IcNextBar />, styles.rb)}
            {btn(BGM_W.list, () => setListOpen((o) => !o), <IcList />, styles.rb, { "aria-expanded": listOpen })}
            {likeBtn}
            <i className={styles.grill} aria-hidden="true" />
          </div>
        </div>
      )}
      {layout === "card" && (
        <div className={`${styles.wb} ${styles.card}`} data-on={on}>
          <Cover cover={v.cur.cover} thumb={v.peek ? v.cur.thumb : null} className={styles.cov} />
          <div className={styles.bd}>
            <div className={styles.hd}>
              <div className={styles.tt}>
                <div className={styles.ttl}>{title}</div>
                <div className={styles.art}>{author}</div>
              </div>
              {ytLink}
            </div>
            <div className={styles.skr}>
              {seek}
              <span className={styles.tm}>{mmss(v.time)}</span>
            </div>
            <div className={styles.ctl}>
              {repBtn}
              {btn(BGM_W.prev, bgm.prev, <IcPrev />)}
              {ppBtn}
              {btn(BGM_W.next, bgm.next, <IcNext />)}
              {likeBtn}
              {listBtn}
            </div>
          </div>
        </div>
      )}
      {layout === "pill" && (
        <div className={`${styles.wb} ${styles.pill}`} data-on={on}>
          <div className={styles.hd}>
            {listBtn}
            <div className={styles.tt}>
              <div className={styles.ttl}>{title}</div>
              <div className={styles.art}>{author}</div>
            </div>
            {ytLink ?? <span className={styles.ytGap} aria-hidden="true" />}
          </div>
          <div className={styles.skr}>
            <span>{mmss(v.time)}</span>
            {seek}
            <span>-{mmss(Math.max(0, v.dur - v.time))}</span>
          </div>
          <div className={styles.ctl}>
            {btn(BGM_W.prev, bgm.prev, <IcPrev />)}
            {ppBtn}
            {btn(BGM_W.next, bgm.next, <IcNext />)}
          </div>
        </div>
      )}
      {listOpen && <TrackList tracks={v.tracks} cur={v.cur.vid} playing={playing} plName={plName} onPick={(i) => bgm.playAt(i)} />}
    </div>
  );
}

/** 턴테이블 판 — 지금 곡 그림 / 따로 올린 사진 / 기본 판(가운데 포인트 색 라벨에 플리 이름) */
function Disc({ mode, img, look, cover, thumb, label }: { mode: "track" | "mine" | "none"; img: ImageRef | null; look: PicLook; cover: ImageRef | null; thumb: string | null; label: string }) {
  const mine = useImageUrl(mode === "mine" ? img : null);
  const track = useImageUrl(mode === "track" ? cover : null);
  const url = mode === "mine" ? (mine.status === "ok" ? mine.image.url : null) : mode === "track" ? (cover ? (track.status === "ok" ? track.image.url : null) : thumb) : null;
  const pic = mode !== "none" && !!url;
  // 따로 올린 사진은 보이는 부분 맞추기를 따라요(F18 ① 6장) — 판 안의 한 겹으로 그려 판 밖으로 나가지 않게
  const minePic = mode === "mine" && url ? <i className={styles.recPic} style={picStyle(url, look.fit, look.zoom, look.x, look.y)} /> : null;
  return (
    <div className={styles.rec} data-pic={pic ? "1" : undefined} data-ytf={mode === "track" && !url ? "1" : undefined} style={url && !minePic ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined}>
      {minePic}
      {!pic && !(mode === "track" && !url) && (
        <div className={styles.lab}>
          <span className={styles.ln}>{label}</span>
        </div>
      )}
    </div>
  );
}

function TrackList({ tracks, cur, playing, plName, onPick }: { tracks: BgmTrackView[]; cur: string | null; playing: boolean; plName: string; onPick: (i: number) => void }) {
  const shown = tracks.filter((t) => !t.skipped);
  return (
    <div className={styles.pl} role="list" aria-label={BGM_W.listAria} data-testid="bgm-list">
      <div className={styles.ph}>
        <b>{plName}</b>
        <span>{BGM_W.listHead(shown.length)}</span>
      </div>
      {shown.length === 0 && <p className={styles.note}>{BGM_W.tracksWait}</p>}
      {shown.map((t) => (
        <button key={`${t.i}-${t.vid}`} type="button" className={styles.tr} role="listitem" aria-current={t.vid === cur} onClick={() => onPick(t.i)}>
          <span className={styles.no}>{t.vid === cur ? <IcEq on={playing} /> : t.i + 1}</span>
          <Cover cover={t.cover} thumb={t.thumb} className={styles.th} />
          <span className={styles.tt}>
            <b>{t.title ?? BGM_W.unknownTrack(t.i + 1)}</b>
            <span>{t.author ?? ""}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
