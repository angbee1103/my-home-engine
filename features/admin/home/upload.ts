/**
 * 제어판에서 올리는 파일(F20) — 사진(로고 · 아이콘 · 바탕) · 글꼴 · 내 음원.
 * 올린 파일은 아직 아무 데도 안 붙은 내 파일이에요. [저장]을 누르면 문이 꾸밈 파일(공개 통)로 옮겨요
 * (저장하지 않고 나가면 떠도는 파일로 남았다가 백엔드의 TEMP_KEEP 정리가 지워요 — D8 3-2).
 * 형식 · 크기는 여기서 먼저 보고, 진짜 내용은 문(upload_finish)이 한 번 더 봐요.
 */

import { precheck } from "@/components/common/media/useUploader";
import { SFX_FILE, UPLOAD_MAX } from "@/lib/config/limits";
import { put_file, upload_begin, upload_finish } from "@/lib/data";
import { fontFileLabel } from "@/lib/media/fonts";
import { fontMimeOf, sfxMimeOf } from "@/lib/media/sniff";

export type Up<T> = { ok: true; value: T } | { ok: false; why: "type" | "big" | "long" | "fail" };

async function threeSteps(file: File, type: string, kind?: "font" | "sfx"): Promise<Up<string>> {
  try {
    const t = await upload_begin({ name: file.name, type, bytes: file.size, kind });
    if (!t.ok) return { ok: false, why: t.error === "blocked" ? "big" : "type" };
    const put = await put_file(t.data.put_url, file);
    if (!put.ok) return { ok: false, why: "fail" };
    const fin = await upload_finish(t.data.upload_id);
    if (!fin.ok || !("file" in fin.data.ref)) return { ok: false, why: "fail" };
    return { ok: true, value: fin.data.ref.file };
  } catch {
    return { ok: false, why: "fail" };
  }
}

/** 사진 한 장(JPG · PNG · GIF · WEBP · UPLOAD_MAX.imageBytes) */
export async function uploadImage(file: File): Promise<Up<{ file: string }>> {
  const bad = precheck(file);
  if (bad) return { ok: false, why: bad === "too_big" ? "big" : "type" };
  const r = await threeSteps(file, file.type);
  return r.ok ? { ok: true, value: { file: r.value } } : r;
}

/** 글꼴 파일(.woff2 · .ttf · UPLOAD_MAX.fontBytes) */
export async function uploadFont(file: File): Promise<Up<{ file: string; name: string }>> {
  const type = fontMimeOf(file.name);
  if (!type) return { ok: false, why: "type" };
  if (file.size > UPLOAD_MAX.fontBytes) return { ok: false, why: "big" };
  const r = await threeSteps(file, type, "font");
  return r.ok ? { ok: true, value: { file: r.value, name: fontFileLabel(file.name) } } : r;
}

/** 소리를 풀어 길이(초)를 재요 — 풀 수 없으면 null(소리 파일이 아님) */
async function soundSeconds(file: File): Promise<number | null> {
  try {
    const W = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
    const OAC = W.OfflineAudioContext ?? W.webkitOfflineAudioContext;
    if (!OAC) return 0;
    const ctx = new OAC(1, 1, 44100);
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    return buf.duration;
  } catch {
    return null;
  }
}

/** 내 음원(mp3 · ogg · SFX_FILE — 1초 안팎 · 200KB까지 · 길이 끝 maxSeconds) */
export async function uploadSfx(file: File): Promise<Up<{ file: string; sec: number }>> {
  const type = sfxMimeOf(file.type, file.name);
  if (!type) return { ok: false, why: "type" };
  if (file.size > SFX_FILE.maxBytes) return { ok: false, why: "big" };
  const sec = await soundSeconds(file);
  if (sec === null) return { ok: false, why: "fail" };
  if (sec > SFX_FILE.maxSeconds) return { ok: false, why: "long" };
  const r = await threeSteps(file, type, "sfx");
  return r.ok ? { ok: true, value: { file: r.value, sec } } : r;
}
