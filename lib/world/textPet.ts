/**
 * 펫 · 생존 게이지의 글(W7-④ · 시안 World-Sys `sxPetV` · World-Cards · D11-W7-4 3장 · 4장). 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-4에 적었어요.
 */
import { withJosa } from "@/lib/text/josa";
import type { HungerWhen } from "./pets";

const num = (n: number) => n.toLocaleString("ko-KR");

export const LV = {
  /** 걸린 효과의 출처 — 모두가 보는 겉이라 펫의 이름은 안 적어요 */
  fxHead: "펫 효과",
  /** 셀 때만 더하는 효과의 남은 길이 */
  end: { pet: "펫과 함께 있는 동안", gauge: "0인 동안" },
  /** 그 캐릭터의 주인 · GM 쪽에게만 가는 줄 — hit = 방금 0이 됨(아니면 0인 채로 또) */
  zero: (n: string, hit: boolean, fx: string) => `${hit ? `${n} 0 도달` : `${n} 0`}${fx ? ` · ${fx}` : ""}`,
  zeroLine: (who: string, text: string) => `${who} — ${text}`,
  gm: {
    off: "생존 게이지를 끈 세계이거나 목록에 없는 게이지 — 건너뜀",
    petOff: "펫 시스템 꺼짐 — 펫 지급 건너뜀",
    petGone: "목록에 없는 펫 — 건너뜀",
  },

  /* 대화방 줄(방 모두) */
  line: {
    got: (who: string, pet: string) => `${who} — 펫 "${pet}" 획득`,
    miss: (who: string, pet: string) => `${who} — 펫 "${pet}" 획득 실패`,
    up: (pet: string, stage: string) => `"${pet}" 성장 — ${stage}`,
    /* 그 사람(과 GM 쪽)에게만 */
    kept: (who: string, pet: string) => `${who} — 이미 함께하는 펫 있음, "${pet}" 받을 것에 보관`,
    fed: (who: string, pet: string, item: string, up: string) => `${who} — 펫 "${pet}"에게 ${item} 먹임${up ? ` · ${up}` : ""}`,
  },
  fedUp: (grow: number, hp: number) => [grow ? `성장 +${num(grow)}` : "", hp ? `체력 +${num(hp)}` : ""].filter(Boolean).join(" · "),
  /** 얻기 카드 · 바뀐 것 한 줄 */
  gain: (pet: string) => `펫 "${pet}"`,
  take: (pet: string, kept: boolean) => `펫 "${pet}" ${kept ? "받을 것에 보관" : "획득"}`,

  /* 펫창 */
  title: "펫",
  pick: "누구의 펫",
  none: (who: string) => `${who} — 함께하는 펫 없음. 조사 · 퀘스트 보상 · 소환 판정으로 획득 가능(캐릭터당 한 마리).`,
  left: (pet: string) => `"${pet}" — 굶주림으로 떠남. 새 펫 획득 가능.`,
  low: "배고픔",
  hp: "체력",
  grow: "성장",
  growTo: (now: number, left: number) => `성장 ${num(now)} · 다음 모습까지 ${num(left)}`,
  grown: "성장 완료",
  row: { can: "능력", raise: "성장", feed: "먹이", hungry: "배고픔", buff: "버프" },
  role: { atk: "직접 공격(전투)", buff: "버프만", none: "전투 제외" },
  buffTo: (fx: string, who: string) => `${fx} → ${who}`,
  buffNone: "주는 버프 없음",
  buffBack: (who: string) => `${withJosa(who, "이/가")} 다른 방에 있어 지금은 주인에게 적용.`,
  raise: (n: number) => (n ? `먹이 주기 · 함께 조사 · 탐색 · 전투하면 +${num(n)}` : "먹이 주기"),
  feed: (n: string, grow: number, hp: number) => `${n} (${[grow ? `성장 +${num(grow)}` : "", hp ? `체력 +${num(hp)}` : ""].filter(Boolean).join(" · ")})`,
  hunger: (when: HungerWhen, every: number, amt: number) => (when === "none" ? "배고픔 없음" : `${when === "turn" ? "주인의 턴마다" : when === "day" ? "일차가 바뀔 때마다" : `실제 ${num(every)}시간마다`} 체력 −${num(amt)}`),
  buffWho: "버프 줄 사람",
  owner: (n: string) => `${n} (주인)`,
  feedWho: "줄 먹이",
  feedGo: (n: string, have: number) => `${n} 주기 (${num(have)}개 있음)`,
  feedNone: "먹이 없음",
  feedIdle: "지금은 이 먹이의 효과 없음",
  feedFull: "포만 · 성장 완료 — 줄 먹이 없음",
  fed: (pet: string, up: string) => `"${pet}"에게 먹이 줌${up ? ` · ${up}` : ""}`,
  buffed: (pet: string, who: string) => `"${pet}" 버프 대상 — ${who}`,
  rename: "이름 짓기",
  renameLabel: "펫의 이름",
  renameHint: (kind: string, max: number) => `${max}자까지 · 비우면 "${kind}"`,
  renameGo: "저장",
  renamed: (pet: string) => `펫 이름 변경 — "${pet}"`,
  free: "놓아주기",
  freeTitle: (pet: string) => `"${pet}" 놓아주기`,
  freeAsk: "놓아주면 되돌릴 수 없음. 성장과 이름도 사라짐.",
  freeGo: "놓아주기",
  freeStop: "그만두기",
  freed: (pet: string) => `"${pet}" 놓아줌`,
  foot: "그림은 펫 종류 · 성장 모습마다 GM이 등록. 직접 공격하는 펫은 전투에서 라운드마다 한 번 공격하고, 공격받을 수도 있음.",
  /** 상태 칸의 펫 줄(주인 · GM 쪽만) */
  mine: (pet: string, hp: number, max: number) => `${pet} · 체력 ${num(hp)} / ${num(max)}`,
  /** 〈받을 것〉의 펫 */
  claim: "펫",
  claimWait: "지금 펫을 놓아주면 받기 가능.",
} as const;
