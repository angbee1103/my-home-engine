/**
 * 퀘스트 · 게시판 · 교육의 글(W6-② · 시안 World-Sys `sxQuestV` · World-Cards `sQuest` · `sMpc` · D11-W6-2 4장 · 6장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W6-2에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { withJosa } from "@/lib/text/josa";
import type { Goal, QuestDef } from "./quests";

const num = (n: number) => n.toLocaleString("ko-KR");
export type NameOf = { item: (id: string) => string; place: (id: string) => string; stat: (id: string) => string };

/** 완수 조건 한 줄의 글 — "보일 글"을 적었으면 그대로 · 플래그 이름은 어디에도 안 보내요(Y93) */
export function goalText(g: Goal, x: NameOf): string {
  if (g.t) return g.t;
  switch (g.k) {
    case "give":
      return `${x.item(g.x) || "물건"} ×${num(g.c)} 건네기`;
    case "kill":
      return `적 처치 ×${num(g.c)}`;
    case "place":
      return `${x.place(g.x) || "어딘가"} 가 보기`;
    case "roll":
      return x.stat(g.x) ? `${x.stat(g.x)} 판정 성공하기` : "판정 성공하기";
    default:
      return "이야기 진행";
  }
}

export const QT = {
  /* GM에게만 가는 한 줄(블록이 건너뛰었을 때 — D6b 8-2) */
  gm: {
    off: "퀘스트 시스템 꺼짐 — 건너뜀",
    gone: "목록에 없는 퀘스트 — 건너뜀",
    noGoal: (q: string) => `퀘스트 "${q}"에 완수 조건 없음 — 지급 불가`,
    no: {
      quest_gone: (who: string, q: string) => `${who} — 퀘스트 "${q}"의 받는 조건 미충족, 건너뜀`,
      quest_have: (who: string, q: string) => `${who} — 퀘스트 "${q}" 이미 보유, 건너뜀`,
      quest_once: (who: string, q: string) => `${who} — 퀘스트 "${q}" 이미 완료, 건너뜀(한 번짜리)`,
      quest_quit: (who: string, q: string) => `${who} — 포기한 퀘스트 "${q}", 다시 받기 불가`,
      quest_day: (who: string, q: string) => `${who} — 퀘스트 "${q}" 오늘 이미 완료, 건너뜀`,
    },
    notGot: (who: string, q: string) => `${who} — 퀘스트 "${q}" 미보유, 완료 처리 건너뜀`,
    boardOff: "퀘스트 시스템 꺼짐 — 게시판 열기 건너뜀",
    boardGone: "목록 설정에 없는 게시판 — 열기 건너뜀",
    eduOff: (n: string) => `${n}의 교육 꺼짐(세계의 성장 시스템 · MPC의 교육) — 건너뜀`,
  },

  /* 대화방의 카드 · 줄 */
  card: {
    got: (q: string) => `[퀘스트] ${q} 받음`,
    done: (q: string) => `[퀘스트 완료] ${q}`,
    who: "받은 캐릭터",
    whoDone: "완료한 캐릭터",
    goals: "완수 조건",
    rew: "보상",
    see: "퀘스트창에서 보기",
    board: (n: string) => `[게시판] ${n}`,
    boardSub: "이 게시판에 걸린 퀘스트만 표시 · 창을 닫아도 대화는 계속 진행",
    boardOpen: "게시판 열기",
    boardWatch: "구경 중 — 창 열기 불가",
  },
  line: {
    /* 두 사람(과 GM 쪽)에게만 */
    invite: (from: string, to: string[], q: string) => `${from} — ${withJosa(to.join(", "), "을/를")} 퀘스트 "${q}"에 초대`,
    yes: (who: string, q: string) => `${who} — 퀘스트 "${q}" 초대 수락`,
    no: (who: string, q: string) => `${who} — 퀘스트 "${q}" 초대 거절`,
    /* 그 사람(과 GM 쪽)에게만 */
    quit: (who: string, q: string) => `${who} — 퀘스트 "${q}" 포기`,
    eduLeft: (left: number, day: number) => `오늘 남은 횟수 ${num(left)} / ${num(day)}번`,
    /* 방 모두에게 — 금액 · 물건은 상점 줄과 같게 모두가 봐요(잔액은 안 실어요) */
    edu: (who: string, mpc: string, what: string, paid: string) => `${who} — ${mpc}의 교육 완료 · ${what}${paid ? ` (${paid})` : ""}`,
    eduFail: (who: string, mpc: string, t: string, paid: string) => `${who} — ${mpc}의 "${t}" 교육 실패 · 변화 없음${paid ? ` (${paid})` : ""}`,
  },
  pay: { coin: (n: number, coin: string) => `−${num(n)}${coin}`, item: (item: string, n: number) => `${item} −${num(n)}` },

  /* 시스템 탭 · 퀘스트창(시안 sxQuestV) */
  pane: {
    tab: "시스템",
    title: "퀘스트",
    list: "시스템 목록",
    pick: "누구의 퀘스트",
    tabs: { doing: (n: number) => `진행 중 ${num(n)}`, done: (n: number) => `완료 ${num(n)}`, inv: (n: number) => `초대 ${num(n)}` },
    tabList: "퀘스트창의 탭",
    none: "받은 퀘스트 없음. 게시판 · MPC에게서 받기 가능.",
    noneDone: "완료한 퀘스트 없음.",
    foot: "동시에 받는 개수와 시간 제한 없음.",
    loading: "불러오는 중…",
    fail: "퀘스트 불러오기 실패",
    retry: "다시",
    noChar: "이 세계에 승인된 내 캐릭터 없음",
    from: "주는 곳",
    fromNone: "이야기",
    goals: "완수 조건",
    bar: "완수 조건 진행도",
    ready: "조건 다 채움",
    readyAt: { mpc: (n: string) => `조건 달성 — ${n}에게서 완료`, board: (n: string) => `조건 달성 — ${n}에서 완료`, block: "조건 달성 — 여기서 완료" },
    rew: "보상",
    rep: "반복 · 포기 · 초대",
    repText: (q: Pick<QuestDef, "rep" | "retake" | "invite">) =>
      [{ once: "한 번", again: "여러 번", daily: "하루마다" }[q.rep], q.retake ? "포기한 뒤 다시 받기 됨" : "포기하면 다시 못 받음", q.invite ? "초대 됨" : "초대 안 됨"].join(" · "),
    done: "완료",
    invited: "초대받아 함께 진행",
    waiting: (n: string) => `${n} · 수락 대기 중`,
    waitHead: "초대함",
    invWho: "초대할 사람 (누르면 선택, 다시 누르면 해제)",
    invGo: (n: number) => (n ? `초대하기 (${num(n)}명)` : "초대하기"),
    invSent: (n: number) => `${num(n)}명에게 초대 전송 — 받은 사람이 수락하면 함께 진행`,
    quit: "포기",
    quitAsk: "포기하면 이 퀘스트의 진행이 사라지고 퀘스트 물건 잠금 해제.",
    quitNo: "이 퀘스트는 포기하면 다시 받기 불가.",
    quitGo: "포기하기",
    quitStop: "그만두기",
    quitDone: "포기 완료 — 퀘스트 물건 잠금 해제",
    take: "받기",
    took: (q: string) => `퀘스트 "${q}" 받음`,
    finish: "완료하기",
    finished: (q: string) => `퀘스트 "${q}" 완료`,
    invFrom: (n: string) => `${n}의 초대`,
    invBody: "수락하면 함께 진행 — 완수 조건을 함께 채우고, 한 명이 완료하면 모두 보상 획득. 건넬 물건은 함께하는 사람의 것을 합쳐서 소모.",
    mates: "같이 하는 사람",
    matesNote: "완수 조건은 모두의 것을 합산. 한 명이 완료하면 모두 보상을 받고, 건넬 물건은 완료를 누른 사람의 것부터 소모.",
    yes: "수락",
    no: "거절",
    yesDone: "초대 수락 완료",
    noDone: "초대 거절 완료",
    away: "그 방에 있는 캐릭터일 때만 가능",
    more: (n: string) => `${n} 자세히`,
    actFail: "실패 · 다시 시도",
    love: (mpc: string, v: number) => `${mpc} 호감도 +${num(v)}`,
    coin: (n: number, coin: string) => `${num(n)}${coin}`,
    item: (n: string, c: number) => `${n} ×${num(c)}`,
    rewNone: "없음",
  },

  /* 게시판 창 */
  board: {
    note: "이 게시판에 걸린 퀘스트만 표시.",
    rand: (h: number) => `${num(h)}시간마다 걸린 퀘스트 변경. 이미 받은 퀘스트는 바뀌어도 여기서 완료 가능.`,
    none: "지금 받을 수 있는 퀘스트 없음.",
    fail: "게시판 열기 실패 · 다시 시도",
    gm: "GM 모드 — 보기만 가능. 캐릭터로 바꾸면 받기 가능",
  },

  /* MPC 창의 두 탭 */
  mpc: {
    quest: "퀘스트",
    edu: "교육",
    questNone: "지금 이 MPC에게 받을 수 있는 퀘스트 없음",
    eduNone: "이 MPC의 교육 없음",
    eduNote: "값을 내고 능력 상승. 대화방에 한 줄 기록.",
    head: { edu: (n: string) => `[교육] ${n}`, quest: (n: string) => `[퀘스트] ${n}` },
    open: { edu: "교육 받기", quest: "퀘스트 보기" },
    take: "받기",
    up: (stat: string, amt: number) => `${stat} +${num(amt)}`,
    left: (left: number, day: number) => `오늘 남은 ${num(left)} / ${num(day)}번`,
    roll: (stat: string) => (stat ? `${stat} 판정에 성공해야 상승 · 실패해도 값과 횟수 소모` : "판정에 성공해야 상승 · 실패해도 값과 횟수 소모"),
    free: "무료",
    took: (n: string) => `"${n}" 교육 완료`,
    why: {
      edu_stage: (stage: string) => `"${stage}"부터 받기 가능`,
      edu_cond: "아직 받을 수 없음",
      edu_max: "이미 최대치까지 상승",
      no_money: "화폐 부족",
      edu_item: (item: string) => `${item} 부족`,
      edu_day: "오늘 횟수 소진",
      act_none: "행동 횟수(훈련) 없음",
    },
  },

  /* 가방의 잠금(시안 "퀘스트 진행 중이라 버리기·주기·교환을 할 수 없어요") */
  bag: {
    lock: (n: number, by: string[]) => `${num(n)}개는 퀘스트 ${by.map((q) => `"${q}"`).join(" · ")} 진행 중 — 버리기 · 주기 · 교환 · 팔기 · 선물 불가(쓰기는 가능). 퀘스트가 끝나거나 포기하면 해제.`,
    short: (n: number) => `퀘스트 물건 ${num(n)}`,
  },
};
