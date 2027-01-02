/**
 * 세계형의 "고른 것" 열쇠 이름(D6a 19장 B · 시안 10-5 · 11-1) — DB · 세계관 파일에 적는 이름이라 배포 뒤 바꾸지도 지우지도 않아요.
 * 화면에 보이는 한글 이름은 lib/world/text.ts.
 */

/** 진행 상태: 준비 중 · 진행 중 · 쉬는 중 · 완결 */
export const WORLD_STATUS = ["prep", "live", "rest", "done"] as const;
export type WorldStatus = (typeof WORLD_STATUS)[number];

/** 다음에 갈 수 있는 상태(D6a 10-5) — "준비 중"으로는 돌아가지 못해요 */
export const STATUS_NEXT: Record<WorldStatus, readonly WorldStatus[]> = { prep: ["live"], live: ["rest", "done"], rest: ["live", "done"], done: ["live"] };

/** 참여 방식: 누구나 참여 / 초대한 사람만 */
export const WORLD_JOIN = ["all", "invite"] as const;
export type WorldJoin = (typeof WORLD_JOIN)[number];
/** 구경: 안 됨 / 홈 멤버 읽기만 / 손님도 읽기만 */
export const WORLD_SPEC = ["no", "member", "guest"] as const;
export type WorldSpec = (typeof WORLD_SPEC)[number];
/** 캐릭터 승인: 바로 참여 / 승인 필요 */
export const WORLD_APPROVE = ["auto", "need"] as const;
export type WorldApprove = (typeof WORLD_APPROVE)[number];
/** 새로 만드는 세계의 처음 값(확정 2026-12-17 · D11-W1-3 12장) — 이미 있는 세계는 그대로예요 */
export const WORLD_APPROVE_0: WorldApprove = "need";
/** 그림 밝기(그림 위의 글자색): 자동 / 밝은 그림 / 어두운 그림 */
export const WORLD_BRIGHT = ["auto", "light", "dark"] as const;
export type WorldBright = (typeof WORLD_BRIGHT)[number];
/** 시스템 계정의 그림: 기본 마크 / 대표 그림 / 올린 그림 */
export const SYS_PIC = ["mark", "pic", "file"] as const;
export type SysPicKind = (typeof SYS_PIC)[number];

/** 세계를 만들 수 있는 사람: 주인만 / 공동 작성자까지 / 멤버까지 */
export const WORLD_MAKERS = ["owner", "co", "member"] as const;
export type WorldMakers = (typeof WORLD_MAKERS)[number];

/** 세계의 글꼴 네 가지(WORLD_FONTS) */
export const WORLD_FONTS = ["noto", "plex", "dodum", "batang"] as const;
export type WorldFont = (typeof WORLD_FONTS)[number];

/** 세계 안의 자리(문 앞 — 방 · 캐릭터의 자리는 뒤 묶음이 더해요). 초대만 받은 사람은 구경꾼과 같아요 */
export const SEATS = ["gm", "cogm", "in", "invited"] as const;
export type Seat = (typeof SEATS)[number] | null;

/** 디자인 테마(모양) 넷 · 색 샘플 일곱 */
export const WORLD_STYLES = ["sf", "gothic", "modern", "retro"] as const;
export type WorldStyle = (typeof WORLD_STYLES)[number];
export const WORLD_PALETTES = ["teal", "wine", "light", "beige", "rose", "forest", "violet"] as const;
export type WorldPalette = (typeof WORLD_PALETTES)[number];

/* ── 캐릭터(W1-③ · D6a 19장 A · D6b 22장 C) ── */

