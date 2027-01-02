/**
 * 세계형(V2)의 숫자 표 — 세계형의 글자 수 · 횟수 · 시간은 전부 여기에만 적어요(코어의 lib/config/limits.ts에는 섞지 않아요 — 떼어 낼 수 있게).
 *
 * 기준: 프로젝트 문서 `design/D1-scope-terms-numbers.md` 4-7 + `design/D11-world-additions.md` 16장 + `design/D11-W0-3.md`.
 * - 묶음이 자기 숫자를 더할 때 D1 4-7 · D11 16장의 이름 그대로 옮겨요. 여기 없는 숫자를 코드에 직접 쓰지 않아요.
 * - 묶음마다 그 값을 처음 쓸 때 채워요(W0-③ = "한 번만" 틀 · 실시간 길 · W1-① = 세계 · 사람).
 */

import { INVITE_CODE } from "@/lib/config/limits";

/**
 * 요청 번호표(D6a 12장 원칙 2 · D11 6장 · app.w_requests).
 * - keyMin ~ keyMax = 브라우저가 만든 번호표의 글자 수(영어 · 숫자 · `_` · `-`)
 * - keepHours = 이만큼 지난 번호표는 날마다 도는 일이 지워요(끊겨서 다시 보내는 것은 몇 초 ~ 몇 분 안의 일이라 넉넉한 값)
 * - resultBytes = 다시 보낸 요청에 돌려줄 "처음 답"의 끝(넘는 답은 적지 않고, 다시 온 요청에는 "이미 됐어요"만)
 */
export const REQ_TICKET = { keyMin: 16, keyMax: 64, keepHours: 48, resultBytes: 8 * 1024 } as const;

/**
 * 한 문이 한 번에 잠글 수 있는 방 · 캐릭터 수의 끝(잠금의 차례 틀 — lib/world/server/once.ts).
 * 방 하나의 사람 수(WORLD_MAX 30)보다 넉넉하게. 넘으면 문을 잘못 만든 것이라 오류로 멈춰요.
 * - rooms: "모든 대화방 공지" · 일차 +1 · 세계 전체 엔딩이 든 흐름은 그 세계의 **열린 방을 모두** 잠가요 → 한 세계의 열린 방 수(ROOM_LIMITS.open 100)보다 커야 해요.
 *   16이던 때는 열린 방이 17개째가 되는 세계에서 그런 진입이 모두 오류로 멈췄어요(D11-review-4 3장 ⑤ — 시험 world-review4가 두 값을 견줘요)
 */
export const LOCK_MAX = { rooms: 128, chars: 128, extra: 64 } as const;

/**
 * 실시간 표시(브라우저가 대화방 채널에 붙을 때 내는 짧은 표시 — D11-W0-3 3장).
 * - ttlSec = 표시가 사는 시간. 방에서 빠진 사람이 새 글을 더 들을 수 있는 가장 긴 시간이기도 해요(Supabase 실시간은 표시가 끝나면 끊어요).
 * - renewBeforeSec = 끝나기 이만큼 전에 새 표시로 바꿔요(탭이 보일 때만)
 * - topicsMax = 표시 하나에 실을 수 있는 채널 수(넘으면 지금 보는 방 것만 실어요)
 * - topicsMax = 출입증 하나에 적는 채널의 끝(방 전체 · 쓰는 중 · GM + 그 방의 내 캐릭터들 — 한 사람의 캐릭터는 CHAR_LIMITS.safe까지)
 */
export const RT_TOKEN = { ttlSec: 300, renewBeforeSec: 60, topicsMax: 40 } as const;

/**
 * 대화 글 한 편의 길이(D1 4-7 `MSG_MAX` · `GM_MSG_MAX`) — 확정 2026-12-15 · D11-W0-3 10장 ②.
 * - MSG_MAX = 대화방에 한 번 보내는 글의 글자 수 끝(넉넉하게 5,000자 — 한글 5,000자 ≈ 15KB · 실시간 한 번에 실을 수 있는 256KB에 한참 못 미쳐요)
 * - GM_MSG_MAX.body = GM 글 보내기의 글(시안 값 1,000자를 같은 값으로 맞춤) · name = 직접 쓴 이름(시안 값 그대로)
 * 서버가 이 값으로 다시 검사해요(화면의 칸 길이만 믿지 않아요) — 문은 W2에서.
 */
export const MSG_MAX = 5000;
export const GM_MSG_MAX = { body: 5000, name: 12 } as const;

/**
 * 세계 · 사람(D1 4-7 · 시안 10-5 · 11-1).
 * - name · one = 세계 이름 · 한 줄 소개(WORLD_NAME_MAX · WORLD_SUB_MAX)
 * - people = 최대 인원(WORLD_MAX) · people0 = 처음 값(WORLD_MAX_0) · coGm = 공동 GM(CO_GM_MAX) · app = 세계 앱 이름(WORLD_APP_MAX)
 * - perChar = 한 사람당 캐릭터 수의 끝(0 = 제한 없음 — CHAR_PER)
 * - intro · notice · credit · sysName = 소개 글 · 주의사항 글 · 만든 사람과 이용 조건 · 시스템 계정 이름(시안 11-1의 칸 길이)
 */
export const WORLD_LIMITS = { name: 20, one: 40, people: { min: 1, max: 30 }, people0: 10, perChar: { min: 0, max: 5 }, coGm: 3, app: 12, intro: 2000, notice: 300, credit: 60, sysName: 12 } as const;

/** 세계 목록 · 참여자 탭의 한 쪽(시안 10-5 · 10-6) — 소개 칸을 열면 카드가 두 줄로 줄어요 */
export const WORLD_PER = { pc: 9, pcOpen: 6, mobile: 5, peoplePc: 7, peopleMobile: 6 } as const;
/** 찾기 칸의 글자 수 · 주인의 〈이 홈의 세계〉 한 쪽 · 홈 멤버 고르기 한 쪽 · 초대할 사람 고르기 한 쪽(시안 10-5) · 초대 링크 한 쪽 */
export const WORLD_FIND = { q: 40, ownerPer: 8, pickPer: 8, invitePer: 6, linkPer: 3 } as const;

/**
 * 세계 초대 링크(WORLD_INVITE) — 끝나는 날 · 쓸 수 있는 횟수의 선택지와 처음 값은 홈 초대 코드와 같아요(D6a 15장 ③ · 시안 12-5).
 * - keep = 한 세계에 같이 둘 수 있는 링크 수(끝난 것 포함 — 지우면 새로 만들 수 있어요) · tokenBytes = 링크 값의 무작위 바이트(주소의 # 뒤)
 */
export const WORLD_INVITE = { days: INVITE_CODE.expiryDays, uses: INVITE_CODE.uses, days0: INVITE_CODE.defaultExpiryDays, uses0: INVITE_CODE.defaultUses, keep: 10, tokenBytes: 24 } as const;

