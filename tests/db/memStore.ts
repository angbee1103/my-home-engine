import { presignUrl, verifyPresigned, type Creds } from "@/lib/server/storage/sigv4";
import type { BucketRole, Got, PutOptions, Store } from "@/lib/server/storage/types";

/**
 * 시험용 저장소(메모리) — 진짜 R2와 같은 모양(lib/server/storage/types.ts)으로 서버 문에 끼워요(D10-B5).
 *
 * - 잠깐 쓰는 주소는 **진짜와 같은 서명 길**(sigv4.ts)로 만들고, 브라우저 흉내(`browserPut` · `browserGet`)가 받을 때
 *   R2가 하는 확인을 흉내 내요: 서명 · 끝나는 때 · 서명에 묶은 머리말(종류 · 크기). 그래서 "남의 주소로 덮어쓰기"(S8) ·
 *   "끝난 주소"(G2 · S6) · "다른 크기로 올리기"(X1-74)를 시험할 수 있어요. 진짜 R2에서도 같은지는 시험용 홈에서 봐요(실험 17 · 19).
 * - 공개 통의 고정 주소(publicBase)를 주면 공개 통 파일은 그 주소로도 열려요(꾸밈 그림 · R2_PUBLIC_URL).
 */
export type MemStore = Store & {
  objects: Map<string, { bytes: Uint8Array; type: string; disposition?: string; at?: Date }>;
  /** 브라우저 흉내 — 올리기 주소로 올림. 저장소의 답(상태 번호) */
  browserPut(url: string, body: Uint8Array, headers: { type: string; length?: number }, now?: Date): number;
  /** 브라우저 흉내 — 주소로 받기 */
  browserGet(url: string, now?: Date): { status: number; bytes?: Uint8Array; type?: string };
  keys(bucket: BucketRole): string[];
};

const CREDS: Creds = { accessKeyId: "mem-key", secretAccessKey: "mem-secret", region: "auto", service: "s3" };
const BASE = "https://store.test";
const NAMES: Record<BucketRole, string> = { pub: "mem-pub", priv: "mem-priv" };
const ROLE_OF: Record<string, BucketRole> = { "mem-pub": "pub", "mem-priv": "priv" };

export function memoryStore(opt: { publicBase?: string | null } = {}): MemStore {
  const objects = new Map<string, { bytes: Uint8Array; type: string; disposition?: string; at?: Date }>();
  const id = (bucket: BucketRole, key: string) => `${bucket}/${key}`;
  const pathOf = (url: URL): { bucket: BucketRole; key: string } | null => {
    const parts = decodeURIComponent(url.pathname).split("/").slice(1);
    const bucket = ROLE_OF[parts[0] ?? ""];
    return bucket ? { bucket, key: parts.slice(1).join("/") } : null;
  };
  const publicBase = opt.publicBase ?? null;
  return {
    objects,
    presignPut(bucket, key, o) {
      return presignUrl(CREDS, { method: "PUT", base: BASE, path: `/${NAMES[bucket]}/${key}`, date: o.date, expires: o.ttlSec, headers: { "content-type": o.type, "content-length": String(o.bytes) } });
    },
    presignGet(bucket, key, o) {
      return presignUrl(CREDS, { method: "GET", base: BASE, path: `/${NAMES[bucket]}/${key}`, date: o.date, expires: o.ttlSec });
    },
    publicUrl(key) {
      return publicBase ? `${publicBase}/${key}` : null;
    },
    async get(bucket, key, max): Promise<Got | null> {
      const o = objects.get(id(bucket, key));
      if (!o || o.bytes.byteLength > max) return null;
      return { bytes: o.bytes.slice(), type: o.type };
    },
    async put(bucket, key, bytes, p: PutOptions) {
      objects.set(id(bucket, key), { bytes: bytes.slice(), type: p.type, disposition: p.disposition, at: new Date() });
    },
    async copy(from, to) {
      const o = objects.get(id(from.bucket, from.key));
      if (!o) throw new Error("copy: no source");
      objects.set(id(to.bucket, to.key), { ...o, bytes: o.bytes.slice(), at: new Date() });
    },
    async remove(bucket, keys) {
      for (const k of keys) objects.delete(id(bucket, k));
    },
    async list(bucket, prefix, max) {
      return [...objects.keys()]
        .filter((k) => k.startsWith(`${bucket}/${prefix}`))
        .map((k) => k.slice(bucket.length + 1))
        .slice(0, max);
    },
    async scan(bucket, prefix, max) {
      const all = [...objects.entries()]
        .filter(([k]) => k.startsWith(`${bucket}/${prefix}`))
        .map(([k, o]) => ({ key: k.slice(bucket.length + 1), bytes: o.bytes.byteLength, at: o.at ?? new Date() }));
      return { items: all.slice(0, max), more: all.length > max };
    },
    keys(bucket) {
      return [...objects.keys()].filter((k) => k.startsWith(`${bucket}/`)).map((k) => k.slice(bucket.length + 1));
    },
    browserPut(url, body, h, now = new Date()) {
      const u = new URL(url.split("#")[0]!);
      const ok = verifyPresigned(CREDS, { method: "PUT", url: u.toString(), headers: { "content-type": h.type, "content-length": String(h.length ?? body.byteLength) }, now });
      if (ok !== "ok") return 403;
      if ((h.length ?? body.byteLength) !== body.byteLength) return 400;
      const at = pathOf(u);
      if (!at) return 404;
      objects.set(id(at.bucket, at.key), { bytes: body.slice(), type: h.type, at: new Date() });
      return 200;
    },
    browserGet(url, now = new Date()) {
      if (publicBase && url.startsWith(`${publicBase}/`)) {
        const o = objects.get(id("pub", url.slice(publicBase.length + 1)));
        return o ? { status: 200, bytes: o.bytes, type: o.type } : { status: 404 };
      }
      const u = new URL(url);
      const ok = verifyPresigned(CREDS, { method: "GET", url, headers: {}, now });
      if (ok !== "ok") return { status: 403 };
      const at = pathOf(u);
      const o = at ? objects.get(id(at.bucket, at.key)) : undefined;
      return o ? { status: 200, bytes: o.bytes, type: o.type } : { status: 404 };
    },
  };
}
