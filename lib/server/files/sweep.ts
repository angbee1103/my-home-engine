import "server-only";
import { TEMP_KEEP } from "@/lib/config/limits";
import type { Db } from "../db";
import type { Store } from "../storage";
import { allKeys, tmpKey, type FileState } from "./keys";

/**
 * 오래된 안 붙은 파일 정리(D8 3-2 · 6-1 5번 · X1-15 · D7 S18) — 날마다 도는 일(B14)이 불러요.
 *
 * 지우는 것: `TEMP_KEEP`이 지난 **올리다 만 것(uploading)** · **끝내 안 붙은 것(temp)** — 줄과 저장소의 파일(임시 자리 · 갈래 전부).
 * 안 지우는 것: 쓰던 글에 든 사진(draft — 그 쓰던 글이 지워질 때 같이) · 글 · 꾸밈 · 디데이 · 얼굴(붙은 곳이 지워질 때 같이).
 * 한 번에 `limit`개씩(서버 시간 안에서 — 다 못 하면 다음 날 이어서). 줄을 먼저 지우고 파일을 지워요(파일 지우기가 실패해도
 * 줄이 없는 파일은 "떠도는 파일" 정리가 다시 찾아요 — B14).
 */
export async function sweepLooseFiles(sql: Db, store: Store, now: Date, limit = 200): Promise<{ rows: number; objects: number }> {
  const before = new Date(now.getTime() - TEMP_KEEP.hours * 3600_000);
  const gone = (await sql`
    delete from app.files
    where id in (select id from app.files where state in ('uploading', 'temp') and created_at < ${before}::timestamptz order by created_at limit ${limit})
    returning id, state, type, variants`) as unknown as Record<string, unknown>[];
  let objects = 0;
  for (const r of gone) {
    const f = { id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [] };
    const keys = [...(f.state === "uploading" ? [] : allKeys(f)), ...(tmpKey(f.id) ? [tmpKey(f.id)!] : [])];
    for (const k of keys) {
      await store.remove(k.bucket, [k.key]).catch(() => undefined);
      objects++;
    }
  }
  return { rows: gone.length, objects };
}