/**
 * 캐릭터(D1 4-7 `CHAR_*` · 시안 10-7/8 · 11-1 캐릭터 규칙) — 숫자는 시안 World-Char · World-Set의 칸 그대로, 시안에 없는 것만 정함(D11-W1-3 3장).
 * - name = 이름(CHAR_NAME_MAX) · reason = 거절 이유(CHAR_REJECT_MAX) · skill = 스킬 이름과 하고 싶은 것(SKILL_REQ_MAX)
 * - line · text = 프로필 칸 글자 수(한 줄 · 여러 줄 — 시안의 예시 값보다 넉넉하게)
 * - safe = 한 사람당 캐릭터 수가 "제한 없음"(0)일 때의 안전 끝
 */
export const CHAR_LIMITS = { name: 12, reason: 200, skill: { n: 20, d: 300 }, line: 30, text: 500, safe: 30 } as const;

/**
 * 캐릭터 규칙(세계 설정 › 캐릭터 규칙 — 시안 World-Set)
 * - stat = 주스탯 하나의 범위 · stats = 주스탯 수 · trait = 특성 하나의 범위 · traits = 특성 수 · trN = 특성 시작 포인트 · pf = 프로필 칸 수
 * - *Name · desc = 이름 · 설명의 글자 수 · total0 · trN0 = 처음 값
 */
export const RULE_LIMITS = {
  stat: { min: 1, max: 10 }, stats: { min: 1, max: 8 }, statName: 8,
  trait: { min: 1, max: 100 }, traits: { min: 0, max: 12 }, traitName: 10,
  desc: 40, trN: { min: 1, max: 30 }, pf: { min: 0, max: 8 }, pfName: 10, total0: 25, trN0: 3,
} as const;

/** 쪽 나누기(시안 — 특성 나누기 · GM 탭의 승인 목록 · 세계 설정의 줄). 저절로 임시 저장하는 때는 홈의 쓰던 글과 같아요(DRAFT_AUTOSAVE) */
export const CHAR_PER = { traits: 4, waiting: 4, set: 4 } as const;

/**
 * 대화방(D1 4-7 `ROOM_NAME_MAX` · D11-W0-3 7-4 · 시안 10-9).
 * - name = 방 이름 · open = 한 세계의 진행 중인 방 수(ROOM_OPEN_MAX — 끝없이 늘지 않게 두는 울타리) · chars = 한 방에 든 캐릭터 수(잠금 틀의 LOCK_MAX.chars보다 작게)
 * - perPc · perMobile = 대화목록의 한 쪽 · pick = 참여자 고르기의 한 쪽
 */
export const ROOM_LIMITS = { name: 30, open: 100, chars: 60, perPc: 7, perMobile: 6, pick: 6 } as const;
/** 메시지를 한 번에 받는 수 — page = 처음 · 지난 글 더 보기 · after = 놓친 글(더 있으면 이어서 받아요, 많아도 rounds번) · focusSec = 탭으로 돌아올 때 다시 묻는 사이의 가장 짧은 틈 */
export const MSG_PAGE = { page: 50, after: 100, rounds: 5, focusSec: 5 } as const;
/**
 * 실시간으로 이어져 있기(W2-② · D11-W2-2).
 * - hideSec = 탭이 뒤로 간 뒤 이만큼 지나면 끊어요(잠깐 다른 탭을 보고 오는 동안은 그대로) · lostSec = 끊긴 지 이만큼 지나면 [새 글 보기]가 나와요
 * - retrySec = 다시 잇는 사이(뒤로 갈수록 길게 · 다 쓰면 멈추고, 탭으로 돌아오거나 방을 옮길 때 다시) — 끝없이 두드리지 않게
 * - joinSec = 붙기를 기다리는 끝 · gapMs = 앞 글이 빈 줄이 오면 이만큼 기다려 봐요(차례만 바뀌어 온 것이면 서버에 안 물어도 돼요)
 * - oldSec = 붙었을 때 화면의 자료가 이보다 오래됐으면 한 번 새로 받아요(끊긴 동안 · 다른 방에 있던 동안 바뀐 막대와 장착 — W3-①)
 */
export const LIVE = { hideSec: 20, lostSec: 3, retrySec: [1, 3, 8, 20, 45, 60, 60, 60], joinSec: 10, checkSec: 5, gapMs: 400, oldSec: 5 } as const;
/**
 * "쓰는 중…" — 실시간 메시지는 "보낸 1 + 듣는 사람 수"로 세서(한 달 200만) 글자마다 보내지 않아요.
 * - idleSec = 이만큼 안 쓰면 "멈췄어요"를 보내요 · beatSec = 길게 쓰는 동안 이만큼마다 한 번 더 · showSec = 소식이 끊겨도 이만큼 뒤에는 사라져요(beatSec보다 길게)
 * - names = 이름을 다 적는 사람 수(넘으면 "N명이")
 */
export const TYPING = { idleSec: 8, beatSec: 25, showSec: 30, names: 3 } as const;
/** [실시간 확인](제어판 › 멤버 › 세계형) — 답을 기다리는 시간. quietSec = "안 와야 하는 것"을 기다려 보는 시간 · joinTries = 붙기를 이만큼 해 본 뒤에 "안 됨"(한동안 안 쓴 실시간은 첫 번에 늦게 깨요 — D11-W2-2 5-2) */
export const LIVE_CHECK = { joinTries: 3, joinSec: 10, arriveSec: 8, quietSec: 2, ttlSec: 120 } as const;
/** 내 글 고치기(D1 4-7 `MSG_EDIT_H`) — 보낸 지 이만큼 안까지(서버 시계 · GM 쪽의 자기 캐릭터 글은 제한 없음). 지우기에는 시간 제한이 없어요 */
export const MSG_EDIT_H = 24;
/** 대화에 한 번에 올리는 사진 수의 끝(영상은 하나 — 사진과 섞지 않아요) */
export const MSG_PHOTOS = 4;
/**
 * 주사위(시안 10-9의 주사위 창 · 글로 치는 명령).
 * - n · side · mod = 글로 칠 때의 범위(개수 · 면 · 보정) · sides = 창에서 고르는 면 · panelN · panelMod = 창의 − + 로 가는 끝
 * - items · item = 선택지 수 · 선택지 하나의 글자 수
 */
export const DICE = { n: { min: 1, max: 20 }, side: { min: 2, max: 999 }, mod: 999, sides: [4, 6, 8, 10, 12, 20, 100], panelN: 10, panelMod: 10, items: { min: 2, max: 20 }, item: 40 } as const;
/**
 * 안 읽음 · 읽은 곳(D6a 4-5).
 * - max = 세는 끝(넘으면 "99+") · waitSec = 새 글을 본 뒤 이만큼 모아서 "여기까지 읽었어요"를 한 번 · keep = 고정 · 음소거로 둘 수 있는 방 수
 */
export const UNREAD = { max: 100, waitSec: 8, keep: 200 } as const;
/** 보고 있는 방 — 화면이 beatSec마다 알리고, keepSec이 지나면 안 보는 것으로 쳐요(보고 있는 방의 알림은 안 보내요) */
export const PRESENCE = { beatSec: 240, keepSec: 300 } as const;
/** 출입증 하나에 적는 "다른 방의 신호" 채널 수 — 내 캐릭터가 든 방부터 · 최근 글 순(실시간 메시지를 아끼려고 끝이 있어요) */
export const RT_ROOMS = 20;

