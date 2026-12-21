import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { IMG_VARIANT } from "@/lib/config/limits";
import { processUpload } from "@/lib/server/files/process";
import { crc32, fontLooksValid, scrubMp4, stripGif, stripJpeg, stripPng, stripWebp, webmSeconds } from "@/lib/server/files/strip";

/**
 * 위치 정보 지우기 · 사본 만들기(D8 3-2 4번 · D7 S7 · 실험 18 · 22 · X1-75).
 * 시험 그림은 시험 안에서 만들어요(실제 사진 · 실제 위치 없음). 표식 낱말(CANARY-)을 정보 칸에 심고, 지운 뒤 바이트 어디에도 없는지 봐요.
 */
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(s);
const solid = (w: number, h: number, alpha = false) => sharp({ create: { width: w, height: h, channels: alpha ? 4 : 3, background: { r: 200, g: 40, b: 10, alpha: 0.6 } } });

async function rawPixels(b: Uint8Array): Promise<Buffer> {
  return sharp(b).raw().toBuffer();
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

describe("JPEG — 화질 그대로 정보 칸만", () => {
  it("Exif(위치 · 설명) · XMP · 주석 · 끝 뒤에 붙은 것을 떼고, 돌림 방향만 남겨요 · 그림 바이트는 그대로", async () => {
    const base = await solid(40, 30)
      .jpeg({ quality: 90 })
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD0: { ImageDescription: "CANARY-GPS-DESC" }, IFD3: { GPSLatitudeRef: "N", GPSLongitudeRef: "E" } })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">CANARY-XMP</x:xmpmeta>')
      .toBuffer();
    // 주석(COM) 하나를 머리 뒤에 끼우고, 그림 끝 뒤에 다른 그림 흉내를 붙여요
    const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x0e]), Buffer.from("CANARY-COMM!")]);
    const withCom = Buffer.concat([base.subarray(0, 2), com, base.subarray(2), Buffer.from("CANARY-TAIL-after-EOI")]);
    expect(has(withCom, "CANARY-GPS-DESC") && has(withCom, "CANARY-XMP") && has(withCom, "CANARY-COMM") && has(withCom, "CANARY-TAIL")).toBe(true);

    const s = stripJpeg(withCom)!;
    expect(s).toBeTruthy();
    for (const c of ["CANARY-GPS-DESC", "CANARY-XMP", "CANARY-COMM", "CANARY-TAIL"]) expect(has(s.bytes, c), c).toBe(false);
    const m = await sharp(s.bytes).metadata();
    expect(m.orientation).toBe(6);
    expect(m.xmp).toBeUndefined();
    expect(m.exif!.length).toBeLessThan(40); // 돌림 방향 칸 하나뿐
    // 다시 그리지 않았으니 풀어 낸 그림이 똑같아요
    expect((await rawPixels(s.bytes)).equals(await rawPixels(base))).toBe(true);
  });

  it("JFIF 칸의 작은 미리보기 그림 · JFXX · 그 밖의 APP0을 떼요 · 그림은 그대로(SEC1 · 27 문서 8장 ⑤)", async () => {
    const base = await solid(40, 30).jpeg({ quality: 90 }).toBuffer();
    const seg = (marker: number, payload: Buffer) => {
      const h = Buffer.alloc(4);
      h[0] = 0xff;
      h[1] = marker;
      h.writeUInt16BE(payload.length + 2, 2);
      return Buffer.concat([h, payload]);
    };
    // 미리보기 4 × 4(48바이트)가 든 JFIF · JFXX(미리보기 전용) · 이름 모를 APP0
    const thumb = Buffer.alloc(48, 0);
    thumb.write("CANARY-JFIF-THUMB");
    const jfif = Buffer.concat([Buffer.from("JFIF\0"), Buffer.from([1, 2, 1, 0, 72, 0, 72, 4, 4]), thumb]);
    const jfxx = Buffer.concat([Buffer.from("JFXX\0"), Buffer.from([0x13, 1, 1]), Buffer.from("CANARY-JFXX-THUMB")]);
    const other = Buffer.from("AVI1\0CANARY-APP0-ETC");
    const made = Buffer.concat([base.subarray(0, 2), seg(0xe0, jfif), seg(0xe0, jfxx), seg(0xe0, other), base.subarray(2)]);
    for (const c of ["CANARY-JFIF-THUMB", "CANARY-JFXX-THUMB", "CANARY-APP0-ETC"]) expect(has(made, c), c).toBe(true);

    const s = stripJpeg(made)!;
    expect(s).toBeTruthy();
    for (const c of ["CANARY-JFIF-THUMB", "CANARY-JFXX-THUMB", "CANARY-APP0-ETC", "JFXX", "AVI1"]) expect(has(s.bytes, c), c).toBe(false);
    // JFIF 머리는 남아요: 길이 16(= 2 + 14) · 밀도 그대로 · 미리보기 0 × 0
    expect([...s.bytes.subarray(2, 6)]).toEqual([0xff, 0xe0, 0x00, 0x10]);
    expect(Buffer.from(s.bytes.subarray(6, 11)).toString("latin1")).toBe("JFIF\0");
    expect([...s.bytes.subarray(13, 20)]).toEqual([1, 0, 72, 0, 72, 0, 0]);
    expect((await sharp(s.bytes).metadata()).density).toBe(72);
    expect((await rawPixels(s.bytes)).equals(await rawPixels(base))).toBe(true);
    // 미리보기가 없는 보통 JFIF는 바이트 그대로
    const plain = Buffer.concat([base.subarray(0, 2), seg(0xe0, jfif.subarray(0, 12)), Buffer.from([0, 0]), base.subarray(2)]);
    plain.writeUInt16BE(16, 4);
    expect(Buffer.from(stripJpeg(plain)!.bytes).equals(plain)).toBe(true);
    expect(Buffer.from(stripJpeg(base)!.bytes).equals(base)).toBe(true);
  });

  it("깨진 JPEG(끝 없음 · 머리만) = 거절", () => {
    expect(stripJpeg(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10))).toBeNull();
    expect(stripJpeg(Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBeNull();
  });
});

