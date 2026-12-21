import { inflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CURSOR_FILE } from "@/lib/config/limits";
import { cursorToPng, looksLikeCursor } from "@/lib/media/cursorFile";
import { imageInfo } from "@/lib/media/sniff";
import { processUpload } from "@/lib/server/files/process";
import { stripPng } from "@/lib/server/files/strip";
import { aniFile, curFile, dib1, dib32, le16, le32, type Px } from "../fixtures/cursorBytes";

/**
 * 윈도우 커서 파일(.cur · .ani) → PNG(APNG) 바꾸기(B10 뒤 커서 고침 · 25-B10 기록 9장).
 * 시험용 커서 파일은 여기서 바이트로 만들어요(진짜 파일을 저장소에 넣지 않아요).
 */

/** PNG 칸 목록 */
function chunks(b: Uint8Array): { type: string; body: Uint8Array }[] {
  const out: { type: string; body: Uint8Array }[] = [];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = new DataView(b.buffer, b.byteOffset).getUint32(i);
    out.push({ type: String.fromCharCode(...b.subarray(i + 4, i + 8)), body: b.subarray(i + 8, i + 8 + len) });
    i += 12 + len;
  }
  return out;
}

const red: Px = [220, 40, 30, 255];
const blue: Px = [20, 60, 230, 255];

describe("커서 파일인가", () => {
  it("이름 끝 .cur · .ani 또는 앞 바이트로 알아봐요", () => {
    expect(looksLikeCursor("arrow.CUR", new Uint8Array(0))).toBe(true);
    expect(looksLikeCursor("busy.ani", new Uint8Array(0))).toBe(true);
    expect(looksLikeCursor("x.bin", Uint8Array.from([0, 0, 2, 0, 1, 0]))).toBe(true);
    expect(looksLikeCursor("x.bin", Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."ACON"].map((c) => c.charCodeAt(0)))))).toBe(true);
    expect(looksLikeCursor("cat.png", Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });
});