/* ── 상태 · 가방 · 장비 · 효과(W3-① · D1 4-7 `CHAR_RULE_MAX` · `BAG` · `LIST_MAX` · `EFFECT_PARTS` · 시안 11-1 · 11-3) ── */

/** 상태 하나(체력 · 오염도 · 정신력)의 범위 · 이름의 글자 수 · 설정의 − + 한 번 · low · high = 상태 칸에서 위험 색이 되는 값(이하 · 오염도는 이상) */
export const BAR = { min: 0, max: 100, name: 6, step: 5, low: 20, high: 80 } as const;
/**
 * 소지(세계 설정 › 캐릭터 규칙 › 소지 · 프로필과 시작)
 * - bag = 가방 칸(0 = 제한 없음) · bag0 = 처음 값 · page = 상태 칸에서 한 쪽에 보이는 칸 · safe = "제한 없음"일 때도 넘지 않는 끝
 * - eq = 장비칸의 가짓수 · eqN = 한 가지의 칸 수 · eqName = 이름
 * - items = 시작 아이템의 가짓수 · itemN = 개수 · money = 시작 화폐(step씩) · moneyMax = 한 캐릭터가 가질 수 있는 끝
 */
export const BAG = {
  bag: { min: 1, max: 60 }, bag0: 20, page: 20, safe: 500, /** 한 번에 쓰는 개수의 끝(한 칸에 겹치는 끝과 같게 · W9-②-다) */ use: 99,
  eq: { min: 0, max: 5 }, eqN: { min: 1, max: 3 }, eqName: 8,
  items: { min: 0, max: 6 }, itemN: { min: 1, max: 20 }, money: { min: 0, max: 1000 }, moneyStep: 10, moneyMax: 9_999_999,
} as const;
/**
 * 주기 · 교환 · 받을 것(W3-② · D11-W3-2)
 * - want = 교환 신청의 "받고 싶은 것" 글자 수 · wait = 한 캐릭터가 걸어 둘 수 있는 교환 수(잠긴 물건이 쌓이지 않게) · count = 한 번에 옮기는 개수의 끝
 */
export const TRADE = { want: 40, wait: 5, count: { min: 1, max: 999 } } as const;
/** 목록 한도 — big = 아이템 · 레시피 · 탐색 표 / small = 나머지 */
export const LIST_MAX = { big: 2000, small: 1000 } as const;
/** 목록 관리 화면(W9-② · 09-3) — pc · mobile = 한 쪽의 줄 · perMax = 문이 내주는 끝 · save = 한 번에 저장하는 항목 · pick = 고르는 칸이 보여 주는 이름 · load = 한 번에 여는 항목 · note = 최근 고친 것에 적는 이름 수 · uses = 보여 주는 쓰는 곳 · q = 찾는 글자 수 · wait = 적기를 멈추고 찾기까지(ms) */
export const LIST_VIEW = { pc: 8, mobile: 6, perMax: 20, /** 고치는 칸 속 줄의 한 쪽 */ rows: 10, save: 200, /** 고르는 칸을 펼쳤을 때 한 번에 보이는 줄(나머지는 스크롤) */ pick: 8, load: 50, note: 30, uses: 100, q: 40, wait: 300 } as const;
/** 표 붙여넣기(W9-②-다 · D11-W9-2 3-4) — rows = 한 번에 넣는 줄 · cols = 한 줄의 칸 · cell = 한 칸의 글자 수(칸마다의 끝은 그 칸이) · pc · mobile = 미리보기 한 쪽의 줄 · wait = 다시 확인하기까지(ms) */
export const PASTE = { rows: 2000, cols: 60, cell: 4000, pc: 5, mobile: 3, wait: 400 } as const;
/** 가져오기 되돌리기(D1 `IMPORT_UNDO` · D6b 13장) — 넣은 뒤 이만큼 안에만(ms). 다른 것을 넣으면 먼저 것은 사라져요 */
export const IMPORT_UNDO = 30 * 60_000;
/**
 * 아이템 한 개의 칸(시안 11-3 › 아이템)
 * - left = 처음 남은 횟수 · stack = 한 칸에 겹치기 · price = 가격 · effects = 효과 줄 수 · cats · rars = 분류 · 희귀도의 수 · weight = 뽑기 가중치 · coin = 화폐 이름
 */
export const ITEM_LIMITS = {
  name: 20, desc: 200, say: 60, left: { min: 1, max: 99 }, left0: 5, stack: { min: 1, max: 99 }, stack0: 10, price: { min: 0, max: 99_999 }, effects: 12,
  cats: { min: 1, max: 12 }, catName: 8, rars: { min: 1, max: 8 }, rarName: 8, weight: { min: 1, max: 1000 }, coin: 6,
} as const;
/**
 * 효과 한 줄(시안 11-3 › 효과 창)
 * - parts = 수치 조각 수(EFFECT_PARTS) · num = 숫자 하나의 끝 · mul = 배수 · dice = 주사위 개수 · sides = 면
 * - dur = 지속의 N(턴 · 시간) · foes = 무작위 적의 수 · pct = 확률 · per = 특성 1점당 값
 */
export const EFFECT = {
  parts: 6, num: 99_999, mul: { min: 0, max: 99 }, dice: { min: 1, max: 20 }, sides: [4, 6, 8, 10, 12, 20, 100],
  dur: { min: 1, max: 999 }, /** "다음 N번"(D11-W7-5 12-7) */ uses: { min: 1, max: 99 }, foes: { min: 1, max: 99 }, /** "고른 여러 명"의 수(D11-W7-5 12-7 ⑦) */ picks: { min: 2, max: 99 }, pct: { min: 1, max: 100 }, per: { min: 0.01, max: 1000 },
} as const;

/* ── 블록 엔진 · 진입(W4-① · D6b 5-2 · 5-3 · 시안 World-Blocks `BT`) ── */

/**
 * 진입 하나 · 블록 하나의 칸(시안의 F(… { max, min }) 그대로 · 시안에 값이 없는 것은 D11-W4-1 12장 10번)
 * - name = 버튼 글 · lock = 잠긴 문구 · cntN = 횟수의 N · conds = 보이는 조건 줄(COND_ROWS) · blocks = 진입 하나의 블록 수 · depth = 갈림길 깊이
 * - snap = 시작할 때 뜨는 사본의 크기 끝(바이트) · body = 글 블록의 글자 수(대화 글과 같은 MSG_MAX) · runs = 글 조각 수
 * - opts · opt = 선택지 수 · 글 · q = 질문 · lim = 제한시간(초 / 분) · lines · line = 대사 무작위의 줄 · 한 줄 · weight = 비율
 * - dc = 성공수치 · coop = 협동 인원 · hmsg = 숨긴 판정의 문구 · probs = 확률 갈래 수 · memo = 관리용 메모 · wname = 직접 쓴 이름(GM 글과 같음)
 */
