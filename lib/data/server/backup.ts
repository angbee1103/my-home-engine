/**
 * 브라우저 쪽 백업 만들기 문(백엔드 B15) — 이름과 답의 모양은 가짜 문(lib/data/fake/backup.ts backup_make)과 같아요.
 *
 * 서버 문은 자료 묶음 · 사진 원본을 몸으로 보내지 않고 **잠깐 쓰는 주소**로 줘요(서버 함수의 몸 한도 4.5MB · BackupMadeLinks).
 * 여기서 그 주소로 받아 가짜 문과 같은 BackupMade로 바꿔요 → 화면이 그대로 zip으로 묶어 내려받아요(lib/pack/backupFile.ts).
 * - 사진 원본은 한 장씩 차례로 받아요(폰 메모리 · 한꺼번에 몰리지 않게). 받지 못한 사진은 빠지고 겉봉의 목록에도 안 적혀요
 *   (가져올 때 "원본이 없어 빈칸이 될 사진"으로 세어요). 도장은 자료 묶음만 묶어서 사진이 빠져도 "이 홈의 파일" 그대로예요(D10-B15).
 * - 받은 것은 어디에도 저장하지 않아요(`cache: "no-store"`).
 *
 * 가져오기(B15 ②) — 화면은 가짜 문처럼 파일의 자료를 통째로 넘겨요. 여기서 서버 문의 차례로 바꿔 불러요(D10-B15 ② 244 ~ 247):
 * - backup_preview: 자료 묶음(겉봉 + data)을 눌러 담아(gzip) → 서버 문 backup_stage로 받은 임시 자리에 **저장소로 바로** 올림 →
 *   서버 문 backup_preview(그 자리 · 올릴 수 있는 사진 번호) → 요약. 서버가 준 통과표 · 올려야 할 사진 번호는 이 화면의 자료에 묶어 기억해요.
 * - backup_import: 올려야 할 사진만 **한 장씩 차례로** 공통 올리기 세 걸음(서버가 진짜 내용 · 위치 정보 · 사본을 봄)으로 올리고
 *   (겉봉의 지문과 다른 사진은 안 올려요 — 빈칸) → 서버 문 backup_import(통과표 · 받는 법 · 홈 이름 · 사진 번호 짝).
 * - backup_restore_preview · backup_restore는 서버 문을 그대로 불러요.
 */

import { BACKUP_PART } from "@/lib/config/limits";
import type * as Door from "../fake";
import type { BackupData, BackupMade, BackupMadeLinks, BackupPreview, Fail, Result, UploadDone, UploadTicket } from "../types";
import { put_file } from "./files";
import { remote } from "./remote";

const call = remote<(opts: unknown) => Promise<Result<BackupMadeLinks>>>("backup_make");

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function bytesOf(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "omit", redirect: "error" });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export const backup_make: typeof Door.backup_make = async (opts) => {
  const res = await call(opts);
  if (!res.ok) return res;
  const raw = await bytesOf(res.data.data_url);
  if (!raw) throw new Error("backup data download failed");
  const data = JSON.parse(new TextDecoder().decode(raw)) as BackupData;
  const files: BackupMade["files"] = [];
  const list: BackupMade["manifest"]["files"] = [];
  for (const f of res.data.files) {
    const bytes = await bytesOf(f.url);
    if (!bytes || !bytes.byteLength) continue;
    files.push({ id: f.id, path: f.path, type: f.type, bytes });
    list.push({ id: f.id, path: f.path, type: f.type, bytes: bytes.byteLength, sha256: await sha256(bytes) });
  }
  return { ok: true, data: { manifest: { ...res.data.manifest, files: list }, data, files } };
};

/* ── 가져오기(B15 ②) ─────────────────────────────────────── */

type Staged = { stage: string; need: string[] };
const stageCall = remote<(i: { bytes: number }) => Promise<Result<{ id: string; put_url: string }>>>("backup_stage");
const previewCall = remote<(i: { stage: string; file_ids: string[] }) => Promise<Result<BackupPreview & Staged>>>("backup_preview");
const importCall = remote<(i: { stage: string; mode: unknown; confirm: unknown; photos: Record<string, string> }) => Promise<Result<{ mode: "merge" | "replace"; narrowed: number; missing_photos: number; skipped: number }>>>("backup_import");
const beginCall = remote<(i: { name: string; type: string; bytes: number; kind: string; purpose: "backup" }) => Promise<Result<UploadTicket>>>("upload_begin");
const finishCall = remote<(id: string) => Promise<Result<UploadDone>>>("upload_finish");

