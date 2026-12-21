/**
 * 아주 작은 zip 만들기(압축 없이 담기만 — "원본 한 번에 받기" · 시안 5-3).
 * 그림 파일은 이미 압축된 모양(PNG · JPEG · WEBP · GIF)이라 다시 누르지 않아요. 라이브러리 없이 zip 규격의 "저장(0번)" 방식만 써요.
 * 파일 이름은 UTF-8 표시(general purpose bit 11)를 켜서 한글 이름도 그대로 보여요.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 파일 이름에서 폴더 · 조종 글자 · 위험한 글자를 빼요(풀 때 다른 폴더로 나가지 않게) */
export function safeZipName(raw: string, fallback = "file"): string {
  const s = raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return s || fallback;
}

export type ZipEntry = { name: string; data: Uint8Array };

/** 같은 이름이 있으면 " (2)"를 붙여요 */
function uniqueNames(entries: ZipEntry[]): string[] {
  const seen = new Map<string, number>();
  return entries.map((e) => {
    const name = safeZipName(e.name);
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    if (n === 1) return name;
    const dot = name.lastIndexOf(".");
    return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
  });
}

/**
 * keepPaths = 이름을 그대로(폴더 "files/…" 포함) — 이름을 엔진이 정해 넣는 묶음(테마 팩 — F20 ②)만 써요.
 * 사람이 고른 파일 이름을 넣는 곳(원본 한 번에 받기)은 늘 safeZipName을 지나요.
 */
export function makeZip(entries: ZipEntry[], when: Date = new Date(), opts: { keepPaths?: boolean } = {}): Uint8Array {
  const enc = new TextEncoder();
  const names = (opts.keepPaths ? entries.map((e) => e.name) : uniqueNames(entries)).map((n) => enc.encode(n));
  const time = ((when.getHours() & 31) << 11) | ((when.getMinutes() & 63) << 5) | ((when.getSeconds() >> 1) & 31);
  const date = (((when.getFullYear() - 1980) & 127) << 9) | (((when.getMonth() + 1) & 15) << 5) | (when.getDate() & 31);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  entries.forEach((e, i) => {
    const name = names[i]!;
    const crc = crc32(e.data);
    const size = e.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    const lh = new Uint8Array(local.buffer);
    locals.push(lh, name, e.data);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, time, true);
    central.setUint16(14, date, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, size, true);
    central.setUint32(24, size, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), name);
    offset += lh.length + name.length + size;
  });
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