export const ENTRY_LIMITS = {
  name: 20, lock: 60, cntN: { min: 1, max: 999 }, conds: 6, blocks: 300, depth: 8, snap: 256 * 1024,
  body: 5000, runs: 200, opts: { min: 2, max: 8 }, opt: 40, q: 120, lim: { min: 0, max: 999 }, lines: { min: 1, max: 20 }, line: 300, weight: { min: 1, max: 100 },
  dc: { min: 0, max: 999 }, coop: { min: 2, max: 20 }, hmsg: 200, probs: { min: 1, max: 8 }, memo: 200, wname: 12, val: 99_999, actN: { min: 1, max: 99 },
} as const;
/**
 * 일어나는 일 블록 14종의 칸(W4-② · D11-W4-2 6장 6번 — 시안에 값이 없는 것은 제안 값)
 * - cnt = 얻기 · 잃기 · 편지 첨부의 개수 끝 · coin = 한 블록이 주고 빼는 화폐 끝 · dice = 개수 칸의 주사위(개수 · 면 · 더하기)
 * - effects = [효과] 블록 하나의 효과 줄 · title · body = [얻기 · 정보]와 [편지]의 글 · foes = [전투]의 적 줄 · wait = [편지] 도착까지(시간) · draw = [뽑기] 횟수
 * - bgmTitle = [브금 바꾸기] · 세계 브금의 보일 이름 · vol = 소리 크기
 */
export const HAPPEN = {
  cnt: 999, coin: 999_999, dice: { n: 20, m: 100, add: 999 }, effects: 8, title: 40, body: 2000, foes: 8, wait: 999, draw: { min: 1, max: 99 },
  bgmTitle: 30, bgmUrl: 200, vol: { min: 10, max: 100, step: 10, d: 60 },
} as const;
/**
 * 흐름 블록(W4-③ · 기획서 6장 · 시안 `BT` — 시안에 값이 없는 것은 제안 값 · D11-W4-3 6장 22번)
 * - vote: 후보 수 · 후보 글 · 마감(분) / puzzle: 정답 수 · 정답 · 내는 답 글자 · 틀릴 횟수(0 = 무제한) · 힌트 · 한 캐릭터가 다시 낼 수 있기까지(밀리초)
 * - timer: 시간(초 / 분 수) · 보일 이름 · 2분 전 알림(초 단위면 10초 전) / time: 알림 문구 · dayMax = 일차 끝
 * - pause: 초 / ending: 덧붙일 글 · 카드 글 · 이름 / gmPick = 동점일 때 GM이 고르기
 */
export const FLOW = {
  vote: { opts: { min: 2, max: 8 }, opt: 40, close: { min: 1, max: 9999 }, q: 120 },
  puzzle: { ans: { min: 1, max: 8 }, ansLen: 40, guess: 40, tries: { min: 0, max: 99 }, hint: 200, hintN: { min: 1, max: 99 }, gapMs: 1500 },
  timer: { n: { min: 1, max: 9999 }, label: 30, warnSec: 120, warnSecShort: 10 },
  time: { msg: 120, dayMax: 99_999 },
  pause: { min: 1, max: 60 },
  ending: { body: 2000, card: 2000, /** 목록 관리에서 적는 이름 · 카드 글(시안 11-3) */ name: 16, text: 300 },
  dayOwn: 12,
} as const;
/**
 * 도감 · 핸드아웃(W10-①-가 · 시안 World-Rec · 11-3 `KD.ho`) — name · body = 핸드아웃의 제목과 내용 · note = 적과 추적자의 도감 글 · per = 도감의 한 쪽(PC · 폰) · ends = 엔딩의 한 쪽 ·
 * give = 한 번에 줄 캐릭터 수 · place = 적어 두는 장소 이름 · learn = 한 캐릭터에 남기는 배울 곳의 수
 */
export const DEX = { name: 20, body: 1000, note: 300, per: 5, ends: 4, give: 100, place: 40, learn: 300 } as const;
/** 세계 브금 · [브금 바꾸기]의 "천천히"(밀리초 — D6b 14장 `BGM_FADE` · 시안 "천천히 (2초)") */
export const BGM_FADE = 2000;
/** 블록 편집기(W9-④) — load = 한 번에 받는 진입들의 글자 수 끝(넘는 진입은 열 때 받아요 — Vercel의 답 끝 4.5MB 안쪽) · undo = 되돌리기 걸음 · page · mobile = 장소 목록 한 쪽의 줄 · flags = 플래그 창 한 쪽 */
export const BLOCK_EDIT = { load: 1_200_000, undo: 40, page: 30, flags: 8 } as const;
/** 한 세계의 진입 수 · 플래그 수(D6b 17장 22번 `WORLD_SIZE`의 일부 — 제안 값) */
export const WORLD_SIZE = { entries: 2000, flags: 1000, flagName: 20 } as const;
/**
 * 판정 · 주사위(세계 설정 › 판정 · 주사위 — 기획서 5장 · 시안 World-Set `W0`)
 * - dieN · dieM = 기본 주사위(개수 · 면) · faces = 고를 수 있는 면 · succ = 기본 성공수치 · crit = 대성공 · 대실패 범위(주사위 합)
 */
export const ROLL_RULES = { dieN: { min: 1, max: 5 }, faces: [4, 6, 8, 10, 12, 20, 100], succ: { min: 1, max: 60 }, crit: { min: 1, max: 500 } } as const;
/** "하루 N번"의 하루가 바뀌는 시각(새벽 5시 · 한국 시각 — 행동 횟수를 채우는 때와 같음. 시각을 바꾸는 칸은 W5-③) */
export const DAY_EDGE = { hour: 5, tz: 9 } as const;
/**
 * 한 흐름이 한꺼번에 낸 줄(시스템 · MPC · 카드)을 하나씩 띄우기(밀리초 · 확정 2026-12-18 · 28-W4-1 기록 4장)
 * - gap = 줄과 줄 사이 · burst = 한 거래에서 나온 줄로 보는 때의 차(서버는 같은 방의 줄을 1ms씩 띄워 적어요)
 * - since = 방을 연 때보다 이만큼 앞에 적힌 줄은 기다리지 않아요(다른 방에 있는 동안 생긴 줄 — 기기와 서버 시계가 조금 달라도 되게 넉넉히)
 * - cap = 줄 선 지 이만큼 지난 줄은 한꺼번에 풀어요(바쁜 방에서 채팅이 흐름 줄 뒤에 수십 초 밀리지 않게 · 확정 2026-12-21 · D11-W5-bot 4장 (가))
 */
export const RUN_LINE = { gap: 1000, burst: 200, since: 3000, cap: 3000 } as const;
/**
 * 장소 · 연결 · 이동(W5-① · 기획서 7장 · 시안 11-5 `KD.pl` · D1 4-7 `PLACE_NAME_MAX` · `PLACE_TEXT_MAX` · `MOVE_COST_ROWS` · `PIN` · `WORLD_SIZE`)
 * - name · text = 장소 이름 · 들어갈 때 지문 · lock = 막혔을 때 문구 · links = 한 장소의 연결 줄 · cost = 이동 비용 줄(1 ~ 99)
 * - pin = 핀 자리(%) · 크기(%) · max = 한 세계의 장소 수 · data = 칸 묶음 크기 끝(바이트) · seenMax = 문이 DB에 넘기는 "보이는 방" 번호 수 끝
 */