/** 신청 상태: 승인 기다림 / 거절됨 / 승인됨(만드는 중은 다른 표) */
export const CHAR_STATES = ["wait", "rejected", "ok"] as const;
export type CharState = (typeof CHAR_STATES)[number];
/** 몸 상태: 살아 있음 / 사망(W8-①) / 변이(W8-②-나 — 살아 있는 사람처럼 다 돼요) */
export const CHAR_BODY = ["ok", "dead", "mutated"] as const;
export type CharBody = (typeof CHAR_BODY)[number];
/** 특성 시작 포인트: 없음(전부 1) / 플레이어가 나눔 */
export const TRAIT_MODES = ["none", "give"] as const;
export type TraitMode = (typeof TRAIT_MODES)[number];
/** 만들기의 단계(시안 10-7) — 특성 · 스킬은 세계가 켰을 때만 */
export const CHAR_STEPS = ["pf", "stat", "trait", "skill", "ok"] as const;
export type CharStep = (typeof CHAR_STEPS)[number];

/* ── 대화방 · 메시지(W2-① · D6a 19장 B) ── */

/** 열람: 모두 / 참여자만 */
export const ROOM_MODES = ["all", "members"] as const;
export type RoomMode = (typeof ROOM_MODES)[number];
/** 말한 이의 종류: 캐릭터 / 시스템 계정 / MPC(W6) / 직접 쓴 이름 / GM */
export const SPEAKERS = ["char", "acct", "mpc", "name", "gm"] as const;
export type SpeakerKind = (typeof SPEAKERS)[number];
/**
 * 메시지 종류(글자 값 — 늘어나요): 대화 · 시스템 계정 글(지문) · 시스템 줄 · 주사위. 모르는 종류는 화면이 글만 보여 줘요.
 * 진입의 카드(★): 선택지 `choice` · 판정 `judge` · 얻기 `item`(W4-①②) · 투표 `vote` · 퍼즐 `puzzle` · 제한시간 `timer` · 엔딩 `ending` · 일차 `day` · 잠깐 멈춤 `pause`(W4-③ · D11-W4-3 5장) · MPC 창 `mpc`(W6-①) · 퀘스트 받음과 완료 `quest` · 게시판 `board`(W6-②) · 시설 `base` · GM 승인을 기다리는 부탁 `ask`(W7-②) · 편지 `letter` · 무전 `radio`(W7-③) · 뽑기 `gacha` · 스킬을 씀 `skill`(W7-⑤) · 전투 `battle` · 추적자 `hunt`(W8) · 변이 전투 신청 `mutask`(W8-②-나)
 */
export const MSG_KINDS = ["chat", "acct", "sys", "dice"] as const;
export const FLOW_KINDS = ["vote", "puzzle", "timer", "ending", "day", "pause", "send", "mpc", "quest", "board", "base", "ask", "letter", "radio", "gacha", "skill", "battle", "hunt", "mutask", "sparask", "info", "handout"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];
/** 보이는 범위: 방 전체 / 고른 캐릭터에게만 / GM만 */
export const MSG_SCOPES = ["room", "chars", "gm"] as const;
export type MsgScope = (typeof MSG_SCOPES)[number];

/* ── 세계 알림(W2-③ · D11 13-6) ── 세계마다 켜고 끄는 종류. 나머지(전투 · 핸드아웃 · 추적자)는 그 일이 생기는 묶음이 더해요 */

