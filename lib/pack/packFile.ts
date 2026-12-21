/**
 * 테마 팩 파일 만들기 · 열기(브라우저 쪽 — F20 ②).
 *
 * - 만들기: 문 theme_export가 준 자료 + 꾸밈 파일을 받아 zip(.theme)으로 묶어요. 겉봉에 만든 사람 · 이용 조건 · 받은 곳(비워도 됨).
 * - 열기: 크기 → zip 검사(lib/media/zipRead — 부풀린 묶음 · 폴더 밖 이름) → 겉봉 → theme.json(깊이 · 길이 끝) →
 *   파일마다 지문(sha256) · 진짜 내용(그림 / 글꼴 / 소리 머리)이 겉봉과 같은지 → 요약(readPackData로 미리 다듬음).
 *   걸린 파일은 빼고(요약에 "파일 N개는 받을 수 없는 형식이라 뺐어요"), 겉봉이 틀리면 하나도 안 가져와요(D5 5-5 · 9장).
 * - 올리기: 통과한 파일만 공통 올리기 세 걸음으로(문이 진짜 내용을 한 번 더 봐요) → 문 theme_import가 다시 다듬어 저장.
 * 진짜 서버로 바꾸면 열기 · 검사는 서버가 해요(D5 15장 G) — 이 파일의 검사는 그때 "미리 보여 주는 편의"가 돼요.
 */

import { ENGINE_VERSION } from "@/lib/config/keys";
import { FILE_SPEC, PACK_MAX } from "@/lib/config/limits";
import { file_original, put_file, upload_begin, upload_finish } from "@/lib/data";
import { fontInfo, imageInfo, sfxInfo } from "@/lib/media/sniff";
import { makeZip } from "@/lib/media/zip";
import { readZip } from "@/lib/media/zipRead";
import { checkManifest, extOf, packCounts, packNameOk, PACK_MAGIC, readPackData, safeJson, type PackCredit, type PackFile, type PackFileKind, type PackManifest, type PackNote, type ThemeExport } from "./themePack";

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 내용으로 본 종류(이름표가 아니라 머리 바이트 — D5 9장 9번) */
export function sniffKind(bytes: Uint8Array): { kind: PackFileKind; type: string } | null {
  const img = imageInfo(bytes);
  if (img) return { kind: "image", type: img.type };
  const font = fontInfo(bytes);
  if (font) return { kind: "font", type: font };
  const sfx = sfxInfo(bytes);
  if (sfx) return { kind: "sfx", type: sfx };
  return null;
}

/* ── 만들기 ─────────────────────────────────────────────── */

export async function buildPackFile(exp: ThemeExport, credit: PackCredit, when = new Date()): Promise<{ blob: Blob; missing: number }> {
  const enc = new TextEncoder();
  const entries: { name: string; data: Uint8Array }[] = [];
  const files: PackFile[] = [];
  let missing = 0;
  for (const f of exp.files) {
    const ext = extOf(f.type);
    const url = ext ? await file_original({ file: f.fileId }) : null;
    let bytes: Uint8Array | null = null;
    if (url?.ok) {
      try {
        bytes = new Uint8Array(await (await fetch(url.data.url)).arrayBuffer());
      } catch {
        bytes = null;
      }
    }
    if (!bytes || !ext) {
      missing++;
      continue;
    }
    const path = `files/${f.packId}.${ext}`;
    entries.push({ name: path, data: bytes });
    files.push({ id: f.packId, path, kind: f.kind, type: f.type, bytes: bytes.length, sha256: await sha256(bytes) });
  }
  const manifest: PackManifest = { magic: PACK_MAGIC, kind: "theme", spec: FILE_SPEC, engine_min: ENGINE_VERSION, made_with: ENGINE_VERSION, made_at: when.toISOString(), title: exp.title, credit, files };
  const zip = makeZip([{ name: "manifest.json", data: enc.encode(JSON.stringify(manifest)) }, { name: "theme.json", data: enc.encode(JSON.stringify(exp.data)) }, ...entries], when, { keepPaths: true });
  return { blob: new Blob([zip as BlobPart], { type: "application/zip" }), missing };
}