/**
 * 지도 화면(W5-③-나 · 시안 World-Map 크게 보기 · World-Place "멤버 첫 화면" · D1 `MAP_VIEW`)
 * - zoom = 확대 1 ~ 4배 · 버튼 한 번에 1.4배 · fitAll = 핀이 이 수 이하면 첫 화면은 전체 · near = 아니면 지금 장소 + 가까운 곳 수(연결된 곳만 가는 세계는 nearLink곳까지 갈 수 있는 곳)
 * - labels = 화면 안의 핀이 이 수를 넘으면 이름표를 지금 방 · 고른 핀 · 내 방이 있는 곳만(확정 2026-12-21 · D11-W5-3 15장)
 * - pin = 크기 100%일 때 핀 지름(px — 장소의 크기 50 ~ 300%를 곱함) · tap = 누르는 칸(크기와 상관없이 — 09-3 2차) · auto = 자동 지도의 가로 ÷ 세로(시안 1000 × 560)
 */
/**
 * 지도를 다시 받는 때(고침 2026-12-22 · D11-W6-1 11장) — 장소 줄을 펼칠 때 · 화면으로 돌아올 때, 받은 지 이만큼(ms) 지났으면 한 번 더 받아요.
 * 다른 사람의 행동으로 장소 조건이 풀렸는데 [옮기기]가 막혀 보이던 일을 막아요(누를 때 바로 최신)
 */
export const MAP_FRESH = { pickAfter: 1500 } as const;
/** … edit = 편집 화면의 확대 단계(시안 11-5 `ZS`) · nudge = 화살표 한 번(%) · grow = [작게] [크게] 한 번(%) · off = 지도를 끈 세계의 표 한 쪽 */
export const MAP_EDIT = { edit: [1, 1.5, 2, 3, 4, 6, 8], nudge: 1, grow: 10, off: 8 } as const;
export const MAP_VIEW = { zoom: { min: 1, max: 4, step: 1.4 }, fitAll: 12, near: 6, nearLink: 8, labels: 24, pin: 18, tap: 44, auto: 1000 / 560 } as const;
export const PLACE = {
  name: 16, text: 300, lock: 120, links: 12, cost: { rows: 4, min: 1, max: 99 }, conds: 6,
  pin: { x: { min: 2, max: 98 }, y: { min: 3, max: 97 }, z: { min: 50, max: 300 } }, max: 300, data: 64 * 1024, seenMax: 400,
} as const;
/**
 * 시간대 · 행동 횟수 · 장소 효과(W5-③-가 · 기획서 1 · 2 · 7장 · 시안 World-Set `tzN` · `acts` · `refillH` · D11-W5-3 2장 ① · 9장 15번)
 * - tz = 시간대 개수(일차는 시간대가 한 바퀴 돌아도 그대로라 2개부터 — 확정 2026-12-20 · D11-W5-3 2장 ①) · 이름 글자 수
 * - act = 종류마다 하루 몇 번(0 = 무제한) · refillH = 실제 하루마다 채우는 시각(한국 시각 · 새벽 0시 ~ 아침 8시 — 시안 "채우는 시각")
 * - placeFx = 장소 효과 "실제 N시간마다"를 한 번에 몰아서 셈하는 끝(며칠 만에 들어와도 한 요청이 너무 길어지지 않게 · 제안 값)
 */
/** … fillPick = GM 채우기에서 한 번에 고르는 캐릭터 수 끝 · fillMax = 한 종류를 한 번에 채우는 수 끝(D11-W5-3 14장) */
export const TIME = { tz: { min: 2, max: 6 }, tzName: 6, act: { min: 0, max: 20 }, refillH: { min: 0, max: 8 }, placeFx: 100, fillPick: 64, fillMax: 100 } as const;

/* ── MPC · 상점 · 호감도 · 선물(W6-① · 기획서 9장 · 시안 11-3 `KD.mp` · D11-W6-1) ── */

/**
 * MPC 한 명의 칸(시안 11-3 › MPC — 칸 정의의 끝값 그대로)
 * - name = 이름 · desc = 소개 · faces = 표정 수 · faceName = 표정 이름 · conds = 나타나는 조건 줄 · lines = 대사 줄 · line = 대사 한 줄
 * - stages = 호감도 단계 수 · stageName = 단계 이름 · stageAt = 기준 수치 · gifts = 좋아하는 / 싫어하는 선물 줄 · giftV = 한 줄의 호감도 · other = 그 밖의 선물
 * - edu = 여는 교육 줄 · sell · buy = 파는 / 사는 물건 줄 · price = 가격 · stock = 재고 N · adj = 단계마다 가격 %
 */
export const MPC = {
  name: 20, desc: 200, faces: 8, faceName: 8, conds: 4, lines: 30, line: 80,
  stages: 8, stageName: 8, stageAt: { min: 0, max: 999 }, gifts: 10, giftV: { min: 1, max: 50 }, other: { min: 0, max: 10 },
  edu: 10, sell: 40, buy: 40, price: { min: 0, max: 99_999 }, stock: { min: 1, max: 999 }, adj: { min: -90, max: 90 },
} as const;
/** 호감도의 범위(D11-W6-1 6장 4번 — 단계 기준 수치의 끝과 같게 · 처음 0 · 0 밑으로 안 내려감) */
export const FAVOR = { min: 0, max: 999 } as const;
/**
 * 상점(D11-W6-1 6장 6번)
 * - buy = 한 번에 사는 개수(시안 1 ~ 20) · pct = 가격 보정 % 합의 끝(단계 + 효과 · 특성) · rows = 창에 보이는 줄의 끝(분류 전체를 펼친 뒤)
 */
export const SHOP = { buy: { min: 1, max: 20 }, pct: { min: -90, max: 900 }, rows: 120 } as const;

/* ── 퀘스트 · 게시판 · 교육(W6-② · 기획서 9 · 10장 · 시안 11-3 `KD.qs` · `KD.tr` · `boards` · D11-W6-2) ── */

/**
 * 퀘스트 한 개의 칸(시안 11-3 › 퀘스트의 끝값 그대로)
 * - name = 이름 · desc = 설명 · conds = 받는 조건 줄 · goals = 완수 조건 줄(하나는 꼭) · goalN = 건네기 · 처치의 수 · goalT = 완수 조건의 "보일 글"(D11-W6-2 6장 2번)
 * - items · itemN = 보상 아이템 줄 · 개수 · coin = 화폐 · love · loveV = 호감도 줄 · 값 · bond = 유대 · letT = 나중에 편지의 글
 * - give = 한 번에 초대하는 수 · per · perMobile = 퀘스트창 · 게시판 창의 한 쪽
 */
