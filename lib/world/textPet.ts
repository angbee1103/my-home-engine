/**
 * 펫 · 생존 게이지의 글(W7-④ · 시안 World-Sys `sxPetV` · World-Cards · D11-W7-4 3장 · 4장). 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-4에 적었어요.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { HungerWhen } from "./pets";

const num = (n: number) => n.toLocaleString("ko-KR");

export const LV = {
  /** 걸린 효과의 출처 — 모두가 보는 겉이라 펫의 이름은 안 적어요 */
  fxHead: "펫 효과",
  /** 셀 때만 더하는 효과의 남은 길이 */
  end: { pet: "펫과 함께 있는 동안", gauge: "0인 동안" },
  /** 그 캐릭터의 주인 · GM 쪽에게만 가는 줄 — hit = 방금 0이 됨(아니면 0인 채로 또) */
  zero: (n: string, hit: boolean, fx: string) => `${hit ? `${withJosa(n, "이/가")} 0이 됐어요` : `${n} 0`}${fx ? ` · ${fx}` : ""}`,
  zeroLine: (who: string, text: string) => `${who} — ${text}`,
  gm: {
    off: "생존 게이지를 끈 세계이거나 목록에 없는 게이지라 건너뛰었어요",
    petOff: "펫 시스템이 꺼져 있어서 펫을 주지 않고 건너뛰었어요",
    petGone: "목록에 없는 펫이라 건너뛰었어요",
    sleep: "잠자기의 체력 회복은 아직 이 세계에서 돌지 않아요",
  },

  /* 대화방 줄(방 모두) */
  line: {
    got: (who: string, pet: string) => `${withJosa(who, "이/가")} 펫 "${pet}"${josa(pet, "을/를")} 얻었어요.`,
    miss: (who: string, pet: string) => `${withJosa(who, "이/가")} 펫 "${pet}"${josa(pet, "을/를")} 얻지 못했어요.`,
    up: (pet: string, stage: string) => `"${pet}"${josa(pet, "이/가")} ${withJosa(stage, "으로/로")} 자랐어요.`,
    /* 그 사람(과 GM 쪽)에게만 */
    kept: (who: string, pet: string) => `${withJosa(who, "은/는")} 이미 함께하는 펫이 있어서 "${pet}"${josa(pet, "을/를")} 받을 것에 맡아 뒀어요.`,
    fed: (who: string, pet: string, item: string, up: string) => `${withJosa(who, "이/가")} 펫 "${pet}"에게 ${withJosa(item, "을/를")} 줬어요${up ? ` · ${up}` : ""}.`,
  },
  fedUp: (grow: number, hp: number) => [grow ? `성장 +${num(grow)}` : "", hp ? `체력 +${num(hp)}` : ""].filter(Boolean).join(" · "),
  /** 얻기 카드 · 바뀐 것 한 줄 */
  gain: (pet: string) => `펫 "${pet}"`,
  take: (pet: string, kept: boolean) => `펫 "${pet}"${josa(pet, "을/를")} ${kept ? "받을 것에 맡아 뒀어요" : "얻었어요"}`,

  /* 펫창 */
  title: "펫",
  pick: "누구의 펫",
  none: (who: string) => `${withJosa(who, "은/는")} 아직 펫이 없어요. 펫은 조사 · 퀘스트 보상이나 소환 판정으로 얻어요(캐릭터당 한 마리).`,
  left: (pet: string) => `"${pet}"${josa(pet, "이/가")} 배고픔을 견디지 못하고 떠났어요. 새 펫을 얻을 수 있어요.`,
  low: "배고파요",
  hp: "체력",
  grow: "성장",
  growTo: (now: number, left: number) => `성장 ${num(now)} · 다음 모습까지 ${num(left)}`,
  grown: "다 자랐어요",
  row: { can: "능력", raise: "성장", feed: "먹이", hungry: "배고픔", buff: "버프" },
  role: { atk: "직접 공격(전투)", buff: "버프만", none: "전투 제외" },
  buffTo: (fx: string, who: string) => `${fx} → ${who}`,
  buffNone: "주는 버프가 없어요",
  buffBack: (who: string) => `${withJosa(who, "이/가")} 다른 방에 있어서 지금은 주인이 받아요.`,
  raise: (n: number) => (n ? `먹이 주기 · 함께 조사 · 탐색하면 +${num(n)}` : "먹이 주기"),
  feed: (n: string, grow: number, hp: number) => `${n} (${[grow ? `성장 +${num(grow)}` : "", hp ? `체력 +${num(hp)}` : ""].filter(Boolean).join(" · ")})`,
  hunger: (when: HungerWhen, every: number, amt: number) => (when === "none" ? "배고파지지 않아요" : `${when === "turn" ? "주인의 턴마다" : when === "day" ? "일차가 바뀔 때마다" : `실제 ${num(every)}시간마다`} 체력 −${num(amt)}`),
  buffWho: "버프 줄 사람",
  owner: (n: string) => `${n} (주인)`,
  feedWho: "줄 먹이",
  feedGo: (n: string, have: number) => `${n} 주기 (${num(have)}개 있음)`,
  feedNone: "먹이가 없어요",
  feedIdle: "지금은 이 먹이를 줘도 달라질 것이 없어요",
  feedFull: "배부르고 다 자라서 줄 것이 없어요",
  fed: (pet: string, up: string) => `"${pet}"에게 먹이를 줬어요${up ? ` · ${up}` : ""}`,
  buffed: (pet: string, who: string) => `이제 "${pet}"${josa(pet, "이/가")} ${who}에게 버프를 줘요`,
  rename: "이름 짓기",
  renameLabel: "펫의 이름",
  renameHint: (kind: string, max: number) => `${max}자까지 · 비우면 "${kind}"로 불러요`,
  renameGo: "저장",
  renamed: (pet: string) => `이름을 "${pet}"${josa(pet, "으로/로")} 지었어요`,
  free: "놓아주기",
  freeTitle: (pet: string) => `"${pet}"${josa(pet, "을/를")} 놓아줄까요?`,
  freeAsk: "놓아주면 되돌릴 수 없어요. 성장과 이름도 사라져요.",
  freeGo: "놓아주기",
  freeStop: "그만두기",
  freed: (pet: string) => `"${pet}"${josa(pet, "을/를")} 놓아줬어요`,
  foot: "그림은 펫 종류 · 성장 모습마다 GM이 넣어요. 전투에서 함께 싸우는 것은 전투가 생기면 돼요.",
  /** 상태 칸의 펫 줄(주인 · GM 쪽만) */
  mine: (pet: string, hp: number, max: number) => `${pet} · 체력 ${num(hp)} / ${num(max)}`,
  /** 〈받을 것〉의 펫 */
  claim: "펫",
  claimWait: "지금 펫을 놓아주면 받을 수 있어요.",
} as const;