/** 새 메시지 / 내 캐릭터 불림(@이름) / 투표 시작(W4-③) / 스토리 진행 — 일차가 넘어감 · 모든 대화방 공지 · 엔딩(W4-③ · D11-W4-3 2장 ④) / 제작 완성 · 수확(W7-① · D11-W7-1 2장 ③) / 승인을 기다리는 부탁(W7-② — 그 세계의 GM 쪽에게만) / 핸드아웃 · 편지 · 통신(W7-③ — 핸드아웃은 W10-①부터) */
export const W_NOTIFY = ["w_msg", "w_call", "w_vote", "w_story", "w_done", "w_ask", "w_hand", "w_battle", "w_tracker"] as const;
export type WorldNotify = (typeof W_NOTIFY)[number];
/** GM이 정하는 알림 기본값 여덟(W9-① · 시안 World-Set `ALK`의 차례 · ★ 규칙 묶음의 `al`) */
export const W_AL = ["msg", "call", "story", "battle", "vote", "hand", "done", "tracker"] as const;
export type WorldAl = (typeof W_AL)[number];
/** 최근 고친 것의 "어느 화면"(★ w_recent_edits.k) — set = 세계 설정 · list = 목록 관리(W9-② · what은 "종류:이름"). 장소 · 진입은 그 화면을 만드는 묶음이 더해요 */
/** 플래그의 범위(★ — 만들 때 한 번 · D6b 5-4): 세계 전체 / 그 대화방만 / 그 캐릭터만 */
export const FLAG_SCOPES = ["world", "room", "char"] as const;
export type FlagScope = (typeof FLAG_SCOPES)[number];
export const EDIT_AT = ["set", "list", "place", "entry"] as const;
export type EditAt = (typeof EDIT_AT)[number];
/** 대화에 올리는 것: 사진 / 영상 */
export const MEDIA_KINDS = ["img", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
/** 주사위: 숫자 / 선택지 / 예 · 아니오 */
export const DICE_KINDS = ["num", "pick", "yn"] as const;
export type DiceKind = (typeof DICE_KINDS)[number];
/**
 * 손댄 기록의 종류(★) — msg_delete = 남의 줄 지우기 · room_add = 다른 장소의 캐릭터를 검사 없이 방에 넣음(W5-①) · act_fill = 행동 횟수 채우기 · hunt_stop = 추적자 멈추기 ·
 * run_end = 진행 강제 종료 · timer = 제한시간 멈추기와 고치기 · battle = 전투 멈추기와 고치기 · revive = GM이 부활시킴 · tool = GM 도구로 고친 것 하나(W9-⑤)
 */
export const GM_LOG = ["msg_delete", "room_add", "room_move", "room_delete", "room_restore", "act_fill", "hunt_stop", "run_end", "timer", "battle", "revive", "tool"] as const;
export type GmLogWhat = (typeof GM_LOG)[number];

/* ── 상태 · 가방 · 장비 · 효과(W3-① · D6b 22장 C) ── 효과 종류 63의 표는 lib/world/engine/effects.ts */

/** 상태 셋: 체력 / 오염도 / 정신력(화면 이름은 세계마다 바꿈) */
export const BARS = ["hp", "pol", "men"] as const;
export type BarKey = (typeof BARS)[number];
/** 상태의 끝에 닿으면(★ 시안 `end` · "아무 일 없음"은 D11-W8-2 2장 ③): 사망 / 변이 / 아무 일 없음(체력에는 못 골라요 — 체력 0은 늘 사망이나 변이) */
export const BAR_END = ["death", "mut", "none"] as const;
export type BarEnd = (typeof BAR_END)[number];
/** 목록 항목의 종류(표 하나 + 종류마다 내용 묶음) — 지금 쓰는 것은 아이템뿐이고, 나머지 스무 가지는 그 묶음이 화면과 같이 더해요 */
export const LIST_KINDS = [
  "item", "recipe", "explore", "gacha", "enemy", "tracker", "mpc", "quest", "training", "bond_stage", "skill",
  "coop_skill", "ailment", "threshold", "madness", "gauge", "pet", "farm", "facility", "ending", "handout",
] as const;
export type ListKind = (typeof LIST_KINDS)[number];
/** 아이템 분류의 쓰는 방식: 쓰기 / 장착 / 재료 / 중요 / 배우기 / 총(총기 칸에 껴요) / 탄환(혼자서는 못 써요) — 총 · 탄환은 W8-① · 28 문서 8-4 */
export const METHODS = ["use", "equip", "mat", "key", "learn", "gun", "ammo"] as const;
export type Method = (typeof METHODS)[number];
/** 쓸 수 있는 때: 언제나 / 전투 중만 / 전투 밖만 */
export const ITEM_WHEN = ["any", "bat", "out"] as const;
export type ItemWhen = (typeof ITEM_WHEN)[number];
/** 장착한 동안 횟수가 줄어드는 단위: 턴 / 실제 시간 */
export const ITEM_UNITS = ["turn", "hour"] as const;
export type ItemUnit = (typeof ITEM_UNITS)[number];
/** 총기 칸의 번호(★ — 규칙의 장비칸 다섯과 따로 · 세계에 총이 하나라도 있으면 저절로 나타나요 · 확정 2026-12-25 · D11-W8-1 1장 ⑥) */
export const GUN_SLOT = "gun";
/** 장비칸의 모양: 글형 / 그림형 */
export const EQ_KINDS = ["txt", "img"] as const;
export type EqKind = (typeof EQ_KINDS)[number];
/** 희귀도의 색 */
export const RAR_COLORS = ["gray", "green", "blue", "purple", "gold"] as const;
export type RarColor = (typeof RAR_COLORS)[number];
/** 제작 등급의 번호(등급마다 효과가 다른 아이템 — 낮은 것부터 · 세계 등급이 다섯까지라 다섯 · W7-①) */
export const GRADES = [0, 1, 2, 3, 4] as const;

/* ── 시스템 · 진입 · 판정(W4-① · D6b 22장 C · 시안 World-Set `SYSG`) ── */

/** 켜고 끄는 시스템 스물아홉 가지(★ 다섯 묶음 차례 그대로) — 켜고 끄는 화면 칸은 그 시스템이 생기는 묶음이 한 줄씩 더해요 */
export const SYSTEMS = [
  "search", "explore", "battle", "spar", "heal", "map",
  "craft", "farm", "shop", "quest", "base", "storage", "gacha",
  "pair", "bond", "letter", "comm", "vote", "handout",
  "dex", "journal", "endings",
  "pet", "growth", "madness", "ailment", "timer", "gauge", "puzzle",
] as const;
export type SysKey = (typeof SYSTEMS)[number];
/** 새 세계(와 이 칸이 없던 세계)에서 켜져 있는 시스템 — 시안 World-Set `W0.sys` */
export const SYS_ON0: readonly SysKey[] = ["search", "explore", "battle", "spar", "heal", "map", "craft", "farm", "shop", "quest", "pair", "bond", "letter", "handout", "dex", "journal", "endings", "ailment"];
/** 진입의 종류(★ 꼬리표와 꾸밈 — D6b 5-2): 조사 · 탐색 · MPC · 행동 · 상점 · 게시판 · 시설 */
export const ENTRY_KINDS = ["search", "explore", "mpc", "act", "shop", "board", "facility"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
/** 그 종류의 진입이 기대는 시스템(꺼져 있으면 버튼이 안 뜨고 서버도 거절 — P15) */
export const ENTRY_SYS: Partial<Record<EntryKind, SysKey>> = { search: "search", explore: "explore", shop: "shop", board: "quest", facility: "base" };
/** 판정 종류 일곱(★): 조사 · 탐색 · 제작 · 도주 · 소환 · 회복 · 전투 */
export const ROLL_KINDS = ["search", "explore", "craft", "flee", "summon", "heal", "battle"] as const;
export type RollKind = (typeof ROLL_KINDS)[number];
/** 그 종류의 판정이 기대는 시스템 */
export const ROLL_SYS: Record<RollKind, SysKey> = { search: "search", explore: "explore", craft: "craft", flee: "battle", summon: "pet", heal: "heal", battle: "battle" };
/** 결과 보여 주기: 계산까지 / 결과만 · 협동 판정: (가) 스탯 합 + 주사위 하나 / (나) 각자 스탯 + 주사위를 합 */
export const ROLL_SHOW = ["calc", "res"] as const;
export const ROLL_COOP = ["a", "b"] as const;
