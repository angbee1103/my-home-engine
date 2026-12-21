/**
 * 홈 백업 파일 만들기 · 열기(브라우저 쪽 — F21 ② · D5 8장 · 9장 · 15장 B).
 *
 * - 만들기: 문 backup_make가 준 겉봉 · 자료 묶음 · (고르면) 원본 파일을 zip 하나로 묶어요.
 *   안의 자리: `manifest.json` · `data/<표 이름>.json`(home · authors · boards · posts …) · `files/<파일 번호>.<확장자>`.
 *   파일 이름은 `(홈 영어 표기)-백업-(날짜).zip`(D5 3장).
 * - 열기: 크기 → zip 검사(lib/media/zipRead — 부풀린 묶음 · 폴더 밖 이름 · 허용 목록 밖은 안 읽음) → 겉봉 →
 *   자료 파일마다 길이 · 깊이 끝(safeJson) → 원본 파일은 진짜 내용(그림 · 영상 머리)이 맞는 것만 남겨요.
 *   그다음 가져오기 전 요약 · 가져오기는 문(backup_preview · backup_import)이 한 번 더 다듬어요(파일은 믿지 않아요 — D5 9장).
 * 진짜 서버에서도 열기 · zip 검사는 여기서(브라우저) 해요 — 서버는 자료 묶음을 다시 다듬고(lib/server/backup/read.ts) 사진은 공통 올리기 세 걸음으로 다시 봐요(D10-B15 ②).
 */

import { BACKUP_FILE_MAX } from "@/lib/config/limits";
import type { BackupData, BackupMade } from "@/lib/data/types";
import { fontInfo, imageInfo, sfxInfo, videoInfo } from "@/lib/media/sniff";
import { makeZip, type ZipEntry } from "@/lib/media/zip";
import { readZip } from "@/lib/media/zipRead";
import { listDate } from "@/lib/text/date";
import { safeJson } from "./themePack";

export const BACKUP_EXT = ".zip";
/** 안의 파일 이름 허용 목록(D5 15장 G) */
const DATA_NAME = /^data\/[a-z_]{2,30}\.json$/;
const FILE_NAME = /^files\/[A-Za-z0-9_-]{1,120}\.[a-z0-9]{1,5}$/;
export const backupNameOk = (n: string) => n === "manifest.json" || DATA_NAME.test(n) || FILE_NAME.test(n);

/** 내려받을 이름 — 날짜는 홈의 시간대로 · 영어 표기가 비면 home · 파일 이름에 못 쓰는 글자는 뺌 */
export function backupFileName(nameEn: string, when = new Date()): string {
  const en = nameEn.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20) || "home";
  return `${en}-백업-${listDate(when.toISOString())}${BACKUP_EXT}`;
}

export function buildBackupFile(made: BackupMade, when = new Date()): Blob {
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [{ name: "manifest.json", data: enc.encode(JSON.stringify(made.manifest)) }];
  for (const key of Object.keys(made.data).sort()) entries.push({ name: `data/${key}.json`, data: enc.encode(JSON.stringify(made.data[key])) });
  for (const f of made.files) entries.push({ name: f.path, data: f.bytes });
  const zip = makeZip(entries, when, { keepPaths: true });
  return new Blob([zip as BlobPart], { type: "application/zip" });
}

export type BackupOpenFail = { ok: false; why: "size" | "format" | "magic" | "data" };
export type BackupOpened = {
  ok: true;
  manifest: unknown;
  data: BackupData;
  /** 진짜 내용이 그림 · 영상 · 글꼴 · 효과음인 원본 파일만(겉봉의 번호 · 크기 · 지문은 문이 다시 견줘요) */
  files: { id: string; bytes: Uint8Array }[];
  /** 겉봉에 적혔는데 빠졌거나 내용이 안 맞는 파일 수 */
  badFiles: number;
};

export async function openBackupFile(file: Blob): Promise<BackupOpened | BackupOpenFail> {
  if (file.size > BACKUP_FILE_MAX.bytes) return { ok: false, why: "size" };
  const buf = new Uint8Array(await file.arrayBuffer());
  const z = await readZip(buf, { maxBytes: BACKUP_FILE_MAX.bytes, maxEntries: BACKUP_FILE_MAX.entries, maxTotal: BACKUP_FILE_MAX.bytes * 2, maxRatio: 200, allow: backupNameOk });
  if (!z.ok) return { ok: false, why: z.why === "size" ? "size" : "format" };
  const dec = new TextDecoder("utf-8", { fatal: false });
  const m = z.files.get("manifest.json");
  const manifest = m ? safeJson(dec.decode(m), 4_000_000, 8) : null;
  if (!manifest || typeof manifest !== "object" || (manifest as { kind?: unknown }).kind !== "backup") return { ok: false, why: "magic" };
  const data: BackupData = {};
  for (const [name, bytes] of z.files) {
    if (!DATA_NAME.test(name)) continue;
    const v = safeJson(dec.decode(bytes), BACKUP_FILE_MAX.jsonChars, BACKUP_FILE_MAX.depth);
    if (v === null) return { ok: false, why: "data" };
    data[name.slice(5, -5)] = v;
  }
  if (!Object.keys(data).length) return { ok: false, why: "data" };
  const listed = Array.isArray((manifest as { files?: unknown }).files) ? ((manifest as { files: unknown[] }).files as { id?: unknown; path?: unknown }[]) : [];
  const files: BackupOpened["files"] = [];
  let badFiles = 0;
  for (const f of listed) {
    const bytes = typeof f?.path === "string" ? z.files.get(f.path) : undefined;
    // 꾸밈 파일의 글꼴 · 효과음도(B15 ② — 전에는 그림 · 영상만 남아서 다른 홈으로 옮길 때 글꼴 · 소리가 빈칸이 됐어요)
    if (!bytes || typeof f.id !== "string" || !(imageInfo(bytes) || videoInfo(bytes) || fontInfo(bytes) || sfxInfo(bytes))) {
      badFiles++;
      continue;
    }
    files.push({ id: f.id, bytes });
  }
  return { ok: true, manifest, data, files, badFiles };
}

/** 내려받기(브라우저) */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
