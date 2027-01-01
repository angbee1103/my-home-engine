/** 시험 플레이에서 GM이 결과를 정할 때의 글(W9-⑤-나) — 시스템 글은 명사형으로 끝나요 */
export const RG = {
  prob: "확률 분기", rand: "무작위 문구", draw: "뽑기", hunt: "추적자 굴림", chase: "따라붙은 추적자 굴림",
  row: (n: number) => `갈래 ${n}`, rest: "나머지 갈래", none: "안 나타남", flee: (s: string) => (s ? `도주 · ${s}` : "도주"),
  forced: (r: "ok" | "fail") => `주사위로는 안 나오는 결과 — ${r === "ok" ? "성공으로" : "실패로"} 정함`,
} as const;
