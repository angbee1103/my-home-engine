/** 시험 플레이의 글(W9-⑤-나 · 시안 11-7 › 시험 플레이). 시스템 글은 명사형으로 끝나요 */
export const TY = {
  room: "시험 대화방", me: "시험 캐릭터", mate: (n: number) => `시험 동료 ${n}`, mark: "시험",
  noPlace: "장소 없음",
  why: {
    draft: "덜 채운 진입 — 저장해도 참여자에게 안 보임", sys: (n: string) => `시스템 꺼짐 — ${n}`, tod: (n: string) => `시간대 ${n}에만`, mpc: "MPC가 이 장소에 없음", fac: (n: string) => `시설 "${n}" 안 지음`, act: "행동 횟수 부족", end: "횟수 끝",
    unseen: "지도에 안 보임", locked: "들어가는 조건 안 맞음", flag: (n: string) => `해금 플래그 "${n}" 꺼짐`,
  },
  noTitle: "제목 없음", bgm: (world: boolean, t: string | null) => `브금 — ${world ? "세계 전체" : "이 대화방"} · ${t === null ? "세계 브금으로" : t || "끔"}`,
  letter: (to: string, from: string, t: string) => `편지 도착 — ${to}에게 · ${from}${t ? ` · ${t}` : ""}. 붙은 물건은 가방에 직접 추가`,
} as const;
