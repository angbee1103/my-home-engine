/**
 * [가져오기 끝내기] — 읽어 낸 줄만 서버로(F14 · D8 7-5).
 * ① 파일 안의 얼굴 그림(코코포리아)을 다른 사진처럼 올려요(서버가 진짜 그림인지 다시 봄 — 한 장씩 차례로)
 * ② log_import_begin → 줄을 LOG_LIMITS.part씩(크기는 LOG_CHUNK.partBytes까지 — 문에 보내는 몸의 끝 4MB 아래 · 백엔드 B9) log_import_part
 *    → log_import_finish(화자 · 기억 · 처음 모습 · 날짜별 시간)
 * finish 전에 끊기면 서버의 로그는 그대로예요(통째로 바꿔요).
 */

import { LOG_CHUNK, LOG_LIMITS } from "@/lib/config/limits";
import { log_import_begin, log_import_finish, log_import_part, put_file, upload_begin, upload_finish, type Result } from "@/lib/data";
import type { LogLine, LogSpeaker, LogView } from "@/lib/data/log";
import { DEFAULT_CROP, type ImageRef } from "@/lib/media/refs";
import type { SpeakerDraft } from "@/lib/log/build";
import { jsonBytes } from "@/lib/log/parts";

/** data: 그림 → 파일 조각(fetch 없이 — 글자를 바이트로) */
function dataUrlBlob(url: string): { blob: Blob; type: string } | null {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!m) return null;
  try {
    const bin = atob(m[2]!);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: m[1] }), type: m[1]! };
  } catch {
    return null;
  }
}

async function uploadFace(name: string, url: string): Promise<ImageRef | null> {
  const b = dataUrlBlob(url);
  if (!b) return null;
  const ext = b.type.split("/")[1] === "jpeg" ? "jpg" : b.type.split("/")[1];
  const t = await upload_begin({ name: `${name}.${ext}`, type: b.type, bytes: b.blob.size, kind: "image" });
  if (!t.ok) return null;
  const put = await put_file(t.data.put_url, b.blob);
  if (!put.ok) return null;
  const fin = await upload_finish(t.data.upload_id);
  return fin.ok ? fin.data.ref : null;
}

/** 보낼 조각 — 줄 수 LOG_LIMITS.part까지 · 크기 LOG_CHUNK.partBytes까지(긴 줄이 많아도 한 번에 보내는 몸이 커지지 않게) */
export function sendParts<T>(list: T[]): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let bytes = 2;
  for (const x of list) {
    const b = jsonBytes(x) + 1;
    if (cur.length && (cur.length >= LOG_LIMITS.part || bytes + b > LOG_CHUNK.partBytes)) {
      out.push(cur);
      cur = [];
      bytes = 2;
    }
    cur.push(x);
    bytes += b;
  }
  if (cur.length) out.push(cur);
  return out;
}

export type SendInput = {
  postId: string;
  lines: LogLine[];
  speakers: SpeakerDraft[];
  /** 게시판에 기억할 · 잊을 캐릭터 이름 */
  remember: string[];
  forget: string[];
  view: LogView;
  from: "ccfolia" | "roll20" | "paste";
  dates: { d: string; min: number }[] | null;
  /** 이 글 모양을 이 게시판의 다음 로그에도(true 기억 · false 잊기 · undefined 그대로) */
  rememberStyle: boolean | undefined;
  onProgress: (p: { what: "faces" | "lines"; done: number; total: number }) => void;
};

export async function sendLog(x: SendInput): Promise<Result<{ count: number }>> {
  // ① 얼굴 — 줄에 나오는 화자만 · LOG_LIMITS.faces까지
  const used = new Set(x.lines.map((l) => l.who).filter(Boolean));
  const local = x.speakers.filter((sp) => !sp.face && sp.localFace && used.has(sp.name)).slice(0, LOG_LIMITS.faces);
  const faceOf = new Map<string, ImageRef>();
  for (let i = 0; i < local.length; i++) {
    x.onProgress({ what: "faces", done: i, total: local.length });
    const ref = await uploadFace(local[i]!.name, local[i]!.localFace!);
    if (ref) faceOf.set(local[i]!.name, ref);
  }
  const speakers: LogSpeaker[] = x.speakers
    .filter((sp) => used.has(sp.name))
    .map((sp) => ({
      name: sp.name,
      role: sp.role,
      color: sp.color,
      face: sp.face ?? (faceOf.has(sp.name) ? { img: faceOf.get(sp.name)!, crop: DEFAULT_CROP } : null),
    }));
  const remember = x.remember.filter((n) => used.has(n));

  // ② 줄 — 나눠 보내기
  const begin = await log_import_begin(x.postId, { total: x.lines.length });
  if (!begin.ok) return begin;
  const parts = sendParts(x.lines.map((l) => ({ at: l.at, tab: l.tab, who: l.who, kind: l.kind, text: l.text, ...(l.dice ? { dice: l.dice } : {}), ...(l.stat ? { stat: l.stat } : {}), ...(l.chapter !== undefined ? { chapter: l.chapter } : {}) })));
  let sent = 0;
  for (const part of parts) {
    x.onProgress({ what: "lines", done: sent, total: x.lines.length });
    const r = await log_import_part(begin.data.token, part);
    if (!r.ok) return r;
    sent += part.length;
  }
  x.onProgress({ what: "lines", done: sent, total: x.lines.length });
  return log_import_finish(begin.data.token, { speakers, remember, ...(x.forget.length ? { forget: x.forget } : {}), view: x.view, from: x.from, ...(x.rememberStyle === undefined ? {} : { remember_style: x.rememberStyle }), ...(x.dates && x.dates.length ? { dates: x.dates } : {}) });
}
