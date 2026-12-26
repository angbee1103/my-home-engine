/** 캐릭터 상태 표의 변이 · 광기 · 도달 칸(0047)을 읽는 함수 — 서버가 실을 때와 백업에서 들일 때 같이 써요(W8-②-나). 모양이 다른 것은 버려요 */
import type { MadRow, MutRow, Sheet } from "./engine/types";
import { BARS, type BarKey } from "./keys";
import { MAD, REACH } from "./limits";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const time = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
export function mutOf(v: unknown): MutRow | null {
  const r = obj(v);
  return r && (BARS as readonly unknown[]).includes(r.bar) && time(r.from) && time(r.until) ? { bar: r.bar as BarKey, from: r.from, until: r.until } : null;
}
export function madsIn(v: unknown): MadRow[] {
  return (Array.isArray(v) ? v.slice(0, MAD.each) : []).flatMap((x): MadRow[] => {
    const r = obj(x);
    if (!r || typeof r.mad !== "string" || !ID.test(r.mad) || !time(r.from) || !(r.left === null || (Number.isInteger(r.left) && (r.left as number) >= 1)) || !(r.until === null || time(r.until))) return [];
    return [{ mad: r.mad, left: r.left as number | null, from: r.from, until: r.until as number | null, at: Number(r.at) || 0 }];
  });
}
export const metIn = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, REACH.max) : []);
/** 마지막으로 선을 본 때의 막대 — 없으면(지금과 같음) 지금 막대 */
export function chkIn(v: unknown, bars: Sheet["bars"]): Readonly<Record<BarKey, number>> {
  const r = obj(v);
  return r && BARS.every((k) => time(r[k])) ? { hp: r.hp as number, pol: r.pol as number, men: r.men as number } : bars;
}
