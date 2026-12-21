import "server-only";
import { storageEnv } from "../env";
import { r2Store } from "./r2";
import type { Store } from "./types";

export type { BucketRole, ScanItem, Store } from "./types";

/**
 * 서버의 저장소 연결(D10-B5) — 문은 `ctx.store()`로만 받아요(필요한 문만 부르고, 값이 없으면 그때 오류).
 * 값이 빠졌으면 StorageMissing을 던져요(문 틀이 "서버 오류" 한 가지 답으로 바꿔요 — 값 이름은 서버 기록에만).
 */
export class StorageMissing extends Error {
  constructor() {
    super("storage env missing");
    this.name = "StorageMissing";
  }
}

let client: Store | null = null;

export function storage(): Store {
  if (client) return client;
  const env = storageEnv();
  if (!env) throw new StorageMissing();
  client = r2Store({
    endpoint: env.endpoint,
    creds: { accessKeyId: env.accessKeyId, secretAccessKey: env.secretAccessKey, region: env.region, service: "s3" },
    buckets: { pub: env.bucketPublic, priv: env.bucketPrivate },
    publicBase: env.publicBase,
  });
  return client;
}

/** 시험에서만: 시험용 저장소를 끼워 넣어요 */
export function _setStorageForTests(next: Store | null): void {
  client = next;
}
