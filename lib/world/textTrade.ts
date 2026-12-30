/**
 * 주기 · 교환 · 받을 것의 글(W3-② · 시안 10-9의 주기·교환 창 · 교환 카드 · 10-11 카드 모음 7번). 시안에 없어 이 묶음이 정한 글은 D11-W3-2에 적었어요.
 * 조사는 lib/text/josa.ts 하나로만. 숫자는 limits에서.
 */
import { withJosa } from "@/lib/text/josa";
import type { TradeSt } from "./trade";
import { TRADE } from "./limits";

const num = (n: number) => n.toLocaleString("ko-KR");
const things = (item: string, n: number) => `${item} ${num(n)}개`;

export const TT = {
  /* 대화방의 줄 — give는 모두가 봐요 · 나머지는 두 캐릭터(와 GM 쪽)에게만 */
  line: {
    give: (from: string, to: string, item: string, n: number) => `${from} → ${to} — ${things(item, n)} 전달`,
    offer: (from: string, to: string, item: string, n: number) => `[교환] ${from} → ${to} · ${things(item, n)} 교환 신청`,
    done: (from: string, item: string, n: number, to: string, back: { item: string; n: number } | null) =>
      `교환 완료 — ${from}의 ${things(item, n)} ↔ ${to}의 ${back ? things(back.item, back.n) : "받은 것 없음"}`,
    no: (to: string) => `${to} — 교환 거절`,
    cancel: (from: string) => `${from} — 교환 신청 취소`,
    kept: (char: string, item: string, n: number) => `${char} — 가방 가득 참, ${things(item, n)} 받을 것에 보관`,
  },

  /* 교환 카드 */
  card: {
    head: (from: string, to: string, item: string, n: number) => `[교환] ${from} → ${to} · ${things(item, n)} 교환 신청`,
    want: (w: string) => `받고 싶은 것: ${w}`,
    wantNone: (to: string) => `받을 물건은 ${withJosa(to, "이/가")} 선택`,
    st: { wait: "기다리는 중", ok: "교환 완료", no: "거절됨", cancel: "취소됨", void: "저절로 취소됨" } satisfies Record<TradeSt, string>,
    voidWhy: "둘 중 하나가 방에서 빠졌거나 방 종료 — 자동 취소",
    got: (from: string, back: { item: string; n: number } | null) => `${withJosa(from, "이/가")} 받은 것: ${back ? things(back.item, back.n) : "없음"}`,
    only: (a: string, b: string) => `${a} · ${b}에게만 보이는 카드`,
    ok: "수락",
    no: "거절",
    cancel: "교환 신청 취소",
  },

  /* 주기 · 교환 창 */
  menu: "주기 · 교환",
  menuSub: "내 가방에서 골라 같은 방 캐릭터에게 주기 · 교환 신청",
  give: "주기",
  trade: "교환",
  bagOf: (who: string) => `주기 · 교환 — ${who}의 가방`,
  bagNote: "말하는 캐릭터의 가방. 위에서 말할 캐릭터를 바꾸면 그 캐릭터의 가방으로 변경. 같은 방 캐릭터에게만 전달 가능.",
  bagEmpty: "가방 비어 있음.",
  held: (n: number) => `잠김 ${num(n)}`,
  giveTitle: "건네주기",
  tradeTitle: "교환 신청",
  movable: (item: string, n: number) => `${item} · 움직일 수 있는 개수 ${num(n)}개`,
  to: "누구에게",
  toTrade: "누구와",
  count: "개수",
  want: "받고 싶은 것 (선택)",
  wantPh: "예: 붕대 1개",
  wantMax: TRADE.want,
  giveGo: (to: string) => `${to}에게 건네기`,
  tradeGo: "교환 신청 보내기",
  giveNote: "같은 방 캐릭터에게 즉시 전달(받는 사람 확인 없음). 대화방에 기록 한 줄.",
  tradeNote: "신청하면 교환이 끝날 때까지 이 물건 잠김. 상대는 수락할 때 줄 물건을 선택(상대 가방은 비공개 — 받고 싶은 것을 적어 두면 전달됨). 수락 전에는 취소 가능.",
  gave: (to: string, item: string, n: number) => `${to}에게 ${things(item, n)} 전달 완료`,
  offered: (to: string) => `${to}에게 교환 신청 — 상대가 수락하면 교환`,
  noOne: "이 방에 건네줄 캐릭터 없음",
  noOther: "이 방에 교환할 다른 사람의 캐릭터 없음",
  noGive: "양도 불가 물건.",
  /** t = 교환에 건 수 — 나머지는 대련에 건 것(W8-③-나) */
  heldNote: (n: number, t: number) => {
    const [a, b] = [Math.min(n, t), Math.max(0, n - t)];
    const lock = "잠김(쓰기 · 장착 · 주기 · 버리기 불가)";
    if (!b) return `${num(a)}개는 교환 대기 중 — ${lock}. 교환을 취소하거나 거절되면 해제.`;
    if (!a) return `${num(b)}개는 대련에 건 것 — ${lock}. 대련이 끝나거나 취소되면 해제.`;
    return `${num(a)}개는 교환 대기 중 · ${num(b)}개는 대련에 건 것 — ${lock}. 끝나거나 취소되면 해제.`;
  },
  heldCancel: (to: string) => `${to}에게 건 교환 취소`,

  /* 수락 창 */
  pickTitle: "교환 수락 — 줄 물건 고르기",
  pickHead: (from: string, item: string, n: number, want: string) => `${from} — ${things(item, n)} 교환 신청. ${want ? `받고 싶은 것: ${want}` : "받고 싶은 것: 미기재."}`,
  pickNone: "아무것도 안 주기",
  pickGo: (item: string | null, n: number) => (item ? `${things(item, n)} 주고 수락` : "아무것도 안 주고 수락"),
  pickWho: (n: string) => `${n}의 가방`,
  pickNote: "고른 물건은 수락하는 즉시 상대에게 전달.",
  accepted: "교환 완료",
  declined: "교환 거절",
  canceled: "교환 신청 취소",

  /* 받을 것 */
  claims: (n: number) => `받을 것 ${num(n)}`,
  claimTitle: (who: string) => `${who}의 받을 것`,
  claimNote: "가방이 가득 차 보관 중인 물건. 가방에 자리가 나면 받기 가능. 기한 없음.",
  claimTake: "받기",
  claimDrop: "버리기",
  claimOn: "선택됨",
  claimOff: "선택",
  claimDropAsk: (item: string, n: number) => `${things(item, n)} 버리기 — 버린 것은 되돌릴 수 없음.`,
  claimTaken: (item: string, n: number) => `${things(item, n)} 획득`,
  claimDropped: "버림",
  claimNoRoom: "가방 자리 부족",
  claimEmpty: "받을 것 없음.",
  claimTakeOf: (item: string) => `${item} 받기`,
  claimDropOf: (item: string) => `${item} 버리기`,
  close: "닫기",
  cancel: "취소",
};