export const QUEST = {
  name: 20, desc: 200, conds: 6, goals: 6, goalN: { min: 1, max: 99 }, goalT: 40, items: 6, itemN: { min: 1, max: 99 }, coin: { min: 0, max: 99_999 },
  love: 4, loveV: { min: 1, max: 50 }, bond: { min: 0, max: 100 }, letT: 300, invite: 20, per: 6, perMobile: 5,
} as const;
/** 게시판(목록 설정) — max = 한 세계의 게시판 수 · name = 이름 · n = 무작위로 바뀌는 게시판이 한 번에 보이는 수 · h = 바뀌는 시간(실제 시간) */
export const BOARDS = { max: 6, name: 10, n: { min: 1, max: 10 }, h: { min: 1, max: 168 } } as const;
/**
 * 교육 · 훈련 한 개의 칸(시안 11-3 › 교육 · 훈련)
 * - say = 문구 · amt = 오르는 양 · coin · itemN = 값 · cv = 판정의 성공수치 · day = 하루에 받는 횟수
 */
export const TRAIN = { name: 16, say: 60, amt: { min: 1, max: 10 }, conds: 6, coin: { min: 0, max: 99_999 }, itemN: { min: 1, max: 20 }, cv: { min: 1, max: 100 }, day: { min: 1, max: 10 } } as const;

/* ── 제작 · 키우기(W7-① · 기획서 F장 · 10장 · 시안 11-3 `KD.rc` · `KD.fm` · World-Set `craft*` · `farm` · D11-W7-1) ── */

/**
 * 레시피 한 개 · 세계 설정 › 제작(시안의 끝값 그대로)
 * - name = 이름 · own = "이 레시피만 따로" 등급 줄 수 · ownN = 그 이름 글자 · p = 확률 % 또는 성공수치 + · mats · matN = 재료 줄 · 개수 · out = 결과 개수
 * - lv = 시설 레벨 · dc = 성공수치 · mins = 걸리는 시간(분) · say = 성공 · 실패 문구
 * - grades · gradeN = 세계 등급 수 · 이름 글자 · sc = 점수 구간(+N)
 * - jobs = 한 캐릭터가 같이 만들 수 있는 수(안전 끝 — D11-W7-1 7장 11번) · per · perMobile = 제작창의 한 쪽
 */
export const CRAFT = {
  name: 20, own: { min: 2, max: 5 }, ownN: 6, p: { min: 0, max: 100 }, mats: 6, matN: { min: 1, max: 20 }, out: { min: 1, max: 20 }, lv: { min: 1, max: 10 }, dc: { min: 1, max: 100 },
  mins: { min: 1, max: 1440 }, say: 60, grades: { min: 2, max: 5 }, gradeN: 6, sc: { min: 1, max: 50 }, jobs: 20, per: 6, perMobile: 5,
} as const;
/**
 * 키울 것 한 개 · 세계 설정 › 키우기(시안의 끝값 그대로)
 * - stages · stageN · stageH · stageT = 단계 줄 · 이름 · 걸리는 시간(실제 시간 · 반 시간씩) · 그때 글 · careN · careH · careV = 돌봄 이름 · 간격(시간) · 한 번의 보너스 · hv = 수확 성공수치
 * - yield · amt · w = 수확물 줄 · 개수 · 가중치 · regN = 다시 자라는 수 · prodH = 생산 간격(시간) · crop · ani = 기본 칸 수(처음 값 crop0 · ani0)
 * - slots = 효과까지 더한 작물 칸의 안전 끝 · most = 한 번에 거두는 한 가지의 안전 끝 · fast = "성장 시간 줄이기"의 끝(%) · per = 키우기창의 한 쪽
 */
export const FARM = {
  name: 12, stages: 6, stageN: 8, stageH: { min: 0.5, max: 168 }, stageStep: 0.5, stageT: 40, careN: 8, careH: { min: 1, max: 48 }, careV: { min: 1, max: 20 }, hv: { min: 1, max: 100 },
  yield: 6, amt: { min: 1, max: 99 }, w: { min: 1, max: 1000 }, regN: { min: 1, max: 20 }, prodH: { min: 1, max: 168 }, crop: { min: 1, max: 20 }, ani: { min: 0, max: 10 }, crop0: 3, ani0: 2,
  slots: 40, most: 999, fast: 90, per: 4,
} as const;
/** 끝난 제작 · 수확의 알림(w_due) — 세계를 보고 있는 동안 이만큼(분)마다 한 번 더 봐요(D11-W7-1 2장 ③) */
export const DUE = { everyMin: 5 } as const;

/* ── 거점 · 공동 창고(W7-② · 기획서 10장 · 시안 11-3 `KD.fc` · World-Set `box` · D11-W7-2 3장 · 4장) ── */

/**
 * 시설 한 개의 칸(시안의 끝값 그대로)
 * - name = 이름 · lv = 최대 레벨 · conds = 짓는 조건 줄 · coin = 비용 화폐 · items · itemN = 비용 아이템 줄 · 개수 · eff = 효과 줄 · camps = 고를 수 있는 베이스캠프 수(안전 끝)
 * - per · perMobile = 거점창의 한 쪽
 */
export const BASE = {
  name: 12, lv: { min: 1, max: 10 }, conds: 6, coin: { min: 0, max: 99_999 }, items: 6, itemN: { min: 1, max: 99 }, eff: 12, camps: 300, per: 6, perMobile: 5,
} as const;
/** 공동 창고 — slots = 칸 수(열 칸씩 · 처음 값 slots0) · log = 남기는 기록 줄 수 · per = 창고창의 한 쪽(칸) · logPer = 기록의 한 쪽 */
export const STORE = { slots: { min: 10, max: 500, step: 10 }, slots0: 50, log: 300, per: 20, logPer: 20, logItems: 12 } as const;
/** 승인을 기다리는 부탁 — max = 한 캐릭터가 같이 걸 수 있는 수(교환의 끝과 같게) */
export const ASK = { max: 5 } as const;

/* ── 편지 · 통신 · 성장(W7-③ · 기획서 10장 · 시안 World-Sys `sxMailV` `sxTrainV` · World-Set · D11-W7-3) ── */

/**
 * 편지 — title · body = 제목 · 내용 글자 · min = "N분 뒤"의 끝과 간격(처음 값 m0) · pickDays = 보내는 사람이 정하는 때의 끝(지금부터 며칠) · day = 한 캐릭터가 하루에 보내는 수(도배 막기)
 * - questHour = 퀘스트 보상 편지가 오는 시각(다음 날 아침) · list = 한 번에 받는 통 수(받은 · 보낸 저마다) · card = 대화방 카드에 보이는 내용 글자 · per · perMobile = 편지창의 한 쪽
 */
export const LETTER = {
  title: 30, body: 500, min: { min: 5, max: 240, step: 5 }, m0: 30, pickDays: 30, day: 50, questHour: 9, list: 200, card: 200, per: 6, perMobile: 5,
} as const;
/** 통신(무전) — name = 수단 이름 · text = 한 번에 보내는 글 · places = 고를 수 있는 장소 수 · day · coin = 제한의 끝과 처음 값 · hide = 지지직(낱말 몇에 하나) · hole = 가린 글자 */
export const COMM = { name: 8, text: 80, places: 100, day: { min: 1, max: 20 }, day0: 5, coin: { min: 1, max: 100 }, coin0: 5, hide: 4, hole: "▒" } as const;
/** 성장 — log = 한 캐릭터에 남기는 훈련 · 교육 기록 수 · per = 성장창의 한 쪽(특성 · 기록) · places = 훈련하는 곳의 끝 */
export const GROWTH = { log: 200, per: 8, traits: 4, places: 30 } as const;
/**
 * 제때 오는 알림(1분 예약) — each = 한 번에 집는 줄 수(표마다 · 나머지는 다음 1분에) · pingH = 끝난 것이 없어도 닿는지 한 번 보는 간격(시간) · worlds = 한 번에 보는 세계 수
 */
