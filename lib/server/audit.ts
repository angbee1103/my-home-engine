import "server-only";
import type { AuditAction } from "@/lib/config/keys";
import type { Tx } from "./db";

/**
 * 관리 기록을 쓰는 길 하나(D3 4장 · D10-B1 ⑳ · 25 문서 6장 B3) — 쓰기 문이 자기 거래 안에서 불러요.
 *
 * - 문의 거래 안에서 쓰니까, 그 문이 거절 · 오류로 없던 일이 되면 기록도 같이 없던 일이에요(반쯤 된 기록이 없어요).
 * - 한 사람의 이름은 **그때의 닉네임**을 같은 물음 안에서 읽어 적어요(나가도 기록은 남아요). 무엇에도 그때의 이름 글자.
 * - 적지 않는 것: 다시 정하기 코드 · 비밀번호 · 글 내용 · 접속한 곳(D3 4장). meta에는 역할의 앞뒤 · 바뀐 칸 이름 같은 짧은 값만.
 * - 표는 덧붙이기만 돼요(DB의 방아쇠가 고치기 · 지우기 · 비우기를 막아요 — 서버도 못 바꿔요 · Z8).
 * - 일 이름은 lib/config/keys.ts의 AUDIT_ACTIONS(배포 뒤 못 바꿈). 가짜 문은 lib/data/fake/audit.ts의 noteAudit — 같은 칸이에요.
 */
export async function writeAudit(
  tx: Tx,
  at: Date,
  actorId: string | null,
  action: AuditAction,
  target: { kind: string; label: string | null } | null,
  meta: Record<string, unknown> = {},
): Promise<void> {
  await tx`
    insert into app.audit_log (at, actor_id, actor_name, action, target_kind, target_label, meta)
    values (${at}::timestamptz, ${actorId}, (select nickname from app.members where id = ${actorId}), ${action},
            ${target?.kind ?? null}, ${target?.label ?? null}, ${tx.json(meta as never)})`;
}