/** 요약을 본 파일 → 서버가 준 통과표(화면이 같은 파일로 [가져오기]를 누를 때 다시 올리지 않게 · 이 탭의 메모리에만) */
const staged = new WeakMap<object, Staged>();
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const FILE_FAIL: Fail = { ok: false, error: "invalid", fields: ["file"] };

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** 자료 묶음을 임시 자리에 올리고 요약을 받아요 */
async function stageAndPreview(input: Record<string, unknown>): Promise<Result<BackupPreview & Staged>> {
  const gz = await gzip(JSON.stringify({ manifest: input.manifest, data: input.data }));
  if (gz.byteLength > BACKUP_PART.gzBytes) return { ok: false, error: "blocked", reason: "too_big" };
  const st = await stageCall({ bytes: gz.byteLength });
  if (!st.ok) return st;
  const put = await put_file(st.data.put_url, new Blob([gz as BlobPart], { type: "application/gzip" }));
  if (!put.ok) return FILE_FAIL;
  const ids = Array.isArray(input.file_ids) ? (input.file_ids as unknown[]).filter((x): x is string => typeof x === "string") : Array.isArray(input.files) ? (input.files as { id?: unknown }[]).flatMap((f) => (typeof f?.id === "string" ? [f.id] : [])) : [];
  const pv = await previewCall({ stage: st.data.id, file_ids: ids });
  if (pv.ok && isObj(input.data)) staged.set(input.data, { stage: pv.data.stage, need: pv.data.need });
  return pv;
}

export const backup_preview: typeof Door.backup_preview = async (input) => {
  if (!isObj(input)) return { ok: false, error: "invalid", fields: ["file"] };
  const pv = await stageAndPreview(input);
  if (!pv.ok) return pv;
  const { stage: _stage, need: _need, ...rest } = pv.data;
  void _stage;
  void _need;
  return { ok: true, data: rest };
};

const uploadKind = (type: string) => (type.startsWith("video/") ? "video" : type.startsWith("font/") ? "font" : type.startsWith("audio/") ? "sfx" : "image");

/** 백업 속 사진 한 장을 공통 올리기 세 걸음으로(서버가 진짜 내용을 다시 봐요) — 된 파일 번호, 아니면 null */
async function uploadOne(f: { id: string; path: string; type: string; bytes: Uint8Array }): Promise<string | null> {
  const t = await beginCall({ name: f.path.split("/").pop() ?? "file", type: f.type, bytes: f.bytes.byteLength, kind: uploadKind(f.type), purpose: "backup" });
  if (!t.ok) return null;
  const put = await put_file(t.data.put_url, new Blob([f.bytes as BlobPart], { type: f.type }));
  if (!put.ok) return null;
  const done = await finishCall(t.data.upload_id);
  return done.ok ? t.data.upload_id : null;
}

export const backup_import: typeof Door.backup_import = async (input) => {
  if (!isObj(input)) return { ok: false, error: "invalid", fields: ["mode"] };
  let s = isObj(input.data) ? staged.get(input.data) : undefined;
  if (!s) {
    const pv = await stageAndPreview(input);
    if (!pv.ok) return pv;
    s = { stage: pv.data.stage, need: pv.data.need };
  }
  // 올려야 할 사진만 · 겉봉의 크기 · 지문이 같은 것만 · 한 장씩 차례로(폰 메모리 · D8 3-2)
  const listed = new Map(
    (isObj(input.manifest) && Array.isArray(input.manifest.files) ? (input.manifest.files as unknown[]) : []).flatMap((m) => (isObj(m) && typeof m.id === "string" && typeof m.sha256 === "string" && typeof m.type === "string" && typeof m.path === "string" ? [[m.id, m] as const] : [])),
  );
  const need = new Set(s.need);
  const photos: Record<string, string> = {};
  for (const f of Array.isArray(input.files) ? (input.files as { id?: unknown; bytes?: unknown }[]) : []) {
    if (typeof f?.id !== "string" || !need.has(f.id) || !(f.bytes instanceof Uint8Array)) continue;
    const m = listed.get(f.id);
    if (!m || m.bytes !== f.bytes.byteLength || (await sha256(f.bytes)) !== m.sha256) continue;
    const got = await uploadOne({ id: f.id, path: m.path as string, type: m.type as string, bytes: f.bytes });
    if (got) photos[f.id] = got;
  }
  const r = await importCall({ stage: s.stage, mode: input.mode, confirm: input.confirm, photos });
  if (r.ok && isObj(input.data)) staged.delete(input.data);
  return r;
};

export const backup_restore_preview: typeof Door.backup_restore_preview = remote("backup_restore_preview");
export const backup_restore: typeof Door.backup_restore = remote("backup_restore");
