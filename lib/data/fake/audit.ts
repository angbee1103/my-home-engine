/**
 * 가짜 문 — 관리 기록(D3 4장 · 25 문서 6장 B3 · 9장 ①).
 *
 * - 누가 · 언제 · 무슨 일 · 무엇에(그때의 이름 글자)를 한 줄씩 덧붙여요. 고치거나 지우는 길은 없어요.
 *   서버(lib/server/audit.ts)와 같은 일 이름(AUDIT_ACTIONS) · 같은 칸이에요.
 * - 코드(다시 정하기 · 비밀번호) · 비밀번호 · 글 내용 · 접속한 곳은 적지 않아요.
 * - 보는 사람은 **주인만**(audit.view). 제어판 › 휴지통 · 백업 › [백업] 탭에 "백업 기록"과 같은 모양의 목록으로 보여요(AUDIT_SHOW줄).
 */

import { can, isOk } from "@/lib/auth/can";
import type { AuditAction } from "@/lib/config/keys";
import { AUDIT_SHOW } from "@/lib/config/limits";
import type { AuditItem, FakeDb, Result } from "../types";
import { FORBIDDEN } from "./read";
import { getDb } from "./store";
import { currentViewer, nicknameOf } from "./targets";

/** 한 줄 덧붙이기(문의 `mutate` 안에서 불러요 — 그 일이 없던 일이 되면 기록도 같이) */
export function noteAudit(db: FakeDb, actorId: string | null, action: AuditAction, target: { kind: string; label: string | null } | null, meta: Record<string, unknown> = {}): void {
  const last = db.audit_log.reduce((n, r) => Math.max(n, Number(r.id) || 0), 0);
  db.audit_log.push({
    id: String(last + 1),
    at: new Date().toISOString(),
    actor_id: actorId,
    actor_name: nicknameOf(db, actorId),
    action,
    target_kind: target?.kind ?? null,
    target_label: target?.label ?? null,
    meta,
  });
}

/** 관리 기록(주인만) — 최근 것부터 AUDIT_SHOW줄 */
export async function audit_list(): Promise<Result<AuditItem[]>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "audit.view"))) return FORBIDDEN;
  const rows = [...d.audit_log].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, AUDIT_SHOW);
  return { ok: true, data: structuredClone(rows.map((r) => ({ id: r.id, at: r.at, by_name: r.actor_name, action: r.action, target: r.target_label, meta: r.meta }))) };
}
