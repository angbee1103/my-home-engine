/**
 * 브금 플레이어의 형과 곡 다루기(BgmProvider가 씀) — 곡 주소 → 트랙 · 플레이어에 곡 넣기 · 소리 크기 · 반복 · 섞기.
 * F23 가-10에서 BgmProvider.tsx를 나눴어요.
 */

import { bgmSource, type BgmSource } from "@/lib/media/youtube";
import type { ThemeRow } from "@/lib/data/types";
import type { YTPlayer } from "./youtubeApi";

export type BgmStatus = "none" | "waiting" | "loading" | "playing" | "paused" | "error";
export type BgmRep = ThemeRow["bgm"]["rep"];

/**
 * 플레이어에게 지금 물어본 값(F18 ① 브금 플레이어 위젯 — 진행 막대 · 곡 목록). 위젯이 재생 중에만 0.5초마다 물어요
 * (값이 바뀔 때마다 홈 전체를 다시 그리지 않게 상태로 두지 않아요).
 * list = 플리의 영상 번호(플레이어를 만든 뒤에만 — 그 전에는 유튜브에 아무것도 안 물어요) ·
 * known = 이번에 들은 곡의 이름 · 올린 사람(유튜브 IFrame 길은 플리 곡 이름을 한꺼번에 주지 않아서 들은 곡만 알아요).
 */
export type BgmPeek = {
  time: number;
  duration: number;
  index: number;
  list: string[];
  videoId: string | null;
  author: string | null;
  known: Record<string, { title: string; author: string }>;
};

/** 세계 브금 요청 — fade = "slow"면 바뀔 때 소리를 천천히(BGM_FADE) 줄였다가 키워요 */
export type WorldReq = { url: string | null; title: string; vol: number; fade: "now" | "slow"; /** 천천히일 때 줄이는 데 걸리는 때(밀리초) */ fadeMs: number };

export type Track = {
  key: string;
  src: BgmSource;
  rep: ThemeRow["bgm"]["rep"];
  start: ThemeRow["bgm"]["start"];
  vol: number;
  skip: string[];
};

export type BgmApi = {
  status: BgmStatus;
  /** 지금 곡 이름(유튜브가 알려 준 것 — 모르면 null) */
  title: string | null;
  source: "home" | "post" | "world" | null;
  /** 이 기기에서 브금을 껐나 */
  off: boolean;
  play(): void;
  pause(): void;
  next(): void;
  prev(): void;
  /** 글 브금 — 부르면 그 글의 곡이 나오고, 돌려받은 함수를 부르면(글에서 나가면) 홈 브금으로 돌아가요 */
  requestPost(url: string): () => void;
  /**
   * 세계 브금(세계형 W4-② · D6b 14장) — 플레이 화면에 있는 동안 홈 브금 대신. url = null이면 조용함(홈 브금을 다시 틀지 않아요).
   * 같은 함수를 다시 부르면 바뀐 곡으로 · 돌려받은 함수를 부르면(세계에서 나가면) 홈 브금이 멈춘 자리에서 이어져요. 글 브금이 있으면 글 브금이 먼저예요
   */
  requestWorld(w: WorldReq): () => void;
  /** 플레이어 틀을 보여 줄 자리(소리 메뉴 · 브금 위젯) — null이면 다시 화면 밖으로 */
  registerSlot(el: HTMLElement | null): void;
  slot: HTMLElement | null;
  /** 지금 값 물어보기(F18 ①) — 플레이어가 아직 없으면 null */
  peek(): BgmPeek | null;
  /** 플리의 그 곡으로(누르면 그 곡부터 — 시안 8-9 "누르면 그 곡으로") */
  playAt(index: number): void;
  /** 그 초로 옮기기(진행 막대) */
  seek(seconds: number): void;
  /** 반복 · 섞어 듣기 — **이 화면에서만**(테마의 값은 처음 값 · 바꾼 것은 저장 안 함 · 새로 고치면 테마 값으로) */
  rep: BgmRep;
  setRep(r: BgmRep): void;
  shuffle: boolean;
  setShuffle(on: boolean): void;
  /** 다시 불러와 틀기(같은 주소여도 · 못 불러온 뒤) */
  reload(): void;
  /** 못 불러왔을 때 유튜브 오류 번호(-1 = 스크립트를 못 받음) — 아니면 null */
  errCode: number | null;
};

export function toTrack(key: string, url: string | undefined | null, cfg?: Partial<ThemeRow["bgm"]>): Track | null {
  const src = url ? bgmSource(url) : null;
  if (!src) return null;
  return {
    key: `${key}:${url}`,
    src,
    rep: cfg?.rep ?? "all",
    start: cfg?.start ?? "first",
    vol: Math.min(100, Math.max(0, Number(cfg?.vol ?? 60))),
    skip: Array.isArray(cfg?.skip) ? cfg.skip : [],
  };
}

export type Pos = { index: number; time: number };

export function loadInto(p: YTPlayer, t: Track, play: boolean, pos?: Pos) {
  if (t.src.kind === "playlist") {
    const o = { listType: "playlist" as const, list: t.src.list, index: pos?.index ?? 0, startSeconds: pos?.time ?? 0 };
    if (play) p.loadPlaylist(o);
    else p.cuePlaylist(o);
  } else {
    const o = { videoId: t.src.id, startSeconds: pos?.time ?? 0 };
    if (play) p.loadVideoById(o);
    else p.cueVideoById(o);
  }
}

export function configure(p: YTPlayer, t: Track) {
  try {
    p.setVolume(t.vol);
    p.setLoop(t.rep === "all");
    if (t.src.kind === "playlist") p.setShuffle(t.start === "rand");
  } catch {
    /* 플레이어가 아직 준비 중이면 다음 상태 변화 때 */
  }
}
