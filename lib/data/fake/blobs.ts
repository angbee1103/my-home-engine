/**
 * 가짜 사진 저장소(R2 흉내) — 올린 사진의 내용을 이 브라우저의 IndexedDB에 둬요(23 문서 7장 4번).
 *
 * - 저장소 · 서버로는 아무것도 안 가요. 다른 기기에서는 안 보여요(백엔드부터 보여요).
 * - IndexedDB를 못 쓰는 곳(사생활 보호 모드 · 시험)은 메모리에만 둬요 — 모든 접근은 try/catch로 감싸요.
 * - 보기 주소(blob:)는 한 번 만들면 이 탭이 닫힐 때까지 다시 써요(같은 사진을 다시 안 읽게).
 */

import { LOCAL_KEYS } from "@/lib/config/keys";

const STORE = "blobs";
const memory = new Map<string, Blob>();
const urls = new Map<string, string>();

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(LOCAL_KEYS.fakeFiles.name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | null): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      let out: T | undefined;
      if (req) req.onsuccess = () => (out = req.result);
      t.oncomplete = () => {
        db.close();
        resolve(out);
      };
      t.onerror = t.onabort = () => {
        db.close();
        resolve(undefined);
      };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

export async function putBlob(id: string, blob: Blob): Promise<void> {
  memory.set(id, blob);
  await tx("readwrite", (s) => s.put(blob, id));
}

export async function getBlob(id: string): Promise<Blob | null> {
  const m = memory.get(id);
  if (m) return m;
  const b = await tx<Blob>("readonly", (s) => s.get(id));
  if (b instanceof Blob) {
    memory.set(id, b);
    return b;
  }
  return null;
}

export async function deleteBlobs(ids: string[]): Promise<void> {
  for (const id of ids) {
    memory.delete(id);
    const u = urls.get(id);
    if (u) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        /* 이미 사라짐 */
      }
      urls.delete(id);
    }
  }
  if (ids.length) await tx("readwrite", (s) => {
    for (const id of ids.slice(0, -1)) s.delete(id);
    return s.delete(ids[ids.length - 1]!);
  });
}

export async function clearBlobs(): Promise<void> {
  memory.clear();
  for (const u of urls.values()) {
    try {
      URL.revokeObjectURL(u);
    } catch {
      /* 이미 사라짐 */
    }
  }
  urls.clear();
  await tx("readwrite", (s) => s.clear());
}

/** 그 사진의 보기 주소(없으면 null) */
export async function blobUrl(id: string): Promise<string | null> {
  const cached = urls.get(id);
  if (cached) return cached;
  const b = await getBlob(id);
  if (!b) return null;
  try {
    const u = URL.createObjectURL(b);
    urls.set(id, u);
    return u;
  } catch {
    return null;
  }
}
