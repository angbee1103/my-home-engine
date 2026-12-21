import "server-only";
import sharp from "sharp";
import { IMG_LIMIT, IMG_VARIANT, SFX_FILE, UPLOAD_MAX } from "@/lib/config/limits";
import { fontInfo, imageInfo, sfxInfo, videoInfo, type ImageType } from "@/lib/media/sniff";
import { fontLooksValid, scrubMp4, stripGif, stripJpeg, stripPng, stripWebp, webmSeconds } from "./strip";

/**
 * 올린 파일을 서버가 확인하고 제자리에 둘 모양으로(D8 3-2 3 · 4번 · 실험 18 · 22 · X1-75).
 *
 * - **이름표가 아니라 진짜 내용**을 봐요(화면과 같은 함수 lib/media/sniff.ts · 가짜 문과 같은 생각).
 * - 그림: 원본은 위치 정보 · 사진 정보만 뗀 것(화질 그대로 · strip.ts) + 보기용 사본(긴 변 IMG_VARIANT.viewLong · 아주 긴 그림은 가로 tall.wide · WebP)
 *   + 작은 그림(IMG_VARIANT.thumbLong · WebP). 사본은 그림을 새로 그려서 정보 칸이 아예 없어요.
 *   원본이 작고 가벼우면 보기용 사본을 안 만들어요(원본을 보여 줌 — 저장 공간을 아끼려고).
 *   가로세로가 IMG_LIMIT을 넘으면 거절(풀면 아주 커지는 그림 — X1-75).
 * - 움직이는 GIF: 원본(정보 칸만 뗀 것)을 그대로 보여 주고, 작은 그림은 첫 장으로. 일이 너무 크면(IMG_LIMIT.animatedWork)
 *   보기용 사본을 만들지 않아요(서버 시간을 지키려고 — 실험 18).
 * - 영상: 형식 + 길이(MP4 · 적혀 있는 WebM)를 다시 보고, MP4는 정보 상자를 비워요. 다시 만들지는 않아요(D8 8장).
 * - 글꼴: 머리 바이트 + 겉모양(표 목록 · 적힌 길이 — 실험 22). 소리: 머리 바이트 + 크기(SFX_FILE). 길이는 브라우저가 먼저 봐요.
 */

export type UploadKind = "image" | "font" | "video" | "sfx";

export type Processed = {
  kind: UploadKind;
  /** 서버가 정한 파일 종류(저장소에 이 값으로 둬요 — X1-76) */
  type: string;
  w: number;
  h: number;
  orig: Uint8Array;
  /** 보기용 사본(WebP) — 없으면 원본을 보여요 */
  view: Uint8Array | null;
  /** 작은 그림(WebP) */
  thumb: Uint8Array | null;
};

export type ProcessFail = { field: "type" | "bytes" | "pixels" | "length" };

const fail = (field: ProcessFail["field"]): { ok: false; fail: ProcessFail } => ({ ok: false, fail: { field } });

/** 이름표(브라우저가 알린 종류)가 어느 갈래인가 */
export function kindOfType(type: string): UploadKind | null {
  if (type === "font/woff2" || type === "font/ttf") return "font";
  if (type === "video/mp4" || type === "video/webm") return "video";
  if (type === "audio/mpeg" || type === "audio/ogg") return "sfx";
  if (imageTypes.includes(type)) return "image";
  return null;
}
const imageTypes: readonly string[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];

/** 갈래마다 한 파일의 크기 끝(올릴 자리를 받을 때와 받은 뒤에 같은 값) */
export function maxBytesOf(kind: UploadKind): number {
  return kind === "font" ? UPLOAD_MAX.fontBytes : kind === "video" ? UPLOAD_MAX.videoBytes : kind === "sfx" ? SFX_FILE.maxBytes : UPLOAD_MAX.imageBytes;
}

