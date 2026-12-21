"use client";

/**
 * 관리 기록(백엔드 B3 · 25 문서 9장 ① · D3 4장) — 제어판 › 휴지통 · 백업 › [백업] 탭의 오른쪽 칸.
 * "백업 기록"과 같은 모양의 목록 한 칸이에요(새 모양을 지어내지 않음 · 줄 = 때 · 누가 / 무엇을).
 * 누가: 주인만(audit.view — 문이 한 번 더 봐요 · 공동 작성자는 스위치를 다 맡아도 안 보여요).
 */

import { Card } from "@/features/admin/home/parts";
import { audit_list } from "@/lib/data";
import type { AuditItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { AUDIT_TEXT as T } from "@/lib/text/audit";
import { stampText } from "@/lib/text/date";
import home from "@/features/admin/home/home.module.css";
import styles from "./trash.module.css";

export function AuditCard() {
  const q = useDoor<AuditItem[]>("audit_list", [], audit_list);
  const rows = q.data?.ok ? q.data.data : [];
  return (
    <Card title={T.title} testId="audit-card">
      {rows.length ? (
        rows.map((r) => (
          <div key={r.id} className={styles.chk} data-testid="audit-row">
            <span>
              {stampText(r.at)} · {r.by_name ?? (r.action === "daily.fail" ? T.system : T.gone)}
            </span>
            <span>{T.what(r.action, r.target, r.meta)}</span>
          </div>
        ))
      ) : (
        <p className={home.hint}>{T.empty}</p>
      )}
      <p className={home.hint} style={{ marginTop: 8 }}>
        {T.hint}
      </p>
    </Card>
  );
}
