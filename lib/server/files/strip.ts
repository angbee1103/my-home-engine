import "server-only";

/**
 * 원본에서 위치 정보 · 사진 정보 칸을 떼어 내요 — **화질 그대로**(그림을 다시 만들지 않고 정보 칸만 빼요 · D8 3-2 4번 · X1-75).
 *
 * - JPEG: Exif · XMP(APP1) · Photoshop · IPTC(APP13) · 주석 · 그 밖의 APPn을 빼고, 색 정보(ICC · APP2)와 JFIF · Adobe(APP14)만 남겨요.
 *   JFIF 칸에 든 작은 미리보기 그림(자르기 전 모습이 남을 수 있어요)은 떼고 머리 14바이트만 남겨요. JFXX(미리보기 전용 칸) · 그 밖의 APP0은 빼요
 *   (SEC1 · 2026-12-15 · 27 문서 8장 ⑤).
 *   그림이 끝난 뒤에 붙은 것(휴대폰의 다른 그림 · 깊이 그림 — 그 안에 위치 정보가 또 있을 수 있어요)도 잘라요.
 *   돌림 방향(Orientation)만은 남겨야 사진이 눕지 않아서, 그 칸 하나만 든 작은 Exif를 새로 만들어 넣어요.
 * - PNG: 글 칸(tEXt · zTXt · iTXt — XMP가 여기 들어요) · eXIf · tIME과 모르는 칸을 빼요. 그림 · 투명 · 색 · 움직임(APNG) 칸만 남겨요.
 * - WebP: EXIF · XMP 칸과 모르는 칸을 빼고 머리의 표시 · 크기를 고쳐요.
 * - GIF: 주석 · 글 · 앱 칸을 빼요(되풀이 표시 NETSCAPE2.0 · ANIMEXTS1.0만 남김).
 * - MP4 · MOV: 위치 · 정보 상자(udta · meta · uuid)를 "빈 상자(free)"로 바꾸고 안을 0으로 채워요 — 상자 크기 · 자리가 안 바뀌어서
 *   영상은 그대로 틀어져요. WebM은 찍은 곳 정보를 거의 안 담아서 그대로 둬요(D8 8장 · 실험 V2-13).
 *
 * 모양이 깨진 파일은 null(올리기 거절 — 확인하지 못한 파일은 제자리로 못 가요 · D8 3-2).
 * 브라우저 없이 도는 순수한 계산이라 단위 시험이 바이트로 봐요(tests/unit/server-strip.test.ts).
 */

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
const u32le = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)) + ((b[i + 3]! << 24) >>> 0);
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/* ── 돌림 방향 ─────────────────────────────────────────── */

/** TIFF(Exif 안쪽)의 IFD0에서 돌림 방향(0x0112) — 없거나 1이면 1 */
export function tiffOrientation(t: Uint8Array): number {
  if (t.length < 8) return 1;
  const le = t[0] === 0x49 && t[1] === 0x49;
  const be = t[0] === 0x4d && t[1] === 0x4d;
  if (!le && !be) return 1;
  const r16 = (i: number) => (le ? u16le(t, i) : u16be(t, i));
  const r32 = (i: number) => (le ? u32le(t, i) : u32be(t, i));
  const ifd = r32(4);
  if (ifd + 2 > t.length) return 1;
  const n = r16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) return 1;
    if (r16(e) === 0x0112 && r16(e + 2) === 3) {
      const o = r16(e + 8);
      return o >= 1 && o <= 8 ? o : 1;
    }
  }
  return 1;
}

/** 돌림 방향 칸 하나만 든 TIFF(26바이트 · 작은 쪽부터) */
export function minimalTiff(orientation: number): Uint8Array {
  const t = new Uint8Array(26);
  t.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation & 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  return t;
}

/* ── JPEG ───────────────────────────────────────────────── */

const EXIF_HEAD = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const seg = new Uint8Array(4 + payload.length);
  seg[0] = 0xff;
  seg[1] = marker;
  seg[2] = ((payload.length + 2) >> 8) & 0xff;
  seg[3] = (payload.length + 2) & 0xff;
  seg.set(payload, 4);
  return seg;
}

/** JFIF 머리: "JFIF\0"(5) + 판(2) + 단위(1) + 가로 · 세로 밀도(4) + 미리보기 가로 · 세로(2) — 그 뒤는 미리보기 그림 */
const JFIF_HEAD = 14;

/** 미리보기 그림을 뗀 JFIF 칸(머리 14바이트 · 미리보기 크기 0 × 0) */
function jfifHead(payload: Uint8Array): Uint8Array {
  const head = payload.slice(0, JFIF_HEAD);
  head[12] = 0;
  head[13] = 0;
  return jpegSegment(0xe0, head);
}