/* ── 열기 ───────────────────────────────────────────────── */

export type PackOpenFail = { ok: false; why: "size" | "format" | "magic" | "spec" | "engine" | "data"; need?: string };
export type PackGood = { packId: string; kind: PackFileKind; type: string; bytes: Uint8Array };
export type PackOpened = {
  ok: true;
  manifest: PackManifest;
  data: unknown;
  good: PackGood[];
  /** 겉봉에 적혔는데 빠진 · 지문이나 내용이 안 맞는 파일 수 */
  badFiles: number;
  counts: ReturnType<typeof packCounts>;
  notes: PackNote[];
  name: string;
};

export async function openPackFile(file: Blob): Promise<PackOpened | PackOpenFail> {
  if (file.size > PACK_MAX.bytes) return { ok: false, why: "size" };
  const buf = new Uint8Array(await file.arrayBuffer());
  const z = await readZip(buf, { maxBytes: PACK_MAX.bytes, maxEntries: PACK_MAX.files + 2, maxTotal: PACK_MAX.bytes * 2, maxRatio: 200, allow: packNameOk });
  if (!z.ok) return { ok: false, why: z.why === "size" ? "size" : "format" };
  const dec = new TextDecoder("utf-8", { fatal: false });
  const m = z.files.get("manifest.json");
  const mc = checkManifest(m ? safeJson(dec.decode(m)) : null);
  if (!mc.ok) return { ok: false, why: mc.why === "files" ? "magic" : mc.why, need: mc.need };
  const t = z.files.get("theme.json");
  const data = t ? safeJson(dec.decode(t)) : null;
  if (!data) return { ok: false, why: "data" };
  const good: PackGood[] = [];
  let badFiles = 0;
  for (const f of mc.value.files) {
    const bytes = z.files.get(f.path);
    const real = bytes ? sniffKind(bytes) : null;
    if (!bytes || !real || real.kind !== f.kind || bytes.length !== f.bytes || (await sha256(bytes)) !== f.sha256) {
      badFiles++;
      continue;
    }
    good.push({ packId: f.id, kind: real.kind, type: real.type, bytes });
  }
  const preview = readPackData(data, (id) => (good.some((g) => g.packId === id) ? { id, kind: good.find((g) => g.packId === id)!.kind } : null), mc.value.title);
  if (!preview) return { ok: false, why: "data" };
  const kept = mc.value.files.filter((f) => good.some((g) => g.packId === f.id));
  return { ok: true, manifest: mc.value, data, good, badFiles, counts: packCounts(preview, kept), notes: preview.notes.filter((n) => n.kind !== "files"), name: preview.theme.name };
}

/** 통과한 파일을 하나씩 올려요(공통 세 걸음 — 문이 진짜 내용을 한 번 더 봐요). 못 올린 것은 빠져요 */
export async function uploadPackFiles(good: PackGood[], onStep?: (done: number, all: number) => void): Promise<{ map: Record<string, string>; failed: number }> {
  const map: Record<string, string> = {};
  let failed = 0;
  let n = 0;
  for (const g of good) {
    try {
      const ext = extOf(g.type) ?? "bin";
      const t = await upload_begin({ name: `${g.packId}.${ext}`, type: g.type, bytes: g.bytes.length, kind: g.kind === "image" ? undefined : g.kind });
      if (!t.ok) throw new Error("begin");
      const put = await put_file(t.data.put_url, new Blob([g.bytes as BlobPart], { type: g.type }));
      if (!put.ok) throw new Error("put");
      const fin = await upload_finish(t.data.upload_id);
      if (!fin.ok || !("file" in fin.data.ref)) throw new Error("finish");
      map[g.packId] = fin.data.ref.file;
    } catch {
      failed++;
    }
    onStep?.(++n, good.length);
  }
  return { map, failed };
}
