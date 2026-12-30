/** 목록 관리 · 큰 효과 창의 글(W9-② · 시안 11-3 · 11-4). 시스템 글은 명사형으로 끝나요. 조사는 lib/text/josa.ts 하나로만 */
import { withJosa } from "@/lib/text/josa";
import type { EffectFault } from "./engine/valid";
import type { ListKind, Method } from "./keys";

const num = (n: number) => n.toLocaleString("ko-KR");
export const KIND_NAME: Record<ListKind, string> = {
  item: "아이템", recipe: "레시피", explore: "탐색 표", gacha: "뽑기 표", enemy: "적", tracker: "추적자", mpc: "MPC", quest: "퀘스트", training: "교육 · 훈련", bond_stage: "유대 단계", skill: "스킬",
  coop_skill: "협동 스킬", ailment: "상태이상", threshold: "수치 도달 문구", madness: "광기 표", gauge: "생존 게이지", pet: "펫", farm: "키울 것", facility: "시설", ending: "엔딩", handout: "핸드아웃",
};
export const LT = {
  menu: { label: "GM 메뉴", set: "세계 설정", lists: "목록 관리", places: "장소 · 지도" },
  title: "목록 관리",
  open: "목록 관리 열기",
  nav: "목록 종류",
  group: { char: "캐릭터", thing: "물건", fight: "전투", people: "사람", base: "거점", rec: "기록" },
  tab: { base: "기본", eff: "효과", cure: "푸는 법", text: "문구", sym: "증상", gauge: "게이지", use: "쓰기 · 장착", trade: "가격 · 거래", uses: "쓰는 곳" },
  f: {
    name: "이름", eff: "효과", effOpt: "효과 (선택)", use: "쓰는 때", cnt: "횟수", cntN: "하루 횟수", cost: "비용", costB: "어느 상태", costI: "비용 아이템", costA: "어느 행동 횟수", costN: "비용 양",
    stackMax: "최대 몇 겹", owner: "주인 캐릭터", d: "설명", ppl: "참여 인원", bond: "쓸 수 있는 유대", mark: "표시 글자 (2자까지)", dur: "얼마 동안", durN: "몇 턴 · 몇 시간", auto: "저절로 풀릴 확률 (턴 · 시간마다)",
    again: "또 걸리면", tick: "효과 나는 때", tickN: "몇 분마다", cureI: "푸는 아이템", cureA: "푸는 행동", itemOrCat: "아이템 · 분류", bar: "상태", at: "수치", dir: "방향", t: "문구", symT: "증상 글",
    start: "시작값", less: "줄어드는 때", hours: "몇 시간마다", lessN: "줄어드는 양", zeroE: "0이 되면 효과", fill: "채우는 아이템", plus: "채우는 양",
    cat: "분류", rar: "희귀도", pic: "그림", itemD: "설명 (가방에 보이는 글)", say: "사용 문구 (쓸 때 대화창에)", hit: "총으로 때릴 때 피해", am: "맞는 탄환", dmg: "쏠 때 피해", when: "쓸 수 있는 때",
    slot: "장비칸", left: "처음 남은 횟수", unit: "횟수가 줄어드는 단위", stack: "한 칸에 겹치기 (최대)", noSell: "팔 수 없음", buy: "살 때 가격 (기본)", sell: "팔 때 가격 (기본)", give: "주고받기",
  },
  o: {
    use: [["any", "언제나"], ["bat", "전투 중에만"], ["out", "전투 밖에서만"]],
    cnt: [["bat", "전투당 1회"], ["day", "하루 N회"], ["world", "세계당 1회"], ["inf", "무제한"]],
    cost: [["none", "없음"], ["bar", "상태"], ["item", "아이템"], ["act", "행동 횟수"]],
    ppl: [["2", "2명"], ["3", "3명 이상"]],
    ailDur: [["turn", "N턴"], ["hour", "실제 N시간"], ["cure", "풀 때까지"]],
    again: [["up", "세짐"], ["time", "시간만 늘어남"], ["no", "안 겹침"]],
    tick: [["turn", "매 턴"], ["min", "실제 N분마다"]],
    dir: [["down", "내려가서 닿을 때"], ["up", "올라가서 닿을 때"]],
    less: [["turn", "턴마다"], ["hour", "실제 N시간마다"], ["day", "일차마다"], ["sleep", "잠자기마다"]],
    unit: [["turn", "턴"], ["hour", "실제 시간"]],
  },
  u: { time: "회", fold: "겹", over: "점 이상", min: "분", hour: "시간", ea: "개" },
  method: {
    use: ["쓰기", "가방에서 쓰면 효과가 나고 1개 소모"], equip: ["장착", "장비칸에 끼운 동안 효과 적용"], mat: ["재료", "제작 재료 · 조건으로만 사용. 가방에서 쓰기 불가"], key: ["중요", "팔기 · 주고받기 불가. 조건으로 사용"],
    learn: ["배우기", "쓰면 레시피 등을 배우고 1개 소모"], gun: ["총", "총기 칸에 장착. 맞는 탄환이 있으면 쏘기 · 없으면 총으로 때리기"], ammo: ["탄환", "맞는 총에서 쏠 때 1개씩 소모"],
  } satisfies Record<Method, readonly [string, string]>,
  ph: {
    item: "예: 진통제", itemD: "예: 출혈 같은 상태를 멈추는 약", say: "예: 알약 두 개를 삼켰다", skill: "예: 급소 찌르기", coop: "예: 공명", coopD: "예: 두 사람이 함께 쓰는 기술", ail: "예: 출혈", mark: "예: 출", cureA: "예: 휴식 · 붕대 감기",
    reach: "예: 숨이 가빠지기 시작해요", mad: "예: 환청", madT: "예: 누군가 이름을 부르는 소리가 들려요", gauge: "예: 배고픔",
  },
  add: { item: "+ 아이템 더하기" },
  none: { am: "탄환 분류의 아이템 없음 — 탄환 아이템 먼저 필요" },
  note: {
    always: "상시 적용 스킬 — 횟수와 비용 없음.",
    stackMax: "중복 사용 시 겹치는 수. 한 번 바뀌고 끝나는 효과(체력 ± 등)와는 무관.",
    skillPic: "스킬 그림과 대사는 주인이 유대 · 스킬창에서 입력.",
    turn: "1턴 = 진입을 하나 누르거나 장소를 옮기는 한 번. 전투에서는 라운드 하나.",
    ail: "한 번 바뀌는 효과(체력 ± 등)는 효과 나는 때마다, 이어지는 효과(판정 −2 · 행동 못 함 등)는 걸려 있는 동안 적용.",
    cureA: "멤버에게 보여 주는 글. 저절로 풀리지는 않음.",
    reach: "상태가 그 수치에 닿는 순간 본인에게 나오는 문구. 체력 · 정신력은 내려가서, 오염도는 올라가서 닿는 것이 보통.",
    reachOnce: "캐릭터마다 처음 한 번만 표시. 같은 상태 · 수치 · 방향은 하나만 가능.",
    mad: "뽑히는 때는 왼쪽 목록 위 [뽑는 때]에서 변경.",
    gauge: "아래 아이템을 쓰면 효과가 없어도 게이지 회복. 0이 되면 효과는 0에 머무는 동안 적용.",
    hit: "탄환이 없을 때의 피해.",
    dmg: "공격값 스탯에 더해지는 피해.",
    noEff: "재료 · 중요 아이템은 효과 없음. 조건 · 재료로만 사용.",
    banned: "세계 설정에서 전투 중 아이템을 막았으면 그 설정 우선.",
    worn: "해제하면 남은 횟수 그대로 가방으로. 쓰던 것은 새것과 따로 한 칸.",
    noSell: "상점에서 사고팔기 불가",
    keySell: "중요 아이템은 늘 팔기 불가", keyGive: "중요 아이템은 늘 주고받기 불가",
    price: "MPC 상점마다 다른 가격 가능. 비우면 여기 값 사용.",
  },
  /* 목록 */
  search: "이름 · 설명에서 찾기", searchReach: "문구로 찾기", fltOf: "거르기",
  flt: { all: "전체", bad: "고칠 것", draft: "덜 채움", hidden: "숨김" },
  add1: (k: ListKind) => `+ 새 ${KIND_NAME[k]}`,
  /** 새 항목의 처음 이름 — 종류 이름이 길어 이름 칸을 넘으면 짧게("새 게이지 1") */
  fresh: (k: ListKind, n: number) => `새 ${k === "gauge" ? "게이지" : KIND_NAME[k]} ${num(n)}`,
  empty: "아직 없음", noHit: "찾는 항목 없음",
  countOf: (n: number, max: number) => `${num(n)} / 최대 ${num(max)}`, ea: (n: number) => `${num(n)}개`,
  full: (k: ListKind, max: number) => `${KIND_NAME[k]} 한도 ${num(max)}개`,
  badge: { movedN: (n: number) => `바뀐 것 ${num(n)}`, stub: (n: number) => `채울 것 ${num(n)}`, bad: "고칠 것", draft: "덜 채움", fresh: "새로", moved: "바뀜", hidden: "숨김", gone: "지움" },
  noPic: "그림 없음 — 글자로만 표시",
  pickOne: "왼쪽에서 항목 선택",
  offKinds: (l: string) => `꺼진 시스템의 목록은 숨김: ${l}`, toSys: "세계 설정 › 시스템",
  stubs: (n: number) => `채울 것 ${num(n)}개`,
  toList: "목록으로", toKinds: "종류로",
  prev: "이전 쪽",
  /* 편집 */
  hide: "숨기기", show: "다시 보이기", del: "지우기", undoOne: "되돌리기", copy: "복제",
  copyName: (n: string) => `${n} 복사`,
  hideSay: "숨긴 항목 — 새로 나오지 않음. 이미 가진 것은 그대로.",
  goneSay: "저장하면 삭제. [되돌리기]로 취소 가능.",
  draftSay: "다른 칸에서 이름만 만든 항목. 비어 있어도 저장 가능.",
  draftDone: "다 채웠음",
  /* 오른쪽 미리보기(시안 11-3) */
  pv: {
    where: { item: "가방 · 아이템 칸", skill: "시스템창 › 유대 · 스킬", coop_skill: "시스템창 › 유대 · 스킬", ailment: "상태창", threshold: "대화창 (처음 한 번)", madness: "광기 증상", gauge: "상태창 · 게이지" } as Partial<Record<ListKind, string>>,
    sys: "시스템", me: "쓴 캐릭터", eff: "효과", eff1: (g: string) => `효과 (${g})`, slot: "장비칸", left: (n: unknown, u: string) => `남은 ${String(n)}${u}`, stack: "겹치기", upTo: (n: unknown) => `${String(n)}개까지`, price: "가격", noSell: "팔기 불가",
    trade: (buy: string, sell: string, coin: string) => `살 때 ${buy} · 팔 때 ${sell} ${coin}`, dash: "—", noSay: "(문구 없음)", am: "맞는 탄환", hit: "때릴 때 피해", dmg: "쏠 때 피해", cnt: "횟수", cost: "비용", none: "없음", tick: "효과 나는 때", dur: "지속",
    auto: (n: unknown) => `저절로 풀릴 확률 ${String(n)}%`, cure: "푸는 법", when: "언제", at: (bar: string, n: unknown, up: boolean) => `${withJosa(bar, "이/가")} ${String(n)} ${up ? "이상으로 올라갈 때" : "이하로 내려갈 때"}`,
    start: "시작", less: "줄어듦", zero: "0이 되면", fill: "채우기", bondOf: (ppl: string, n: unknown) => `${ppl} · 유대 ${String(n)} 이상`, meth: "쓰는 방식", madWhen: "뽑는 때",
  },
  on: "켬", off: "끔", yes: "가능", no: "불가", choose: "고르기", clear: "비우기",
  byG: "등급마다 효과 따로", byGSay: "제작 등급마다 다른 효과", gradeNow: "고칠 등급",
  amt: { how: "수치의 꼴", num: "숫자", dice: "주사위", n: "몇 개", m: "몇 면", add: "더하기" },
  rowDel: (l: string, i: number) => `${l} ${num(i)}번째 줄 빼기`, up: "위로", down: "아래로", rowUp: (l: string, i: number) => `${l} ${num(i)}번째 줄 위로`, rowDown: (l: string, i: number) => `${l} ${num(i)}번째 줄 아래로`,
  mk: (n: string, k: ListKind) => `+ "${n}" ${withJosa(`새 ${KIND_NAME[k]}`, "으로/로")} 만들기`,
  mkSay: "이름만 생성 — 나머지 칸은 목록에서 입력",
  made: (n: string, k: ListKind) => `${KIND_NAME[k]} "${n}" 추가 · 덜 채움`,
  noName: "이름 없음", always: "평소", atStage: (n: string) => `호감도 "${n}"`, atTz: (n: string) => `시간대 "${n}"`,
  catAll: (n: string) => `${n} 전체`, lost: "없어진 항목", more: (n: number) => `그 밖에 ${num(n)}개 — 이름을 더 입력`,
  /* 쓰는 곳 */
  uses: {
    none: "쓰는 곳 없음", at: { list: "목록", entry: "진입", place: "장소", set: "세계 설정", held: "캐릭터" }, held: (n: number) => `캐릭터 ${num(n)}명이 가졌거나 진행 중`, built: (n: number) => `베이스캠프 ${num(n)}곳에 지어짐`, run: (n: number) => `지금 진행 중인 흐름 ${num(n)}개에서 사용`, count: (n: number) => `쓰는 곳 ${num(n)}곳`,
    say: "쓰는 곳이 있는 항목은 삭제 불가 — 그곳에서 먼저 빼거나 숨기기로 전환.",
    stop: "쓰는 곳이 있어 삭제 불가 — 아래에서 먼저 빼거나 [숨기기]로 전환.", stopHeld: "캐릭터가 갖고 있거나 진행 중이라 삭제 불가 — [숨기기]로 전환.", stopRow: (n: string) => `"${n}" 빼기 불가 — 아래에서 쓰는 중. 누르면 그 항목으로 이동`, stopTogo: "진입이 쓰는 것은 그 진입을 수정해야 빼기 가능", back: (n: string) => `"${n}" 삭제 취소 — 쓰는 곳 있음`,
  },
  /* 목록 설정 */
  cfg: {
    item: "분류 · 희귀도", madness: "뽑는 때", cats: "분류", rars: "희귀도", catN: "분류 이름", m: "쓰는 방식", a: "공격 스탯", a0: "세계 기본", addCat: "+ 분류 더하기", newCat: (n: number) => `새 분류 ${num(n)}`,
    rarN: "단계 이름", c: "색", w: "뽑기 가중치", addRar: "+ 단계 더하기", newRar: (n: number) => `새 단계 ${num(n)}`, wSay: "가중치는 뽑기 표의 \"희귀도로 자동\"과 분류 전체에서 사용. 클수록 자주 등장.",
    catSay: "쓰고 있는 분류 · 희귀도는 빼기 불가 — [빼기]를 누르면 쓰는 곳 표시.", colors: { gray: "회색", green: "초록", blue: "파랑", purple: "보라", gold: "금색" }, when: "광기 표를 뽑는 때",
    whens: [["below", "정신력이 N 이하로 떨어질 때마다"], ["zero", "0이 될 때"], ["both", "둘 다"]], n: "N", whenSay: "표에서 무작위로 하나 선택.", back: "목록으로",
  },
  /* 저장 */
  save: "저장", count: (n: number) => (n ? `바뀐 것 ${num(n)}개` : "바뀐 것 없음"), live: "진행 중 · 저장하면 바로 반영", prep: "준비 중 · 참여자에게는 아직 안 보임", fix: (n: string) => `고칠 것: ${n}`, saved: "저장 완료", changes: "바뀐 것", revertAll: "모두 되돌리기", close: "닫기", fail: "저장 실패",
  what: { new: "새로 만듦", del: "지움", edit: "고침", cfg: "목록 설정" },
  clash: { title: "다른 창에서 바뀐 항목", body: "내가 고치는 동안 다른 GM이 저장한 항목. 하나씩 골라야 저장 가능.", now: "지금 저장된 값", mine: "내 값", keep: "내 값으로 덮기", drop: "내 것 버리기", gone: "다른 GM이 지움", go: "고른 대로 저장", stay: "계속 수정" },
  why: {
    empty: "비어 있음", long: "글자 수나 쓸 수 없는 글자 확인 필요", range: (a: number, b: number) => `${num(a)} ~ ${num(b)} 사이`, choice: "다시 선택 필요", gone: "없어진 항목 — 다시 선택 필요", dup: "같은 것이 두 번", eff: "효과 확인 필요", many: "줄이 너무 많음",
    name: "이름 필요", taken: "같은 이름 있음", same: "같은 상태 · 수치 · 방향의 문구 있음", used: "쓰는 곳이 있어 삭제 불가", full: "목록 한도 초과", gauge: (n: number) => `생존 게이지는 ${num(n)}개까지`, mix: "상시 적용 효과와 누르는 효과는 함께 불가", aim: "고르는 대상은 한 스킬에 하나",
    cost: "횟수 · 비용 확인 필요", owner: "주인 캐릭터 없음", perChar: "이 캐릭터의 스킬 한도 초과", pic: "그림 확인 필요", amt: "피해 값 필요", cat: "분류 확인 필요", last: "하나 이상 필요",
    least: (n: number) => `${num(n)}개 이상 필요`, order: "최소가 최대보다 큼", line: (i: number, why: string) => `${num(i)}번째 줄 — ${why}`, cell: (i: number, l: string, why: string) => `${num(i)}번째 줄 ${l} — ${why}`, cell2: (at: string, l: string, why: string) => `${at} · ${l} — ${why}`,
    stepped: (a: number, b: number, u: number) => `${num(a)} ~ ${num(b)} 사이 · ${u} 단위`,
  },
  /* 효과 창 */
  eff: {
    winNew: "효과 더하기", winEdit: "효과 수정", add: "+ 효과 더하기", edit: "수정", del: "빼기", none: "효과 없음", ok: "넣기", save: "고친 것 넣기", stop: "그만두기", piece: "+ 수치 조각 더하기", pieceDel: "이 조각 빼기", limit: "최소 · 최대 정하기",
    min: "최소", max: "최대", bar: "상태의 지금 값", dmg: "이번 전투에 받은 피해 합", bond: "유대", foes: "적 수", stat: "스탯", mul: "배수", who: "누구의", whos: { me: "나", tg: "대상", sum: "참여자 합", hi: "가장 높은 값" }, what: "어느 것",
    later: "아직 지원하지 않는 효과", bad: "고칠 것", result: "적용 결과", cond: "켜지는 때", condP: "어느 상태", condV: "값",
    conds: { none: "언제나", le: "상태가 N 이하일 때", ge: "상태가 N 이상일 때", tz: "시간대", place: "장소", inBat: "전투 중에만", outBat: "전투 밖에서만" },
    whileOn: { equip: "장착한 동안", ail: "걸려 있는 동안", mad: "증상이 있는 동안", gauge: "0인 동안", reach: "그 수치를 넘어 있는 동안", mut: "변이한 동안", place: "머무는 동안", fac: "시설이 있는 동안", trait: "늘" },
    pick: { ail: "상태이상", gauge: "게이지", flag: "플래그", place: "장소", recipe: "레시피", pet: "펫", mpc: "MPC" }, allGauges: "모든 게이지", anyAil: "모든 상태이상",
    fault: {
      kind: "효과 선택 필요", ctx: "이 자리에 넣을 수 없는 효과", off: "이 세계에서 쓰지 않는 효과", pick: "적용할 대상 항목 선택 필요", target: "\"누구에게\" 변경 필요", foe: "적에게는 걸 수 없는 효과", foe_only: "적에게만 가능한 효과", tgn: "몇 명(몇 마리)까지인지 입력 필요",
      minus: "빼기가 통하지 않는 효과", dice: "상시 적용 효과에는 주사위 사용 불가", foe_when: "적에게 쓰는 아이템은 \"전투 중에만\"으로 설정 필요", self_revive: "부활은 다른 사람에게만 가능", self_cover: "대신 맞기는 다른 사람에게만 가능", self_ail: "자기 자신을 다시 거는 상태이상",
      mix: "한 아이템에서 고르는 사람은 한 가지로만 — \"고른 한 명\"과 \"고른 여러 명\"은 섞을 수 없고, 여러 명이면 수도 같게", parts: "수치 입력 필요", unit: "이 효과에 맞지 않는 단위", range: "최소가 최대보다 큼", dur: "\"얼마 동안\" 확인 필요", bat_when: "\"이번 전투\"는 전투 중에만 쓰는 아이템에만 가능", cond: "켜지는 때 확인 필요", pct: "확률 확인 필요",
    } satisfies Record<EffectFault, string>,
  },
} as const;
