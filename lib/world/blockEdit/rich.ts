/** [글] 블록의 굵게 · 색(W9-④) — 글은 보통 글 칸에서 고치고, 서식은 고른 자리에 칠해요. 자리는 자바스크립트 글자 수(UTF-16)예요 */
import type { Rich, RichColor } from "../engine/blocks";

const alike = (a: Rich, b: Rich) => (a.b === true) === (b.b === true) && a.c === b.c;
/** 이웃한 같은 서식끼리 합치고 빈 조각은 빼요 */
export function tidy(l: readonly Rich[]): Rich[] {
  const out: Rich[] = [];
  for (const r of l) {
    if (!r.t) continue;
    const last = out.at(-1);
    if (last && alike(last, r)) out[out.length - 1] = { ...last, t: last.t + r.t };
    else out.push(r);
  }
  return out;
}
/** [from, to) 자리의 조각들 */
export function slice(l: readonly Rich[], from: number, to: number): Rich[] {
  let at = 0;
  return l.flatMap((r) => {
    const [a, b] = [Math.max(from, at), Math.min(to, at + r.t.length)];
    const got = a < b ? [{ ...r, t: r.t.slice(a - at, b - at) }] : [];
    at += r.t.length;
    return got;
  });
}
/** 글이 바뀌었을 때 — 앞뒤로 그대로인 자리의 서식은 남고, 새로 쓴 글자는 바로 앞 글자의 서식을 따라가요 */
export function retext(l: readonly Rich[], next: string): Rich[] {
  const was = l.map((r) => r.t).join("");
  if (was === next) return [...l];
  let a = 0;
  while (a < was.length && a < next.length && was[a] === next[a]) a++;
  let z = 0;
  while (z < was.length - a && z < next.length - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++;
  const near = a > 0 ? slice(l, a - 1, a)[0] : slice(l, 0, 1)[0];
  const { t: _t, ...look } = near ?? { t: "" };
  void _t;
  return tidy([...slice(l, 0, a), { ...look, t: next.slice(a, next.length - z) }, ...slice(l, was.length - z, was.length)]);
}
/** 고른 자리에 칠하기 — 이미 다 그 서식이면 벗겨요. null = 서식 모두 지우기 */
export function paint(l: readonly Rich[], from: number, to: number, how: { b: true } | { c: RichColor } | null): Rich[] {
  const mid = slice(l, from, to);
  const all = how !== null && mid.length > 0 && mid.every((r) => ("b" in how ? r.b === true : r.c === how.c));
  const one = (r: Rich): Rich => {
    if (how === null) return { t: r.t };
    if ("b" in how) return { t: r.t, ...(all ? {} : { b: true as const }), ...(r.c ? { c: r.c } : {}) };
    return { t: r.t, ...(r.b ? { b: true as const } : {}), ...(all ? {} : { c: how.c }) };
  };
  return tidy([...slice(l, 0, from), ...mid.map(one), ...slice(l, to, Infinity)]);
}
