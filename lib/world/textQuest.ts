/**
 * 퀘스트 · 게시판 · 교육의 글(W6-② · 시안 World-Sys `sxQuestV` · World-Cards `sQuest` · `sMpc` · D11-W6-2 4장 · 6장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W6-2에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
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
      return "이야기를 진행해요";
  }
}

export const QT = {
  /* GM에게만 가는 한 줄(블록이 건너뛰었을 때 — D6b 8-2) */
  gm: {
    off: "퀘스트 시스템이 꺼져 있어서 건너뛰었어요",
    gone: "목록에 없는 퀘스트라 건너뛰었어요",
    noGoal: (q: string) => `퀘스트 "${q}"에 완수 조건이 없어서 줄 수 없어요`,
    no: {
      quest_gone: (who: string, q: string) => `${who} — 퀘스트 "${q}"의 받는 조건이 안 맞아서 건너뛰었어요`,
      quest_have: (who: string, q: string) => `${who} — 퀘스트 "${q}"${josa(q, "을/를")} 이미 받아서 건너뛰었어요`,
      quest_once: (who: string, q: string) => `${who} — 퀘스트 "${q}"${josa(q, "을/를")} 이미 끝내서 건너뛰었어요(한 번짜리)`,
      quest_quit: (who: string, q: string) => `${who} — 퀘스트 "${q}"${josa(q, "을/를")} 포기해서 다시 못 받아요`,
      quest_day: (who: string, q: string) => `${who} — 퀘스트 "${q}"${josa(q, "을/를")} 오늘 이미 끝내서 건너뛰었어요`,
    },
    notGot: (who: string, q: string) => `${who} — 퀘스트 "${q}"${josa(q, "을/를")} 받지 않아서 완료 처리를 건너뛰었어요`,
    later: (q: string) => `퀘스트 "${q}"의 보상 가운데 아직 이 세계에서 줄 수 없는 것(유대 · 나중에 편지)은 건너뛰었어요`,
    boardOff: "퀘스트 시스템이 꺼져 있어서 게시판을 열지 않고 건너뛰었어요",
    boardGone: "목록 설정에 없는 게시판이라 열지 않고 건너뛰었어요",
    eduOff: (n: string) => `${n}의 교육이 꺼져 있어서(세계의 성장 시스템 · MPC의 교육) 건너뛰었어요`,
  },

  /* 대화방의 카드 · 줄 */
  card: {
    got: (q: string) => `[퀘스트] ${withJosa(q, "을/를")} 받았어요`,
    done: (q: string) => `[퀘스트 완료] ${q}`,
    who: "받은 캐릭터",
    whoDone: "완료한 캐릭터",
    goals: "완수 조건",
    rew: "보상",
    see: "퀘스트창에서 보기",
    board: (n: string) => `[게시판] ${n}`,
    boardSub: "이 게시판에 걸린 퀘스트만 보여요 · 창을 닫아도 대화는 계속돼요",
    boardOpen: "게시판 열기",
    boardWatch: "구경 중이라 창을 열 수 없어요",
  },
  line: {
    /* 두 사람(과 GM 쪽)에게만 */
    invite: (from: string, to: string[], q: string) => `${withJosa(from, "이/가")} ${withJosa(to.join(", "), "을/를")} 퀘스트 "${q}"에 초대했어요.`,
    yes: (who: string, q: string) => `${withJosa(who, "이/가")} 퀘스트 "${q}" 초대를 수락했어요.`,
    no: (who: string, q: string) => `${withJosa(who, "이/가")} 퀘스트 "${q}" 초대를 거절했어요.`,
    /* 그 사람(과 GM 쪽)에게만 */
    quit: (who: string, q: string) => `${withJosa(who, "이/가")} 퀘스트 "${q}"${josa(q, "을/를")} 포기했어요.`,
    eduLeft: (left: number, day: number) => `오늘 남은 횟수 ${num(left)} / ${num(day)}번`,
    /* 방 모두에게 — 금액 · 물건은 상점 줄과 같게 모두가 봐요(잔액은 안 실어요) */
    edu: (who: string, mpc: string, what: string, paid: string) => `${withJosa(who, "이/가")} ${mpc}에게 교육을 받았어요 · ${what}${paid ? ` (${paid})` : ""}`,
    eduFail: (who: string, mpc: string, t: string, paid: string) => `${withJosa(who, "이/가")} ${mpc}에게 "${t}" 교육을 받았지만 이번에는 늘지 않았어요${paid ? ` (${paid})` : ""}`,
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
    none: "받은 퀘스트가 없어요. 게시판 · MPC에게서 받아요.",
    noneDone: "아직 완료한 퀘스트가 없어요.",
    foot: "동시에 받는 개수와 시간 제한은 없어요.",
    loading: "불러오는 중…",
    fail: "퀘스트를 불러오지 못했어요",
    retry: "다시",
    noChar: "이 세계에 승인된 내 캐릭터가 없어요",
    invBadge: (n: number) => `받은 초대 ${num(n)}개`,
    from: "주는 곳",
    fromNone: "이야기",
    goals: "완수 조건",
    bar: "완수 조건 진행도",
    ready: "조건 다 채움",
    readyAt: { mpc: (n: string) => `조건을 다 채웠어요 — ${n}에게 가서 완료해요`, board: (n: string) => `조건을 다 채웠어요 — ${n}에서 완료해요`, block: "조건을 다 채웠어요 — 여기서 완료해요" },
    rew: "보상",
    rep: "반복 · 포기 · 초대",
    repText: (q: Pick<QuestDef, "rep" | "retake" | "invite">) =>
      [{ once: "한 번", again: "여러 번", daily: "하루마다" }[q.rep], q.retake ? "포기한 뒤 다시 받기 됨" : "포기하면 다시 못 받음", q.invite ? "초대 됨" : "초대 안 됨"].join(" · "),
    done: "완료",
    invited: "초대받아 같이 해요",
    waiting: (n: string) => `${n} · 수락을 기다려요`,
    waitHead: "초대함",
    invWho: "초대할 사람 (누르면 고르고, 다시 누르면 빼요)",
    invGo: (n: number) => (n ? `초대하기 (${num(n)}명)` : "초대하기"),
    invSent: (n: number) => `${num(n)}명에게 초대를 보냈어요 — 받은 사람이 수락하면 같이 해요`,
    quit: "포기",
    quitAsk: "포기하면 이 퀘스트의 진행이 사라지고, 퀘스트 물건 잠금이 풀려요.",
    quitNo: "이 퀘스트는 포기하면 다시 받을 수 없어요.",
    quitGo: "포기하기",
    quitStop: "그만두기",
    quitDone: "포기했어요 — 퀘스트 물건 잠금도 풀렸어요",
    take: "받기",
    took: (q: string) => `퀘스트 "${q}"${josa(q, "을/를")} 받았어요`,
    finish: "완료하기",
    finished: (q: string) => `퀘스트 "${q}"${josa(q, "을/를")} 완료했어요`,
    invFrom: (n: string) => `${withJosa(n, "이/가")} 초대했어요`,
    invBody: "수락하면 같이 해요 — 완수 조건을 함께 채우고, 한 명이 완료하면 모두 보상을 받아요. 건넬 물건은 같이 하는 사람의 것을 합쳐서 나가요.",
    mates: "같이 하는 사람",
    matesNote: "완수 조건은 모두의 것을 합쳐서 세요. 한 명이 완료하면 모두 보상을 받고, 건넬 물건은 완료를 누른 사람의 것부터 나가요.",
    yes: "수락",
    no: "거절",
    yesDone: "초대를 수락했어요",
    noDone: "초대를 거절했어요",
    away: "그 방에 든 캐릭터일 때만 할 수 있어요",
    more: (n: string) => `${n} 자세히`,
    actFail: "하지 못했어요 · 다시 해 주세요",
    love: (mpc: string, v: number) => `${mpc} 호감도 +${num(v)}`,
    coin: (n: number, coin: string) => `${num(n)}${coin}`,
    item: (n: string, c: number) => `${n} ×${num(c)}`,
    rewNone: "없음",
  },

  /* 게시판 창 */
  board: {
    note: "이 게시판에 걸린 퀘스트만 보여요.",
    rand: (h: number) => `${num(h)}시간마다 걸린 퀘스트가 바뀌어요. 이미 받은 퀘스트는 바뀌어도 여기서 완료할 수 있어요.`,
    none: "지금 받을 수 있는 퀘스트가 없어요.",
    fail: "게시판을 열지 못했어요 · 다시 해 주세요",
    gm: "GM 모드에서는 보기만 해요 — 캐릭터로 바꾸면 받을 수 있어요",
  },

  /* MPC 창의 두 탭 */
  mpc: {
    quest: "퀘스트",
    edu: "교육",
    questNone: "지금 이 MPC에게 받을 수 있는 퀘스트가 없어요",
    eduNone: "이 MPC가 여는 교육이 없어요",
    eduNote: "값을 내고 능력을 키워요. 대화방에 한 줄 남아요.",
    head: { edu: (n: string) => `[교육] ${n}`, quest: (n: string) => `[퀘스트] ${n}` },
    open: { edu: "교육 받기", quest: "퀘스트 보기" },
    take: "받기",
    up: (stat: string, amt: number) => `${stat} +${num(amt)}`,
    left: (left: number, day: number) => `오늘 남은 ${num(left)} / ${num(day)}번`,
    roll: (stat: string) => (stat ? `${stat} 판정에 성공해야 올라요 · 실패해도 값과 횟수는 써요` : "판정에 성공해야 올라요 · 실패해도 값과 횟수는 써요"),
    free: "무료",
    took: (n: string) => `"${n}" 교육을 받았어요`,
    why: {
      edu_stage: (stage: string) => `"${stage}"부터 받을 수 있어요`,
      edu_cond: "아직 받을 수 없어요",
      edu_max: "더 올릴 수 없을 만큼 올랐어요",
      no_money: "화폐가 모자라요",
      edu_item: (item: string) => `${withJosa(item, "이/가")} 모자라요`,
      edu_day: "오늘은 더 받을 수 없어요",
      act_none: "행동 횟수(훈련)가 없어요",
    },
  },

  /* 가방의 잠금(시안 "퀘스트 진행 중이라 버리기·주기·교환을 할 수 없어요") */
  bag: {
    lock: (n: number, by: string[]) => `${num(n)}개는 퀘스트 ${by.map((q) => `"${q}"`).join(" · ")} 진행 중이라 버리기 · 주기 · 교환 · 팔기 · 선물을 할 수 없어요(쓰기는 돼요). 퀘스트가 끝나거나 포기하면 풀려요.`,
    short: (n: number) => `퀘스트 물건 ${num(n)}`,
  },
};
