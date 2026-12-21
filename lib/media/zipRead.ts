/**
 * zip 읽기(테마 팩 가져오기 — F20 ② · D5 9장 2 ~ 4번 · 15장 G).
 *
 * 받은 파일은 믿지 않아요. 풀기 전에 끝을 봐요:
 * - 파일 크기(`maxBytes`) · 항목 수(`maxEntries`) · 푼 크기 합(`maxTotal`) · 한 항목의 압축 비율(`maxRatio`) — 부풀린 묶음(zip 폭탄) 막기
 * - 항목 이름은 허용 목록(`allow`)과 정확히 맞는 것만 읽어요 — 폴더 밖을 가리키는 이름(`..` · `/`로 시작 · `\`)은 늘 건너뛰어요
 * - 압축 방식은 "저장(0)" · "deflate(8)"만 · 암호 걸린 항목 · 이어진 묶음(zip64)은 안 받아요
 * - 풀고 나서 CRC32가 맞아야 해요
 * 진짜 서버에서도 같은 차례로 봐요(백엔드 — 지금은 이 함수가 가짜 문 앞에서 같은 일을 해요).
 */

import { crc32 } from "./zip";

export type ZipLimits = { maxBytes: number; maxEntries: number; maxTotal: number; maxRatio: number; allow: (name: string) => boolean };
export type ZipRead = { ok: true; files: Map<string, Uint8Array>; skipped: string[] } | { ok: false; why: "size" | "format" | "entries" | "bomb" | "crc" };

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

/** 위험한 이름(폴더 밖 · 절대 경로 · 역슬래시 · 조종 글자) */
export function badZipName(name: string): boolean {
  return !name || name.startsWith("/") || name.includes("\\") || name.split("/").some((p) => p === ".." || p === ".") || /[\u0000-\u001f\u007f]/.test(name);
}

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  void writer.write(data as BufferSource).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const reader = ds.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      total += r.value.length;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return null; // 적힌 크기보다 부풀면 멈춰요
      }
      parts.push(r.value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function readZip(buf: Uint8Array, lim: ZipLimits): Promise<ZipRead> {
  if (buf.length > lim.maxBytes) return { ok: false, why: "size" };
  // 끝 표시(EOCD) — 맨 끝 22바이트 + 주석(최대 65535)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (u32(buf, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, why: "format" };
  const count = u16(buf, eocd + 10);
  const cdSize = u32(buf, eocd + 12);
  const cdOff = u32(buf, eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff) return { ok: false, why: "format" }; // zip64는 안 받아요
  if (count > lim.maxEntries) return { ok: false, why: "entries" };
  if (cdOff + cdSize > eocd) return { ok: false, why: "format" };
  const dec = new TextDecoder("utf-8", { fatal: false });
  const files = new Map<string, Uint8Array>();
  const skipped: string[] = [];
  let total = 0;
  let p = cdOff;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || u32(buf, p) !== 0x02014b50) return { ok: false, why: "format" };
    const flags = u16(buf, p + 8);
    const method = u16(buf, p + 10);
    const crc = u32(buf, p + 16);
    const csize = u32(buf, p + 20);
    const usize = u32(buf, p + 24);
    const nlen = u16(buf, p + 28);
    const elen = u16(buf, p + 30);
    const clen = u16(buf, p + 32);
    const lho = u32(buf, p + 42);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (name.endsWith("/")) continue; // 폴더 줄
    if (badZipName(name) || !lim.allow(name) || files.has(name)) {
      skipped.push(name);
      continue;
    }
    if (flags & 1 || (method !== 0 && method !== 8)) return { ok: false, why: "format" };
    total += usize;
    if (total > lim.maxTotal) return { ok: false, why: "bomb" };
    if (method === 8 && csize > 0 && usize / csize > lim.maxRatio) return { ok: false, why: "bomb" };
    if (lho + 30 > buf.length || u32(buf, lho) !== 0x04034b50) return { ok: false, why: "format" };
    const start = lho + 30 + u16(buf, lho + 26) + u16(buf, lho + 28);
    if (start + csize > buf.length) return { ok: false, why: "format" };
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? (csize === usize ? raw.slice() : null) : await inflate(raw, usize);
    if (!data || data.length !== usize) return { ok: false, why: "format" };
    if (crc32(data) !== crc) return { ok: false, why: "crc" };
    files.set(name, data);
  }
  return { ok: true, files, skipped };
}