export function stripJpeg(b: Uint8Array): { bytes: Uint8Array; orientation: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep: Uint8Array[] = [];
  let orientation = 1;
  let i = 2;
  let sawFrame = false;
  let sawScan = false;
  for (;;) {
    if (i + 2 > b.length) return null; // EOI 없이 끝남
    if (b[i] !== 0xff) return null;
    let marker = b[i + 1]!;
    while (marker === 0xff) {
      i++;
      if (i + 2 > b.length) return null;
      marker = b[i + 1]!;
    }
    if (marker === 0xd9) {
      // 그림 끝 — 뒤에 붙은 것은 잘라요
      if (!sawFrame || !sawScan) return null;
      keep.push(Uint8Array.of(0xff, 0xd9));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      keep.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) return null;
    const len = u16be(b, i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    const seg = b.subarray(i, i + 2 + len);
    const payload = b.subarray(i + 4, i + 2 + len);
    if (marker === 0xe1) {
      if (payload.length > 6 && EXIF_HEAD.every((x, k) => payload[k] === x)) orientation = tiffOrientation(payload.subarray(6));
    } else if (marker === 0xe0) {
      // JFIF 머리만(미리보기 그림은 뗌) · JFXX · 그 밖의 APP0은 뺌
      if (ascii(payload, 0, 5) === "JFIF\0") keep.push(payload.length > JFIF_HEAD ? jfifHead(payload) : seg);
    } else if (marker === 0xee) {
      keep.push(seg); // Adobe(색 변환 표시 — 빼면 색이 바뀌어요)
    } else if (marker === 0xe2) {
      if (ascii(payload, 0, 12) === "ICC_PROFILE\0") keep.push(seg); // 색 정보만
    } else if (marker >= 0xe3 && marker <= 0xef) {
      // 그 밖의 APPn(Photoshop · IPTC · 휴대폰 제조사 칸) — 뺌
    } else if (marker === 0xfe) {
      // 주석 — 뺌
    } else {
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) sawFrame = true;
      keep.push(seg);
    }
    i += 2 + len;
    if (marker === 0xda) {
      sawScan = true;
      // 그림 데이터: 다음 마커(0xFF 뒤가 0x00 · RST가 아닌 것)까지
      const start = i;
      while (i + 1 < b.length) {
        if (b[i] === 0xff) {
          const n = b[i + 1]!;
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) {
            i += 2;
            continue;
          }
          if (n === 0xff) {
            i += 1;
            continue;
          }
          break;
        }
        i++;
      }
      if (i + 1 >= b.length) return null;
      keep.push(b.subarray(start, i));
    }
  }
  const head = [Uint8Array.of(0xff, 0xd8)];
  // 돌림 방향이 1이 아니면 그 칸 하나만 든 Exif를 맨 앞(JFIF 다음)에
  if (orientation !== 1) {
    const exif = jpegSegment(0xe1, concat([Uint8Array.from(EXIF_HEAD), minimalTiff(orientation)]));
    const first = keep[0];
    if (first && first[1] === 0xe0) return { bytes: concat([...head, first, exif, ...keep.slice(1)]), orientation };
    return { bytes: concat([...head, exif, ...keep]), orientation };
  }
  return { bytes: concat([...head, ...keep]), orientation };
}

/* ── PNG ────────────────────────────────────────────────── */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 그림을 그리는 데 필요한 칸만(그 밖 · 모르는 칸은 뺌) */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "pHYs", "bKGD", "acTL", "fcTL", "fdAT", "cICP", "mDCV", "cLLI"]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let k = 0; k < 4; k++) out[4 + k] = type.charCodeAt(k);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function stripPng(b: Uint8Array): { bytes: Uint8Array; orientation: number } | null {
  if (b.length < 8 || !PNG_SIG.every((x, k) => b[k] === x)) return null;
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  let orientation = 1;
  let i = 8;
  let sawEnd = false;
  let first = true;
  let idatAt = -1;
  while (i + 12 <= b.length) {
    const len = u32be(b, i);
    const type = ascii(b, i + 4, 4);
    if (i + 12 + len > b.length) return null;
    if (first && type !== "IHDR") return null;
    first = false;
    if (type === "eXIf") orientation = tiffOrientation(b.subarray(i + 8, i + 8 + len));
    if (PNG_KEEP.has(type)) {
      if (type === "IDAT" && idatAt < 0) idatAt = keep.length;
      keep.push(b.subarray(i, i + 12 + len));
    }
    i += 12 + len;
    if (type === "IEND") {
      sawEnd = true;
      break; // 뒤에 붙은 것은 잘라요
    }
  }
  if (!sawEnd || idatAt < 0) return null;
  if (orientation !== 1) keep.splice(idatAt, 0, pngChunk("eXIf", minimalTiff(orientation)));
  return { bytes: concat(keep), orientation };
}