export const WAKE = { each: 200, pingH: 24, worlds: 50 } as const;

/* ── 펫 · 생존 게이지(W7-④ · 기획서 10장 · 시안 World-Mgr `KD.pt` · `KD.gg` · D11 16장 · D11-W7-4) ── */

/** 생존 게이지 — v = 값의 범위 · max = 한 세계의 게이지 수(안전 끝) · hours = 실제 N시간마다 · amt = 한 번에 줄어드는 양 · fill · fillV = 채우는 아이템 줄과 양 · catchUp = 며칠 만에 와도 한꺼번에 셈하는 횟수의 끝 · ring = 상태 칸에서 막대 대신 고리가 되는 개수 · row · page = 고리 한 줄 · 한 쪽의 개수 */
export const GAUGE = { name: 8, v: { min: 0, max: 100 }, max: 12, hours: { min: 1, max: 72 }, amt: { min: 1, max: 100 }, fill: 10, fillV: { min: 1, max: 100 }, catchUp: 300, ring: 3, row: 4, page: 8 } as const;
/**
 * 펫 — name = 종류 · 지어 준 이름 · hp = 체력 · stages · stageN · stageA · stageH = 성장 단계(이름 · 기준 · 도움 글) · feeds · feedHp · feedGrow = 먹이 줄 · withN = 함께하면 성장 +N · dc = 소환 성공수치 ·
 * hungerAmt = 한 번에 깎이는 체력 · low = 배고픔 알림(체력이 이 % 아래로 내려가는 순간 한 번 — D11 16장 `PET_HUNGRY`) · eff = 효과 줄
 */
export const PET = {
  name: 12, hp: { min: 1, max: 999 }, stages: 6, stageN: 8, stageA: { min: 0, max: 999 }, stageH: 30, feeds: 6, feedHp: { min: 0, max: 999 }, feedGrow: { min: 0, max: 50 },
  withN: { min: 0, max: 20 }, dc: { min: 1, max: 100 }, hungerAmt: { min: 1, max: 999 }, low: 30, eff: 12,
} as const;

/* ── 유대 · 스킬 · 뽑기(W7-⑤ · 기획서 2장 · 10장 · 시안 World-Mgr `KD.bd` · `KD.sk` · `KD.cp` · `KD.ga` · World-Sys `sxBondV` · D11-W7-5) ── */

/**
 * 유대 — name = 유대 이름 · max(max0) = 범위의 끝 · up(chk0 · bat0 · heal0) = 같이 판정 · 전투 · 회복해 주면 오르는 양 · at = 단계의 기준 · stage · d = 단계 이름 · 설명 ·
 * pins = 한 캐릭터가 고정하는 사람 수 · stages = 한 세계의 단계 수(안전 끝)
 */
export const BOND = { name: 8, max: { min: 10, max: 999 }, max0: 100, up: { min: 0, max: 20 }, chk0: 2, bat0: 3, heal0: 2, at: { min: 0, max: 999 }, stage: 10, d: 80, pins: 30, stages: 30 } as const;
/**
 * 스킬 · 협동 스킬 — eff = 효과 줄(작은 창은 세 줄까지 · D11-W7-4 2장 ②) · per = 한 캐릭터의 스킬 수(규칙이 아니라 안전 끝) · page = 스킬창 한 쪽의 스킬 수 · head = 세계의 스킬 출력 대사 · say · desc = 주인이 적는 대사 · 설명 · cntN = 하루 횟수 · costN = 비용 양 · coop · d = 협동 스킬의 이름 · 설명 · ppl = 참여 인원 · hpKeep = 체력 비용을 내고 남겨야 하는 체력
 */
export const SKILL = { eff: 3, per: 100, page: 8, head: 80, say: 200, desc: 300, cntN: { min: 1, max: 10 }, costN: { min: 1, max: 100 }, coop: 12, d: 120, hpKeep: 1, /** 최대 몇 겹(쓴 번으로 세요) · 처음 값 — D11-W7-5 12-7 ⑤ */ stack: { min: 1, max: 99 }, stack0: 5 } as const;
/**
 * 뽑기 표 — name = 이름 · rows · c · w = 나오는 것 줄 · 개수 · 가중치 · costN = 화폐 값 · costIN = 드는 아이템 개수 · ceilN = 천장(N번 안에) · per = 카드 안의 한 쪽(결과 · 확률 줄) ·
 * merge = 이보다 많이 뽑으면 같은 결과를 묶어 보여 줘요 · parts = 확률을 고르는 눈금(백만분의 1)
 */
export const GACHA = {
  name: 20, rows: 40, c: { min: 1, max: 99 }, w: { min: 1, max: 1000 }, costN: { min: 1, max: 99_999 }, costIN: { min: 1, max: 20 }, ceilN: { min: 2, max: 300 }, per: 10, merge: 10, parts: 1_000_000,
} as const;

/** 탐색 표(W9-②-나 · 시안 `KD.ex`) — name = 이름 · rows = 나오는 것 줄 · n = 한 번에 나오는 개수 · w = 비율 · tz = 시간대마다의 표 수(시간대의 끝과 같게) · many = 한 번에 뽑는 횟수의 끝(안전 끝) · say = 카드 한 줄에 적는 물건의 가짓수(넘으면 "외 N가지") */
export const EXPLORE = { name: 20, rows: 30, n: { min: 1, max: 99 }, w: { min: 1, max: 1000 }, tz: 6, many: 99, say: 6 } as const;

/* ── 상태이상 · 부활(W8-①-나 · 기획서 11장 · 시안 World-Mgr `KD.ai` · World-Set `bars` · `revive` · D11-W8-1b) ── */

/**
 * 상태이상 — name · mark · d · act = 이름 · 표시 글자 · 설명 · 푸는 행동의 글자 수 · durN(durN0) = 지속 · auto = 저절로 풀릴 확률 % · stackN(stackN0) = 최대 몇 겹 · tickN(tickN0) = 실제 몇 분마다 ·
 * eff · cure = 효과 · 푸는 아이템 줄 수 · left = 늘어난 남은 턴의 끝 · catchUp = 한 번에 셈하는 밀린 차례의 끝 · each = 한 캐릭터에게 걸린 수(안전 끝)
 */
export const AIL = {
  name: 10, mark: 2, d: 120, act: 20, durN: { min: 1, max: 999 }, durN0: 3, auto: { min: 0, max: 100 }, stackN: { min: 2, max: 20 }, stackN0: 3, tickN: { min: 1, max: 1440 }, tickN0: 30,
  eff: 12, cure: 6, left: 9999, catchUp: 600, each: 30,
} as const;
/** 부활하면 체력(reviveV — 처음 값) · 잠잘 때마다 저절로 회복(체력 · 정신력은 +, 오염도는 − · 0 = 끔) */
export const REVIVE = { hp: { min: 1, max: 100 }, hp0: 50, regen: { min: 5, max: 50, step: 5 } } as const;

