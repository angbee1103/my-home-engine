import type { Sheet } from "../engine/types";

/**
 * 이 요청에서 플래그(그 캐릭터만)가 바뀌었거나 아이템이 줄어든 캐릭터 — 내보내기를 볼 사람(D11 9-3 "언제").
 * 플래그가 **켜진** 것도 봐요(W6-① 장면 10 — 들어가는 조건이 "추방 플래그 꺼져 있음"이면 켜질 때 안 맞게 돼요)
 */
export function changedChars(before: ReadonlyMap<string, Sheet>, after: ReadonlyMap<string, Sheet>, flags: ReadonlyMap<string, boolean>): string[] {
  const out = new Set<string>();
  const total = (s: Sheet) => {
    const m = new Map<string, number>();
    for (const b of s.bag) m.set(b.item, (m.get(b.item) ?? 0) + b.n);
    return m;
  };
  for (const [id, s] of after) {
    const b = before.get(id);
    if (!b || b === s) continue;
    const t0 = total(b);
    const t1 = total(s);
    for (const [item, n] of t0) if ((t1.get(item) ?? 0) < n) out.add(id);
  }
  for (const k of flags.keys()) {
    const at = k.split("@")[1];
    if (at && at !== "r" && !at.startsWith("r:")) out.add(at);
  }
  return [...out];
}
