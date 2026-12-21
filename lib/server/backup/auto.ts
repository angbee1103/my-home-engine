import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { ENGINE_VERSION } from "@/lib/config/keys";
import { AUTO_BACKUP_EVERY, AUTO_BACKUP_KEEP } from "@/lib/config/limits";
import { canonical, takeSnapshot } from "../../../db/snapshot.mjs";
import type { Db, Tx } from "../db";
import type { Store } from "../storage";

/**
 * 자동 백업(백엔드 B15 · D8 5장 · X1-09 · R12 · CLAUDE.md 9장).
 *
 * - 파일 = 비공개 통의 `auto-backup/<번호>.json.gz` — 홈 백업 파일과 **같은 자료 묶음**(db/snapshot.mjs)을 눌러 담은 것.
 *   사진 원본은 안 넣어요(사진은 저장소에 그대로 있어요). 목록 = 표 app.auto_backups(언제 · 왜 · 크기만).
 * - **아무도 내려받지 못해요**(주인 포함 · S11). 주소를 만드는 길이 없어요 — 되돌리기(B15 ②)만 서버 안에서 읽어요.
 *   lib/server/files/keys.ts의 서명 길도 이 자리를 만들 수 없어요(f/ · d/ · tmp/만).
 * - 갈래마다 AUTO_BACKUP_KEEP개 · 개수 안이어도 만든 지 maxAgeDays가 지난 것은 목록과 저장소에서 같이 지워요(X1-09 · S20).
 * - 주마다 백업은 그사이 바뀐 것이 없으면 건너뛰어요(R12 — 자료의 지문 sha로 견줌).
 */

export type AutoKind = "weekly" | "before_import" | "before_update";
export type AutoMade = { id: string; at: string; bytes: number; sha: string } | { skipped: "same" | "not_due" };

const DAY = 86_400_000;
const KEEP: Record<AutoKind, number> = { weekly: AUTO_BACKUP_KEEP.weekly, before_import: AUTO_BACKUP_KEEP.beforeImport, before_update: AUTO_BACKUP_KEEP.beforeUpdate };

/** 자동 백업의 자리 — 번호는 서버가 만든 글자만(다른 자리로 새지 않게) */
export const AUTO_PREFIX = "auto-backup/";
const AUTO_KEY = /^auto-backup\/[A-Za-z0-9_-]{8,80}\.json\.gz$/;
export const autoKey = (id: string): string | null => (/^[A-Za-z0-9_-]{8,80}$/.test(id) ? `${AUTO_PREFIX}${id}.json.gz` : null);

/** 자료 묶음을 자동 백업 파일 하나로(눌러 담음) — 빌드의 "업데이트 직전 백업"(scripts/db/autoBackup.mjs)도 같은 모양 */
export function packAuto(kind: AutoKind, made_at: string, home_id: string, data: Record<string, unknown>): { bytes: Uint8Array; sha: string } {
  const sha = createHash("sha256").update(canonical(data)).digest("hex");
  const body = JSON.stringify({ v: 1, kind, made_at, home_id, engine: ENGINE_VERSION, sha, data });
  return { bytes: new Uint8Array(gzipSync(Buffer.from(body, "utf8"), { level: 6 })), sha };
}

/** 한 순간의 모습으로 자료 묶음을 읽어요(거래 밖에서 부를 때 — 읽는 동안 다른 쓰기가 끼어도 반만 섞이지 않게 · R22) */
export async function snapshotOnce(db: Db): Promise<Awaited<ReturnType<typeof takeSnapshot>>> {
  let out!: Awaited<ReturnType<typeof takeSnapshot>>;
  await db.begin("isolation level repeatable read read only", async (tx) => {
    out = await takeSnapshot(tx);
  });
  return out;
}

/**
 * 자동 백업 하나를 만들어요 — 저장소에 먼저 올리고(실패하면 줄도 안 생겨요) 목록에 한 줄 · 그 갈래의 정리.
 * weekly는 `onlyIfDue`면 때가 됐을 때만 · 바뀐 것이 없으면 건너뛰어요.
 */
