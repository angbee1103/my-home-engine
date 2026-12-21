import type { Page, Request } from "@playwright/test";

/**
 * 유튜브 플레이어 대역 — 시험할 때 진짜 유튜브 대신 이 글을 돌려줘요(바깥 연결 없이 브금 흐름을 시험하려고).
 * window.__yt에 몇 번 만들었는지(created) · 무엇을 불렀는지(calls)를 남겨요.
 * 곡 이름은 "예시 곡 N", 영상 번호는 "stubvideoN"(11자)예요.
 */
const STUB = `
(function () {
  var log = (window.__yt = window.__yt || { created: 0, calls: [], made: [] });
  function Player(el, opts) {
    log.created++;
    log.made.push({ videoId: opts.videoId || null, list: (opts.playerVars && opts.playerVars.list) || null });
    this.opts = opts; this.idx = 0; this.t = 0;
    var f = document.createElement("iframe");
    f.title = "유튜브 플레이어(시험 대역)";
    f.src = "about:blank";
    f.style.width = "100%"; f.style.height = "100%"; f.style.border = "0";
    el.replaceWith(f);
    log.player = this;
    var self = this;
    // 처음 N개는 준비됐다는 알림을 끝내 안 줘요(멈춘 플레이어 시험)
    if (window.__ytStall > 0) { window.__ytStall--; log.calls.push("stall"); return; }
    setTimeout(function () { opts.events && opts.events.onReady && opts.events.onReady({ target: self, data: -1 }); }, 20);
    // 진짜 유튜브처럼: 만들 때 플리 번호만 넘기면 플리를 못 알아들어요(확인 8장)
    if (opts.playerVars && opts.playerVars.list && !opts.videoId) {
      setTimeout(function () { opts.events && opts.events.onError && opts.events.onError({ target: self, data: 2 }); }, 40);
    }
  }
  Player.prototype._set = function (s) {
    var self = this, ev = this.opts.events || {};
    setTimeout(function () { ev.onStateChange && ev.onStateChange({ target: self, data: s }); }, 5);
  };
  // 사파리 흉내(window.__ytBlockAuto): 누른 그 순간(window.__ytTap)이 아니면 재생이 막혀요 — 상태는 "시작 전"(-1)
  function blocked(self) { if (window.__ytBlockAuto && !window.__ytTap) { log.calls.push("blocked"); self._set(-1); return true; } return false; }
  Player.prototype.playVideo = function () { if (blocked(this)) return; log.calls.push("play"); this._set(1); };
  Player.prototype.pauseVideo = function () { log.calls.push("pause"); this._set(2); };
  Player.prototype.stopVideo = function () { log.calls.push("stop"); };
  Player.prototype.nextVideo = function () { this.idx++; log.calls.push("next"); this._set(1); };
  Player.prototype.previousVideo = function () { this.idx = Math.max(0, this.idx - 1); log.calls.push("prev"); this._set(1); };
  Player.prototype.seekTo = function (s) { this.t = s; log.calls.push("seek:" + s); };
  Player.prototype.setVolume = function (v) { log.calls.push("vol:" + v); };
  Player.prototype.setLoop = function (on) { log.calls.push("loop:" + on); };
  Player.prototype.setShuffle = function (on) { log.calls.push("shuffle:" + on); };
  Player.prototype.getCurrentTime = function () { return 42; };
  Player.prototype.getDuration = function () { return 200; };
  // window.__ytList로 플리 곡을 바꿔 시험할 수 있어요(같은 곡이 두 번 든 플리 등)
  Player.prototype.getPlaylist = function () { return (window.__ytList || ["stubvideo01", "stubvideo02", "stubvideo03"]).slice(); };
  Player.prototype.playVideoAt = function (i) { this.idx = i; log.calls.push("playAt:" + i); this._set(1); };
  Player.prototype.getPlaylistIndex = function () { return this.idx; };
  Player.prototype.getVideoData = function () { var l = this.getPlaylist(); return { video_id: l[this.idx] || "stubvideo0" + (this.idx + 1), title: "예시 곡 " + (this.idx + 1), author: "예시 가수" }; };
  Player.prototype.loadPlaylist = function (o) { this.idx = o.index || 0; log.calls.push("loadPlaylist:" + o.list + ":" + this.idx + ":" + (o.startSeconds || 0)); if (!blocked(this)) this._set(1); };
  Player.prototype.cuePlaylist = function (o) { this.idx = o.index || 0; log.calls.push("cuePlaylist:" + o.list + ":" + this.idx); this._set(5); };
  Player.prototype.loadVideoById = function (o) { log.calls.push("loadVideo:" + o.videoId); if (!blocked(this)) this._set(1); };
  Player.prototype.cueVideoById = function (o) { log.calls.push("cueVideo:" + o.videoId); this._set(5); };
  Player.prototype.destroy = function () { log.calls.push("destroy"); };
  window.YT = { Player: Player };
  setTimeout(function () { window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(); }, 0);
})();
`;

/**
 * 유튜브 스크립트 요청을 대역으로 바꾸고, 유튜브 쪽으로 간 요청을 모아요 · failFirst = 처음 몇 번은 스크립트를 막아요(다시 해 보기 시험)
 * · safari = 아이폰 · 아이패드 사파리처럼 "누르는 그 순간(손가락을 뗄 때 · 클릭 · 키)"에 부른 재생만 돼요
 */
export async function stubYouTube(page: Page, opts: { failFirst?: number; stall?: number; safari?: boolean } = {}): Promise<string[]> {
  let fails = opts.failFirst ?? 0;
  if (opts.safari)
    await page.addInitScript(() => {
      const w = window as unknown as { __ytBlockAuto: boolean; __ytTap: boolean };
      w.__ytBlockAuto = true;
      // 화면 쪽 듣기보다 먼저(페이지 글보다 먼저 붙어요) 켜고, 그 누름이 다 지나가면 꺼요
      for (const k of ["touchend", "click", "keydown"]) {
        window.addEventListener(k, () => (w.__ytTap = true), { capture: true });
        window.addEventListener(k, () => setTimeout(() => (w.__ytTap = false), 0));
      }
    });
  if (opts.stall) await page.addInitScript((n) => ((window as unknown as { __ytStall: number }).__ytStall = n), opts.stall);
  const seen: string[] = [];
  page.on("request", (r: Request) => {
    if (/youtube|ytimg/.test(r.url())) seen.push(r.url());
  });
  await page.route("https://www.youtube.com/iframe_api", (route) => {
    if (fails > 0) {
      fails -= 1;
      return route.abort();
    }
    return route.fulfill({ contentType: "text/javascript", body: STUB });
  });
  // 곡 미리보기 사진(i.ytimg.com) — 바깥에 닿지 않게 1px 그림으로(F18 ① 브금 위젯)
  await page.route(/^https:\/\/i\.ytimg\.com\//, (route) =>
    route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }),
  );
  return seen;
}

export type YtLog = { created: number; calls: string[]; made?: { videoId: string | null; list: string | null }[] };
export const ytLog = (page: Page) => page.evaluate(() => (window as unknown as { __yt?: YtLog }).__yt ?? { created: 0, calls: [] });
