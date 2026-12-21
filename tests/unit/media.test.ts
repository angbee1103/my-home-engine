import { describe, expect, it } from "vitest";
import { coverBox, cropBackground, dragCrop, fitRatio } from "@/lib/media/crop";
import { toCrop, toImageRef } from "@/lib/media/refs";
import { reachOf } from "@/lib/media/reach";
import { imageInfo } from "@/lib/media/sniff";
import { youtubeId } from "@/lib/media/youtube";
import { narrowerThan, uploadHeadline } from "@/lib/text/media";
import { CUSTOM_FX_0, normalizeFx } from "@/lib/fx";

describe("맞춤 셈 (그림 넣기 창 = 보이는 칸)", () => {
  it("확대 100 = 칸을 꽉 채움 · 가운데(50 / 50)", () => {
    const b = coverBox(1200, 600, 400, 300, { zoom: 100, x: 50, y: 50 });
    expect(b.height).toBe(300);
    expect(b.width).toBe(600);
    expect(b.left).toBe(-100);
    expect(b.top).toBe(0);
  });
  it("오른쪽으로 끌면 왼쪽이 보여요(좌우 값이 줄어요) · 남는 곳이 없으면 그대로", () => {
    const c = dragCrop({ zoom: 100, x: 50, y: 50 }, 100, 40, 1200, 600, 400, 300);
    expect(c.x).toBe(0);
    expect(c.y).toBe(50);
  });
  it("CSS 배경 값이 같은 자리를 가리켜요", () => {
    expect(cropBackground(1200, 600, 4 / 3, { zoom: 100, x: 30, y: 50 })).toEqual({ backgroundSize: "150% auto", backgroundPosition: "30% 50%" });
    expect(cropBackground(600, 1200, 1, { zoom: 200, x: 50, y: 10 })).toEqual({ backgroundSize: "200% auto", backgroundPosition: "50% 10%" });
  });
  it("비율을 담는 가장 큰 칸", () => {
    expect(fitRatio(16 / 9, 580, 300)).toEqual({ width: 533, height: 300 });
    expect(fitRatio(9 / 16, 580, 300)).toEqual({ width: 169, height: 300 });
  });
  it("맞춤 값은 범위 안으로 · 그림 가리키기는 칸 하나만", () => {
    expect(toCrop({ zoom: 999, x: -5, y: "a" })).toEqual({ zoom: 300, x: 0, y: 50 });
    expect(toImageRef({ file: "f-1" })).toEqual({ file: "f-1" });
    expect(toImageRef({ file: "f-1", album_post: "p" })).toBeNull();
    expect(toImageRef({ file: "../x" })).toBeNull();
  });
});

describe("파일의 진짜 내용 보기", () => {
  const bytes = (...n: number[]) => new Uint8Array(n);
  it("PNG · GIF · JPEG · WEBP의 크기를 읽어요", () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0, 0, 0, 1, 0]);
    expect(imageInfo(png)).toEqual({ type: "image/png", width: 512, height: 256 });
    const gif = new Uint8Array([..."GIF89a"].map((c) => c.charCodeAt(0)).concat([0x10, 0x00, 0x20, 0x00]));
    expect(imageInfo(gif)).toEqual({ type: "image/gif", width: 16, height: 32 });
    // FFD8 · APP0(길이 16) · SOF0(높이 0x0100 · 너비 0x0200)
    const app0 = [0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0)];
    const jpg = bytes(0xff, 0xd8, ...app0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, 0x02, 0x00, 0x03, 0, 0, 0, 0);
    expect(imageInfo(jpg)).toEqual({ type: "image/jpeg", width: 512, height: 256 });
    const webp = new Uint8Array(40);
    webp.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
    webp.set([..."WEBPVP8X"].map((c) => c.charCodeAt(0)), 8);
    webp.set([99, 0, 0, 49, 0, 0], 24); // 너비 100 · 높이 50
    expect(imageInfo(webp)).toEqual({ type: "image/webp", width: 100, height: 50 });
  });
  it("글자 파일 · SVG · 깨진 파일은 null", () => {
    expect(imageInfo(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(imageInfo(new TextEncoder().encode("hello"))).toBeNull();
    expect(imageInfo(bytes(0xff, 0xd8, 0x00))).toBeNull();
  });
});

describe("유튜브 주소 → 영상 번호(번호만 저장)", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=3", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://music.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["http://www.youtube.com/watch?v=dQw4w9WgXcQ", null],
    ["https://evil.com/watch?v=dQw4w9WgXcQ", null],
    ["https://www.youtube.com/watch?v=short", null],
    ["javascript:alert(1)", null],
  ])("%s", (url, id) => {
    expect(youtubeId(url)).toBe(id);
  });
});

describe("붙일 곳보다 좁게 열린 사진", () => {
  it("넓이 셈 · 견주기", () => {
    expect(reachOf("member", "all")).toBe("member");
    expect(reachOf("all", "password")).toBe("password");
    expect(reachOf("co", "member")).toBe("co");
    expect(narrowerThan("member", "all")).toBe(true);
    expect(narrowerThan("member", "member")).toBe(false);
    expect(narrowerThan("member", "private")).toBe(false);
    expect(narrowerThan("password", "member")).toBe(true);
    expect(narrowerThan("all", "private")).toBe(false);
  });
  it("올리기 줄의 머리 글(시안 3-3)", () => {
    expect(uploadHeadline(1, 3, 0)).toBe("올리는 중 · 1 / 3");
    expect(uploadHeadline(3, 3, 0)).toBe("3장을 올렸어요");
    expect(uploadHeadline(2, 3, 1)).toBe("2장을 올렸어요 · 1장은 못 올렸어요");
  });
});

describe("화면 효과 칸", () => {
  it("모르는 값은 테마 따라가기 · 직접 고르기는 입자 하나 + 필터 하나", () => {
    expect(normalizeFx({ mode: "weird" })).toEqual({ mode: "theme" });
    expect(normalizeFx({ mode: "off", p: "petal" })).toEqual({ mode: "off" });
    expect(normalizeFx({ mode: "custom", p: "nope", f: "crt" })).toEqual({ ...CUSTOM_FX_0, p: "petal", f: "crt" });
  });

  it("직접 고르기의 양 · 속도 · 색(2026-12-07): 범위 밖은 끝값 · 이상한 값 · 색은 처음 값 · 색은 #rrggbb만", () => {
    expect(normalizeFx({ mode: "custom", p: "heart", f: "none", amt: 99, speed: -3, col: "grad", c1: "#ABCDEF", c2: "red;background:url(x)" })).toEqual({
      mode: "custom",
      p: "heart",
      f: "none",
      amt: 10,
      speed: 1,
      col: "grad",
      c1: "#abcdef",
      c2: CUSTOM_FX_0.c2,
    });
    expect(normalizeFx({ mode: "custom", amt: "5", speed: 2.6, col: "rainbow" })).toMatchObject({ amt: CUSTOM_FX_0.amt, speed: 3, col: "theme" });
    // 끄기 · 테마 따라가기에는 양 · 색이 남지 않아요
    expect(normalizeFx({ mode: "off", amt: 3, c1: "#000000" })).toEqual({ mode: "off" });
  });
});
