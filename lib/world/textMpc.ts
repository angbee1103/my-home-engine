/**
 * MPC 창 · 상점 · 호감도 · 선물의 글(W6-① · 시안 World-Play `NPC` 창 · World-Cards "MPC 창 · 상점 · 선물" · D11-W6-1 4장 · 6장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W6-1에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
import { QT } from "./textQuest";

const num = (n: number) => n.toLocaleString("ko-KR");
const sign = (n: number) => (n < 0 ? `−${num(-n)}` : `+${num(n)}`);
export type MpcTab = "talk" | "buy" | "sell" | "gift" | "edu" | "quest";
type What = "shop" | "gift" | "edu" | "quest";

export const MT = {
  /* 세계 설정 › 시스템 › 상점(D11-W6-1 2장 ①) */
  set: {
    coin: "화폐 이름",
    coinSub: "한 세계에 화폐는 한 종류예요. 그림 없이 이름만 써요.",
    coinPh: "예: 코인",
    coinErr: "화폐 이름을 써 주세요.",
    love: "MPC 호감도 쓰기",
    loveSub: "끄면 MPC마다 호감도 · 단계 · 단계별 대사 · 단계별 가격이 안 보여요",
    loveOn: "호감도 씀",
    loveOff: "호감도 안 씀",
    later: "MPC · 파는 물건 · 사는 물건은 목록 관리에서 정해요(다음 묶음). 지금은 연습실의 MPC로 해 봐요.",
    shopOff: "시스템 › 켜기에서 \"상점\"이 꺼져 있어요. 켜야 [상점 열기]가 돌아요.",
  },

  /* GM에게만 가는 한 줄(블록이 못 열었을 때 — D6b 8-2) */
  gm: {
    gone: "목록에 없는 MPC라 창을 열지 않고 건너뛰었어요",
    shopOff: (n: string) => `${n}의 상점이 꺼져 있어서(세계의 상점 시스템 · MPC의 상점) 건너뛰었어요`,
    giftOff: (n: string) => `${n}의 선물이 꺼져 있어서(선물 · 호감도) 건너뛰었어요`,
    away: (n: string) => `${withJosa(n, "이/가")} 지금 이 장소에 없어서 창을 열지 않고 건너뛰었어요`,
    favorGone: "목록에 없는 MPC라 호감도를 건너뛰었어요",
    favorOff: (n: string) => `${n}의 호감도를 안 쓰는 세계 · MPC라 호감도가 안 바뀌었어요`,
  },

  /* 대화방 카드(시안 World-Cards sMpc) */
  card: {
    head: (what: What, n: string) => (what === "shop" ? `[상점] ${n}의 상점` : what === "gift" ? `[선물] ${n}` : QT.mpc.head[what](n)),
    sub: (tab: MpcTab) => `${tab === "sell" ? "팔기" : tab === "gift" ? "선물" : tab === "edu" ? QT.mpc.edu : tab === "quest" ? QT.mpc.quest : "사기"} 탭으로 열렸어요 · 창을 닫아도 대화는 계속돼요`,
    open: (what: What) => (what === "shop" ? "상점 열기" : what === "gift" ? "선물하기" : QT.mpc.open[what]),
    watch: "구경 중이라 창을 열 수 없어요",
    gm: "GM 모드에서는 보기만 해요 — 캐릭터로 바꾸면 사고팔 수 있어요",
  },

  /* 대화방 줄 — 금액만 모두에게 · 잔액 · 호감도는 그 캐릭터의 주인 · GM 쪽만(Y86) */
  line: {
    buy: (who: string, mpc: string, item: string, n: number, cost: number, coin: string) => `${withJosa(who, "이/가")} ${mpc}에게서 ${withJosa(`${item} ×${n}`, "을/를")} 샀어요. (−${num(cost)}${coin})`,
    sell: (who: string, mpc: string, item: string, got: number, coin: string) => `${withJosa(who, "이/가")} ${mpc}에게 ${withJosa(item, "을/를")} 1개 팔았어요. (+${num(got)}${coin})`,
    gift: (who: string, mpc: string, item: string) => `${withJosa(who, "이/가")} ${mpc}에게 ${withJosa(item, "을/를")} 선물했어요.`,
    left: (money: number, coin: string) => `남은 ${coin} ${num(money)}`,
    favor: (mpc: string, by: number, to: number, who: string) => `${mpc} 호감도 ${sign(by)} (${num(to)}) · ${who}`,
    kind: { like: "좋아하는 물건", hate: "싫어하는 물건", other: "" } as Record<"like" | "hate" | "other", string>,
    up: (mpc: string, stage: string) => `${withJosa(mpc, "와/과")} "${stage}" 사이가 됐어요`,
    down: (mpc: string, stage: string) => `${withJosa(mpc, "와/과")}의 사이가 "${stage}"${josa(stage, "으로/로")} 바뀌었어요`,
  },

  /* MPC 창(시안 World-Play NPC) */
  win: {
    tabs: { talk: "대화", buy: "사기", sell: "팔기", gift: "선물", quest: QT.mpc.quest, edu: QT.mpc.edu } satisfies Record<MpcTab, string>,
    tabList: "MPC 창의 탭",
    close: "닫기",
    loading: "불러오는 중…",
    fail: "창을 열지 못했어요 · 다시 해 주세요",
    who: (name: string, money: number, coin: string, used: number, max: number | null) => `${name} · ${num(money)}${coin} · 가방 ${num(used)}${max === null ? "" : ` / ${num(max)}`}`,
    pick: "누구로",
    aff: (name: string, n: number, stage: string) => `${name} 호감도 ${num(n)}${stage ? ` · ${stage}` : ""}`,
    top: "가장 높은 단계예요",
    pct: (p: number) => (p < 0 ? `지금 ${num(-p)}% 싸게 사요` : `지금 ${num(p)}% 비싸게 사요`),
    more: "다른 이야기 듣기",
    noLine: "…",
    buy: "사기",
    price: (p: number, coin: string, base: number) => `${num(p)}${coin}${p !== base ? ` (원래 ${num(base)})` : ""}`,
    stock: { n: (n: number) => `남은 ${num(n)}개`, day: (n: number) => `오늘 남은 ${num(n)}개` },
    soldOut: "다 팔렸어요",
    less: "하나 줄이기",
    moreOne: "하나 늘리기",
    count: (n: number) => `${num(n)}개`,
    total: (p: number, coin: string) => `합계 ${num(p)}${coin}`,
    go: (n: number) => `${num(n)}개 사기`,
    cancel: "취소",
    sell1: "1개 팔기",
    gift1: "1개 주기",
    giftNote: "물건을 주면 호감도가 올라요. 좋아하는 물건이면 더 많이 올라요. 호감도가 오르면 특별 대사·퀘스트·상품이 열려요(블록 조건 \"호감도 N 이상\").",
    sellNone: "이 MPC가 사 줄 물건이 가방에 없어요",
    giftNone: "줄 수 있는 물건이 가방에 없어요",
    buyNone: "지금 파는 물건이 없어요",
    note: "창이 열려 있어도 대화는 뒤에서 계속 쌓여요. 사고판 내용은 대화방에 한 줄 남아요.",
    watch: "구경 중이라 보기만 해요.",
    noChar: "이 방에 든 내 캐릭터가 없어요",
    bought: (item: string, n: number) => `${item} ×${num(n)} — 샀어요`,
    sold: (item: string) => `${withJosa(item, "을/를")} 팔았어요`,
    gave: (item: string) => `${withJosa(item, "을/를")} 줬어요`,
  },
};
