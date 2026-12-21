import "server-only";
import { createHash } from "node:crypto";
import { presignUrl, sha256Hex, signHeaders, UNSIGNED, type Creds } from "./sigv4";
import type { BucketRole, Got, PutOptions, ScanItem, Store } from "./types";

/**
 * R2(S3 길)로 저장소를 다뤄요(D10-B5 · R2 공식 문서 2026-12-10 확인: 잠깐 쓰는 주소 = GET · PUT · HEAD · DELETE · 1초 ~ 7일 ·
 * 서명에 묶은 Content-Type은 지켜져요 · 지역 값은 "auto" · 주소는 https://<계정 번호>.r2.cloudflarestorage.com/<통>/<자리>).
 *
 * - 열쇠는 서버 환경 값에만 있어요. 브라우저에는 잠깐 쓰는 주소만 가요.
 * - 서버가 보내는 요청은 몸의 지문까지 서명해요(UNSIGNED는 몸 없는 요청만).
 * - 저장소가 낸 오류 글은 바깥으로 안 내보내요(종류 · 상태 번호만 오류에 — S12).
 */

export type R2Config = {
  endpoint: string;
  creds: Creds;
  buckets: Record<BucketRole, string>;
  /** 공개 통의 고정 주소(끝에 / 없이) — 없으면 null */
  publicBase: string | null;
};

export class StorageError extends Error {
  constructor(
    readonly op: string,
    readonly status: number,
  ) {
    super(`storage ${op} failed (${status})`);
    this.name = "StorageError";
  }
}

const md5b64 = (b: Uint8Array) => createHash("md5").update(b).digest("base64");

export function r2Store(cfg: R2Config, fetchImpl: typeof fetch = fetch): Store {
  const path = (bucket: BucketRole, key: string) => `/${cfg.buckets[bucket]}/${key}`;

  async function send(op: string, method: string, p: string, opt: { query?: [string, string][]; headers?: Record<string, string>; body?: Uint8Array } = {}): Promise<Response> {
    const payloadHash = opt.body ? sha256Hex(opt.body) : method === "GET" || method === "HEAD" || method === "DELETE" ? sha256Hex("") : UNSIGNED;
    const { url, headers } = signHeaders(cfg.creds, { method, base: cfg.endpoint, path: p, query: opt.query, headers: opt.headers, payloadHash, date: new Date() });
    const res = await fetchImpl(url, { method, headers, body: opt.body as BodyInit | undefined, redirect: "error", cache: "no-store" });
    return res;
  }

  return {
    presignPut(bucket, key, opt) {
      return presignUrl(cfg.creds, {
        method: "PUT",
        base: cfg.endpoint,
        path: path(bucket, key),
        date: opt.date,
        expires: opt.ttlSec,
        headers: { "content-type": opt.type, "content-length": String(opt.bytes) },
      });
    },
    presignGet(bucket, key, opt) {
      return presignUrl(cfg.creds, { method: "GET", base: cfg.endpoint, path: path(bucket, key), date: opt.date, expires: opt.ttlSec });
    },
    publicUrl(key) {
      return cfg.publicBase ? `${cfg.publicBase}/${key.split("/").map(encodeURIComponent).join("/")}` : null;
    },
    async get(bucket, key, max): Promise<Got | null> {
      const res = await send("get", "GET", path(bucket, key));
      if (res.status === 404) return null;
      if (!res.ok) throw new StorageError("get", res.status);
      const declared = Number(res.headers.get("content-length") ?? "NaN");
      if (Number.isFinite(declared) && declared > max) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
      // 크기를 모를 때도 max를 넘으면 멈춰요
      const reader = res.body?.getReader();
      if (!reader) return { bytes: new Uint8Array(0), type: res.headers.get("content-type") };
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        parts.push(value);
      }
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const p of parts) {
        bytes.set(p, at);
        at += p.byteLength;
      }
      return { bytes, type: res.headers.get("content-type") };
    },
    async put(bucket, key, bytes, opt: PutOptions) {
      const headers: Record<string, string> = { "content-type": opt.type, "content-md5": md5b64(bytes) };
      if (opt.disposition) headers["content-disposition"] = opt.disposition;
      if (opt.cacheControl) headers["cache-control"] = opt.cacheControl;
      const res = await send("put", "PUT", path(bucket, key), { headers, body: bytes });
      await res.body?.cancel().catch(() => undefined);
      if (!res.ok) throw new StorageError("put", res.status);
    },
    async copy(from, to) {
      // 베끼는 곳은 맨 앞에 '/'가 있어야 해요(R2 2023-06-16 바뀜) · 자리는 조각마다 인코딩
      const source = `/${cfg.buckets[from.bucket]}/${from.key.split("/").map(encodeURIComponent).join("/")}`;
      const res = await send("copy", "PUT", path(to.bucket, to.key), { headers: { "x-amz-copy-source": source, "x-amz-metadata-directive": "COPY" } });
      const text = await res.text().catch(() => "");
      // S3 꼴 저장소는 200인데 몸에 <Error>를 담아 답할 때가 있어요
      if (!res.ok || text.includes("<Error>")) throw new StorageError("copy", res.ok ? 500 : res.status);
    },
    async remove(bucket, keys) {
      // 한 장씩 지워요(지우기는 무료 · 파일 하나에 자리가 셋까지라 묶어 보낼 까닭이 적어요)
      for (const key of keys) {
        const res = await send("delete", "DELETE", path(bucket, key));
        await res.body?.cancel().catch(() => undefined);
        if (!res.ok && res.status !== 404) throw new StorageError("delete", res.status);
      }
    },
    async list(bucket, prefix, max) {
      const out: string[] = [];
      let token: string | null = null;
      while (out.length < max) {
        const query: [string, string][] = [
          ["list-type", "2"],
          ["prefix", prefix],
          ["max-keys", String(Math.min(1000, max - out.length))],
        ];
        if (token) query.push(["continuation-token", token]);
        const res = await send("list", "GET", `/${cfg.buckets[bucket]}`, { query });
        if (!res.ok) throw new StorageError("list", res.status);
        const xml = await res.text();
        for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) out.push(decodeXml(m[1]!));
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null) : null;
        if (!token) break;
      }
      return out.slice(0, max);
    },
    async scan(bucket, prefix, max) {
      const items: ScanItem[] = [];
      let token: string | null = null;
      let more = false;
      while (items.length < max) {
        const query: [string, string][] = [
          ["list-type", "2"],
          ["prefix", prefix],
          ["max-keys", String(Math.min(1000, max - items.length))],
        ];
        if (token) query.push(["continuation-token", token]);
        const res = await send("list", "GET", `/${cfg.buckets[bucket]}`, { query });
        if (!res.ok) throw new StorageError("list", res.status);
        const xml = await res.text();
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const block = m[1]!;
          const key = /<Key>([^<]*)<\/Key>/.exec(block)?.[1];
          if (key === undefined) continue;
          const bytes = Number(/<Size>(\d+)<\/Size>/.exec(block)?.[1] ?? "0");
          const when = Date.parse(/<LastModified>([^<]*)<\/LastModified>/.exec(block)?.[1] ?? "");
          items.push({ key: decodeXml(key), bytes: Number.isFinite(bytes) ? bytes : 0, at: new Date(Number.isFinite(when) ? when : Date.now()) }); // 때를 모르면 "방금"으로(떠도는 파일 정리가 안 지우게)
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null) : null;
        if (!token) break;
      }
      more = token !== null || items.length > max;
      return { items: items.slice(0, max), more };
    },
  };
}

function decodeXml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
