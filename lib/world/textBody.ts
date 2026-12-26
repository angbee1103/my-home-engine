/** 변이 · 광기 · 수치 도달 · 변이 전투의 글(W8-②-나 · 시안 World-Cards "몸 상태" · World-Set 상태 · D11-W8-2). 플레이 중에 뜨는 글은 명사로 끝나는 개조식(D11-W8-1b 15장) */
import { withJosa } from "@/lib/text/josa";

const num = (n: number) => n.toLocaleString("ko-KR");
const H = 3_600_000;
const M = 60_000;
/** "5시간 20분" · "40분" · "1분 미만" */
export const leftOf = (ms: number): string => {
  const m = Math.floor(Math.max(0, ms) / M);
  const [h, r] = [Math.floor(m / 60), m % 60];
  return h ? `${num(h)}시간${r ? ` ${r}분` : ""}` : r ? `${r}분` : "1분 미만";
};
const tail = (fx: string) => (fx ? ` · ${fx}` : "");
export const BDT = {
  /* 대화방 줄 */
  reach: (who: string, bar: string, at: number, t: string, fx: string) => `[${bar} ${num(at)}] ${who} — ${t}${tail(fx)}`,
  mad: (who: string, n: string, t: string, fx: string) => `[광기] ${who} — ${n}${t ? `: ${t}` : ""}${tail(fx)}`,
  mut: (who: string, n: string, hours: number) => `[변이] ${who} — ${n}. 남은 유예 ${num(hours)}시간.`,
  late: (who: string) => `[변이] ${who} — 유예 종료.`,
  cured: (n: string) => `${n} 해제`,
  delayed: (left: number) => `변이 유예 연장 (남은 유예 ${leftOf(left)})`,
  /** 이름을 안 정한 변이(그 상태의 설정이 그사이 바뀜) */
  noName: "변이",

  /* 상태 칸 */
  box: {
    mut: "변이", mad: "광기 증상",
    left: (ms: number) => (ms > 0 ? `남은 유예 ${leftOf(ms)}` : "유예 종료"),
    note: "유예가 끝나면 사망. 변이를 푸는 아이템이나 스킬로 해제.",
    turn: (n: number) => `${num(n)}턴 남음`, hour: (ms: number) => `${leftOf(ms)} 남음`, cure: (bar: string) => `${bar} 회복 시 해제`,
    reachEnd: "수치가 넘어 있는 동안",
  },
  whom: "변이를 풀 대상", noMut: "이 방에 변이한 캐릭터 없음",
  /** 변이한 사람의 이름표(멤버 목록 · 전투 카드) */
  tag: (n: string) => `변이 · ${n}`,

  /* 변이 전투 */
  fight: {
    run: "변이 전투",
    menu: "변이 전투", sub: "변이한 캐릭터로 이 방의 캐릭터에게 전투 신청", gmSub: "변이한 캐릭터와 이 방의 캐릭터의 전투를 바로 시작",
    title: "변이 전투", who: "변이한 캐릭터", to: "상대 (여러 명 선택 가능)", none: "이 방에 상대할 캐릭터 없음",
    note: "상대가 수락해야 시작. 거절한 캐릭터는 빠지고, 수락한 캐릭터와 전투. 체력이 0이 되면 실제로 사망.",
    gmNote: "수락 없이 바로 시작. 체력이 0이 되면 실제로 사망.",
    ask: "전투 신청", go: "전투 시작", stop: "그만두기", fail: "변이 전투를 시작하지 못함", late: "밀린 진행을 먼저 정리함 — 다시 선택",
    head: (n: string) => `[변이 전투 신청] ${n}`,
    text: (n: string, to: string) => `[변이 전투 신청] ${n} → ${to}`,
    come: (n: string, m: string, to: string) => `[변이 전투] ${n} (${m}) — ${to}`,
    st: { think: "대답 전", yes: "수락", no: "거절", gone: "이탈" } as const,
    live: "수락 대기", over: "전투 시작", none2: "수락한 캐릭터 없음", cancel: "신청 취소", void: "중단",
    lead: "수락한 캐릭터만 전투에 참여. 체력이 0이 되면 실제로 사망.",
    inN: (a: number, b: number) => `대답 ${num(a)}/${num(b)}`,
    yes: (n: string) => `수락 · ${n}`, no: (n: string) => `거절 · ${n}`, drop: "신청 취소",
    people: "신청받은 캐릭터",
    /** 카드의 꼬리표(시안 "멤버끼리 전투") */
    tag: "멤버끼리 전투",
    freed: (n: string) => `${n} — 변이 해제, 전투에서 빠짐`,
  },

  /* 세계 설정 › 캐릭터 규칙 › 상태 */
  set: {
    end: (n: string, max: boolean) => `${withJosa(n, "이/가")} ${max ? "100이" : "0이"} 되면`,
    of: { death: "사망", mut: "변이", none: "아무 일 없음" } as const,
    note: { death: "그 자리에서 사망해요. 부활하면 이 수치는 시작값으로 돌아가요.", mut: "변이한 채로 유예가 흐르고, 유예가 다 지나면 사망해요. 변이한 동안에도 대화 · 이동 · 진입은 그대로 할 수 있어요.", none: "수치만 보여 주고 아무 일도 안 일어나요." } as const,
    hpNote: "체력에는 \"아무 일 없음\"이 없어요. 변이를 고르면 체력 1로 변이하고, 그 뒤 다시 0이 되면 사망해요.",
    name: "변이 이름", namePh: "예: 그림자 환자", nameErr: (n: string) => `${n} — 변이 이름을 써 주세요`,
    grace: "변이 유예", hour: "시간", graceNote: "세계가 쉬는 동안에는 유예도 멈춰요.",
    eff: "변이한 동안 효과", effNone: "없음 — 스탯이 그대로예요.", add: "효과 더하기", drop: (i: number) => `효과 ${num(i)} 빼기`, effErr: "변이한 동안 효과를 다시 골라 주세요",
    what: (i: number) => `효과 ${num(i)}`, target: "고르기", sign: "더하기 · 빼기", del: "빼기", amt: "값", unit: "단위", n: "숫자", p: "%",
    say: (end: string) => `끝에서 ${end}`,
  },
} as const;
