import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { Db, Tx } from "../db";
import { viewerOfRow } from "../session";

type Raw = Record<string, unknown>;

/** 받을 사람들을 권한 함수의 사람으로(그 사람으로 묻기 — 통과표 없음 · 로그인 유지와 상관없음) */
export async function viewersOf(tx: Tx | Db, ids: readonly string[]): Promise<Map<string, Viewer>> {
  const want = [...new Set(ids.filter(Boolean))];
  if (!want.length) return new Map();
  const rows = (await tx`
    select m.id, m.role, h.delegates from app.members m left join app.home_private h on true where m.id = any(${want})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, viewerOfRow(r.id as string, r.role as string, r.delegates)]));
}