/* ── 회복 · 전투(W8-① · 기획서 8장 · 시안 World-Battle · World-Set `W0.combat` · `W0.heal` · World-Mgr `KD.en` · D11-W8-1) ── */

/**
 * 전투 — name = 적 이름 · hp · atkN(한 라운드에 때리는 수) · text = 지문 글자 · lines = 공격 지문 줄 · eff = 효과 줄 · weak · weakM = 약점 줄 · 배수 ·
 * foes = 한 전투에 나오는 적의 끝 · hits = 한 사람이 한 라운드에 맞는 끝 · turn = 턴 제한시간(분) · warnSec = 끝나기 전 알림 · pct = 크리티컬 확률 · wake = 깨어날 때 체력 · multi = 한 라운드에 때리는 끝(연속 공격) · drops = 드롭 줄 · dropN · dropCoin · dropPct = 개수 · 화폐 · 확률 · rewB = 보상 유대 · am = 총 하나에 맞는 탄환 가지 수
 */
export const BATTLE = {
  name: 20, hp: { min: 1, max: 99_999 }, hp0: 20, atkN: { min: 1, max: 5 }, text: 80, lines: 8, eff: 4, weak: 6, weakM: { min: 1, max: 10 }, /** 약점으로 적을 수 있는 가장 작은 배수 · 처음 값 · 눈금 */ weakLow: 1.1, weak0: 1.5, weakStep: 0.1, foes: 20, hits: 3,
  turn: { min: 1, max: 60 }, turn0: 10, warnSec: 120, pct: { min: 1, max: 50 }, pct0: 10, wake: { min: 1, max: 100 }, wake0: 10, am: 6, multi: 5, taken: 1_000_000,
  drops: 10, dropN: { min: 1, max: 99 }, dropCoin: { min: 1, max: 99_999 }, dropPct: { min: 1, max: 100 }, rewB: { min: 0, max: 100 },
} as const;
/**
 * 변이(W8-②-나 · 시안 World-Set `bars.mut` `grace` `mutE` · D11-W8-2 1-3) — name = 변이 이름 · grace(grace0) = 유예 시간 · eff = 변이한 동안 효과 줄 · flee = 변이 전투에서 도주 성공수치
 */
export const MUT = { name: 12, grace: { min: 1, max: 72 }, grace0: 24, eff: 6, flee: 8 } as const;
/** 광기 표(시안 `KD.md`) — name 증상 이름 · t 글 · durN(durN0) 지속 · eff 효과 줄 · n(n0) = "정신력이 N 이하로" · each = 한 캐릭터에게 나온 증상 수(안전 끝) · steps = 한 번에 이어서 보는 끝(증상이 정신력을 또 깎는 것) */
export const MAD = { name: 12, t: 160, durN: { min: 1, max: 999 }, durN0: 3, eff: 6, n: { min: 1, max: 99 }, n0: 30, each: 30, steps: 10 } as const;
/** 수치 도달 문구(시안 `KD.rh`) — t 문구 · at 수치 · eff 효과 줄 · max = 한 세계의 줄 수(시안 1000) */
export const REACH = { t: 120, at: { min: 0, max: 100 }, eff: 6, max: 1000 } as const;
/** 추적자(W8-②-가 · D11 10장 · 시안 `KD.tk`) — pct 확률 · places 나타날 장소 수 · conds 조건 줄 · rv 도주 성공수치 · chase 쫓아오기 N번 · rest = 끝난 방이 쉬는 굴림 수(D11의 `TRACKER_REST`) */
export const TRACK = { name: 20, text: 80, pct: { min: 1, max: 100 }, pct0: 10, places: 30, conds: 6, rv: { min: 1, max: 100 }, rv0: 12, chase: { min: 1, max: 20 }, chase0: 3, rest: 1 } as const;
/** 회복 — dice = 단계 수(1 ~ 5) · list = 단계마다 고르는 주사위(시안 World-Set) */
/** 페어(W8-③-가) — n = 한 사람의 페어 수(세계 설정) · n0 = 처음 값 */
export const PAIR = { n: { min: 1, max: 3 }, n0: 2 } as const;
/** 대련(W8-③-나 · 시안 World-Battle "대련 신청" · D11-W8-3) — max(max0) = 턴 수(0 = 없음) · coin = 돈을 거는 눈금 · memo = 설명 글 · hp = 가상 체력의 처음 값 · day = 하루 횟수(0 = 무제한) · actN = 쓰는 행동 횟수 · bond = 오르는 유대(0 = 안 오름) */
export const SPAR = { max: { min: 0, max: 10 }, max0: 3, coin: 5, memo: 80, hp: 100, day: { min: 0, max: 20 }, actN: { min: 1, max: 10 }, bond: { min: 0, max: 20 } } as const;
export const HEAL = { dice: { min: 1, max: 5 }, list: ["1D4", "1D6", "1D8", "1D10", "2D6", "2D10", "3D10"] } as const;
/** 플레이 화면의 배경(W9-① · 시안 World-Play 막대) — dim = 배경 그림을 바탕색으로 덮는 정도(%) · tr = 칸 투명도(%) · d = 처음 값 */
export const SKIN = { dim: { min: 0, max: 80, step: 5, d: 35 }, tr: { min: 0, max: 40, step: 5, d: 0 } } as const;
/**
 * GM 도구(W9-⑤ · 시안 11-7) — puts = 한 번에 적용하는 칸 · many = 한꺼번에 주기의 줄 · chars = 그 한 줄이 받는 사람 · why = 까닭의 글자 수 · give = 한 번에 주는 개수 ·
 * line = 주인에게 보이는 줄의 글자 수 · per · perPhone = 기록 · 가방의 한 쪽 · q = 찾기 · check = 점검이 종류마다 보여 주는 줄 · round = 고칠 수 있는 라운드의 끝
 */
export const TOOL = { puts: 80, many: 12, chars: 128, why: 60, give: { min: 1, max: 99 }, coin: 1_000_000, line: 300, per: 12, perPhone: 8, q: 30, check: 60, round: 999, /** 고치는 칸 속 목록의 한 쪽 */ rows: 10 } as const;
/**
 * 시험 플레이(W9-⑤-나) — mate = 동료의 스탯(모두 같게) · mates = 동료 수의 끝 · undo = 되돌릴 수 있는 걸음 · lines · trail = 메모리에 두는 대화 줄 · 지나온 블록
 * load = 목록을 한 번에 받는 크기(바이트 — 진입 · 장소까지 더해도 문 하나의 답이 4.5MB를 안 넘게 · 넘으면 나눠 받아요) · per = 옆 칸 목록의 한 쪽 · wait = [시간 보내기]의 단추(분)
 */
export const TRY = { mate: 6, mates: 3, undo: 30, lines: 400, trail: 300, load: 800_000, per: 8, perPhone: 6, wait: [10, 60, 1440] } as const;
/** 최근 고친 것 — 세계마다 남기는 줄 수(D1 4-7) */
export const RECENT_EDITS = 50;
