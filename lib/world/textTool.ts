/** GM 도구의 글(W9-⑤ · 시안 11-7 · 11-8 · D11-W9-5). 시스템 글은 명사형으로 끝나요. 조사는 lib/text/josa.ts 하나로만 */
import { withJosa } from "@/lib/text/josa";
import type { ToolWhy, LogFlt } from "./tool/form";
import { TOOL } from "./limits";

const num = (n: number) => n.toLocaleString("ko-KR");
const sign = (n: number) => (n > 0 ? `+${num(n)}` : `−${num(Math.abs(n))}`);
export const TL = {
  title: "GM 도구", open: "GM 도구 열기", openChar: "GM 도구로 수정", menuSub: "캐릭터와 세계 진행을 직접 수정",
  nav: "GM 도구 칸", toNav: "칸 목록으로",
  sec: { chr: "캐릭터 고치기", bulk: "한꺼번에 주기", world: "세계 진행", log: "손댄 기록", try: "시험 플레이", check: "점검 · 최근 고친 것" },
  sub: {
    chr: (n: number) => `${num(n)}명 · 상태 · 스탯 · 아이템`, noChar: "아직 캐릭터 없음", bulk: "모두 · 대화방 · 골라서 한 번에", world: (day: string, rooms: number) => `${day} · 대화방 ${num(rooms)}개`,
    log: (n: number) => (n ? `${num(n)}건 · GM과 공동 GM만 열람` : "아직 없음"), check: "고칠 것 · 덜 채운 것 모아 보기",
  },
  sides: ["수정", "미리보기"] as const, after: "적용하면", flagsOn: "켜진 세계 플래그", dayOf: (n: number) => `${num(n)}일차`, badge: (n: number) => `바꿀 것 ${num(n)}`, offBadge: "진행 중에 사용",
  prep: "준비 중인 세계 — 진행을 시작한 뒤 사용 가능.", done: "완결된 세계 — 기록과 점검만 사용 가능.",
  tabs: { bar: "상태", st: "스탯 · 특성", bag: "아이템 · 화폐", flag: "플래그 · 횟수", rel: "관계 · 퀘스트" }, tabList: "고칠 내용",
  who: "고칠 캐릭터", pickChar: "고칠 캐릭터를 골라 주세요", dead: "사망", by: (n: string) => `오너 ${n}`, room: (n: string) => `지금 "${n}"`, noRoom: "들어간 대화방 없음",
  was: (v: string) => `원래 ${v}`, less: (l: string) => `${l} 줄이기`, more: (l: string) => `${l} 늘리기`,
  fight: (n: string, paused: boolean) => (paused ? `"${n}"에서 전투 일시정지 중 — 수정 가능` : `"${n}"에서 전투 중 — 일시정지 후 상태 · 스탯 수정 가능`), pause: "전투 일시정지", resume: "전투 재개", paused: "전투 일시정지됨", resumed: "전투 재개됨",
  /* 상태 */
  bars: "상태", ails: "상태이상", ailOn: "걸림", ailOff: "없음", mads: "광기 증상", madDel: "빼기", madSay: "증상은 빼기만 가능.", gauges: "생존 게이지", mut: "변이", mutSay: (h: number) => `남은 유예 ${num(h)}시간`, grace: "남은 유예 (시간)", mutCure: "변이 풀기", mutBack: "변이 그대로",
  deadSay: "사망한 캐릭터 — 부활시킨 뒤 수정 가능.", revive: (hp: number) => `부활 · 체력 ${num(hp)}`, reviveBack: "부활 취소", reviveSay: "세계 설정에서 부활을 꺼 둔 세계에서도 가능.",
  /* 스탯 */
  stats: "주스탯 (1 ~ 10)", traits: "특성 (0 ~ 10)", sum: (n: number, total: number) => `합 ${num(n)} · 세계 설정의 총점 ${num(total)}`, sumSay: "총점과 달라도 적용 가능.",
  /* 아이템 */
  coin: "화폐", bag: (n: number, max: number) => `가방 (${num(n)} / ${max ? num(max) : "제한 없음"})`, bagNone: "가방이 비어 있음", claims: "받을 것", worn: "장착 중", give: "아이템 주기", giveN: "개수", unit: "개", giveGo: "바꿀 것에 넣기", giveG: "등급", noTake: "아이템 회수 기능 없음 — 합의 후 주인이 버리기.",
  full: "가방이 가득 차서 주기 불가",
  /* 플래그 · 횟수 */
  flags: "이 캐릭터의 플래그", flagNone: "캐릭터마다 켜는 플래그 없음", flagSay: "세계 전체 · 대화방 플래그는 세계 진행에서 변경.", flagSecret: "플래그 변경은 주인에게 알리지 않음.", acts: "행동 횟수", left: (a: number, b: number) => `남은 ${num(a)} / ${num(b)}번`, fill: "채우기", fillBack: "채우기 취소", actFull: "이미 가득",
  actNone: "하루 횟수를 정한 행동 없음", cnts: "진입 횟수", cntN: (n: number) => `${num(n)}번 누름`, cntGo: "돌려주기", cntBack: "돌려주기 취소", cntNone: "횟수를 쓴 진입 없음", noEntry: "이름 없는 진입",
  /* 관계 */
  favor: "호감도", favorFind: "MPC 찾기", whoFind: "캐릭터 찾기", questFind: "퀘스트 찾기", bond: (n: string) => `${n} · 다른 캐릭터와`, bondSay: "두 캐릭터가 같이 가진 값 — 상대 쪽도 같이 변경.", quests: "퀘스트", qst: { none: "안 받음", got: "진행 중", done: "완료", quit: "포기" } as Record<string, string>, questSay: "완료로 바꿔도 보상은 지급되지 않음 — 줄 것은 아이템 · 화폐에서 따로.",
  pet: "펫", petHp: (n: string) => `${n} 체력`, petNone: "함께하는 펫 없음", petGive: "줄 펫", petDrop: "펫 없애기", petBack: "없애기 취소", petPick: "안 줌",
  relNone: "호감도 · 유대 · 퀘스트 · 펫을 쓰지 않는 세계",
  /* 한꺼번에 */
  to: "누구에게", tos: { all: "모두", room: "대화방", pick: "골라서" }, toRoom: "대화방", toPick: "받을 캐릭터", what: "무엇을", whats: { item: "아이템", coin: "화폐", bar: "상태", act: "행동 횟수" }, which: "어느 상태", amount: "더하거나 뺄 양", plus: "더하기", minus: "빼기", pickOut: (n: string) => `${n} 빼기`, actAll: "모든 행동 횟수", actWhich: "어느 행동",
  put: "바꿀 것에 넣기", preview: "받는 사람", okN: (a: number, b: number) => `${num(a)}명 적용${b ? ` · ${num(b)}명 제외` : ""}`, noOne: "받을 수 있는 캐릭터 없음", end: "끝에서 멈춤",
  many: (who: string, n: number) => `${who} ${num(n)}명`,
  /* 세계 진행 */
  wtabs: { time: "시간", flag: "플래그", fight: "전투", etc: "제한시간 · 횟수" }, wtabList: "세계 진행 내용",
  day: "일차", daySay: "올리면 모든 대화방에 일차 줄 표시 · 일차마다 바뀌는 것이 넘어간 만큼 진행. 내리면 숫자만 변경.", tz: "대화방마다 시간대", tzOff: "시간대를 쓰지 않는 세계", rooms: "열린 대화방 없음", people: (n: number) => `${num(n)}명`,
  scope: "플래그 범위", scopes: { world: "세계 전체", room: "대화방" }, flagFind: "플래그 찾기", flagOn: (a: number, b: number) => `켜짐 ${num(a)} / ${num(b)}개`, flagNo: "플래그 없음", uses: "쓰는 곳",
  fights: "진행 중인 전투", fightNone: "진행 중인 전투 없음", round: "라운드", fightAt: (r: number, paused: boolean) => `${num(r)}라운드 · ${paused ? "일시정지 중" : "진행 중"}`, spar: "대련 — 일시정지만 가능", fightSay: "일시정지한 전투에서만 적 체력 · 라운드 · 남은 시간 수정 가능.", leftMin: "남은 시간 (초)", fix: "적용",
  foeCh: "캐릭터 고치기에서 수정", foeOut: "쓰러짐",
  timers: "제한시간", timerNone: "진행 중인 제한시간 없음", secs: "남은 시간 (초)", timerStop: "끝내기", hunt: "추적자", huntOff: "추적자를 쓰지 않는 세계", huntOn: "새로 나타남", huntStop: "멈춤", huntOffGo: "멈추기", huntOnGo: "다시 나타나게 하기", huntSay: "멈추면 저절로 나타나지 않음. 이미 나타난 추적자는 그대로.",
  now: "이 탭은 누르는 대로 바로 적용.", nowTwo: "제한시간 · 추적자는 누르는 대로 바로 적용.", fixed: "적용 완료", timerStopped: "제한시간 종료", cntRooms: "진입 횟수 (세계 전체 · 대화방)", allWorld: "세계 전체",
  /* 적용 */
  bar: { none: "바꿀 것 없음", n: (n: number) => `바꿀 것 ${num(n)}개`, go: "적용" }, apply: "적용 확인", back: "되돌리기", dropAll: "모두 되돌리기", why: "까닭 (선택 · GM만 열람)", whyPh: "예: 전투 피해 계산 오류", tell: "주인에게 알림", tellSay: "알림과 함께 바뀐 값이 그 캐릭터의 대화방에 주인과 GM에게만 표시.",
  moved: (a: string, b: string) => `그사이 ${a} → ${b}`, movedTop: "그사이 바뀐 값 있음 — 확인 후 다시 적용", stuckTop: "적용 불가 항목 있음",
  saved: (n: number, told: number) => `적용 완료 · ${num(n)}개${told ? ` · 주인 ${num(told)}명에게 알림` : ""}`, skipped: (l: string) => `제외: ${l}`, same: "이미 같은 값", full80: `한 번에 ${num(TOOL.puts)}개까지`, fullMany: `한꺼번에 주기는 한 번에 ${num(TOOL.many)}줄까지`, failed: "적용 실패 — 다시 시도", added: "바꿀 것에 추가",
  whys: { gone: "없어진 항목", dead: "사망한 캐릭터", alive: "이미 살아 있음", battle: "전투 중 — 일시정지 필요", full: "가방 가득", range: "범위 밖의 값", off: "사용할 수 없는 항목", pet: "이미 펫과 함께함" } satisfies Record<ToolWhy, string>,
  big: {
    die: "체력 0 — 사망 처리", mut: (b: string) => `${b} 끝 — 변이 시작`, dieAt: (b: string) => `${b} 끝 — 사망 처리`, favor: (a: string, b: string) => `호감도 단계 "${a}" → "${b}"`, bond: (a: string, b: string) => `단계 "${a || "없음"}" → "${b || "없음"}"`,
    done: "보상 없이 완료로만 변경", none: "진행한 내용 삭제 · 다시 받기 가능", undone: "이미 받은 보상은 유지", got: "받는 조건과 상관없이 받음",
    up: (n: number) => `모든 대화방에 ${num(n)}일차 줄 표시 · 일차 기준 횟수 충전`, down: "숫자만 변경 — 지난 일은 그대로", flag: "이 플래그를 보는 조건에 바로 반영",
  },
  /* 글 한 줄 */
  say: {
    move: (l: string, a: string, b: string) => `${l} ${a} → ${b}`, stat: (n: string) => `주스탯 ${n}`, trait: (n: string) => `특성 ${n}`, favor: (n: string) => `호감도 ${n}`, bond: (n: string) => `유대 ${n}`, ail: (n: string, on: boolean) => `상태이상 ${n} ${on ? "걸림" : "해제"}`,
    mad: (n: string) => `광기 증상 ${n} 해제`, cure: "변이 해제", grace: "변이 유예(시간)", life: "부활", item: (n: string, c: number) => `${n} ${sign(c)}`, flag: (n: string, a: string, b: string) => `플래그 "${n}" ${a} → ${b}`, on: "켜짐", off: "꺼짐", fill: (n: string) => `행동 횟수 ${n} 충전`,
    act: (n: string) => `행동 횟수 ${n} 쓴 수`, cnt: (n: string) => `진입 횟수 "${n}" 돌려줌`, cnt2: (n: string) => `진입 횟수 "${n}" 쓴 수`, quest: (n: string, a: string, b: string) => `퀘스트 "${n}" ${a} → ${b}`, pet: "펫 체력", petOn: (n: string) => `펫 ${n} 지급`, petOff: (n: string) => `펫 ${n} 없앰`, day: "일차", tz: "시간대", fills: "행동 횟수 충전",
  },
  line: (text: string) => `GM — ${text}`,
  /* 손댄 기록 */
  log: {
    flt: { all: "전체", char: "캐릭터", world: "세계", etc: "그 밖" } satisfies Record<LogFlt, string>, fltOf: "기록 종류", find: "기록 찾기", none: "손댄 기록 없음", noHit: "찾는 기록 없음", told: "주인에게 알림", why: (t: string) => `까닭: ${t}`, back: "이 값으로 되돌리기", left: "나간 사람", sec: "GM과 공동 GM만 볼 수 있고, 수정하거나 지울 수 없음.",
    backed: "바꿀 것에 추가",
    msg: (who: string, room: string) => `${withJosa(who || "시스템", "이/가")} 쓴 글 삭제 (${room})`, add: (chars: string, room: string) => `다른 장소의 ${chars} — "${room}"에 넣음`, move: (room: string, a: string, b: string) => `"${room}" 장소 ${a} → ${b}`, del: (room: string) => `대화방 "${room}" 삭제`, restore: (room: string) => `대화방 "${room}" 복구`,
    fill: (who: string) => `행동 횟수 충전 (${who})`, all: "모든 캐릭터", nChars: (n: number) => `${num(n)}명`, hunt: (off: boolean) => `추적자 ${off ? "멈춤" : "다시 나타남"}`, end: (run: string, room: string) => `진입 "${run}" 강제 종료 (${room})`, timerEnd: (l: string, room: string) => `제한시간 "${l}" 끝냄 (${room})`, timer: (l: string, s: number, room: string) => `제한시간 "${l}" 남은 시간 ${num(s)}초로 변경 (${room})`,
    pause: (on: boolean, room: string) => `전투 ${on ? "일시정지" : "재개"} (${room})`, battle: (t: string, room: string) => `전투 수정 — ${t} (${room})`, revive: (n: string, room: string) => `${n} 부활 (${room})`, gone: "없어진 방", goneP: "없어진 장소", goneC: "없어진 캐릭터", many: (who: string, what: string) => `한꺼번에 · ${who} — ${what}`, other: "기록",
  },
  /* 점검 */
  check: {
    head: "점검", go: "점검하기", busy: "점검 중", names: 4, rest: (n: number) => `외 ${num(n)}개`, map: "지도 설정", say: "목록 · 장소 · 진입에서 고칠 것과 덜 채운 것을 모아 표시. 큰 세계는 시간이 걸릴 수 있음.", ok: "고칠 것 없음", at: { list: "목록 관리", place: "장소 · 지도", entry: "블록 편집기" }, n: (b: number, a: number, d: number) => [b ? `고칠 것 ${num(b)}` : "", a ? `확인할 것 ${num(a)}` : "", d ? `덜 채움 ${num(d)}` : ""].filter(Boolean).join(" · "),
    st: { bad: "고칠 것", ask: "확인할 것", draft: "덜 채움" }, more: (n: number) => `${num(n)}개 더 있음 — 앞의 것부터 정리`, see: "열기",
    recent: "최근 고친 것", recentNone: "아직 없음", rat: { set: "세계 설정", list: "목록 관리", place: "장소 · 지도", entry: "블록 편집기" } as Record<string, string>, flag: (n: string) => `플래그 ${n}`, cfg: "설정", order: "순서",
  },
} as const;
