/** 페어 · 협동 스킬 고르기의 글(W8-③-가 · 시안 World-Battle "페어" · World-Set · D11-W8-3). 시안에 없어 이 묶음이 정한 글은 문서에 〈 〉로 적었어요 */
import { withJosa } from "@/lib/text/josa";

export const PRT = {
  /** 멤버 목록의 머리 — "가온의 페어 1 / 2" */
  head: (who: string, n: number, max: number) => `${who}의 페어 ${n} / ${max}`,
  sentN: (n: number) => `보낸 신청 ${n}`,
  tag: (who: string) => `${who}의 페어`,
  mine: "페어",
  ask: "페어 신청",
  own: "페어 맺기",
  cancel: "신청 취소",
  yes: "수락",
  no: "거절",
  end: "페어 해제",
  got: "페어 신청 도착",
  sent: "페어 신청 보냄",
  /** 프로필 창에서 — 대답은 멤버 목록에 있어요 */
  gotPop: "페어 신청 도착 — 수락 · 거절은 멤버 목록에서",
  aria: (what: string, who: string) => `${who} — ${what}`,
  endAsk: (a: string, b: string) => `${withJosa(a, "와/과")} ${b}의 페어 해제`,
  endBody: "상대에게도 알림 전송. 유대는 그대로 유지. 다시 맺으려면 새로 신청.",
  did: { ask: "페어 신청 전송", yes: "페어 맺음", no: "페어 신청 거절", cancel: "페어 신청 취소", end: "페어 해제 완료", pair: "페어 맺음" },
  fail: "페어 변경 실패",
  full: "페어 칸 가득 참 (보낸 신청 포함)",
  /* 회복 "페어만" */
  healNone: "이 방에 페어 없음 — 페어에게만 가능한 회복",
  healNoneBat: "이 전투에 페어 없음 — 페어에게만 가능한 회복",
  /* 협동 스킬 고르기(전투의 행동 줄) */
  coop: "협동 스킬",
  with: (max: string) => `함께 쓸 사람 (${max})`,
  with2: "1명",
  with3: "2명 이상",
  call: (who: string, n: string) => `${who} — "${n}" 함께 쓰기 대기`,
  join: "함께 쓰기",
  note: "모두 같은 라운드에 같은 사람들과 선택해야 발동. 대상은 먼저 제출한 사람의 선택. 비용과 횟수는 저마다 차감.",
  notLinked: "서로 이어지지 않는 조합 — 유대나 페어 확인 필요",
  bondPair: "페어끼리만 발동",
  set: {
    off: "지금은 이 시스템을 꺼 뒀어요. 시스템 켜기에서 켜면 쓰여요.",
    n: "한 사람의 페어 수", unit: "명",
    nNote: "보낸 신청도 한 칸을 써요. 줄여도 이미 맺은 페어는 그대로이고 새로 맺는 것만 막혀요.",
    coop: "협동 스킬은 누구와", coopOf: { pair: "페어끼리만", all: "누구나" } as const,
    coopNote: "유대 기준은 따로 봐요. 3명 이상이면 한 줄로 이어져 있으면 돼요(가–나 · 나–다).",
    heal: "페어에게만 회복하게 하는 것은 [회복]에서 상태마다 정해요.",
    healPair: "페어에게만 회복할 수 있어요. 자기 자신도 안 돼요.",
    healOff: "페어를 꺼 둔 동안에는 누구나로 봐요.",
    say: (n: number, coop: "pair" | "all") => `한 사람 ${n}명 · 협동 스킬 ${coop === "pair" ? "페어끼리만" : "누구나"}`,
  },
} as const;