/* ── WebP ───────────────────────────────────────────────── */

const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

export function stripWebp(b: Uint8Array): { bytes: Uint8Array; orientation: number } | null {
  if (b.length < 20 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const end = Math.min(b.length, 8 + u32le(b, 4));
  const keep: Uint8Array[] = [];
  let i = 12;
  let image = false;
  while (i + 8 <= end) {
    const type = ascii(b, i, 4);
    const len = u32le(b, i + 4);
    const padded = len + (len & 1);
    if (i + 8 + len > end) return null;
    if (WEBP_KEEP.has(type)) {
      const chunk = b.slice(i, Math.min(end, i + 8 + padded));
      if (type === "VP8X" && chunk.length >= 9) chunk[8] = chunk[8]! & ~0x0c; // EXIF(0x08) · XMP(0x04) 표시를 끔
      if (type === "VP8 " || type === "VP8L" || type === "ANMF") image = true;
      keep.push(chunk);
    }
    i += 8 + padded;
  }
  if (!image) return null;
  const body = concat(keep);
  const head = new Uint8Array(12);
  head.set([0x52, 0x49, 0x46, 0x46]);
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  head.set([0x57, 0x45, 0x42, 0x50], 8);
  return { bytes: concat([head, body]), orientation: 1 };
}

/* ── GIF ────────────────────────────────────────────────── */

export function stripGif(b: Uint8Array): { bytes: Uint8Array; orientation: number; frames: number } | null {
  if (b.length < 13) return null;
  const sig = ascii(b, 0, 6);
  if (sig !== "GIF87a" && sig !== "GIF89a") return null;
  const flags = b[10]!;
  let i = 13 + (flags & 0x80 ? 3 * (1 << ((flags & 0x07) + 1)) : 0);
  if (i > b.length) return null;
  const keep: Uint8Array[] = [b.subarray(0, i)];
  let frames = 0;
  const skipBlocks = (at: number): number => {
    let j = at;
    while (j < b.length) {
      const n = b[j]!;
      j += 1 + n;
      if (n === 0) return j;
    }
    return -1;
  };
  while (i < b.length) {
    const kind = b[i]!;
    if (kind === 0x3b) {
      keep.push(Uint8Array.of(0x3b));
      return { bytes: concat(keep), orientation: 1, frames };
    }
    if (kind === 0x21) {
      const label = b[i + 1];
      const end = skipBlocks(i + 2);
      if (end < 0) return null;
      if (label === 0xf9) keep.push(b.subarray(i, end)); // 그림 조절(지연 · 투명)
      else if (label === 0xff) {
        const id = ascii(b, i + 3, 11);
        if (b[i + 2] === 11 && (id === "NETSCAPE2.0" || id === "ANIMEXTS1.0")) keep.push(b.subarray(i, end)); // 되풀이만
      }
      // 주석(0xFE) · 글(0x01) · 그 밖의 앱 칸(XMP 등) — 뺌
      i = end;
      continue;
    }
    if (kind === 0x2c) {
      if (i + 10 > b.length) return null;
      const lf = b[i + 9]!;
      let j = i + 10 + (lf & 0x80 ? 3 * (1 << ((lf & 0x07) + 1)) : 0);
      j += 1; // LZW 최소 코드 크기
      const end = skipBlocks(j);
      if (end < 0) return null;
      keep.push(b.subarray(i, end));
      frames++;
      i = end;
      continue;
    }
    return null;
  }
  return null; // 끝 표시(0x3B) 없음
}

/* ── MP4 · MOV ──────────────────────────────────────────── */

/** 정보 상자 — 영상을 틀 때 필요 없고 찍은 곳 · 기기 정보가 들어 있을 수 있는 상자 */
const MP4_SCRUB = new Set(["udta", "meta", "uuid"]);
/** 안을 내려가 볼 상자 */
const MP4_DOWN = new Set(["moov", "trak", "mdia", "minf"]);

/** 정보 상자를 빈 상자로(복사본에서) · 영상 길이(초 — 모르면 null). 모양이 깨졌으면 null */
export function scrubMp4(src: Uint8Array): { bytes: Uint8Array; seconds: number | null } | null {
  const b = src.slice();
  let seconds: number | null = null;
  let sawMoov = false;
  const walk = (start: number, end: number, depth: number): boolean => {
    let i = start;
    while (i + 8 <= end) {
      let size = u32be(b, i);
      const type = ascii(b, i + 4, 4);
      let head = 8;
      if (size === 1) {
        if (i + 16 > end) return false;
        const hi = u32be(b, i + 8);
        if (hi !== 0) return false; // 4GB 넘는 상자는 받지 않아요(UPLOAD_MAX 밖)
        size = u32be(b, i + 12);
        head = 16;
      } else if (size === 0) size = end - i;
      if (size < head || i + size > end) return false;
      if (type === "moov") sawMoov = true;
      if (type === "mvhd" && i + head + 20 <= end) {
        const v = b[i + head]!;
        const scale = v === 1 ? u32be(b, i + head + 20) : u32be(b, i + head + 12);
        const dur = v === 1 ? (i + head + 32 <= end ? u32be(b, i + head + 24) * 2 ** 32 + u32be(b, i + head + 28) : 0) : u32be(b, i + head + 16);
        if (scale > 0) seconds = dur / scale;
      }
      if (MP4_SCRUB.has(type)) {
        b.set([0x66, 0x72, 0x65, 0x65], i + 4); // "free"
        b.fill(0, i + head, i + size);
      } else if (MP4_DOWN.has(type) && depth < 6) {
        if (!walk(i + head, i + size, depth + 1)) return false;
      }
      i += size;
    }
    return true;
  };
  if (!walk(0, b.length, 0) || !sawMoov) return null;
  return { bytes: b, seconds };
}

/* ── WebM(길이만) ───────────────────────────────────────── */

function ebmlVint(b: Uint8Array, i: number, keepMarker: boolean): { value: number; len: number } | null {
  const first = b[i];
  if (first === undefined || first === 0) return null;
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8 || i + len > b.length) return null;
  let value = keepMarker ? first : first & (0xff >> len);
  for (let k = 1; k < len; k++) value = value * 256 + b[i + k]!;
  return { value, len };
}

