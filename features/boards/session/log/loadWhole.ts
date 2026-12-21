/**
 * 로그 전체를 나눠 받아 하나로(백엔드 B9 · 24 문서 8장 ⑤) — 리플레이북 · 로그 편집처럼 줄이 다 있어야 하는 화면이 써요.
 * get_log(머리 + 앞쪽) → 남은 묶음을 LOG_CHUNK.perCall개씩 get_log_parts로 차례로. 답 모양은 get_log과 같아요(lines = 전부 · loaded = 전부).
 * 그 사이 로그가 다시 가져와지면(판이 다름) 처음부터 한 번 더 받아요.
 */

import { LOG_CHUNK } from "@/lib/config/limits";
import { get_log, get_log_parts, type LogDetail, type Result } from "@/lib/data";

export async function loadWholeLog(postId: string, retry = 1): Promise<Result<LogDetail>> {
  const r = await get_log(postId);
  if (!r.ok) return r;
  const head = r.data;
  const have = new Set(head.loaded);
  const lines = [...head.lines];
  for (;;) {
    const next = head.parts.filter((p) => !have.has(p.key)).map((p) => p.key).slice(0, LOG_CHUNK.perCall);
    if (!next.length) break;
    const p = await get_log_parts(postId, head.rev, next);
    if (!p.ok) return p.error === "blocked" && p.reason === "stale" && retry > 0 ? loadWholeLog(postId, retry - 1) : p;
    for (const x of p.data.parts) {
      have.add(x.key);
      lines.push(...x.lines);
    }
  }
  return { ok: true, data: { ...head, lines: lines.sort((a, b) => a.ord - b.ord), loaded: [...have] } };
}
