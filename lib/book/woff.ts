/**
 * WOFF(1) 글꼴 파일 → 보통 글꼴 파일(sfnt · ttf / otf)로 풀기(F15).
 * PDF에는 woff를 그대로 넣을 수 없어서 표마다 압축(zlib)을 풀어 다시 묶어요. 압축 풀기는 브라우저에 있는 DecompressionStream.
 * (woff2는 푸는 방법이 훨씬 복잡해서 쓰지 않아요 — 같은 글꼴의 woff 파일을 받아요.)
 */

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function woffToSfnt(buf: Uint8Array): Promise<Uint8Array> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength < 44 || dv.getUint32(0) !== 0x774f4646) throw new Error("not woff");
  const flavor = dv.getUint32(4);
  const num = dv.getUint16(12);
  if (num === 0 || num > 200 || 44 + num * 20 > buf.byteLength) throw new Error("bad woff");
  const tables: { tag: number; off: number; comp: number; orig: number; sum: number }[] = [];
  for (let i = 0; i < num; i++) {
    const o = 44 + i * 20;
    const t = { tag: dv.getUint32(o), off: dv.getUint32(o + 4), comp: dv.getUint32(o + 8), orig: dv.getUint32(o + 12), sum: dv.getUint32(o + 16) };
    if (t.off + t.comp > buf.byteLength || t.orig > 64 * 1024 * 1024) throw new Error("bad woff");
    tables.push(t);
  }
  const datas: Uint8Array[] = [];
  for (const t of tables) {
    const raw = buf.subarray(t.off, t.off + t.comp);
    datas.push(t.comp < t.orig ? await inflate(raw) : raw);
  }
  let es = 1;
  let sel = 0;
  while (es * 2 <= num) {
    es *= 2;
    sel++;
  }
  let size = 12 + 16 * num;
  const offs = datas.map((d) => {
    const o = size;
    size += (d.length + 3) & ~3;
    return o;
  });
  const out = new Uint8Array(size);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, flavor);
  ov.setUint16(4, num);
  ov.setUint16(6, es * 16);
  ov.setUint16(8, sel);
  ov.setUint16(10, num * 16 - es * 16);
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    ov.setUint32(o, t.tag);
    ov.setUint32(o + 4, t.sum);
    ov.setUint32(o + 8, offs[i]!);
    ov.setUint32(o + 12, datas[i]!.length);
    out.set(datas[i]!, offs[i]!);
  });
  return out;
}
