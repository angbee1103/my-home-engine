/**
 * 행동 횟수(W5-③-가 · 기획서 2장 · F장 · 시안 World-Set `acts` · `refill` · `refillH` · D6b 6장 · D11 6 · 7장 · D11-W5-3 4장).
 *
 * - 종류는 조사 · 탐색 · 제작 · 키우기 · 훈련 · 회복(★ ACTS · 회복은 2027-01-02 확정 — 상태 셋을 합쳐서 하나 · 전투 안과 밖을 합쳐서). 세계 설정의 수 = 하루 가득(0 = 무제한).
 * - 가득 = 세계 설정의 수 + 걸린 효과 "행동 횟수 +N"(오늘 하루 · 실제 시간 · 다음 스토리 · 영구 — 걸린 효과 줄) + 특성. 캐릭터에는 **쓴 수**만 적어요.
 *   그래서 "+N" 효과가 걸리는 순간 남은 수도 N 늘고, 효과가 끝나면 줄어요.
 * - **무제한은 세계 설정이 0일 때뿐이에요**(늘 null로). 정한 횟수가 효과로 깎여 0이 된 것은 "0 / 0" — 막혀요(확인 고침 2027-01-02 · D11-W9-5 16장).
 * - **볼 때 채우기**(D11-W0-4 4-5): 캐릭터를 실을 때 마지막으로 채운 기준(at)이 지금 기준과 다르면 쓴 수를 비워요.
 *   세계 일차 기준이면 기준 = 일차 번호라, 두 방이 같이 일차를 넘겨도 · GM이 일차를 낮췄다 올려도 한 번만 채워져요(R25 · D11 6장 · D11-W5-3 9장 4번).
 * - DB도 시계도 몰라요 — 지금 기준(at)은 부르는 쪽이 셈해서 넘겨요(refillKey).
 */
import { ACTS } from "./effects";
import { sumOf } from "./sheet";
import type { SysKey } from "../keys";
import type { Kit, Sheet } from "./types";

export type ActKind = (typeof ACTS)[number];
/** 그 행동 횟수가 기대는 시스템(꺼져 있으면 세지 않아요 — 시안 "횟수를 셀 시스템이 꺼져 있어요" · 훈련 = 성장) */
export const ACT_SYS: Record<ActKind, SysKey> = { search: "search", explore: "explore", craft: "craft", farm: "farm", train: "growth", heal: "heal" };
export const isAct = (k: unknown): k is ActKind => typeof k === "string" && (ACTS as readonly string[]).includes(k);

const H = 3_600_000;
/** 실제 하루의 날짜(한국 시각 · h시에 바뀜) — "2026-12-20" */
export const realDay = (now: number, h: number, tz = 9): string => new Date(now + (tz - h) * H).toISOString().slice(0, 10);
/** 다음 h시(한국 시각 — "오늘 하루" 효과가 끝나는 때 · 실제 하루 기준으로 채워지는 때) */
export function nextEdge(now: number, h: number, tz = 9): number {
  const shift = (tz - h) * H;
  const day = Math.floor((now + shift) / (24 * H));
  return (day + 1) * 24 * H - shift;
}

/** 채우는 기준의 규칙(세계 설정 › 캐릭터 규칙 › 행동 횟수) */
export type RefillRules = { refill: "day" | "gm" | "both"; refillH: number; refillBase: "real" | "day" };
/** 지금 기준 — GM만 채우는 세계는 null(저절로 안 채워져요) */
export function refillKey(r: RefillRules, now: number, day: number): string | null {
  if (r.refill === "gm") return null;
  return r.refillBase === "day" ? `d:${day}` : `r:${realDay(now, r.refillH)}`;
}
/** 기준 a보다 b가 뒤인가(같은 갈래끼리만 — 세계 일차는 수로 · 실제 하루는 날짜 글로) */
function later(a: string, b: string): boolean {
  if (a.startsWith("d:") && b.startsWith("d:")) return Number(b.slice(2)) > Number(a.slice(2));
  return b > a;
}
/**
 * 실을 때 채우기 — 기준이 **앞으로** 갔을 때만 한 번(쓴 것이 하나도 없으면 아무것도 안 해요 · 쓸 때 기준을 적어요).
 * - GM이 일차를 낮추면 안 채워지고 기준도 그대로라, 다시 올려도 같은 일차에서는 또 안 채워져요(R25 · D11-W5-3 9장 4번).
 * - 기준의 갈래(실제 하루 ↔ 세계 일차)가 바뀐 뒤 처음 보면 채우지 않고 기준만 새로 적어요("바꾸는 순간에는 채우지 않고 다음 기준 때부터" — D11 7장 끝)
 */
export function refillActs(s: Sheet, key: string | null): Sheet {
  const a = s.acts;
  if (!key || !a || a.at === key || !Object.values(a.used).some((n) => (n ?? 0) > 0)) return s;
  if (!a.at) return { ...s, acts: { used: {}, at: key } };
  if (a.at.slice(0, 2) !== key.slice(0, 2)) return { ...s, acts: { used: a.used, at: key } };
  if (!later(a.at, key)) return s;
  return { ...s, acts: { used: {}, at: key } };
}