describe("PNG · WebP · GIF", () => {
  it("PNG: 글 칸(XMP 자리) · eXIf를 떼요 · 그림은 그대로", async () => {
    const base = await solid(30, 20, true).png().withExif({ IFD0: { ImageDescription: "CANARY-PNG-EXIF" } }).toBuffer();
    const text = pngChunk("tEXt", Buffer.from("Comment\0CANARY-PNG-TEXT"));
    const at = 8 + 25; // IHDR 다음
    const src = Buffer.concat([base.subarray(0, at), text, base.subarray(at), Buffer.from("CANARY-PNG-TAIL")]);
    const s = stripPng(src)!;
    for (const c of ["CANARY-PNG-EXIF", "CANARY-PNG-TEXT", "CANARY-PNG-TAIL"]) expect(has(s.bytes, c), c).toBe(false);
    expect((await rawPixels(s.bytes)).equals(await rawPixels(base))).toBe(true);
  });

  it("WebP: EXIF · XMP 칸을 떼고 머리 표시 · 크기를 고쳐요", async () => {
    const base = await solid(30, 20, true).webp().withExif({ IFD0: { ImageDescription: "CANARY-WEBP-EXIF" } }).withXmp("<x>CANARY-WEBP-XMP</x>").toBuffer();
    const s = stripWebp(base)!;
    expect(has(s.bytes, "CANARY-WEBP-EXIF") || has(s.bytes, "CANARY-WEBP-XMP")).toBe(false);
    expect(Buffer.from(s.bytes).readUInt32LE(4)).toBe(s.bytes.length - 8);
    const m = await sharp(s.bytes).metadata();
    expect(m.exif).toBeUndefined();
    expect((await rawPixels(s.bytes)).equals(await rawPixels(base))).toBe(true);
  });

  it("GIF: 주석 · 앱 칸을 떼고 되풀이 표시는 남겨요 · 장 수를 세요", async () => {
    const base = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#336699" } }).gif().toBuffer();
    // 머리(13 + 색표) 뒤에 주석 칸 하나 · XMP 앱 칸 하나를 끼워요
    const flags = base[10]!;
    const at = 13 + (flags & 0x80 ? 3 * (1 << ((flags & 0x07) + 1)) : 0);
    const comment = Buffer.concat([Buffer.from([0x21, 0xfe, 14]), Buffer.from("CANARY-GIF-COM"), Buffer.from([0])]);
    const xmp = Buffer.concat([Buffer.from([0x21, 0xff, 11]), Buffer.from("XMP DataXMP"), Buffer.from([12]), Buffer.from("CANARY-GIFX!"), Buffer.from([0])]);
    const src = Buffer.concat([base.subarray(0, at), comment, xmp, base.subarray(at)]);
    const s = stripGif(src)!;
    expect(s.frames).toBe(1);
    expect(has(s.bytes, "CANARY-GIF")).toBe(false);
    expect((await rawPixels(s.bytes)).equals(await rawPixels(base))).toBe(true);
  });
});