describe(".cur → PNG", () => {
  it("32비트 그림: 색 · 투명이 그대로이고 누르는 점을 비율로 돌려줘요", async () => {
    const data = dib32(8, 4, (x, y) => (x < 4 ? red : y === 0 ? blue : [0, 0, 0, 0]));
    const r = await cursorToPng(curFile([{ w: 8, h: 4, hot: [2, 1], data }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ w: 8, h: 4, hot: [0.25, 0.25], steps: 1 });
    expect(imageInfo(r.value.png)).toEqual({ type: "image/png", width: 8, height: 4 });
    const raw = await sharp(r.value.png).ensureAlpha().raw().toBuffer();
    const at = (x: number, y: number) => Array.from(raw.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
    expect(at(0, 3)).toEqual(red);
    expect(at(6, 0)).toEqual(blue);
    expect(at(6, 2)[3]).toBe(0);
  });

  it("크기가 여럿이면 가장 큰 그림 · 그 그림의 누르는 점", async () => {
    const small = dib32(4, 4, () => blue);
    const big = dib32(16, 16, () => red);
    const r = await cursorToPng(curFile([{ w: 4, h: 4, hot: [0, 0], data: small }, { w: 16, h: 16, hot: [8, 4], data: big }]));
    expect(r.ok && r.value).toMatchObject({ w: 16, h: 16, hot: [0.5, 0.25] });
  });

  it("1비트 흑백 커서: 가림판으로 투명 · 바탕 뒤집기 점은 검게", async () => {
    // 왼쪽 반 = 흰 점(보임) · 오른쪽 반 = 투명 · 맨 아래 줄 오른쪽 = 뒤집기(가림판 1 + 색 1)
    const data = dib1(8, 2, (x, y) => x < 4 || y === 1, (x) => x >= 4);
    const r = await cursorToPng(curFile([{ w: 8, h: 2, hot: [0, 0], data }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const raw = await sharp(r.value.png).ensureAlpha().raw().toBuffer();
    const at = (x: number, y: number) => Array.from(raw.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
    expect(at(1, 0)).toEqual([255, 255, 255, 255]);
    expect(at(6, 0)[3]).toBe(0);
    expect(at(6, 1)).toEqual([0, 0, 0, 255]);
  });

  it("안에 PNG가 든 커서는 그 PNG를 그대로 · .ico는 누르는 점이 왼쪽 위", async () => {
    const png = new Uint8Array(await sharp({ create: { width: 12, height: 6, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer());
    const r = await cursorToPng(curFile([{ w: 12, h: 6, hot: [5, 5], data: [...png] }], 1));
    expect(r.ok && r.value).toMatchObject({ w: 12, h: 6, hot: [0, 0], steps: 1 });
    expect(r.ok && Buffer.from(r.value.png).equals(Buffer.from(png))).toBe(true);
  });

  it("거절: 커서가 아닌 것 · 너무 큰 그림 · 깨진 파일 · 압축된 BMP", async () => {
    expect(await cursorToPng(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toEqual({ ok: false, why: "not_cursor" });
    const huge = [...le32(40), ...le32(300), ...le32(600), ...le16(1), ...le16(32), ...new Array(24).fill(0)];
    expect(await cursorToPng(curFile([{ w: 0, h: 0, hot: [0, 0], data: huge }]))).toEqual({ ok: false, why: "too_big" });
    const cut = curFile([{ w: 8, h: 4, hot: [0, 0], data: dib32(8, 4, () => red) }]).slice(0, 60);
    expect(await cursorToPng(cut)).toEqual({ ok: false, why: "broken" });
    const rle = dib32(4, 4, () => red);
    rle[16] = 1;
    expect(await cursorToPng(curFile([{ w: 4, h: 4, hot: [0, 0], data: rle }]))).toEqual({ ok: false, why: "unsupported" });
    expect(await cursorToPng(new Uint8Array(CURSOR_FILE.maxBytes + 1))).toEqual({ ok: false, why: "too_big" });
  });
});

describe(".ani → 움직이는 PNG(APNG)", () => {
  const f0 = curFile([{ w: 4, h: 4, hot: [3, 0], data: dib32(4, 4, () => red) }]);
  const f1 = curFile([{ w: 4, h: 4, hot: [3, 0], data: dib32(4, 4, () => blue) }]);

  it("장 차례(seq) · 장마다 시간(rate) · 첫 장의 누르는 점", async () => {
    const r = await cursorToPng(aniFile([f0, f1], { seq: [0, 1, 0], rate: [10, 20, 0] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ w: 4, h: 4, hot: [0.75, 0], steps: 3 });
    const cs = chunks(r.value.png);
    expect(cs.map((c) => c.type)).toEqual(["IHDR", "acTL", "fcTL", "IDAT", "fcTL", "fdAT", "fcTL", "fdAT", "IEND"]);
    const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.length);
    expect(dv(cs[1]!.body).getUint32(0)).toBe(3);
    const fc = cs.filter((c) => c.type === "fcTL").map((c) => [dv(c.body).getUint32(0), dv(c.body).getUint16(20), dv(c.body).getUint16(22)]);
    expect(fc).toEqual([
      [0, 10, 60],
      [1, 20, 60],
      [3, CURSOR_FILE.jiffyMin, 60],
    ]);
    // 차례 번호는 fcTL · fdAT가 같이 씀(0 fcTL · IDAT · 1 fcTL · 2 fdAT · 3 fcTL · 4 fdAT)
    expect(cs.filter((c) => c.type === "fdAT").map((c) => dv(c.body).getUint32(0))).toEqual([2, 4]);
    // 둘째 장(fdAT)은 파란 그림 · 셋째 장은 다시 빨간 그림
    const pix = (z: Uint8Array) => Array.from(inflateSync(z).subarray(1, 5));
    expect(pix(cs[3]!.body)).toEqual(red);
    expect(pix(cs[5]!.body.subarray(4))).toEqual(blue);
    expect(pix(cs[7]!.body.subarray(4))).toEqual(red);
    // 서버의 정보 칸 떼기가 움직임 칸을 남겨요 · 그림 형식은 PNG
    const s = stripPng(r.value.png);
    expect(s && chunks(s.bytes).filter((c) => c.type === "fdAT")).toHaveLength(2);
    expect(imageInfo(r.value.png)?.type).toBe("image/png");
    expect((await sharp(r.value.png).metadata()).width).toBe(4);
    // 서버가 받는 길 그대로: 그림(PNG)으로 받고 · 원본에 움직임 칸이 남고 · 작은 그림은 첫 장
    const up = await processUpload(r.value.png, "image/png");
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(up.value).toMatchObject({ kind: "image", type: "image/png", w: 4, h: 4, view: null });
    expect(chunks(up.value.orig).filter((c) => c.type === "fdAT")).toHaveLength(2);
    expect(up.value.thumb).not.toBeNull();
  });

  it("seq가 없으면 장 차례대로 · 시간은 머리(anih)의 값", async () => {
    const r = await cursorToPng(aniFile([f0, f1], { disp: 7 }));
    expect(r.ok && r.value.steps).toBe(2);
    if (!r.ok) return;
    const fc = chunks(r.value.png).filter((c) => c.type === "fcTL");
    expect(fc.map((c) => new DataView(c.body.buffer, c.body.byteOffset).getUint16(20))).toEqual([7, 7]);
  });

  it("한 장뿐이면 멈춘 PNG", async () => {
    const r = await cursorToPng(aniFile([f0]));
    expect(r.ok && r.value.steps).toBe(1);
    expect(r.ok && chunks(r.value.png).some((c) => c.type === "acTL")).toBe(false);
  });

  it("거절: 장 크기가 다름 · 없는 장을 가리키는 차례 · 옛 방식 그림 · 장이 너무 많음", async () => {
    const big = curFile([{ w: 8, h: 8, hot: [0, 0], data: dib32(8, 8, () => red) }]);
    expect(await cursorToPng(aniFile([f0, big]))).toEqual({ ok: false, why: "unsupported" });
    expect(await cursorToPng(aniFile([f0, f1], { seq: [0, 5] }))).toEqual({ ok: false, why: "broken" });
    expect(await cursorToPng(aniFile([f0, f1], { flags: 0 }))).toEqual({ ok: false, why: "unsupported" });
    expect(await cursorToPng(aniFile([f0, f1], { seq: new Array(CURSOR_FILE.steps + 1).fill(0) }))).toEqual({ ok: false, why: "too_big" });
  });
});