async function processImage(bytes: Uint8Array, declared: string): Promise<{ ok: true; value: Processed } | { ok: false; fail: ProcessFail }> {
  const info = imageInfo(bytes.subarray(0, 512 * 1024));
  // 이름표만 바꾼 파일 · 그림이 아닌 파일 · 이름표와 내용이 다른 파일은 거절(D8 S7)
  if (!info || info.type !== declared) return fail("type");
  if (info.width > IMG_LIMIT.side || info.height > IMG_LIMIT.side || info.width * info.height > IMG_LIMIT.pixels) return fail("pixels");
  const t: ImageType = info.type;
  let orig: Uint8Array;
  let frames = 1;
  if (t === "image/jpeg") {
    const s = stripJpeg(bytes);
    if (!s) return fail("type");
    orig = s.bytes;
  } else if (t === "image/png") {
    const s = stripPng(bytes);
    if (!s) return fail("type");
    orig = s.bytes;
  } else if (t === "image/webp") {
    const s = stripWebp(bytes);
    if (!s) return fail("type");
    orig = s.bytes;
  } else {
    const s = stripGif(bytes);
    if (!s || s.frames < 1) return fail("type");
    orig = s.bytes;
    frames = s.frames;
  }
  // 그림이 진짜로 풀리는지(깨진 파일 · 머리만 그림인 파일 거절) + 돌림 방향을 반영한 크기
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(orig, { limitInputPixels: IMG_LIMIT.pixels, failOn: "error" }).metadata();
  } catch {
    return fail("type");
  }
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = rotated ? info.height : info.width;
  const h = rotated ? info.width : info.height;
  frames = Math.max(frames, meta.pages ?? 1);
  const animated = frames > 1;
  const long = Math.max(w, h);
  const tall = h > w * IMG_VARIANT.tall.ratio;
  const box = tall ? { width: IMG_VARIANT.tall.wide, height: IMG_VARIANT.tall.high } : { width: IMG_VARIANT.viewLong, height: IMG_VARIANT.viewLong };
  let view: Uint8Array | null = null;
  let thumb: Uint8Array | null = null;
  try {
    const needView = !animated && (long > IMG_VARIANT.viewLong || orig.byteLength > IMG_VARIANT.viewBytes);
    if (needView) {
      view = new Uint8Array(
        await sharp(orig, { limitInputPixels: IMG_LIMIT.pixels, failOn: "error" })
          .rotate()
          .resize({ ...box, fit: "inside", withoutEnlargement: true })
          .webp({ quality: IMG_VARIANT.viewQuality })
          .toBuffer(),
      );
    } else if (animated && long > IMG_VARIANT.viewLong && frames * info.width * info.height <= IMG_LIMIT.animatedWork) {
      view = new Uint8Array(
        await sharp(orig, { animated: true, limitInputPixels: IMG_LIMIT.pixels, failOn: "error" })
          .resize({ width: IMG_VARIANT.viewLong, height: IMG_VARIANT.viewLong, fit: "inside", withoutEnlargement: true })
          .webp({ quality: IMG_VARIANT.viewQuality })
          .toBuffer(),
      );
    }
    // 작은 그림은 늘(첫 장 · 멈춘 그림) — 원본이 이미 작으면 그 크기 그대로
    thumb = new Uint8Array(
      await sharp(orig, { pages: 1, limitInputPixels: IMG_LIMIT.pixels, failOn: "error" })
        .rotate()
        .resize({ width: IMG_VARIANT.thumbLong, height: IMG_VARIANT.thumbLong, fit: "inside", withoutEnlargement: true })
        .webp({ quality: IMG_VARIANT.thumbQuality })
        .toBuffer(),
    );
  } catch {
    return fail("type");
  }
  return { ok: true, value: { kind: "image", type: t, w, h, orig, view, thumb } };
}

/**
 * 받은 파일을 확인하고 저장할 모양으로. declared = 올릴 자리를 받을 때 알린 종류(서버가 이미 받는 종류인지 봄).
 * 크기는 부르는 쪽이 알린 크기와 견줘요(여기서는 갈래의 끝만).
 */
export async function processUpload(bytes: Uint8Array, declared: string): Promise<{ ok: true; value: Processed } | { ok: false; fail: ProcessFail }> {
  const kind = kindOfType(declared);
  if (!kind) return fail("type");
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytesOf(kind)) return fail("bytes");
  const head = bytes.subarray(0, 512 * 1024);
  if (kind === "image") return processImage(bytes, declared);
  if (kind === "font") {
    // 글꼴 파일: 내용이 이름표와 같은 글꼴 형식 + 겉모양이 맞아야 해요(그림 · 다른 파일을 글꼴 이름표로 올리면 거절)
    if (fontInfo(head) !== declared || !fontLooksValid(bytes, declared as "font/ttf" | "font/woff2")) return fail("type");
    return { ok: true, value: { kind, type: declared, w: 0, h: 0, orig: bytes, view: null, thumb: null } };
  }
  if (kind === "sfx") {
    if (sfxInfo(head) !== declared) return fail("type");
    return { ok: true, value: { kind, type: declared, w: 0, h: 0, orig: bytes, view: null, thumb: null } };
  }
  // 영상
  if (videoInfo(head) !== declared) return fail("type");
  if (declared === "video/mp4") {
    const s = scrubMp4(bytes);
    if (!s) return fail("type");
    if (s.seconds !== null && s.seconds > UPLOAD_MAX.videoSec + 1) return fail("length");
    return { ok: true, value: { kind, type: declared, w: 0, h: 0, orig: s.bytes, view: null, thumb: null } };
  }
  const sec = webmSeconds(bytes);
  if (sec !== null && sec > UPLOAD_MAX.videoSec + 1) return fail("length");
  return { ok: true, value: { kind, type: declared, w: 0, h: 0, orig: bytes, view: null, thumb: null } };
}