export async function makeAutoBackup(db: Db, store: Store, kind: AutoKind, now: Date, opt: { onlyIfDue?: boolean } = {}): Promise<AutoMade> {
  if (kind === "weekly" && opt.onlyIfDue) {
    const [last] = (await db`select at, sha from app.auto_backups where kind = 'weekly' order by at desc limit 1`) as unknown as { at: Date; sha: string }[];
    if (last && now.getTime() - new Date(last.at).getTime() < AUTO_BACKUP_EVERY.everyDays * DAY) return { skipped: "not_due" };
    const snap = await snapshotOnce(db);
    const made_at = now.toISOString();
    const packed = packAuto(kind, made_at, snap.home_id, snap.data);
    // 바뀐 것이 없으면(가장 새 자동 백업과 지문이 같음) 건너뛰어요 — 다만 남은 주마다 백업이 곧 지워질 만큼 오래됐으면 새로
    const [newest] = (await db`select sha from app.auto_backups order by at desc limit 1`) as unknown as { sha: string }[];
    const fresh = last && now.getTime() - new Date(last.at).getTime() < AUTO_BACKUP_EVERY.freshDays * DAY;
    if (newest && newest.sha === packed.sha && fresh) return { skipped: "same" };
    return put(db, store, kind, now, made_at, packed);
  }
  const snap = await snapshotOnce(db);
  const made_at = now.toISOString();
  return put(db, store, kind, now, made_at, packAuto(kind, made_at, snap.home_id, snap.data));
}

async function put(db: Db, store: Store, kind: AutoKind, now: Date, made_at: string, packed: { bytes: Uint8Array; sha: string }): Promise<AutoMade> {
  const id = randomBytes(15).toString("base64url");
  const key = autoKey(id)!;
  await store.put("priv", key, packed.bytes, { type: "application/gzip" });
  try {
    await db`insert into app.auto_backups (id, kind, at, bytes, sha, engine) values (${id}, ${kind}, ${made_at}::timestamptz, ${packed.bytes.byteLength}, ${packed.sha}, ${ENGINE_VERSION})`;
  } catch (e) {
    await store.remove("priv", [key]).catch(() => undefined);
    throw e;
  }
  await pruneAutoBackups(db, store, now);
  return { id, at: made_at, bytes: packed.bytes.byteLength, sha: packed.sha };
}

/**
 * 갈래마다 개수 · 나이를 넘은 자동 백업을 목록과 저장소에서 지워요(X1-09 · S20). 날마다 도는 일도 불러요(새로 안 만든 날에도 나이가 차니까).
 * 줄을 먼저 지우고 파일을 지워요 — 파일 지우기가 실패해도 목록에는 안 보여요(남은 파일은 다음 날 다시 지워요: orphanAutoKeys).
 */
export async function pruneAutoBackups(db: Db | Tx, store: Store, now: Date): Promise<number> {
  const rows = (await db`select id, kind, at from app.auto_backups order by kind, at desc, id`) as unknown as { id: string; kind: AutoKind; at: Date }[];
  const seen: Record<string, number> = {};
  const gone: string[] = [];
  for (const r of rows) {
    const n = (seen[r.kind] = (seen[r.kind] ?? 0) + 1);
    const old = now.getTime() - new Date(r.at).getTime() > AUTO_BACKUP_KEEP.maxAgeDays * DAY;
    if (n > (KEEP[r.kind] ?? 0) || old) gone.push(r.id);
  }
  if (!gone.length) return 0;
  await db`delete from app.auto_backups where id = any(${gone})`;
  const keys = gone.map(autoKey).filter((k): k is string => !!k);
  await store.remove("priv", keys).catch(() => undefined);
  return gone.length;
}

/** 저장소의 auto-backup/ 가운데 목록에 줄이 없는 것(지우기가 실패했거나 · 빌드의 백업이 줄을 못 적음) — 만든 지 graceAt보다 오래된 것만 */
export async function orphanAutoKeys(db: Db, items: { key: string; at: Date }[], graceAt: Date): Promise<string[]> {
  // 우리가 만드는 모양(auto-backup/<번호>.json.gz)만 — 그 밖의 모양은 이 일이 안 건드려요(D10-B14 219 · Z43)
  const cands = items.filter((it) => AUTO_KEY.test(it.key) && it.at.getTime() < graceAt.getTime());
  if (!cands.length) return [];
  const ids = cands.map((it) => it.key.slice(AUTO_PREFIX.length).replace(/\.json\.gz$/, ""));
  const have = new Set(((await db`select id from app.auto_backups where id = any(${ids})`) as unknown as { id: string }[]).map((r) => r.id));
  return cands.filter((_, i) => !have.has(ids[i]!)).map((it) => it.key);
}
