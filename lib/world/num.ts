/** 숫자 칸에 적은 글자 → 보여 줄 글자와 넣을 값(아직 못 넣으면 null — 비었거나 처음 값보다 작을 때) */
export function numTyped(raw: string, min: number, max: number): { text: string; n: number | null } {
  // 전각 숫자(한글 자판에서 나올 수 있어요)도 받아요
  const digits = raw.normalize("NFKC").replace(/\D/g, "").slice(0, 4);
  if (!digits) return { text: "", n: null };
  const n = Number(digits);
  if (n > max) return { text: String(max), n: max };
  return { text: String(n), n: n < min ? null : n };
}
