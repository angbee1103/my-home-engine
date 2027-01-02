/** 시험 플레이의 글(W9-⑤-나 · 시안 11-7 › 시험 플레이). 시스템 글은 명사형으로 끝나요. 조사는 lib/text/josa.ts 하나로만 */
import { withJosa } from "@/lib/text/josa";
import { TRY } from "./limits";

const num = (n: number) => n.toLocaleString("ko-KR");
/** 밀리초 → "1시간 20분" */
const span = (ms: number): string => {
  const s = Math.ceil(ms / 1000);
  const [d, h, m] = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60)];
  return [d ? `${d}일` : "", h ? `${h}시간` : "", m ? `${m}분` : "", !d && !h && s % 60 ? `${s % 60}초` : ""].filter(Boolean).join(" ") || "0초";
};
export const TY = {
  sec: "시험 플레이", sub: (place: string | null) => (place === null ? "기록 없이 블록 돌려 보기" : `시험 중 · ${place}`), badge: "시험 중", open: "시험 플레이", openPrep: "시험 플레이로", edOff: "편집기로 돌아가기",
  room: "시험 대화방", me: "시험 캐릭터", mate: (n: number) => `시험 동료 ${n}`, mark: "시험",
  noPlace: "장소 없음",
  banner: "기록 없음 — 실제 캐릭터 · 대화방 · 플래그 · 횟수는 그대로 유지.", saved: "저장된 블록으로 진행.", unsaved: "저장 전 블록 그대로 진행 — 저장되지 않음.",
  loading: "세계 자료 불러오는 중", loadFail: "세계 자료를 불러오지 못함", retry: "다시 불러오기",
  tabs: { start: "시작", who: "시험 캐릭터", world: "세계 상태" }, tabList: "시험 설정", setSides: ["설정", "이 진입"] as const, runSides: ["진행", "시험 상태"] as const,
  /* 시작 */
  place: "시작 장소", placeNo: "장소 없이 (모든 대화방 진입만)", entry: "바로 누를 진입", entryNo: "고르지 않음 (시작한 뒤 직접 누르기)", entryAny: "모든 대화방",
  judge: "판정 (주사위)", judges: { roll: "굴리기", ok: "늘 성공", fail: "늘 실패", ask: "매번 고르기" }, judgeSay: { roll: "판정마다 실제로 굴림.", ok: "모든 판정 성공 — 성공 갈래 확인용.", fail: "모든 판정 실패 — 실패 갈래 확인용.", ask: "판정마다 결과 선택 — [한 걸음 되돌리기]와 함께 쓰면 모든 갈래 확인 가능." },
  luck: "확률 · 뽑기", lucks: { roll: "굴리기", ask: "매번 고르기" }, luckSay: { roll: "확률 · 무작위 · 뽑기 · 탐색 · 추적자를 실제로 굴림.", ask: "확률 · 무작위 · 뽑기 · 탐색 · 추적자마다 결과 선택." },
  /* 시험 캐릭터 */
  mates: "시험 동료", matesSay: `동료의 행동은 GM이 대신 선택. 동료의 스탯은 모두 ${TRY.mate}.`, people: "명",
  who: "시험 캐릭터", whos: { even: "기본 (고르게)", set: "직접 정하기", copy: "참여 캐릭터 복사" }, whoSay: { even: "세계 설정의 총점을 스탯마다 고르게 · 상태는 시작값.", set: "스탯 · 상태 · 가방을 직접 설정.", copy: "참여 캐릭터의 지금 상태 · 스킬 · 가방 · 플래그를 복사. 원래 캐릭터는 그대로 유지." },
  copyOff: "참여 캐릭터 복사는 진행 중인 세계에서만 가능.", copyPick: "복사할 캐릭터", copyFail: "캐릭터를 불러오지 못함", dead: "사망",
  stats: "주스탯", bars: "상태", bag: "가방", bagNone: "가방이 비어 있음", bagAdd: "넣을 아이템", bagGo: "시험 가방에 넣기", bagOut: (n: string) => `${n} 빼기`, unit: "개", grade: "등급",
  /* 세계 상태 */
  day: "일차", tz: "시간대", facs: "시설", facSay: "시험에서는 모든 베이스캠프에 같이 적용.", flags: "세계 플래그", flagsIn: "플래그", flagNone: "플래그 없음", on: "켜짐", off: "꺼짐",
  roomFlags: "대화방 플래그", pairs: "페어", pairOn: "페어", pairOff: "페어 아님", cnts: "진입 횟수 (세계 전체 · 대화방)",
  start: (n: string, entry: boolean) => (entry ? `시험 시작 — "${n}"부터` : n ? `시험 시작 — ${n}에서` : "시험 시작"),
  /* 이 진입 */
  pre: "바로 누를 진입", preNone: "고른 진입 없음 — 시작한 뒤 진입 목록에서 직접 누르기.", conds: "보이는 조건", condNone: "조건 없음 — 항상 보임", ed: "블록 편집기에서 열기", sum: "시험 설정",
  preShut: (why: string) => `지금 설정으로는 참여자에게 ${why} — 시험은 조건을 무시하고 시작.`, seen: { hide: "안 보임", lock: "잠김", end: "횟수 끝" },
  sumK: { start: "시작", who: "시험 캐릭터", mates: "시험 동료", judge: "판정", luck: "확률 · 뽑기", world: "세계" }, alone: "없음", flagN: (n: number) => `플래그 ${num(n)}개 켬`, copied: (n: string) => `${n} 복사`,
  /* 진행 */
  stale: "편집기에서 수정한 블록이 있음 — [처음부터]를 누르면 반영.",
  undo: "한 걸음 되돌리기", again: "처음부터", stop: "시험 끝내기", began: (place: string, day: string, n: number) => `시험 시작 · ${place} · ${day}${n ? ` · 동료 ${num(n)}명` : ""} · 기록 없음`,
  log: "시험 대화", empty: "아래에서 진입을 눌러 시작", acts: { entry: "진입", move: "이동", bag: "아이템", time: "시간 · 판정" }, actList: "할 일",
  as: "누르는 캐릭터", entNone: "이 장소에 진입 없음", press: "누르기", force: "조건 무시하고 누르기", st: { open: "열림", lock: "잠김", hide: "숨김", end: "횟수 끝" }, draft: "덜 채움", left: (n: number) => `남은 ${num(n)}번`, entFind: "진입 찾기",
  busy: (n: string) => `진입 "${n}" 진행 중`, endRun: "강제로 끝내기", lost: "진입을 불러오지 못함",
  rooms: "보는 대화방", roomOf: (place: string, who: string) => `${place} · ${who}`,
  to: "옮길 장소", go: "이동", goForce: "조건 무시하고 이동", noMove: "옮길 수 있는 장소 없음",
  itemFind: "아이템 찾기", use: "쓰기", equip: "장착", unequip: "해제", toss: "버리기", aim: (n: number) => (n > 1 ? `대상 (${num(n)}명까지)` : "대상"), batOnly: "전투 중에만 사용",
  time: "시간 보내기", timeSay: "시험의 시계는 멈춰 있음 — 눌러야 흐름.", waits: (m: number) => `+${m >= 1440 ? `${num(m / 1440)}일` : m >= 60 ? `${num(m / 60)}시간` : `${num(m)}분`}`,
  due: { wait: "선택 시간", battle: "전투 턴", timer: "제한시간", letter: "편지" }, dueGo: (what: string, ms: number) => `${what} 끝까지 · ${span(ms)}`, dueLetter: (ms: number) => `편지 도착까지 · ${span(ms)}`, passed: (ms: number) => `시작한 뒤 ${span(ms)} 지남`,
  mut: "변이 전투", mutGo: (n: string) => `${withJosa(n, "와/과")} 전투 시작`,
  ask: { judge: (who: string, label: string) => [who, label || "판정"].filter(Boolean).join(" · "), dc: (dc: number, plus: number, need: number, die: string) => `성공수치 ${num(dc)} · 스탯과 보정 ${num(plus)} · ${die} 합 ${num(need)} 이상이면 성공`, never: (ok: boolean) => `주사위로는 ${ok ? "성공" : "실패"} 불가 — 결과만 정함`, ok: "성공으로", fail: "실패로", roll: "굴리기", pick: "무엇이 나온 것으로 할지 선택", pct: (p: number) => `${p.toLocaleString("ko-KR")}%`, back: "그만두기" },
  /* 옆 칸 */
  side: "시험 상태", sideTabs: { chr: "상태", world: "플래그 · 세계", trail: "지나온 블록" }, sideList: "시험 상태 내용", chr: "캐릭터", sideSay: "누르는 대로 바로 적용.", matesBusy: "진입이 끝난 뒤 변경 가능.",
  trailNone: "아직 지나온 블록 없음", trailSay: "누르면 블록 편집기의 그 블록으로 이동.", trailSayNew: "누르면 새 탭의 블록 편집기에서 열림.",
  give: "넣기",
  why: {
    need: (t: string) => `필요: ${t}`,
    draft: "덜 채운 진입 — 저장해도 참여자에게 안 보임", sys: (n: string) => `시스템 꺼짐 — ${n}`, tod: (n: string) => `시간대 ${n}에만`, mpc: "MPC가 이 장소에 없음", fac: (n: string) => `시설 "${n}" 안 지음`, act: "행동 횟수 부족", end: "횟수 끝",
    unseen: "지도에 안 보임", locked: "들어가는 조건 안 맞음", flag: (n: string) => `해금 플래그 "${n}" 꺼짐`,
  },
  noTitle: "제목 없음", bgm: (world: boolean, t: string | null) => `브금 — ${world ? "세계 전체" : "이 대화방"} · ${t === null ? "세계 브금으로" : t || "끔"}`,
  letter: (to: string, from: string, t: string) => `편지 도착 — ${to}에게 · ${from}${t ? ` · ${t}` : ""}. 붙은 물건은 옆 칸에서 직접 추가`,
  /* 창 · 덜 채운 항목 */
  win: {
    shop: (n: string) => `${n} 상점 창`, gift: (n: string) => `${n} 선물 창`, edu: (n: string) => `${n} 교육 창`, quest: (n: string) => `${n} 퀘스트 창`, board: (n: string) => `${n} 게시판 창`,
    craft: (n: string) => `${n} 제작 창`, farm: (n: string) => `${n} 키우기 창`, base: (n: string) => `${n} 거점 창`, quests: "퀘스트창", letter: "편지창", dex: "도감창",
  },
  opens: (n: string) => `〈${n}〉 열림 — 시험은 여기까지. 물건 · 화폐 · 호감도는 옆 칸에서 직접 변경`,
  stub: (kind: string, n: string) => `덜 채운 항목 — ${kind} "${n}"`, stubSee: "채우러 가기", fail: "진행 불가",
} as const;