describe("MP4 · WebM · 글꼴", () => {
  const box = (type: string, body: Buffer) => {
    const h = Buffer.alloc(8);
    h.writeUInt32BE(8 + body.length, 0);
    h.write(type, 4, "latin1");
    return Buffer.concat([h, body]);
  };
  const mvhd = (scale: number, dur: number) => {
    const b = Buffer.alloc(100);
    b.writeUInt32BE(scale, 12);
    b.writeUInt32BE(dur, 16);
    return box("mvhd", b);
  };
  const mp4 = (seconds: number) =>
    Buffer.concat([
      box("ftyp", Buffer.from("isom\0\0\0\0isomiso2")),
      box("moov", Buffer.concat([mvhd(1000, seconds * 1000), box("udta", box("©xyz", Buffer.from("+37.5665+126.9780/CANARY-LOC"))), box("trak", box("meta", Buffer.from("\0\0\0\0CANARY-TRAK")))])),
      box("mdat", Buffer.from("frames")),
    ]);

  it("MP4: 정보 상자(udta · meta)를 빈 상자로 · 크기 그대로 · 길이를 읽어요", () => {
    const src = mp4(12);
    const s = scrubMp4(src)!;
    expect(s.bytes.length).toBe(src.length);
    expect(has(s.bytes, "CANARY-LOC") || has(s.bytes, "CANARY-TRAK")).toBe(false);
    expect(has(s.bytes, "frames")).toBe(true);
    expect(s.seconds).toBe(12);
    expect(scrubMp4(Buffer.from("not an mp4 file at all"))).toBeNull();
  });

  it("WebM: 적힌 길이를 읽어요(없으면 모름)", () => {
    // EBML 머리 + Segment(크기 모름) > Info > TimecodeScale(1ms) + Duration(float64 · 90000ms)
    const dur = Buffer.alloc(8);
    dur.writeDoubleBE(90000, 0);
    const info = Buffer.concat([Buffer.from([0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]), Buffer.from([0x44, 0x89, 0x88]), dur]);
    const seg = Buffer.concat([Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x80 | info.length]), info]);
    const file = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80]), Buffer.from([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), seg]);
    expect(webmSeconds(file)).toBe(90);
    expect(webmSeconds(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80]))).toBeNull();
  });

  it("글꼴: 겉모양(표 목록 · 적힌 길이)이 맞아야 해요", () => {
    const ttf = Buffer.alloc(12 + 16 + 4);
    ttf.writeUInt32BE(0x00010000, 0);
    ttf.writeUInt16BE(1, 4);
    ttf.write("head", 12, "latin1");
    ttf.writeUInt32BE(28, 20);
    ttf.writeUInt32BE(4, 24);
    expect(fontLooksValid(ttf, "font/ttf")).toBe(true);
    const bad = Buffer.from(ttf);
    bad.writeUInt32BE(9999, 20);
    expect(fontLooksValid(bad, "font/ttf")).toBe(false);
    const w2 = Buffer.alloc(48);
    w2.write("wOF2", 0, "latin1");
    w2.writeUInt32BE(48, 8);
    w2.writeUInt16BE(3, 12);
    expect(fontLooksValid(w2, "font/woff2")).toBe(true);
    w2.writeUInt32BE(49, 8);
    expect(fontLooksValid(w2, "font/woff2")).toBe(false);
  });
});

