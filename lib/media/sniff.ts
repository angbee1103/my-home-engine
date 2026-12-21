/**
 * 파일의 진짜 내용 보기 — 이름표(파일 이름 · 브라우저가 붙인 종류)가 아니라 앞부분의 바이트로 형식을 봐요(D8 3-2 3번 · D5 9장 9번).
 * 가로 · 세로도 같이 읽어요(브라우저 없이 돌아서 시험에서도 써요). 백엔드도 같은 생각으로 검사해요.
 * 받는 형식은 IMG_TYPES(jpeg · png · gif · webp)뿐 — SVG는 그림처럼 보여도 코드를 담을 수 있어 받지 않아요.
 */

import { IMG_TYPES } from "@/lib/config/limits";

export type ImageType = (typeof IMG_TYPES)[number];
export type ImageInfo = { type: ImageType; width: number; height: number };

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

function png(b: Uint8Array): ImageInfo | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || !sig.every((x, i) => b[i] === x) || ascii(b, 12, 4) !== "IHDR") return null;
  return { type: "image/png", width: u32be(b, 16), height: u32be(b, 20) };
}

function gif(b: Uint8Array): ImageInfo | null {
  if (b.length < 10) return null;
  const head = ascii(b, 0, 6);
  if (head !== "GIF87a" && head !== "GIF89a") return null;
  return { type: "image/gif", width: u16le(b, 6), height: u16le(b, 8) };
}

function jpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = u16be(b, i + 2);
    // 크기가 적힌 칸(SOF0 ~ SOF15 · DHT C4 · JPG C8 · DAC CC 빼고)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { type: "image/jpeg", width: u16be(b, i + 7), height: u16be(b, i + 5) };
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

function webp(b: Uint8Array): ImageInfo | null {
  if (b.length < 30 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8 ") {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { type: "image/webp", width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (b[20] !== 0x2f) return null;
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return { type: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") return { type: "image/webp", width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  return null;
}

/** 앞부분 바이트로 형식 · 크기를 읽어요. 받는 형식이 아니거나 깨졌으면 null */
export function imageInfo(bytes: Uint8Array): ImageInfo | null {
  const info = png(bytes) ?? gif(bytes) ?? jpeg(bytes) ?? webp(bytes);
  if (!info || info.width <= 0 || info.height <= 0) return null;
  return (IMG_TYPES as readonly string[]).includes(info.type) ? info : null;
}

/** 브라우저가 붙인 이름표가 받는 형식인가(올리기 전에 알려 주려고 — 진짜 검사는 imageInfo) */
export function acceptableType(type: string): type is ImageType {
  return (IMG_TYPES as readonly string[]).includes(type);
}

/* ── 글꼴 파일(페어 글꼴 창 · F11) ───────────────────────── */

/** 받는 글꼴 파일의 이름표(FONT_TYPES = .woff2 · .ttf) */
export const FONT_MIME = { ".woff2": "font/woff2", ".ttf": "font/ttf" } as const;
export type FontMime = (typeof FONT_MIME)[keyof typeof FONT_MIME];

/** 파일 이름의 확장자로 글꼴 이름표를 정해요(브라우저가 붙인 이름표는 기기마다 달라서) — 받는 확장자가 아니면 null */
export function fontMimeOf(fileName: string): FontMime | null {
  const m = fileName.toLowerCase().match(/\.(woff2|ttf)$/);
  return m ? FONT_MIME[`.${m[1]}` as keyof typeof FONT_MIME] : null;
}

/** 앞부분 바이트로 글꼴 형식을 봐요(woff2 = "wOF2" · ttf = 0x00010000 또는 "true") — 아니면 null */
export function fontInfo(b: Uint8Array): FontMime | null {
  if (b.length < 12) return null;
  const tag = ascii(b, 0, 4);
  if (tag === "wOF2") return "font/woff2";
  if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || tag === "true") return "font/ttf";
  return null;
}

/* ── 영상 파일(메신저 사진 · 동영상 칸 · 확정 2026-12-03 — UPLOAD_MAX.videoBytes · videoSec) ── */

/** 받는 영상 이름표 — mp4 · webm(브라우저가 바로 틀 수 있는 것만) */
export const VIDEO_MIMES = ["video/mp4", "video/webm"] as const;
export type VideoMime = (typeof VIDEO_MIMES)[number];

/** 브라우저가 붙인 이름표 또는 확장자로 영상 이름표를 정해요 — 받는 형식이 아니면 null */
export function videoMimeOf(type: string, fileName: string): VideoMime | null {
  if ((VIDEO_MIMES as readonly string[]).includes(type)) return type as VideoMime;
  const m = fileName.toLowerCase().match(/\.(mp4|m4v|webm)$/);
  return m ? (m[1] === "webm" ? "video/webm" : "video/mp4") : null;
}

/** 앞부분 바이트로 영상 형식을 봐요(mp4 = 4번째 바이트부터 "ftyp" · webm = EBML 머리 1A 45 DF A3) — 아니면 null */
export function videoInfo(b: Uint8Array): VideoMime | null {
  if (b.length < 12) return null;
  if (ascii(b, 4, 4) === "ftyp") return "video/mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}

/* ── 소리 파일(내 음원 — 클릭 효과음 · SFX_FILE · F20) ── */

/** 받는 소리 이름표 — mp3 · ogg(SFX_FILE.types) */
export const SFX_MIMES = ["audio/mpeg", "audio/ogg"] as const;
export type SfxMime = (typeof SFX_MIMES)[number];

/** 브라우저가 붙인 이름표 또는 확장자로 소리 이름표를 정해요(기기마다 audio/mp3 · audio/x-mpeg처럼 달라서) — 받는 형식이 아니면 null */
export function sfxMimeOf(type: string, fileName: string): SfxMime | null {
  if ((SFX_MIMES as readonly string[]).includes(type)) return type as SfxMime;
  const m = fileName.toLowerCase().match(/\.(mp3|ogg|oga)$/);
  return m ? (m[1] === "mp3" ? "audio/mpeg" : "audio/ogg") : null;
}

/**
 * 앞부분 바이트로 소리 형식을 봐요 — mp3 = "ID3" 머리 또는 프레임 시작(FF Ex/Fx) · ogg = "OggS". 아니면 null.
 * (진짜 서버는 길이도 다시 봐요 — 지금 길이는 브라우저가 소리를 풀어 보고 먼저 막아요)
 */
export function sfxInfo(b: Uint8Array): SfxMime | null {
  if (b.length < 4) return null;
  if (ascii(b, 0, 3) === "ID3") return "audio/mpeg";
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) return "audio/mpeg";
  if (ascii(b, 0, 4) === "OggS") return "audio/ogg";
  return null;
}
