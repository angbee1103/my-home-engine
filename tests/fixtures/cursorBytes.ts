/**
 * 시험용 윈도우 커서 파일(.cur · .ani)을 바이트로 만들어요 — 진짜 파일을 저장소에 넣지 않으려고(B10 뒤 커서 고침).
 * 단위 시험(tests/unit/cursor-file.test.ts)과 화면 시험(tests/screens/cursor-file.spec.ts)이 같이 써요.
 */

export type Px = [number, number, number, number];

export const le16 = (n: number) => [n & 255, (n >> 8) & 255];
export const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];

/** 32비트 BMP(DIB) — 아래 줄부터 · AND 가림판 포함 */
export function dib32(w: number, h: number, px: (x: number, y: number) => Px): number[] {
  const head = [...le32(40), ...le32(w), ...le32(h * 2), ...le16(1), ...le16(32), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(0)];
  const xor: number[] = [];
  for (let r = h - 1; r >= 0; r--) for (let x = 0; x < w; x++) {
    const [R, G, B, A] = px(x, r);
    xor.push(B, G, R, A);
  }
  const ms = ((w + 31) >> 5) * 4;
  return [...head, ...xor, ...new Array(ms * h).fill(0)];
}

/** 1비트 흑백 커서(색판 둘 · 가림판으로 투명) — mask(x,y) true = 투명 */
export function dib1(w: number, h: number, on: (x: number, y: number) => boolean, mask: (x: number, y: number) => boolean): number[] {
  const head = [...le32(40), ...le32(w), ...le32(h * 2), ...le16(1), ...le16(1), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(2), ...le32(0)];
  const pal = [0, 0, 0, 0, 255, 255, 255, 0];
  const st = ((w + 31) >> 5) * 4;
  const bits = (f: (x: number, y: number) => boolean) => {
    const out: number[] = [];
    for (let r = h - 1; r >= 0; r--) {
      const row = new Array(st).fill(0);
      for (let x = 0; x < w; x++) if (f(x, r)) row[x >> 3] |= 0x80 >> (x & 7);
      out.push(...row);
    }
    return out;
  };
  return [...head, ...pal, ...bits(on), ...bits(mask)];
}

/** .cur(종류 2) 또는 .ico(종류 1) — 그림 여럿 */
export function curFile(entries: { w: number; h: number; hot: [number, number]; data: number[] }[], type = 2): Uint8Array {
  const out: number[] = [...le16(0), ...le16(type), ...le16(entries.length)];
  let off = 6 + entries.length * 16;
  for (const e of entries) {
    out.push(e.w & 255, e.h & 255, 0, 0, ...le16(e.hot[0]), ...le16(e.hot[1]), ...le32(e.data.length), ...le32(off));
    off += e.data.length;
  }
  for (const e of entries) out.push(...e.data);
  return Uint8Array.from(out);
}

function riffChunk(id: string, body: number[]): number[] {
  const c = [...id].map((ch) => ch.charCodeAt(0));
  return [...c, ...le32(body.length), ...body, ...(body.length & 1 ? [0] : [])];
}

export function aniFile(icons: Uint8Array[], opts: { rate?: number[]; seq?: number[]; disp?: number; flags?: number } = {}): Uint8Array {
  const steps = opts.seq?.length ?? icons.length;
  const anih = [...le32(36), ...le32(icons.length), ...le32(steps), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(opts.disp ?? 6), ...le32(opts.flags ?? 3)];
  const fram = [..."fram"].map((ch) => ch.charCodeAt(0));
  for (const ic of icons) fram.push(...riffChunk("icon", [...ic]));
  const body = [..."ACON"].map((ch) => ch.charCodeAt(0));
  body.push(...riffChunk("LIST", [..."INFO"].map((c) => c.charCodeAt(0)).concat(riffChunk("INAM", [65, 0]))));
  body.push(...riffChunk("anih", anih));
  if (opts.rate) body.push(...riffChunk("rate", opts.rate.flatMap(le32)));
  if (opts.seq) body.push(...riffChunk("seq ", opts.seq.flatMap(le32)));
  body.push(...riffChunk("LIST", fram));
  return Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat(le32(body.length), body));
}

