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
    give: (from: string, to: string, item: string, n: number) => `${withJosa(from, "이/가")} ${to}에게 ${withJosa(things(item, n), "을/를")} 건넸어요.`,
    offer: (from: string, to: string, item: string, n: number) => `[교환] ${from} → ${to} · ${withJosa(things(item, n), "을/를")} 주고 싶어요`,
    done: (from: string, item: string, n: number, to: string, back: { item: string; n: number } | null) =>
      `교환 완료 — ${from}의 ${things(item, n)} ↔ ${to}의 ${back ? things(back.item, back.n) : "받은 것 없음"}`,
    no: (to: string) => `${withJosa(to, "이/가")} 교환을 거절했어요.`,
    cancel: (from: string) => `${withJosa(from, "이/가")} 교환 신청을 취소했어요.`,
    kept: (char: string, item: string, n: number) => `${char}의 가방이 가득 차서 ${withJosa(things(item, n), "을/를")} 받을 것에 맡아 뒀어요.`,
  },

  /* 교환 카드 */
  card: {
    head: (from: string, to: string, item: string, n: number) => `[교환] ${from} → ${to} · ${withJosa(things(item, n), "을/를")} 주고 싶어요`,
    want: (w: string) => `받고 싶은 것: ${w}`,
    wantNone: (to: string) => `받고 싶은 것은 ${withJosa(to, "이/가")} 골라요`,
    st: { wait: "기다리는 중", ok: "교환 완료", no: "거절됨", cancel: "취소됨", void: "저절로 취소됨" } satisfies Record<TradeSt, string>,
    voidWhy: "둘 중 하나가 방에서 빠졌거나 방이 끝나서 저절로 취소됐어요",
    got: (from: string, back: { item: string; n: number } | null) => `${withJosa(from, "이/가")} 받은 것: ${back ? things(back.item, back.n) : "없음"}`,
    only: (a: string, b: string) => `${a} · ${b}에게만 보이는 카드예요`,
    ok: "수락",
    no: "거절",
    cancel: "교환 신청 취소",
  },

  /* 주기 · 교환 창 */
  menu: "주기 · 교환",
  menuSub: "내 가방에서 골라 같은 방 캐릭터에게 주거나 교환을 신청해요",
  give: "주기",
  trade: "교환",
  bagOf: (who: string) => `주기 · 교환 — ${who}의 가방`,
  bagNote: "말하는 캐릭터의 가방이에요. 위에서 말할 캐릭터를 바꾸면 그 캐릭터의 가방이 나와요. 같은 방 캐릭터에게만 줄 수 있어요.",
  bagEmpty: "가방이 비어 있어요.",
  held: (n: number) => `교환 중 ${num(n)}`,
  giveTitle: "건네주기",
  tradeTitle: "교환 신청",
  movable: (item: string, n: number) => `${item} · 움직일 수 있는 개수 ${num(n)}개`,
  to: "누구에게",
  toTrade: "누구와",
  count: "개수",
  want: "받고 싶은 것 (안 써도 돼요)",
  wantPh: "예: 붕대 1개",
  wantMax: TRADE.want,
  giveGo: (to: string) => `${to}에게 건네기`,
  tradeGo: "교환 신청 보내기",
  giveNote: "같은 방에 있는 캐릭터에게 바로 건네져요(받는 사람 확인 없음). 대화방에 한 줄 남아요.",
  tradeNote: "신청하면 이 물건은 교환이 끝날 때까지 잠겨요. 상대가 수락하면서 줄 물건을 골라요(상대 가방은 안 보이니 받고 싶은 것을 적어 두면 돼요). 수락 전에는 취소할 수 있어요.",
  gave: (to: string, item: string, n: number) => `${to}에게 ${withJosa(things(item, n), "을/를")} 건넸어요`,
  offered: (to: string) => `${to}에게 교환을 신청했어요 — 상대가 수락하면 서로 바뀌어요`,
  noOne: "이 방에 건네줄 캐릭터가 없어요",
  noOther: "이 방에 교환할 다른 사람의 캐릭터가 없어요",
  noGive: "주고받을 수 없는 물건이에요.",
  heldNote: (n: number) => `${num(n)}개는 교환을 기다리는 중이라 잠겨 있어요(쓰기 · 장착 · 주기 · 버리기 불가). 교환을 취소하거나 거절되면 풀려요.`,
  heldCancel: (to: string) => `${to}에게 건 교환 취소`,

  /* 수락 창 */
  pickTitle: "교환 수락 — 줄 물건 고르기",
  pickHead: (from: string, item: string, n: number, want: string) => `${withJosa(from, "이/가")} ${withJosa(things(item, n), "을/를")} 주려고 해요. ${want ? `받고 싶은 것: ${want}` : "받고 싶은 것은 안 적었어요."}`,
  pickNone: "아무것도 안 주기",
  pickGo: (item: string | null, n: number) => (item ? `${things(item, n)} 주고 수락` : "아무것도 안 주고 수락"),
  pickWho: (n: string) => `${n}의 가방`,
  pickNote: "고른 물건은 수락할 때 바로 상대에게 가요.",
  accepted: "교환했어요",
  declined: "교환을 거절했어요",
  canceled: "교환 신청을 취소했어요",

  /* 받을 것 */
  claims: (n: number) => `받을 것 ${num(n)}`,
  claimTitle: (who: string) => `${who}의 받을 것`,
  claimNote: "가방이 가득 차서 맡아 둔 것이에요. 가방에 자리가 나면 받을 수 있어요. 기한은 없어요.",
  claimTake: "받기",
  claimDrop: "버리기",
  claimDropAsk: (item: string, n: number) => `${withJosa(things(item, n), "을/를")} 버릴까요? 버린 것은 되돌릴 수 없어요.`,
  claimTaken: (item: string, n: number) => `${withJosa(things(item, n), "을/를")} 받았어요`,
  claimDropped: "버렸어요",
  claimNoRoom: "가방에 자리가 모자라요",
  claimEmpty: "받을 것이 없어요.",
  claimTakeOf: (item: string) => `${item} 받기`,
  claimDropOf: (item: string) => `${item} 버리기`,
  close: "닫기",
  cancel: "취소",
};
