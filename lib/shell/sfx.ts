/**
 * 클릭 효과음(D4 6장 · 21 문서 · D1 4-5 SFX_BASE).
 *
 * - 기본 소리 가운데 "코드로 만든 소리" 다섯(톡 · 딸깍 · 뿅 · 퐁 · 타자)은 파일 없이 이 자리에서 만들어요(저작권 걱정 없음).
 *   [모양, 시작 높이(Hz), 끝 높이(Hz), 길이(초)] 값은 시안 12-1의 값 그대로예요.
 * - "녹음한 소리" 다섯(마우스 클릭 · 가벼운 클릭 · 조용한 클릭 · 또각 · 버블 팝)은 엔진에 든 mp3(public/sfx — F20 ·
 *   직접 픽사베이에서 받아 다듬은 소리 · 받은 곳은 CREDITS.md · 22 문서 0장 3번 "저장소에 그대로 넣는다").
 *   내 음원(custom)은 테마에 올린 소리 파일(SFX_FILE) — 주소를 받아 같은 길로 울려요.
 * - 파일 소리는 한 번 받아 풀어 둔 것을 다시 써요(같은 소리를 또 받지 않음).
 * - 브라우저는 무엇을 누르기 전에는 소리를 막아요. 그래서 소리 장치(AudioContext)는 처음 누를 때 만들어요.
 */

import type { SfxKey } from "@/lib/config/keys";

type Tone = readonly [OscillatorType, number, number, number];

export const SFX_TONES: Partial<Record<SfxKey, Tone>> = {
  tok: ["sine", 880, 620, 0.06],
  ttalkkak: ["square", 1800, 1100, 0.03],
  ppyong: ["sine", 480, 1400, 0.12],
  pong: ["triangle", 700, 330, 0.14],
  taja: ["square", 2400, 1700, 0.02],
};

/** 녹음한 기본 소리 — 엔진에 든 파일(public/sfx) */
export const SFX_RECORDED: Partial<Record<SfxKey, string>> = {
  mouse: "/sfx/mouse.mp3",
  light: "/sfx/light.mp3",
  quiet: "/sfx/quiet.mp3",
  ttogak: "/sfx/ttogak.mp3",
  bubble: "/sfx/bubble.mp3",
};

/** 지금 낼 수 있는 소리인가(내 음원은 파일 주소가 있을 때) */
export function sfxPlayable(k: SfxKey | null | undefined, customUrl?: string | null): boolean {
  if (!k) return false;
  if (k === "custom") return !!customUrl;
  return k in SFX_TONES || k in SFX_RECORDED;
}

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

/** 받아 둔 소리(주소 → 받은 바이트 · 푼 소리) */
const raw = new Map<string, Promise<ArrayBuffer | null>>();
const decoded = new Map<string, AudioBuffer>();

/** 파일 소리를 미리 받아 둬요(누르기 전에도 됨 — 소리 장치는 누를 때 만들어요) */
export function prefetchSfx(url: string | null | undefined): void {
  if (!url || raw.has(url) || typeof fetch === "undefined") return;
  raw.set(
    url,
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null),
  );
}

function playFile(a: AudioContext, url: string, volume: number): boolean {
  const go = (buf: AudioBuffer) => {
    try {
      const n = a.createBufferSource();
      const g = a.createGain();
      g.gain.value = volume;
      n.buffer = buf;
      n.connect(g);
      g.connect(a.destination);
      n.start();
    } catch {
      /* 못 울리면 조용히 */
    }
  };
  const had = decoded.get(url);
  if (had) {
    go(had);
    return true;
  }
  prefetchSfx(url);
  void raw.get(url)!.then(async (bytes) => {
    if (!bytes) return;
    try {
      const buf = await a.decodeAudioData(bytes.slice(0));
      decoded.set(url, buf);
      go(buf);
    } catch {
      /* 소리로 풀 수 없는 파일이면 조용히 */
    }
  });
  return true;
}

/** 녹음 소리 · 내 음원의 크기(코드 소리보다 파일 소리가 작게 녹음돼 있어서 — 시안 12-1 값) */
const FILE_VOLUME = 0.8;

/** 한 번 울려요. 소리를 낼 수 없는 브라우저 · 없는 소리면 false. 내 음원은 customUrl(문 file_url이 준 주소) */
export function playSfx(k: SfxKey | null | undefined, volume = 0.16, customUrl?: string | null): boolean {
  if (!k) return false;
  const fileUrl = k === "custom" ? customUrl : SFX_RECORDED[k];
  const tone = SFX_TONES[k];
  if (!tone && !fileUrl) return false;
  const a = audio();
  if (!a) return false;
  if (fileUrl) {
    if (a.state === "suspended") void a.resume();
    return playFile(a, fileUrl, FILE_VOLUME * (volume / 0.16));
  }
  if (!tone) return false;
  try {
    if (a.state === "suspended") void a.resume();
    const [type, from, to, len] = tone;
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len + 0.05);
    o.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + len + 0.06);
    return true;
  } catch {
    return false;
  }
}

/**
 * 누른 것이 효과음을 낼 자리인가 — 버튼 · 링크 · 탭 · 스위치 · 메뉴 칸만(D4 11장 12번).
 * 글을 치는 칸 · 흐린(막힌) 버튼 · 끌기 손잡이에서는 안 나요.
 */
export function isSfxTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const el = target.closest(
    'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], input[type="checkbox"], input[type="radio"], summary',
  );
  if (!el) return false;
  if (el.closest("[data-no-sfx]")) return false;
  if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true") return false;
  return true;
}
