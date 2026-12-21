/**
 * 브라우저 쪽 사진 문(백엔드 B5) — 이름과 모양은 가짜 문(lib/data/fake/files.ts)과 같아요.
 *
 * - put_file: 서버가 준 올리기 주소로 **저장소(R2)에 바로** 올려요(서버를 거치지 않음 — D8 3-2 2번 · 서버는 큰 몸을 못 받아요).
 *   보낸 양으로 진행률을 그려요. 보낼 파일 종류는 주소 끝의 `#t=…`(서버로 안 가는 칸)에서 읽어 그 값 그대로 보내요 —
 *   주소의 서명에 종류 · 크기가 묶여 있어서 다르면 저장소가 거절해요(X1-74).
 * - file_url: 화면은 그림마다 부르지만, 여기서 FILE_URL_BATCH.waitMs 동안 모아 서버 문 `file_urls` 한 번으로 보내요
 *   (24 문서 5-1 "화면 하나 5번" — 사진 열여덟 장인 목록도 한 번). 칸마다의 답은 file_url 하나와 같아요.
 */

import { FILE_URL_BATCH } from "@/lib/config/limits";
import type * as Door from "../fake";
import type { Fail, ImageUrl, Result } from "../types";
import { remote } from "./remote";

const NOT_FOUND: Fail = { ok: false, error: "notfound" };
const FAILED: Fail = { ok: false, error: "invalid", fields: ["upload"] };

/** 올리기 주소가 저장소 주소 모양인가(https · 시험은 같은 컴퓨터의 http만) */
function putTarget(raw: string): { url: string; type: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
  const type = new URLSearchParams(u.hash.slice(1)).get("t") ?? "";
  u.hash = "";
  return { url: u.toString(), type };
}

export const put_file: typeof Door.put_file = (putUrl, file, onProgress) =>
  new Promise<Result<{ done: true }>>((resolve) => {
    const t = typeof putUrl === "string" ? putTarget(putUrl) : null;
    if (!t) return resolve(NOT_FOUND);
    if (!(file instanceof Blob)) return resolve({ ok: false, error: "invalid", fields: ["bytes"] });
    let xhr: XMLHttpRequest;
    try {
      xhr = new XMLHttpRequest();
      xhr.open("PUT", t.url);
      if (t.type) xhr.setRequestHeader("Content-Type", t.type);
    } catch {
      return resolve(FAILED);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(Math.min(1, e.loaded / e.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve({ ok: true, data: { done: true } });
      } else resolve(FAILED);
    };
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve(FAILED);
    // 파일 종류를 서명에 묶어서, 이름표가 다른 파일(예: 이름으로 정한 글꼴 종류)도 같은 종류로 보내요
    xhr.send(t.type && file.type !== t.type ? new Blob([file], { type: t.type }) : file);
  });

/* ── 그림 주소 모아 받기 ─────────────────────────────────── */

const fileUrls = remote<(refs: unknown[]) => Promise<Result<(ImageUrl | null)[]>>>("file_urls");

type Waiting = { raw: unknown; resolve: (r: Result<ImageUrl>) => void; reject: (e: unknown) => void };
let queue: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush(): Promise<void> {
  timer = null;
  const batch = queue.slice(0, FILE_URL_BATCH.max);
  queue = queue.slice(batch.length);
  if (queue.length) timer = setTimeout(() => void flush(), 0);
  if (!batch.length) return;
  try {
    const r = await fileUrls(batch.map((b) => b.raw));
    if (!r.ok) {
      for (const b of batch) b.resolve(r);
      return;
    }
    batch.forEach((b, i) => {
      const u = r.data[i];
      b.resolve(u ? { ok: true, data: u } : NOT_FOUND);
    });
  } catch (e) {
    for (const b of batch) b.reject(e);
  }
}

export const file_url: typeof Door.file_url = (raw) =>
  new Promise<Result<ImageUrl>>((resolve, reject) => {
    queue.push({ raw, resolve, reject });
    if (queue.length >= FILE_URL_BATCH.max) {
      if (timer) clearTimeout(timer);
      void flush();
    } else if (!timer) timer = setTimeout(() => void flush(), FILE_URL_BATCH.waitMs);
  });