/** WebM의 길이(초) — 적혀 있지 않으면 null(브라우저가 녹화한 파일은 대개 길이가 없어요) */
export function webmSeconds(b: Uint8Array): number | null {
  let scale = 1_000_000;
  let duration: number | null = null;
  const scan = (start: number, end: number, depth: number) => {
    let i = start;
    while (i < end && depth < 4) {
      const id = ebmlVint(b, i, true);
      if (!id) return;
      const size = ebmlVint(b, i + id.len, false);
      if (!size) return;
      const dataAt = i + id.len + size.len;
      const allOnes = size.value === 2 ** (7 * size.len) - 1;
      const dataEnd = allOnes ? end : Math.min(end, dataAt + size.value);
      if (id.value === 0x18538067 || id.value === 0x1549a966) {
        scan(dataAt, dataEnd, depth + 1); // Segment · Info 안으로
        if (id.value === 0x1549a966) return;
      } else if (id.value === 0x2ad7b1) {
        let v = 0;
        for (let k = dataAt; k < dataEnd; k++) v = v * 256 + b[k]!;
        if (v > 0) scale = v;
      } else if (id.value === 0x4489) {
        const dv = new DataView(b.buffer, b.byteOffset + dataAt, dataEnd - dataAt);
        duration = dataEnd - dataAt === 8 ? dv.getFloat64(0) : dataEnd - dataAt === 4 ? dv.getFloat32(0) : null;
      }
      if (allOnes && id.value !== 0x18538067) return;
      i = allOnes ? end : dataEnd;
    }
  };
  scan(0, Math.min(b.length, 1 << 20), 0);
  if (duration === null) return null;
  const sec = (duration * scale) / 1e9;
  return Number.isFinite(sec) && sec >= 0 ? sec : null;
}

/* ── 글꼴 · 소리(모양만) ─────────────────────────────────── */

/** 글꼴 파일의 겉모양이 맞나(실험 22) — TTF: 표 목록이 파일 안에 있고 head 표가 있음 · WOFF2: 적힌 길이 = 파일 길이 */
export function fontLooksValid(b: Uint8Array, type: "font/ttf" | "font/woff2"): boolean {
  if (type === "font/woff2") {
    if (b.length < 48 || ascii(b, 0, 4) !== "wOF2") return false;
    return u32be(b, 8) === b.length && u16be(b, 12) > 0;
  }
  if (b.length < 12) return false;
  const n = u16be(b, 4);
  if (n < 1 || n > 64 || 12 + n * 16 > b.length) return false;
  let head = false;
  for (let k = 0; k < n; k++) {
    const r = 12 + k * 16;
    const tag = ascii(b, r, 4);
    const off = u32be(b, r + 8);
    const len = u32be(b, r + 12);
    if (off + len > b.length) return false;
    if (tag === "head") head = true;
  }
  return head;
}
