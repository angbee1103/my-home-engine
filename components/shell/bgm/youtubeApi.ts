/**
 * 유튜브 플레이어 길(IFrame Player API) — 브금 플레이어 하나가 써요(D4 6장 · 15장 E · 23 문서 10장 D).
 *
 * - 스크립트는 **처음 누른 뒤 · 브금이 켜져 있고 · 테마(또는 글)에 브금 주소가 있을 때만** 불러요.
 *   그 전에는 유튜브에 아무것도 보내지 않아요(쿠키를 덜 남기는 주소로 틀을 만들어요).
 * - 여기 적은 형은 이 홈이 쓰는 몇 가지뿐이에요.
 */

export type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(v: number): void;
  setLoop(on: boolean): void;
  setShuffle(on: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlaylistIndex(): number;
  getPlaylist(): string[] | null;
  playVideoAt(index: number): void;
  getVideoData(): { video_id?: string; title?: string; author?: string };
  loadPlaylist(o: { listType: "playlist"; list: string; index?: number; startSeconds?: number }): void;
  cuePlaylist(o: { listType: "playlist"; list: string; index?: number; startSeconds?: number }): void;
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  cueVideoById(o: { videoId: string; startSeconds?: number }): void;
  destroy(): void;
};

export type YTEvent = { target: YTPlayer; data: number };

export type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      width?: number | string;
      height?: number | string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: YTEvent) => void;
        onStateChange?: (e: YTEvent) => void;
        onError?: (e: YTEvent) => void;
      };
    },
  ) => YTPlayer;
};

/** 플레이어 상태 번호(유튜브가 정한 값) */
export const YT_STATE = { ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

export const YT_API_SRC = "https://www.youtube.com/iframe_api";
export const YT_HOST = "https://www.youtube-nocookie.com";

let loading: Promise<YTNamespace> | null = null;

/** 스크립트를 한 번만 불러요. 못 불러오면(막힘 · 연결 없음) 실패한 약속 — 다음에 다시 시도할 수 있게 비워요 */
export function loadYouTubeApi(timeoutMs = 15_000): Promise<YTNamespace> {
  const w = window as unknown as { YT?: YTNamespace & { loaded?: number }; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  loading ??= new Promise<YTNamespace>((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady;
    const timer = window.setTimeout(() => fail(new Error("youtube api timeout")), timeoutMs);
    function fail(e: Error) {
      window.clearTimeout(timer);
      loading = null;
      reject(e);
    }
    w.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      prev?.();
      if (w.YT?.Player) resolve(w.YT);
      else fail(new Error("youtube api missing"));
    };
    const s = document.createElement("script");
    s.src = YT_API_SRC;
    s.async = true;
    s.onerror = () => fail(new Error("youtube api blocked"));
    document.head.appendChild(s);
  });
  return loading;
}