/** 그 종류의 하루 가득(null = 무제한 — 세계 설정이 0 · 효과가 걸려도 무제한). 효과로 깎여 0이 될 수 있어요 */
export function actMax(s: Sheet, kit: Kit, k: ActKind): number | null {
  const base = kit.rules.acts?.[k] ?? 0;
  if (!base) return null;
  return Math.max(0, base + Math.round(sumOf(s, kit, "act_max", k).n));
}
/** 남은 수(null = 무제한) */
export function actLeft(s: Sheet, kit: Kit, k: ActKind): number | null {
  const max = actMax(s, kit, k);
  if (max === null) return null;
  return Math.max(0, max - (s.acts?.used[k] ?? 0));
}
/** n번 써요 — 모자라면 null(아무것도 안 바뀜). 무제한이면 그대로 */
export function spendAct(s: Sheet, kit: Kit, k: ActKind, n: number): Sheet | null {
  const left = actLeft(s, kit, k);
  if (left === null || n <= 0) return s;
  if (left < n) return null;
  const used = s.acts?.used ?? {};
  // 기준은 앞으로만 — GM이 일차를 낮춘 사이에 써도 기준이 뒤로 안 가요(그래야 다시 올렸을 때 또 안 채워져요)
  const old = s.acts?.at ?? "";
  const now = kit.actAt ?? "";
  const at = !now ? old : !old || old.slice(0, 2) !== now.slice(0, 2) || later(old, now) ? now : old;
  return { ...s, acts: { used: { ...used, [k]: (used[k] ?? 0) + n }, at } };
}
/** 그 종류(또는 모두)를 가득 채워요(효과 "행동 횟수 채우기" · GM 채우기) — 바뀐 것이 없으면 그대로 */
export function fillAct(s: Sheet, k: ActKind | "all"): Sheet {
  const used = s.acts?.used ?? {};
  const keys = k === "all" ? Object.keys(used) : [k];
  if (!keys.some((x) => (used[x] ?? 0) > 0)) return s;
  const next = { ...used };
  for (const x of keys) delete next[x];
  return { ...s, acts: { used: next, at: s.acts?.at ?? "" } };
}
/**
 * 그 종류를 n번 채워요(GM 채우기 — D11-W5-3 14장) — 쓴 수에서 빼요(0 밑으로는 안 가서 하루 끝을 못 넘어요). "full" = 가득.
 * 바뀐 것이 없으면 그대로
 */
export function giveAct(s: Sheet, k: ActKind, n: number | "full"): Sheet {
  if (n === "full") return fillAct(s, k);
  const used = s.acts?.used ?? {};
  const was = used[k] ?? 0;
  const next = Math.max(0, was - n);
  if (next === was) return s;
  const out = { ...used };
  if (next) out[k] = next;
  else delete out[k];
  return { ...s, acts: { used: out, at: s.acts?.at ?? "" } };
}
/** [잃기 · 행동 횟수] — 남은 수보다 많으면 남은 만큼만. took = 실제로 줄어든 수(무제한이면 0) */
export function loseAct(s: Sheet, kit: Kit, k: ActKind, want: number): { s: Sheet; took: number } {
  const took = Math.min(actLeft(s, kit, k) ?? 0, want);
  return took > 0 ? { s: spendAct(s, kit, k, took) ?? s, took } : { s, took: 0 };
}
/** [얻기 · 행동 횟수] — 쓴 수에서 돌려줘요(하루 끝을 못 넘음). got = 실제로 돌아온 수(무제한 · 이미 가득이면 0) */
export function backAct(s: Sheet, kit: Kit, k: ActKind, want: number): { s: Sheet; got: number } {
  const was = actLeft(s, kit, k);
  if (was === null || want <= 0) return { s, got: 0 };
  // 가득이 효과로 줄어서 쓴 수가 더 많을 수도 있어요 — 넘친 몫부터 돌려주면 남은 수가 그대로라, 가득을 쓴 것으로 보고 돌려줘요
  const max = actMax(s, kit, k)!;
  const used = Math.min(s.acts?.used[k] ?? 0, max);
  const got = Math.min(used, want);
  return got > 0 ? { s: giveAct(s, k, (s.acts?.used[k] ?? 0) - used + got), got } : { s, got: 0 };
}
/** 남은 수를 종류마다(무제한인 종류는 빼요) — 상태 칸 · 진입 줄(주인 · GM 쪽만 — P5) */
export function actsView(s: Sheet, kit: Kit, on: (k: ActKind) => boolean): { k: ActKind; left: number; max: number }[] {
  return ACTS.flatMap((k) => {
    if (!on(k)) return [];
    const max = actMax(s, kit, k);
    return max !== null ? [{ k, left: Math.max(0, max - (s.acts?.used[k] ?? 0)), max }] : [];
  });
}
