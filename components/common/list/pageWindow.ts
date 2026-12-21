/** 쪽 번호에 보일 번호 — 처음 · 끝 · 지금 쪽 둘레만, 사이를 건너뛴 곳은 null("…")(가로로 넘치지 않게) */

const AROUND = 1;

export function pageWindow(page: number, pages: number): (number | null)[] {
  const keep = new Set<number>([1, pages]);
  for (let n = page - AROUND; n <= page + AROUND; n++) if (n >= 1 && n <= pages) keep.add(n);
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push(null);
    out.push(n);
  });
  return out;
}