describe("processUpload — 서버가 받은 파일을 확인 · 사본 만들기", () => {
  it("아주 긴 그림(웹툰): 사본은 긴 변이 아니라 가로를 맞춰요 — 폭을 채워도 안 흐리게 · WebP의 세로 끝은 안 넘음", async () => {
    const make = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#4477aa" } }).png().toBuffer();
    const size = async (w: number, h: number) => {
      const r = await processUpload(await make(w, h), "image/png");
      if (!r.ok || r.value.kind !== "image") throw new Error("그림이어야 해요");
      expect([r.value.w, r.value.h]).toEqual([w, h]);
      const m = await sharp(r.value.view!).metadata();
      return [m.width, m.height];
    };
    expect(await size(800, 10_000)).toEqual([800, 10_000]);
    expect(await size(1600, 8000)).toEqual([IMG_VARIANT.tall.wide, 6400]);
    expect((await size(1000, 16_384))[1]).toBeLessThanOrEqual(IMG_VARIANT.tall.high);
    // 두 배까지는 전처럼 긴 변
    expect(Math.max(...((await size(1500, 3000)) as number[]))).toBe(IMG_VARIANT.viewLong);
  });
  it("큰 JPEG: 원본(정보만 뗌) + 보기용(긴 변 viewLong · WebP) + 작은 그림 · 사본에도 정보 0 · 돌림 방향 반영한 가로세로", async () => {
    const big = await solid(3000, 2000)
      .jpeg({ quality: 92 })
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD0: { ImageDescription: "CANARY-BIG" }, IFD3: { GPSLatitudeRef: "S" } })
      .toBuffer();
    const r = await processUpload(big, "image/jpeg");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.value;
    expect([p.w, p.h]).toEqual([2000, 3000]); // 돌려서 세로 사진
    for (const b of [p.orig, p.view!, p.thumb!]) expect(has(b, "CANARY-BIG")).toBe(false);
    const vm = await sharp(p.view!).metadata();
    expect(vm.format).toBe("webp");
    expect(Math.max(vm.width!, vm.height!)).toBe(IMG_VARIANT.viewLong);
    expect(vm.height! > vm.width!).toBe(true); // 사본은 돌린 모습 그대로
    expect(vm.exif).toBeUndefined();
    const tm = await sharp(p.thumb!).metadata();
    expect(Math.max(tm.width!, tm.height!)).toBe(IMG_VARIANT.thumbLong);
  });

  it("작고 가벼운 PNG는 보기용 사본 없이 원본 · 작은 그림은 늘", async () => {
    const small = await solid(300, 200, true).png().toBuffer();
    const r = await processUpload(small, "image/png");
    expect(r.ok && r.value.view === null && r.value.thumb !== null).toBe(true);
  });

  it("거절: 이름표만 그림 · 이름표와 다른 내용 · 가로세로가 너무 큼 · 빈 파일 · 이름표만 글꼴 · 소리 · 영상(D7 S7 · S24)", async () => {
    const png = await solid(10, 10).png().toBuffer();
    expect(await processUpload(Buffer.from("<html>hello</html>"), "image/png")).toEqual({ ok: false, fail: { field: "type" } });
    expect(await processUpload(png, "image/jpeg")).toEqual({ ok: false, fail: { field: "type" } });
    // 머리에 아주 큰 가로세로를 적은 PNG(풀면 커지는 그림 흉내)
    const huge = Buffer.from(png);
    huge.writeUInt32BE(20000, 16);
    huge.writeUInt32BE(20000, 20);
    expect(await processUpload(huge, "image/png")).toEqual({ ok: false, fail: { field: "pixels" } });
    expect(await processUpload(new Uint8Array(0), "image/png")).toEqual({ ok: false, fail: { field: "bytes" } });
    expect(await processUpload(png, "font/woff2")).toEqual({ ok: false, fail: { field: "type" } });
    expect(await processUpload(png, "audio/mpeg")).toEqual({ ok: false, fail: { field: "type" } });
    expect(await processUpload(png, "video/mp4")).toEqual({ ok: false, fail: { field: "type" } });
    expect(await processUpload(png, "image/svg+xml")).toEqual({ ok: false, fail: { field: "type" } });
  });

  it("영상: 너무 긴 MP4는 거절 · 맞으면 정보 상자를 비운 원본", async () => {
    const box = (type: string, body: Buffer) => {
      const h = Buffer.alloc(8);
      h.writeUInt32BE(8 + body.length, 0);
      h.write(type, 4, "latin1");
      return Buffer.concat([h, body]);
    };
    const mv = (sec: number) => {
      const b = Buffer.alloc(100);
      b.writeUInt32BE(1000, 12);
      b.writeUInt32BE(sec * 1000, 16);
      return box("mvhd", b);
    };
    const make = (sec: number) => Buffer.concat([box("ftyp", Buffer.from("isom\0\0\0\0")), box("moov", Buffer.concat([mv(sec), box("udta", Buffer.from("CANARY-V"))])), box("mdat", Buffer.from("x"))]);
    expect(await processUpload(make(120), "video/mp4")).toEqual({ ok: false, fail: { field: "length" } });
    const ok = await processUpload(make(30), "video/mp4");
    expect(ok.ok && !has(ok.value.orig, "CANARY-V")).toBe(true);
  });
});
