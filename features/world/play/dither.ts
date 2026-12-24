/** 레트로 고리의 끝 — 차오른 자리 바로 뒤 조금만 2px 바둑판으로 흩어요(68×68 · 고리 안쪽 22 ~ 바깥 32). 테두리는 매끈한 원이 위에 덮어요 */
const CELL = 2, SIZE = 68, MID = SIZE / 2, IN = 22, OUT = 32, SPAN = 5, FULL = 100;

export function ditherOf(v: number): string {
  if (v <= 0 || v >= FULL) return "";
  const end = Math.min(v + SPAN, FULL);
  let d = "";
  for (let y = 0; y < SIZE; y += CELL)
    for (let x = (y / CELL) % 2 ? CELL : 0; x < SIZE; x += CELL * 2) {
      const dx = x + CELL / 2 - MID, dy = y + CELL / 2 - MID, far = Math.hypot(dx, dy);
      if (far <= IN || far >= OUT) continue;
      const at = ((Math.atan2(dx, -dy) / (2 * Math.PI)) * FULL + FULL) % FULL;
      if (at >= v && at < end) d += `M${x} ${y}h${CELL}v${CELL}h-${CELL}z`;
    }
  return d;
}
