/** 세계 문이 주고받는 모양(W1-①) — 화면과 서버가 같이 써요 */
import type { HungerWhen, PetRole } from "./pets";
import type { SkillCnt, SkillWhen, SkillCost, SkillKind } from "./skills";
import type { ActKind as SkillAct } from "./engine/acts";
import type { WorldReason } from "./can";
import type { CraftSet, FarmSet } from "./crafts";
import type { BoxSet } from "./bases";
import type { LetterSet } from "./letters";
import type { CommSet } from "./comms";
import type { CombatSet, HealOpt, HealSet } from "./battleSet";
import type { PairSet } from "./pairs";
import type { SparSet } from "./spars";
import type { BattleView } from "./battleCard";
import type { Amt } from "./engine/types";
import type { ActKind } from "./engine/acts";
import type { DexHow, DexSet, HandOpen } from "./handouts";
import type { RollRules, SysRules } from "./rollRules";
import type { ChoiceCard, GiveCard, GmNote, JudgeCard } from "./runCards";
import type { FlowCard } from "./flowCards";
import type { DayRules } from "./day";
import type { TimerFace } from "./engine/flow";
import type { Chip, GmChip, RunFace } from "./engine/run";
import type { Rich } from "./engine/blocks";
import type { BoardView } from "@/lib/config/keys";
import type { Crop, ImageRef } from "@/lib/media/refs";
import type { CharPic } from "./char";
import type { AlSet } from "./alarms";
import type { WorldDesign } from "./design";
import type { BackPic, IntroFit, PicFit, Shot } from "./fit";
import type { DiceCard } from "./dice";
import type { TradeCard } from "./trade";
import type { EffectKey } from "./engine/effects";
import type { FxEnd } from "./engine/types";
import type { CharRules } from "./rules";
import type { BarKey, CharBody, ItemUnit, ItemWhen, Method, RarColor, CharState, MediaKind, Seat, MsgScope, WorldNotify, RoomMode, SpeakerKind, WorldApprove, WorldBright, WorldFont, WorldJoin, WorldMakers, WorldSpec, WorldStatus } from "./keys";

/** 홈의 세계형 설정(누구나 읽어요) */
export type WorldHome = { on: boolean; makers: WorldMakers; font: WorldFont };

/** 세계 목록의 카드 한 장 — 볼 수 있는 세계만 와요. 못 정한 것(새 글 · 일차)은 그 표가 생기는 묶음에서 칸을 더해요 */
export type WorldCard = {
  id: string;
  name: string;
  one: string;
  status: WorldStatus;
  /** 내 자리(GM · 공동 GM · 참여 · 초대받음 · 없음) */
  seat: Seat;
  join: WorldJoin;
  spec: WorldSpec;
  max: number;
  /** 참여 인원(숫자만) */
  n: number;
  /** GM 닉네임(GM이 없어진 세계면 null) */
  gm: string | null;
  pic: ImageRef | null;
  pic_fit: PicFit;
  bright: WorldBright;
  design: WorldDesign;
  created_at: string;
  /** 내 참여 신청(참여 중이 아닐 때만) — 승인 기다림 · 거절됨 · 만드는 중. 남의 것은 안 와요 */
  apply: ApplyState | null;
};
export type ApplyState = "wait" | "rejected" | "draft";

/** 나에게 온 "GM을 맡아 줘요" 요청 */
export type GmOffer = { world_id: string; name: string; gm: string | null };
/** board.view — 태그 · 안내에 쓰는 "누가 볼 수 있나"(초대로만 들어온 사람에게는 좁은 쪽 "co"로 줘요) */
export type WorldList = { board: { id: string; name: string; view: BoardView }; cards: WorldCard[]; can_create: boolean; offers: GmOffer[] };

/** 참여한 사람 한 줄 — 닉네임 · 자리 · 캐릭터 수(사람 번호 · 초대만 받은 사람은 안 와요). names = 캐릭터 이름(세계 안을 읽는 사람에게만 · 아니면 null) */
export type WorldFace = { nickname: string; seat: "gm" | "cogm" | "in"; me: boolean; chars: number; names: string[] | null };

/** 시스템 계정의 그림 — crop = 얼굴 자리(1:1)에 맞춘 곳(손대지 않았으면 칸이 없어요 · 확정 2026-12-30 "모든 그림에") */
export type SysPic = { t: "mark" } | { t: "pic"; crop?: Crop } | { t: "file"; file: string; crop?: Crop };

/** GM 쪽에게만 오는 것(세계 안쪽 설정 · 공동 GM을 고르는 데 쓰는 번호) */
export type WorldGmSide = {
  allow_copy: boolean;
  allow_reexport: boolean;
  no_export: boolean;
  offer: { nickname: string } | null;
  cogms: { id: string; nickname: string }[];
  /** 지금 참여 인원 · 가장 많이 가진 캐릭터 수(이 밑으로는 못 줄여요) */
  people: number;
  most: number;
  /** 캐릭터 규칙(세계 설정) · 캐릭터가 있어서 잠긴 칸이 있나(Y34) */
  rules: CharRules;
  /** 판정 · 주사위(W4-① · 세계 설정 › 판정 · 주사위) */
  roll: RollRules;
  /** 켠 시스템(세계 설정 › 시스템 › 켜기 — W4-③) */
  sys: SysRules;
  /** 세계 설정 › 시간(W4-③ — 일차 표시 · 표기) */
  time: DayRules;
  /** 세계 설정 › 시스템 › 상점(W6-①) */
  shop: ShopFields; craftSet: CraftSet; farmSet: FarmSet; boxSet: BoxSet; letterSet: LetterSet; commSet: CommSet; combatSet: CombatSet; healSet: HealSet; pairSet: PairSet; sparSet: SparSet; dexSet: DexSet;
  /** 세계 설정 › 지도(W5-① · W5-③-나) */
  map: MapFields;
  /** 세계 설정 › 알림 · 권한(W9-①) */
  al: AlSet;
  locked: boolean;
  /** 지금 가장 많이 든 가방 칸 수(이 밑으로는 못 줄여요) */
  held: number;
  /** 승인을 기다리는 캐릭터(오래된 것부터) */
  waiting: WaitingChar[];
};
/** GM 탭의 승인 목록 한 줄. asked = 이 신청을 낸 때(승인 · 거절에 같이 보내요 — 그사이 다시 낸 신청을 옛 화면으로 정하지 않게) */
export type WaitingChar = { id: string; name: string; by: string; pic: CharPic | null; asked: string; /** 스킬 효과를 붙여야 승인할 수 있어요(W7-⑤) */ need: boolean };
/** 소개 칸의 "내 캐릭터" 한 줄 */
export type MyChar = { id: string; name: string; state: CharState; why: string | null; pic: CharPic | null; /** 사망했나(W8-①-나) */ dead: boolean };

export type WorldDetail = WorldCard & {
  board_id: string;
  intro: string;
  intro_pic: ImageRef | null;
  intro_fit: IntroFit;
  notice_on: boolean;
  notice: string;
  credit: string;
  origin_credit: string;
  per_char: number;
  approve: WorldApprove;
  sys_name: string;
  sys_pic: SysPic;
  faces: WorldFace[];
  /** 내 캐릭터(모든 상태) · 만들던 캐릭터(이름뿐) · 이미 참여 중인가(GM이어도) */
  mine: MyChar[];
  /** 한 사람당 캐릭터 수에 세는 수 — 사망한 캐릭터를 안 세는 세계면 mine보다 적어요(W8-①-나) */
  used: number;
  draft: { name: string } | null;
  joined: boolean;
  /** 입장 주의사항을 읽었나(서버에 남은 것) — 로그인하지 않은 사람은 null(이 기기에만 남아요) */
  notice_read: boolean | null;
  /** 복제해도 되나(참여한 멤버에게만 답을 알려 줘요 — 허용 값 자체는 GM 쪽만) */
  gm_side: WorldGmSide | null;
};

/** 세계 설정의 칸 하나하나(저장의 단위 = 칸 하나 — D6b 13장) */
export type WorldFields = {
  name: string;
  one: string;
  intro: string;
  intro_pic: ImageRef | null;
  intro_fit: IntroFit;
  pic: ImageRef | null;
  pic_fit: PicFit;
  bright: WorldBright;
  notice_on: boolean;
  notice: string;
  credit: string;
  allow_copy: boolean;
  allow_reexport: boolean;
  join: WorldJoin;
  max: number;
  per_char: number;
  spec: WorldSpec;
  sys_name: string;
  sys_pic: SysPic;
  style: WorldDesign["style"];
  pal: WorldDesign["pal"];
  cust: WorldDesign["cust"];
  font: WorldDesign["font"];
  tfont: WorldDesign["tfont"];
  /** 세계 브금(W4-② — 세계 설정 › 디자인 › 브금) */
  bgmOn: boolean;
  bgmYt: string;
  bgmList: string;
  bgmT: string;
  bgmVol: number;
  /** 플레이 화면의 배경 · 효과 · 다크 컬러칩(W9-① — 세계 설정 › 디자인) */
  bg: WorldDesign["bg"];
  bgDim: number;
  bgTr: number;
  fx: WorldDesign["fx"];
  dark: WorldDesign["dark"];
  /** 마우스 커서(W9-③ — 세계 설정 › 디자인 › 커서) */
  cur: WorldDesign["cur"];
  /** 알림 기본값(W9-① — 세계 설정 › 알림 · 권한 · 규칙 묶음의 `al`) */
  al: AlSet;
  approve: WorldApprove;
  stats: CharRules["stats"];
  traits: CharRules["traits"];
  total: number;
  trMode: CharRules["trMode"];
  trN: number;
  skill: boolean;
  skillOpen: boolean;
  skillSay: string;
  pf: CharRules["pf"];
  bars: CharRules["bars"];
  items: CharRules["items"];
  money: number;
  bag: number;
  eq: CharRules["eq"];
  /** 행동 횟수(W5-③-가 — 세계 설정 › 캐릭터 규칙 › 행동 횟수) */
  acts: CharRules["acts"];
  refill: CharRules["refill"];
  refillH: number;
  refillBase: CharRules["refillBase"];
  /** 사망 · 부활(W8-①-나 — 세계 설정 › 캐릭터 규칙 › 사망 · 부활) */
  revive: CharRules["revive"];
  reviveV: number;
  newChar: boolean;
  /** 세계 설정 › 시스템 › 켜기(W4-③ — 29가지 켬/끔) */
  sys: SysRules;
  /**
   * 세계 설정 › 지도(W5-① — 지도를 켠 세계에서도 연결된 곳만 갈 수 있음 · 처음 장소의 번호 · 빈 글 = 첫 장소)
   * pic · pins(W5-③-나) = 지도 그림 · 종류마다 기본 핀 — 옛 화면이 안 보내면 그대로 둬요
   */
  map: MapFields;
  /** 세계 설정 › 시스템 › 상점(W6-① — 화폐 이름 · MPC 호감도 쓰기 · 규칙 묶음의 lists에 적어요 · D11-W6-1 2장 ①) */
  shop: ShopFields;
  /** 세계 설정 › 시스템 › 제작 · 키우기(W7-① — 제작 등급 한 벌 · 기본 칸 수 · 규칙 묶음의 craftOn craftN craftHow craft craftSc · farm에 적어요) */
  craftSet: CraftSet;
  farmSet: FarmSet;
  /** 세계 설정 › 시스템 › 공동 창고(W7-② — 규칙 묶음의 `box`) */
  boxSet: BoxSet;
  /** 세계 설정 › 시스템 › 편지 · 통신(W7-③ — 규칙 묶음의 `letter` · `comm`) */
  letterSet: LetterSet;
  commSet: CommSet;
  /** 세계 설정 › 시스템 › 전투 · 회복(W8-① — 규칙 묶음의 `combat` · `heal`) */
  combatSet: CombatSet;
  healSet: HealSet;
  pairSet: PairSet;
  /** 세계 설정 › 시스템 › 도감 · 엔딩 수집(W10-①-가 — 규칙 묶음의 `dex`) */
  dexSet: DexSet;
  sparSet: SparSet;
} & RollRules & DayRules;
export type ShopFields = { coin: string; loveW: boolean };
export type MapFields = { linkOnly: boolean; start: string; nearOnly: boolean; pic?: { file: string } | null; pins?: Record<"normal" | "camp" | "danger", { c: string; s: PinShapeKey }> };
export type WorldFieldKey = keyof WorldFields;
/** 칸마다 "내가 본 값 → 새 값". 그사이 남이 바꿨으면 그 칸은 저장하지 않고 conflicts로 돌아와요 */
export type WorldPatch = { [K in WorldFieldKey]?: { from: WorldFields[K]; to: WorldFields[K] } };
export type WorldSaved = { saved: true } | { saved: false; conflicts: { key: WorldFieldKey; now: unknown }[] };

/** 주인이 보는 〈이 홈의 세계〉 한 줄 — 이름 · GM · 상태 · 만든 날뿐 */
export type OwnerWorld = { id: string; name: string; gm: string | null; status: WorldStatus; created_at: string };
/** 초대할 사람 한 줄(GM 쪽만) — 닉네임 · 세계 전용 멤버인가 · 이 세계와의 사이뿐(아이디 · 가입한 날 · 승인 대기는 안 와요 — O12) */
export type InvitePerson = { id: string; nickname: string; world_only: boolean; seat: Seat; /** 참여를 신청해 둠(승인 기다림 · 거절됨) */ applied: boolean };
/** 세계 초대 링크 한 줄(GM 쪽만) */
export type WorldLink = { id: string; token: string; by: string | null; made_at: string; expires_at: string | null; uses_left: number | null };
/** 초대 링크를 연 사람에게 보이는 것 — 세계 이름뿐. in = 이미 이어진 세계(바로 갈 수 있게 주소도) · waiting = 이 링크로 신청해 둠 */
export type LinkLook = { name: string; state: "new" | "waiting" } | { name: string; state: "in"; board: string; world: string };
export type LinkUsed = { state: "waiting" } | { state: "in"; board: string; world: string };
/** [내 세계] 한 줄 — 나와 이어진 세계만(게시판을 못 봐도) */
export type MyWorld = { id: string; board: string; name: string; status: WorldStatus; seat: Exclude<Seat, null> };
/** 홈 멤버 고르기(공동 GM · 넘길 사람 · 새 GM) — 닉네임뿐 */
export type PickMember = { id: string; nickname: string; cogm: boolean };

/* ── 캐릭터(W1-③) ── */

export type Scores = Record<string, number>;
export type SkillReq = { n: string; d: string };
/** 만드는 중인 캐릭터 — 화면의 칸 그대로(아직 규칙에 안 맞아도 저장돼요) */
export type CharDraft = { name: string; pic: CharPic | null; profile: Record<string, string>; stats: Scores; traits: Scores; skill: SkillReq; step: number };
/** 만들기 화면이 받는 것. stop = 지금 못 만드는 까닭(없으면 됨) · redo = 거절된 캐릭터를 고치는 중 */
export type CharDesk = {
  world: { id: string; board: string; name: string; design: WorldDesign; approve: WorldApprove; notice: string | null; instant: boolean };
  rules: CharRules;
  draft: CharDraft | null;
  saved_at: string | null;
  /** 이 세계에 내 캐릭터가 하나도 없고 만들던 것도 없음 — 주의사항을 먼저 보여 줘요 */
  first: boolean;
  redo: { id: string; name: string; why: string } | null;
  stop: string | null;
};
export type CharSaved = { saved_at: string; /** 이 세계에 같은 이름의 캐릭터가 있어요 */ taken: boolean };
export type CharMade = { id: string; state: CharState };
export type CharView = {
  id: string;
  world: { id: string; board: string; name: string; design: WorldDesign; status: WorldStatus };
  rules: CharRules;
  name: string;
  pic: CharPic | null;
  /** 주인 닉네임(null = 나간 캐릭터) */
  owner: string | null;
  mine: boolean;
  gm: boolean;
  state: CharState;
  why: string | null;
  body: CharBody;
  profile: Record<string, string>;
  stats: Scores;
  traits: Scores;
  skill: SkillReq | null;
  /** 이 사람에게 스킬 탭이 있나 — 공개하지 않는 세계면 주인과 GM 쪽만(28 문서 8-9) */
  skillTab: boolean;
  /** GM이 붙인 스킬(W7-⑤ — 효과의 글 · 쓰는 때 · 횟수 · 비용 · 그림) · 여럿 · 붙인 차례(대사 `say`는 주인과 GM 쪽에게만 — 쓸 때 대화방에 나와요) / raws = 고치는 창에 채울 칸(GM 쪽에게만) */
  skills: SkillFace[];
  skillRaws: SkillRaw[];
  asked: string;
  /** 승인 · 거절할 수 있나(보이되 막힘이면 까닭) · 사진과 프로필을 고칠 수 있나 */
  can: { edit: boolean; decide: boolean; stop: string | null; /** 스킬 효과를 붙이고 고칠 수 있나(GM 쪽) · need = 붙여야 승인할 수 있음 */ skill: boolean; need: boolean };
};

/* ── 플레이 화면 · 대화방(W2-①) ── */

/** 세계의 승인된 캐릭터 한 명(대화의 얼굴 · 참여자 고르기 · 상태 칸). gone = 나간 캐릭터(이름만) */
export type PlayChar = { id: string; name: string; pic: CharPic | null; mine: boolean; body: CharBody; gone: boolean; stats: Scores; traits: Scores; face: CharFace };
/** 읽을 수 있는 대화방 한 줄. by = 만든 사람 닉네임(없으면 나간 사람) · manage = 관리해도 되나 */
export type PlayRoom = {
  id: string; name: string; mode: RoomMode; hidden: boolean; done_at: string | null; last_at: string; chars: string[]; by: string | null; by_gm: boolean; mine: boolean; manage: boolean; /** 안 읽은 글 수(UNREAD.max까지 · 완료한 방과 음소거한 방은 0) */ unread: number;
  /** 방이 있는 장소(W5-① — 장소 없는 방이면 null) · move = 지도 이동을 할 수 있는 사람인가(방을 만든 사람 · GM 쪽) */
  place: { id: string; name: string; /** 이 방에 깔리는 장소의 배경(지금 시간대의 그림 → 기본 그림 — 없으면 세계의 배경 · W9-③) */ back?: BackPic } | null; move: boolean;
  /** 방의 지금 시간대 이름(W5-③-가 — 시간대를 끈 세계는 빈 글 · 위치 줄 "· 밤") */
  tz: string;
};
/**
 * 장소 하나의 겉(W5-① · w_places 문 — 시안 10-13 지도 탭의 장소 카드 · 11-5 KD.pl). 조건의 내용 · 플래그 이름 · 핀 없는 장소는 없어요(Y65).
 * name = null이면 해금 전("?") · go = 이 방이 갈 수 있나("ok" · 막힌 까닭 · null = 이동할 수 없는 사람) · lock = 들어가는 조건이 안 맞을 때의 문구
 * cost = 이동 비용 글 · lack = 모자란 사람 · rooms = 그 장소에 내가 볼 수 있는 열린 방 수 · near = 이 방의 장소와 이어졌나
 */
export type PlaceFace = {
  id: string; name: string | null; kind: "normal" | "camp" | "danger" | null; here: boolean;
  /** 들어갈 때 지문 · 나오는 때(보이는 장소만 — 해금 전이면 빈 글 · null) */
  text: string; when: "first" | "every" | null;
  go: "ok" | WorldReason | null; lock: string | null; cost: string; lack: { name: string; what: string; /** -1 = 남의 캐릭터의 행동 횟수(수는 안 보내요 — P5) */ have: number; need: number }[];
  /** 장소 효과(W5-③-가 — 보이는 장소만 · 언제 · 무엇) */
  fx?: { when: string; text: string }[];
  rooms: number; near: boolean;
  /** GM 쪽만: 이 방의 플레이어에게 이 장소가 어떻게 보이나(yes 보임 · q "?" · no 안 보임) — GM 비상구 화면의 꼬리표 */
  seen?: "yes" | "q" | "no";
  /**
   * 지역 줄이면(W5-② · D6c 6장): inner = 안쪽 장소 수(이 사람에게 보이는 것만) · start = 처음 장소 이름 · 아니면 없음.
   * exit = 지역 안 장소의 "바깥으로 나갈 수 있음" · exits = 이 방이 지역 안에서 막혔을 때 나갈 수 있는 곳 이름(area_exit)
   * far = GM 쪽만: 연결된 곳만 지도에서 플레이어에게는 안 보임 · kick = GM 쪽만: 내보내기를 켠 장소
   */
  area?: { inner: number; start: string | null }; exit?: boolean; exits?: string; far?: boolean; kick?: boolean;
  /**
   * 지도 핀(W5-③-나) — 자리(%) · 색 · 모양 · 크기(%). 핀을 안 찍은 장소(지금 이 방의 장소 · GM 쪽)는 없어요.
   * 해금 전("?")이면 c · s = null(색 · 모양은 종류를 알려 줘서 안 보내요 — 회색 "?" 핀)
   */
  pin?: { x: number; y: number; c: string | null; s: PinShapeKey | null; z: number };
};
export type PinShapeKey = "circle" | "cross" | "square" | "heart" | "diamond";
/**
 * 지도 그림 · 자동 지도의 선(W5-③-나 · w_places의 map) — on = 지도를 켠 세계 · pic = 지도 그림(바깥 지도만 · 없으면 자동 지도)
 * lines = 자동 지도의 연결 선(보이는 핀끼리만 · one = a에서 b로 가기만 · unk = 해금 전 장소로 가는 길)
 */
export type MapFace = { on: boolean; pic: { file: string } | null; lines: { a: string; b: string; one: boolean; unk: boolean }[] };
/**
 * 지도 탭 · 새 방 창이 받는 것(w_places 문). on = 장소가 있는 세계 · room = 보고 있는 방(없으면 새 방 창)
 * move = 이 방을 옮길 수 있나("ok" · 방 전체가 막힌 까닭 · null = 이동할 수 없는 사람 — 지도는 볼 수 있어요)
 * open = 새 방을 열 수 있는 장소(내 캐릭터가 지금 있는 장소 — 아직 아무 방에도 없으면 처음 장소 · GM 쪽은 보이는 장소 모두) · chars = 그 장소에 있는 내 캐릭터
 * with = 이동하면 함께 가는 캐릭터 이름 · visited = 이 방이 와 본 장소(첫 방문 지문 안내)
 */
export type PlacesView = {
  on: boolean; room: { id: string; place: string | null } | null; move: "ok" | WorldReason | null; linkOnly: boolean;
  list: PlaceFace[]; open: { id: string; name: string; chars: string[] }[]; with: string[]; visited: string[];
  /** GM 쪽이 보는가(GM 비상구 — 검사 없이 어디로든) */
  gm?: boolean;
  /**
   * 지역(W5-② · D6c 4장) — layer = 지금 보여 주는 겹(바깥 = null · 지역 번호) · areaName = 그 지역 이름 · here = 이 방의 장소가 있는 겹
   * nearOnly = 이 겹이 "연결된 곳만 지도에"(이어지지 않은 장소는 목록에 없어요 — Y7)
   */
  layer?: string | null; areaName?: string | null; hereLayer?: string | null; nearOnly?: boolean;
  /** 지도 그림 · 연결 선(W5-③-나 — 방을 보는 지도 탭에만) */
  map?: MapFace;
};
/** 플레이 화면이 처음에 받는 것. slots = 못 읽는 "참여자만" 방의 자리(번호뿐 — N1) */
export type PlayView = {
  world: { id: string; board: string; name: string; design: WorldDesign; status: WorldStatus; sys_name: string; sys_pic: SysPic; /** 시스템 계정의 지문 옆에 보일 그림(W9-②-다 · 확정 2026-12-30) — "기본 마크"면 null(전처럼 그림 없이) */ sys_face: CharPic | null };
  gm: boolean;
  /** 승인된 내 캐릭터가 있나(사망했어도) */
  joined: boolean;
  rules: CharRules;
  chars: PlayChar[];
  rooms: PlayRoom[];
  slots: string[];
  create: boolean;
  /** 내 설정 — 로그인하지 않은 사람은 null */
  prefs: PlayPrefs | null;
  /** 시스템 연습실의 버튼이 보이나(시험용 홈의 GM 쪽만 — 진짜 홈에서는 늘 false) */
  lab: boolean;
  /** 블록이 바꾼 브금(W4-② — 세계 브금은 world.design) · world = 세계 전체 것 · rooms = 내가 읽을 수 있는 방의 것만 */
  bgm: { world: BgmNow | null; rooms: Record<string, BgmNow> };
  /** 지금 일차 · 세계 설정 › 시간의 표시 · 표기(W4-③ — 머리줄 칩 · 일차 띠) */
  day: { n: number; rules: DayRules };
  /** 시스템 탭에 나오는 것(켠 것만 — W6-② 퀘스트부터) */
  panes: { /** 도감(W10-①-가) — 모두가 봐요(구경꾼은 세계관과 공개된 핸드아웃만) */ dex: boolean; quest: boolean; craft: boolean; farm: boolean; /** 거점 · 공동 창고(W7-②)는 참여자 · GM 쪽에게만 켜져요(구경꾼에게는 있는 줄도 모르게 — Y113) */ base: boolean; storage: boolean; /** 편지 · 통신(+ 메뉴의 무전) · 성장(W7-③) — 참여자 · GM 쪽에게만 */ letter: boolean; comm: boolean; growth: boolean; /** 유대 · 스킬(W7-⑤) — 유대는 세계 안을 읽는 사람 모두가 봐요(D11 5장) */ bond: boolean; /** 펫(W7-④) — 참여자 · GM 쪽에게만 */ pet: boolean };
  /** 지금 전투 밖에서 회복할 수 있는 것(+ 메뉴 — W8-①). 껐으면 빈 목록 */
  heals: HealOpt[];
  /** 페어(W8-③-가 · 끈 세계면 null) — n = 한 사람의 페어 수 · all = 맺은 페어(모두가 봐요) · asks = 기다리는 신청(내 캐릭터가 보냈거나 받은 것만 — Y177) */
  pair: { n: number; all: [string, string][]; asks: { from: string; to: string }[] } | null;
  /** 부활(W8-①-나) — mode = 부활 버튼(끔 · GM만 · 본인도) · hp = 부활하면 체력 · fresh = 사망한 뒤 새 캐릭터를 만들 수 있나 */
  /** 변이 전투를 열 수 있는 세계인가(전투와 체력을 켬 — W8-②-나) */
  fights?: boolean;
  /** 대련을 할 수 있는 세계면 그 설정(+ 메뉴의 신청 창 · 신청 카드 — W8-③-나) */
  spar?: SparSet;
  revive: { mode: CharRules["revive"]; hp: number; fresh: boolean };
};
/** 페어의 일을 하고 난 뒤의 사이(W8-③-가) */
export type PairDone = { st: "none" | "sent" | "pair" };
/** 블록이 바꾼 브금 한 벌 — off = 끔 · 아니면 다른 브금(영상 · 플리 번호와 보일 이름) · fade = 바뀌는 모양 */
/** by = 바꾼 진입의 이름(소리 창의 "블록 "…"이 바꾼 브금" — 시안 World-Play) */
export type BgmNow = { off: true; by: string; fade: "now" | "slow" } | { off?: undefined; yt: string; list: string; title: string; by: string; fade: "now" | "slow" };
/** 내 세계 설정(나만 봐요) — 고정한 방(차례대로) · 음소거한 방 · 이 세계의 알림 켬/끔 · 새 메시지는 불렸을 때만(모든 세계에 같이) */
export type PlayPrefs = { pins: string[]; mutes: string[]; kinds: Record<WorldNotify, boolean>; called_only: boolean };
export type PrefPatch = { pin: { room: string; on: boolean } } | { mute: { room: string; on: boolean } } | { kind: { key: WorldNotify; on: boolean } } | { called_only: boolean };
/** 대화 한 줄 — 쓴 계정 · 방의 차례 번호는 어디에도 안 실어요(X1-06 · N6 · N10). at = 이 방에서 하나뿐인 때(차례와 "이 뒤의 글"의 기준) */
export type MsgLine = {
  id: string; kind: string; by: SpeakerKind | null; char: string | null; name: string; text: string; scope: MsgScope; at: string; edited: boolean; gone: "self" | "gm" | null;
  /** 마지막으로 바뀐 때(고침 · 지움 · 공개) — 한 번도 안 바뀌었으면 null. 둘 가운데 어느 모습이 새것인지 봐요 */
  rev: string | null;
  /** 받는 캐릭터(고른 사람에게만 보이는 줄) — GM 쪽에는 모두, 받은 사람에게는 자기 캐릭터만 */
  to: string[];
  dice: DiceCard | null;
  /** 교환 카드(W3-② — 두 캐릭터에게만 간 줄) */
  trade: TradeCard | null;
  media: LineMedia[];
  /** 진입의 카드(W4-①) — 선택지 · 판정(그 종류의 줄만) */
  choice?: ChoiceCard | null;
  judge?: JudgeCard | null;
  /** 얻기 · 잃기 · 효과 카드(W4-②) */
  give?: GiveCard | null;
  /** 흐름 블록의 카드(W4-③ — 투표 · 퍼즐 · 제한시간 · 엔딩 · 일차 · 잠깐 멈춤) */
  flow?: FlowCard | null;
  /** 이야기 블록의 글(굵게 · 색 — 시스템 계정 · MPC · 이름 직접 줄) · notice = 모든 대화방 공지 */
  rich?: Rich[] | null;
  /** by가 mpc면 말하는 MPC의 그림(W9-②-나 — 고른 표정이나 기본 그림) · acct면 글과 같이 나가는 그림(들어갈 때 지문 — W9-③) */
  pic?: string;
  /** 그 그림의 보일 자리 */
  fit?: Shot;
  /** [글] 블록이 덧붙인 그림이나 영상(W9-④ — 말하는 이가 누구든 글 위에) */
  shot?: string;
  sfit?: Shot;
  clip?: { file: string; w: number; h: number };
  notice?: boolean;
  /** GM 덧칸(판정의 숫자 · 성공 기준) — GM 쪽이 읽는 문으로만 와요(실시간에는 안 실려요 · N8) */
  gm?: GmNote | null;
};
/** 대화에 올린 사진 · 영상 한 개 */
export type LineMedia = { t: MediaKind; file: string; w: number; h: number };
/** 오래된 것부터. more = 앞(또는 뒤)에 더 있나 · changed = 그사이 바뀐 줄(놓친 글을 받을 때만) · touch = 이 방에서 마지막으로 바뀐 때 · stale = 바뀐 줄이 너무 많아 마지막 쪽부터 다시 받아야 해요 */
export type MsgPage = { lines: MsgLine[]; more: boolean; changed: MsgLine[]; touch: string | null; stale: boolean };
/** 누구로 말하나: 내 캐릭터 / 시스템 계정 / 직접 쓴 이름(뒤의 둘은 GM 쪽만) */
export type SpeakAs = { t: "char"; id: string } | { t: "acct" } | { t: "name"; name: string };
/** 글에 덧붙이는 것 — to = 받는 캐릭터(GM 쪽만 · 없으면 모두) · media = 올린 사진 · 영상의 번호 */
export type SendMore = { to?: string[]; media?: string[] };
export type MsgSent = { id: string; at: string };
/** 새 방 — place = 열 장소(W5-① · 안 적으면 내 캐릭터가 있는 장소 · GM 쪽은 처음 장소) */
export type NewRoom = { name: string; mode: RoomMode; hidden: boolean; chars: string[]; place?: string | null };

/* ── 상태 · 가방 · 장비 · 효과(W3-①) ── */

/**
 * 세계 안을 읽는 사람 모두가 보는 겉: 켠 상태의 막대 · **걸린 효과까지 더한** 지금 스탯과 특성 · 장착한 것의 이름과 그림 · 걸린 효과(수치 · 남은 길이까지).
 * **가방 · 화폐 · 장비의 남은 횟수는 여기에 없어요**(P5). end = 시간으로 끝나는 것 가운데 가장 빠른 때(화면이 그때 한 번 새로 받아요)
 */
export type CharFace = { bars: Partial<Record<BarKey, number>>; stats: Scores; traits: Scores; worn: WornFace[]; fx: FxView[]; end: string | null; /** 생존 게이지(W7-④ — 켠 세계만 · 체력처럼 모두가 봐요) */ gauges?: { id: string; n: string; v: number }[]; /** 걸린 상태이상(W8-①-나 — 모두가 봐요) */ ails?: AilView[]; /** 변이 · 나온 광기 증상(W8-②-나 — 모두가 봐요) */ mut?: MutView; mads?: MadView[] };
/** 변이 — n 변이 이름 · until 유예가 끝나는 때(진짜 시각 — 세계가 쉬는 중이면 그만큼 뒤로) · eff 변이한 동안 효과의 글 */
export type MutView = { n: string; until: string; eff: string };
/** 광기 증상 하나 — t 글 · left 남은 턴 · until 끝나는 때(둘 다 없으면 정신력이 돌아올 때까지) · eff 증상이 있는 동안 효과의 글 */
export type MadView = { id: string; n: string; t: string; left: number | null; until: string | null; eff: string };
/** 상태이상 하나 — mark 표시 글자 · lv 겹 · left 남은 턴 · until 끝나는 때 · eff 효과의 글("턴마다 체력 −2") · act 푸는 행동(보여 주는 글). 푸는 아이템은 여기에 없어요(가진 사람의 가방에서만 — Y162) */
export type AilView = { id: string; n: string; mark: string; d: string; lv: number; left: number | null; until: string | null; eff: string; act: string };
export type WornFace = { slot: string; at: number; n: string; pic: string | null; fit?: Shot };
/** 실시간으로 온 바뀐 겉 하나(영구로 오른 스탯은 원래 점수라 같이 와요) */
export type FaceNews = { id: string; face: CharFace; stats: Scores; traits: Scores; /** 사망해 있나(W8-①-나 — 부활하면 화면이 바로 바뀌게) */ dead?: boolean };
/** 캐릭터의 안 — 주인 · GM 쪽에게만 와요 */
export type CharBag = {
  char: string;
  mine: boolean;
  money: number;
  /** 대련에 건 돈(money에서 이미 뺀 것 — 끝날 때까지 잠겨요 · W8-③-나) */
  dare?: number;
  coin: string;
  /** 가방에서 쓴 칸 · 끝(0 = 제한 없음) */
  used: number;
  max: number;
  bag: BagItem[];
  /** 가방에 든 것의 분류 이름 — 세계 설정의 차례(찾기의 분류 단추 · W9-②-다) */
  cats: string[];
  worn: BagItem[];
  /** 〈받을 것〉(W3-② — 가방이 가득 차서 맡아 둔 것) */
  claims: ClaimItem[];
  /** 남은 행동 횟수(W5-③-가 — 켜진 시스템의 무제한이 아닌 종류만 · 이 문은 주인 · GM 쪽만 받아요 · P5) */
  acts: { k: ActKind; left: number; max: number }[];
  /** 함께하는 펫 한 줄(W7-④ — 주인 · GM 쪽만 · P5-pet) */
  pet: { n: string; hp: number; max: number; low: boolean } | null;
  /** 걸린 상태이상을 푸는, 지금 가진 아이템의 이름(상태이상 번호 → 이름들 · 주인 · GM 쪽만 — Y162) */
  cures?: Record<string, string[]>;
  /** 내가 걸어 둔 교환(이 캐릭터가 보낸 것 · 기다리는 중) — 잠긴 물건 옆의 [교환 신청 취소]에 써요 */
  trades: MyTrade[];
};
/** 받을 것 한 줄 — 화면에 보이는 칸만 */
export type ClaimItem = { id: string; item: string; n: string; c: number; cat: string; rar: { n: string; c: RarColor }; pic: string | null; d: string; /** 맡아 둔 펫(W7-④) — free = 지금 받을 수 있나(함께하는 펫이 없음) */ pet?: { free: boolean } };
/** 걸어 둔 교환 하나 — row = 잠근 가방 줄 · c = 잠근 개수 · to = 받는 캐릭터의 이름 · line = 교환 카드의 줄 번호(취소에 써요) */
export type MyTrade = { id: string; row: string; c: number; to: string; room: string; line: string };
/** 가진 물건 한 칸 — 화면에 보이는 칸만(효과의 수치 · 확률은 안 와요). left = 장비의 남은 횟수(시간제는 초) · aim = 누구에게 쓸지 골라요 */
export type BagItem = {
  id: string; item: string; n: string; c: number; cat: string; m: Method; rar: { n: string; c: RarColor }; pic: string | null; fit?: Shot; d: string;
  when: ItemWhen; aim: boolean; /** 고른 여러 명 — 몇 명까지(W9-②-다) */ aims?: number; /** 한 번에 하나만 쓰는 물건(플래그 · 장소 열기) */ one?: true; /** 부활약 — 살아 있는 사람 대신 사망한 사람을 골라요(W8-①-나) */ back?: true; /** 변이를 푸는 약 — 변이한 사람을 골라요(W8-②-나) */ mut?: true; slot: string; at: number; unit: ItemUnit; left: number | null; until: string | null; full: number; grade: number | null;
  /** 교환을 기다리는 개수(잠김 — W3-②) · 남에게 넘길 수 있는 물건인가(아이템의 "주고받기" 칸) */
  held: number; give: boolean;
  /** 퀘스트가 잠근 만큼(버리기 · 주기 · 교환 · 팔기 · 선물에서만 빠져요 — W6-②) · 그 퀘스트의 이름 */
  quest: number; questBy: string[];
  /** 총(W8-① — 맞는 탄환의 이름과 지금 든 수 · 탄환이 없을 때의 피해) / 탄환(피해 · 맞는 총의 이름) */
  gun?: { ammo: string[]; have: number; hit: Amt }; ammo?: { dmg: Amt; guns: string[] };
};
/** 걸린 효과 한 줄 — on = 지금 조건이 맞아 듣고 있나 */
export type FxView = { id: string; k: EffectKey; pick: string; amt: number; unit: "n" | "p"; from: string; ends: FxEnd; left: number | null; until: string | null; /** "다음 N번"의 남은 번(한 번이면 없음) */ uses?: number; /** 스킬로 건 줄(W7-⑦) — [이 캐릭터에게 걸린 스킬 가운데 몇 번째 스킬, 몇 번째로 쓴 것]. 상태 칸이 겹을 한 줄로 묶어요. 스킬 번호는 안 나가요 */ cast?: [number, number]; good: boolean; on: boolean };
/** 쓰기 · 장착 · 해제 · 버리기의 답 — stuck = "행동 못 함"에 걸려 못 했어요(그래도 한 턴이 지나요) */
export type BagDone = { bag: CharBag; /** 바뀐 캐릭터들의 겉(실시간을 안 쓰는 홈에서도 내 화면이 바로 바뀌게) */ news: FaceNews[]; stuck?: true; /** 여러 개를 써 달라고 했을 때 실제로 쓴 수(W9-②-다) */ used?: number };
/** (GM) 세계 설정에서 고르는 아이템 한 줄 */
export type ItemPick = { id: string; n: string; cat: string };
/** places = 장소 연습실 열기(W5-①) */
export type LabOp = "give" | "turn" | "hour" | "reset" | "claim" | "blocks" | "flag" | "places" | "bigworld" | "ripe" | "mad";

/**
 * 방의 진입 버튼 줄(W4-① · w_entries) — chips = 내 캐릭터마다 누를 수 있는 겉(버튼 글 · 종류 · 남은 횟수 · 잠긴 문구뿐 — P2) ·
 * gm = GM 쪽만(조건이 붙었나 · 안 맞으면 어떻게 하나) · run = GM 쪽만("진행 중 · ○○") · busy = 이 방에 흐름이 도는 중(이름은 그 사람에게 보이는 진입일 때만)
 */
export type EntryView = {
  chars: { id: string; name: string; /** 다른 방의 진행에 묶여 있나 */ busy: boolean }[];
  chips: Record<string, Chip[]>;
  gm: GmChip[] | null;
  run: RunFace | null;
  busy: { name: string | null } | null;
  /** W4-③: 지금 일차 · 이 방의 제한시간(겉) · 익명 투표에서 내 캐릭터가 낸 표(그 사람에게만 · 마감 전까지) */
  day: number;
  timer: TimerFace | null;
  votes: { card: string; char: string; pick: number }[];
  /** 내 캐릭터가 받은 퀘스트 초대의 수(시스템 탭의 딱지 — W6-②) */
  invs: Record<string, number>;
  /** 받을 완성품 · 거둘 칸의 수(내 캐릭터마다 — 시스템 탭의 딱지 · 0이면 없음)와 다음에 끝나는 때(W7-①) */
  due: Record<string, { craft: number; farm: number; /** 도착해서 아직 안 읽은 편지(W7-③ — 오는 중인 편지는 수에도 안 넣어요 · Y122) */ letter: number }>; dueNext: string | null;
  /** 전투(W8-①) — 내 캐릭터의 행동 줄(그 사람에게만) · late = 밀린 사망이 있어서 화면이 볼 때 계산을 불러야 해요 */
  battle: BattleView | null; late: boolean;
};
/** 누르기 · 답하기의 답 — settled = 밀린 것(시간 끝 · 빠진 사람)만 계산하고 끝났어요(화면이 새로 받아요) · stuck = 행동할 수 없어 턴만 지남 */
export type RunDone = { settled: boolean; run: string | null; stuck?: true };

/* ── 실시간(W2-②) ── */
/** 채널로 오는 소식 — line = 새 줄 · fix = 있던 줄이 바뀜(고침 · 지움 · 공개) · new = 다른 방에 새 글(내용 없이 신호만) · room = 방의 모습이나 내 자리가 바뀜(자료와 출입증을 새로 받아요) · char = 캐릭터의 겉이 바뀜(막대 · 장착 — 방 전체 채널에 겉만 실어요) · typing = 쓰는 중(브라우저끼리 · 쓰는 중 채널에서만) */
export type LiveEvent = "line" | "fix" | "new" | "room" | "char" | "typing";
/** line에 실리는 것 — prev = **그 채널의** 바로 앞 줄의 때(방 전체 채널은 방 전체 줄, 귓속말 채널은 그 캐릭터가 받은 줄끼리) */
export type LiveLine = { l: MsgLine; prev: string | null };
/**
 * 방의 출입증(w_rt_token). on = 이 홈이 실시간을 쓰나(값을 안 넣은 홈이면 false).
 * hear = 들을 채널 · say = 보낼 수 있는 쓰는 중 채널 · ttl = 남은 초(이 기기의 시계를 안 믿어요) ·
 * marks = 지금 채널마다의 마지막 줄의 때(a 방 전체 · g GM · c:캐릭터) · touch = 마지막으로 바뀐 때 · rooms = 다른 방의 신호 채널
 */
export type LivePass = { on: false } | { on: true; url: string; key: string; token: string; ttl: number; hear: string[]; say: string | null; marks: Record<string, string | null>; touch: string | null; rooms: { id: string; topic: string }[] };
/** [실시간 확인]의 첫 답 — why = 값이 빠졌거나 틀림 · rule = 채널의 잠금 규칙이 달려 있나 */
export type LiveProbe = { ok: false; why: "none" | "key" | "sign" | "url" } | { ok: true; rule: boolean; url: string; key: string; token: string; topic: string };

/** 지운 대화방 한 줄(w_room_trash — D11-W5-1 11장) · left = 영구 삭제까지 남은 날 · mine = 내가 지웠나 */
export type RoomTrashItem = { id: string; name: string; at: string; left: number; mine: boolean };

/** GM 행동 횟수 채우기(D11-W5-3 14장) — 누구를(이 방에서 고른 캐릭터 · 세계 모두) · 종류마다 몇 번(가득 = "full") */
export type ActFillPick = { chars: string[] | "all"; add: Partial<Record<ActKind, number | "full">> };
/** 채우기 창 — 셀 종류와 하루 끝 · 이 방의 캐릭터와 남은 수 · 세계의 살아 있는 캐릭터 수(GM 쪽만) */
export type ActFillView = { kinds: { k: ActKind; max: number }[]; room: { id: string; name: string; acts: { k: ActKind; left: number; max: number }[] }[]; world: number };

/** GM의 〈추적자〉 창(W8-②-가) — on = 추적자가 나올 수 있는 세계인가(전투 · 체력) · off = 멈춤 · here = 이 방에서 나타날 수 있는 것 · chase = 따라붙은 것 */
export type TrackView = { on: boolean; off: boolean; rest: boolean; here: { id: string; n: string; pct: number; when: "enter" | "pturn" }[]; chase: { n: string; left: number; unit: "turn" | "move" } | null };

/* ── MPC 창(W6-① — 시안 World-Play `NPC` · D11-W6-1 6장) ── */

/**
 * MPC 창의 겉 — 여는 사람에게 필요한 것만(Y90: 좋아하는 / 싫어하는 선물 · 단계 기준 수치 · 다른 단계 · 다른 시간대 대사 · 나타나는 조건 0).
 * me = 고른 내 캐릭터의 몫(돈 · 가방 · 호감도 — 그 캐릭터의 주인에게만 · Y86). 내 캐릭터가 없는 GM 쪽이 열면 null(보기만)
 */
export type MpcView = {
  id: string; name: string; d: string; /** 기본 그림(없으면 null · W9-②-나) */ pic: string | null; fit?: Shot;
  /** 지금 말할 수 있는 대사(그 캐릭터의 단계 · 이 방의 시간대가 앞 · 평소가 뒤) — [다른 이야기 듣기]는 이 가운데서 화면이 골라요 */
  lines: MpcSay[];
  tabs: ("talk" | "buy" | "sell" | "gift" | "quest" | "edu")[];
  coin: string;
  /** 창을 열 수 있는 내 캐릭터(이 방에 든 살아 있는 것) */
  chars: { id: string; name: string }[];
  me: {
    char: string; name: string; money: number; used: number; max: number;
    /**
     * 호감도(이 MPC · 세계가 호감도를 쓸 때만) — n = 내 호감도 · stage = 지금 단계 이름 · bar = 다음 단계까지 채운 정도(0 ~ 100 · 5씩 · 가장 높은 단계면 100).
     * 다음 단계의 이름 · 기준 수치는 안 보내요(Y90)
     */
    favor: { n: number; stage: string; bar: number; top: boolean } | null;
    /** 살 때 가격 보정 %(단계 + 효과) */
    pct: number;
  } | null;
  /** 파는 물건 — price = 지금 내 한 개 값 · base = 원래 값 · left = 남은 재고(무제한 null) · k = 재고 종류 */
  buy: { item: string; n: string; d: string; price: number; base: number; left: number | null; k: "inf" | "n" | "day" }[];
  /** 내 가방에서 팔 수 있는 줄 · 줄 수 있는 줄(장착 중 · 잠긴 것 빠짐) */
  sell: { row: string; n: string; count: number; price: number }[];
  gift: { row: string; n: string; count: number }[];
  /** 이 MPC가 주는 퀘스트(받을 수 있는 것 · 진행 중인 것) · 여는 교육(W6-②) */
  quests: QuestFace[];
  edu: EduFace[];
  /** 쓰기가 되나(구경 · GM 모드 · 완료한 방 = false) */
  can: boolean;
};
/* ── 퀘스트 · 게시판 · 교육(W6-② · D11-W6-2) ── */

/**
 * 퀘스트 하나의 겉 — 그 캐릭터의 주인 · GM 쪽에게만(P5-quest). 받는 조건 · 플래그 이름은 어디에도 없어요(Y93)
 * goals = 완수 조건의 글과 지금 얼마나 · ready = 다 채움 · here = 지금 이 방에서 완료할 수 있나(주는 곳인가) · from = 주는 곳(n = MPC · 게시판 이름)
 * wait = 내가 보낸 초대 가운데 답을 기다리는 캐릭터 이름 · canInvite = 초대할 수 있는 퀘스트인가(초대를 끔 · 초대받아 온 것 = false)
 */
export type QuestFace = {
  id: string; n: string; d: string; st: "open" | "got" | "done"; via: "give" | "invite";
  from: { k: "mpc" | "board" | "block"; n: string };
  goals: { t: string; have: number; need: number }[]; ready: boolean; here: boolean;
  rew: string[]; rep: { rep: "once" | "again" | "daily"; retake: boolean; invite: boolean }; canInvite: boolean; wait: string[];
  /** 같이 하는 사람(나 빼고 · 어느 방에 있든 — 그 팀과 GM 쪽에게만) */
  mates: { id: string; n: string }[];
};
/** 퀘스트창 — 고른 캐릭터의 퀘스트와 받은 초대. can = 여기서 누를 수 있나(내 캐릭터 · 이 방에 살아 있음 · 열린 방) */
export type QuestsView = { char: { id: string; name: string }; can: boolean; quests: QuestFace[]; invs: { id: string; n: string; d: string; from: string; rew: string[] }[] };
/** 게시판 창 — 지금 받을 수 있는 것과 이 게시판에서 받아 진행 중인 것만(조건이 안 맞는 것 · 끝낸 것은 없어요 — Y93). rand = 무작위로 바뀌는 게시판이면 몇 시간마다 */
export type QuestBoardView = { id: string; name: string; rand: number | null; chars: { id: string; name: string }[]; me: string | null; quests: QuestFace[]; can: boolean };
/** 퀘스트 문의 답 — settled = 밀린 일만 하고 끝났어요(화면이 새로 받아 다시 눌러요) */
export type QuestDone = { settled: boolean };
/** 교육 한 줄 — up 오르는 것 · price 값 · left / day 오늘 남은 횟수 · roll 판정이 있으면 그 글 · why 못 받는 까닭 */
export type EduFace = { id: string; n: string; say: string; up: string; price: string; left: number; day: number; roll: string | null; why: string | null };

/** 사고팔기 · 선물의 답 — 새 창의 겉(밀린 일만 했으면 settled) */
export type MpcDone = { settled: true } | { settled: false; view: MpcView; /** 방금 한 일에 대한 대사(없으면 하던 말 그대로) */ said: MpcSay | null };
/** MPC의 대사 한 줄 — pic = 그 대사의 표정 그림(없으면 기본 그림) */
export type MpcSay = { t: string; pic?: string; fit?: Shot };

/* ── 제작 · 키우기(W7-① · D11-W7-1) ── 그 캐릭터의 주인 · GM 쪽에게만(P5-craft · P5-farm) */

/**
 * 아는 레시피 하나의 겉 — 안 배운 레시피는 이름도 수도 안 와요 · "실패하면 나오는 것"도 안 보내요(Y104).
 * out = 나올 수 있는 결과의 이름(개수까지) · grade = 등급 줄(p = 확률 % 또는 성공수치 + — 지금 걸린 효과까지) · why = 지금 못 만드는 까닭
 */
export type RecipeFace = {
  id: string; n: string; mats: { n: string; have: number; need: number }[]; out: string; fac: { id: string; n: string; lv: number } | null; stat: string; dc: number;
  grade: { how: "prob" | "score"; rows: { n: string; p: number }[] } | null; mins: number; learned: boolean; ready: boolean; why: string | null;
};
export type JobFace = { id: string; n: string; c: number; grade: string; ends: string; /** 다 됐나(서버의 시계로) */ done: boolean };
export type CraftView = { char: { id: string; name: string }; can: boolean; /** 행동 횟수를 쓰는 세계인가 */ act: boolean; die: string; recipes: RecipeFace[]; jobs: JobFace[] };
/** 심은 것 하나의 겉 — 시각은 서버의 것(화면은 남은 시간만 셈해요) */
export type PlotFace = {
  id: string; n: string; /** 지금 단계의 그림 · 없으면 대표 그림(W9-②-나) */ pic: string | null; fit?: Shot; stages: string[]; stage: number; say: string; fac: string | null; from: string; ends: string; next: string; ripe: boolean; making: boolean;
  care: { n: string; h: number; b: "chk" | "amt"; v: number; done: number; from: string | null; /** 지금 돌볼 수 있나(서버의 시계로) */ ok: boolean } | null; roll: { stat: string; dc: number; half: boolean } | null;
  out: { n: string; a: number; b: number }[]; one: boolean; after: "gone" | "regrow" | "prod"; again: number; prodH: number;
};
export type SeedFace = { id: string; n: string; seed: string; have: number; fac: string | null };
export type FarmSide = { slots: number; base: number; plots: { at: number; p: PlotFace | null }[]; seeds: SeedFace[] };
export type FarmView = { char: { id: string; name: string }; can: boolean; act: boolean; /** 지금 남은 행동 횟수가 있나 */ left: boolean; die: string; crop: FarmSide; ani: FarmSide; /** 지금 있는 베이스캠프의 칸(W7-② — 베이스캠프가 아니면 null) · open = 칸이 하나라도 있나 */ camp: { n: string; crop: FarmSide; ani: FarmSide; open: boolean } | null; /** 다른 베이스캠프에서 거둘 것 */ away: { place: string; n: number }[] };
/** 만들기 · 거두기의 답 — res = 누른 사람에게만 보이는 결과 글(판정의 셈) */
/** asked = 바로 하지 않고 GM에게 부탁했어요(W7-②) */
export type MakeDone = { settled: boolean; res?: { win: boolean; text: string }; asked?: true };

/* ── 거점 · 공동 창고(W7-② · D11-W7-2) ── 참여자(자기 캐릭터로) · GM 쪽에게만 — 구경꾼 · 세계 밖 사람 0(Y113) */

/**
 * 시설 하나의 겉 — 여기 지을 수 있거나 지은 것만(숨긴 시설 · 여기 못 짓는 시설은 이름도 수도 안 와요 — Y114).
 * eff = 지금 레벨의 효과 글 · next = 다음 레벨(최대면 null) — cost의 inv · box = 내 가방 · 공동 창고에 있는 수 · news = 열리는 진입("잠김"으로 둔 것만)
 * cond = 짓는 조건이 있나 · 지금 맞나 · need = 다른 시설의 레벨이 모자랄 때만 그 글(플래그 이름은 안 보내요) · pays = 낼 수 있는 곳과 지금 못 짓는 까닭 · ask = 부탁해 둔 캐릭터 이름
 */
export type FacFace = {
  id: string; n: string; pic: string | null; fit?: Shot; lv: number; max: number; eff: string; who: "all" | "gm"; cond: "none" | "ok" | "no"; need: string;
  next: { lv: number; eff: string; news: string[]; items: { n: string; need: number }[]; coin: number } | null;
  pays: { from: "inv" | "box"; why: string | null }[]; ask: string | null;
};
/** place = 이 방의 베이스캠프 이름(베이스캠프가 아니거나 그 방에 없으면 null — 시설도 안 와요) · gm = 이 사람이 GM 쪽이라 부탁 없이 바로 짓나 */
export type BaseView = { char: { id: string; name: string }; can: boolean; gm: boolean; place: string | null; coin: string; facs: FacFace[] };
/** 창고 · 내 가방의 한 칸 — free = 지금 옮길 수 있는 수 · why = 못 넣는 까닭 */
export type StoreFace = { id: string; n: string; c: number; cat: string; rar: { n: string; c: RarColor }; pic: string | null; d: string; left: number | null; unit: ItemUnit; free: number; why: string | null; /** 골라 버릴 수 없는 까닭 — 중요 · 교환 중 · 퀘스트(빈 글이면 버릴 수 있어요) */ lock: "" | "key" | "held" | "quest" };
/** 기록 한 줄 — k: put 넣기 · take 꺼내기 · drop 버리기 · pay 거점 비용(fac = 그 시설) */
export type StoreLog = { at: string; day: number; who: string; k: "put" | "take" | "drop" | "pay"; items: { n: string; c: number }[]; fac: string };
/** why = 지금 이 방에서 못 넣고 빼는 까닭(베이스캠프에서만인 세계) · bag = 가방의 전체 칸 수(0이면 제한 없음) */
export type StoreView = { char: { id: string; name: string }; can: boolean; gm: boolean; why: string | null; slots: number; take: "all" | "gm"; where: "any" | "camp"; bag: number; rows: StoreFace[]; mine: StoreFace[]; /** 이 세계의 분류 이름 — 세계 설정의 차례(든 것이 있는 분류만 · W9-②-다) */ cats: string[]; log: StoreLog[] };
/** 부탁에 답한 뒤 — void = 그사이 바뀌어서 저절로 취소됐어요 */
export type AskDone = { settled: boolean; st: "ok" | "no" | "cancel" | "void" | null };

/* ── 편지 · 통신 · 성장(W7-③ · D11-W7-3) ── */

/**
 * 편지 하나 — 받는 캐릭터의 주인에게는 **도착한 것만**(오는 중인 것은 있는지도 안 와요 — Y122) · GM 쪽에는 오는 중인 것도(came = false).
 * who = 받은 편지면 보낸 이 · 보낸 편지면 받는 이 · arrive = 도착하는 때(null = 다음 시간대) · read · taken은 보낸 사람에게 안 와요(null — D11-W7-3 6장 5번)
 */
export type LetterFace = {
  id: string; who: string; kind: "char" | "mpc" | "quest"; title: string; body: string; at: string; came: boolean; arrive: string | null; read: boolean | null;
  item: { n: string; c: number } | null; taken: boolean | null;
};
/** 편지창 — can = 지금 쓸 수 있나 · busy = 다른 방에 묶임(물건만 못 붙여요) · dead = 사망(받기를 못 해요) · mine = 내 캐릭터인가 · to = 받을 수 있는 캐릭터 · bag = 붙일 수 있는 물건 */
export type LettersView = {
  char: { id: string; name: string }; mine: boolean; can: boolean; busy: boolean; dead: boolean; set: LetterSet; tzOn: boolean;
  inbox: LetterFace[]; sent: LetterFace[]; to: { id: string; n: string; dead: boolean }[]; bag: { row: string; n: string; c: number }[];
};
/** 보낸 답 — arrive = 도착하는 때(null = 다음 시간대) */
export type LetterSent = { arrive: string | null };

/** 무전 창 — why = 보낼 수 없는 까닭 · rooms = 내가 읽을 수 있는, 안 숨긴 열린 방만(Y127) · have = 지금 화폐 · 쓸 아이템의 수 · used = 오늘 보낸 수 */
export type RadioView = {
  char: { id: string; name: string }; can: boolean; set: Omit<CommSet, "pl">; names: { item: string; bat: string; places: string[] }; coin: string;
  why: "comm_item" | "comm_here" | "comm_day" | "no_money" | "comm_bat" | null; used: number; have: number; rooms: { id: string; name: string; far: "comm_empty" | "comm_far" | "comm_noitem" | null }[];
};

/** 성장창 — acts = 남은 훈련 횟수(무제한이면 null) · where = 지금 볼 수 있는 곳의 훈련 진입만(Y131) */
export type GrowthView = {
  char: { id: string; name: string }; acts: { left: number; max: number } | null; stats: { n: string; v: number }[]; traits: { n: string; v: number }[]; max: { stat: number; trait: number };
  /** 배울 곳(W10-①-가) — 본 것만 · place 장소 이름 · by 교육이면 그 MPC · n 쓰는 훈련 횟수(훈련만) · up 오르는 것(교육은 본 그대로 · 훈련은 해 본 뒤의 결과) · price 교육의 값 */
  learn: { k: "train" | "edu"; place: string; by: string; name: string; n: number; up: string; price: string }[]; log: { at: string; day: number; k: "train" | "edu"; n: string; res: string; cost: string }[];
};

/**
 * 도감(W10-①-가 · 시안 World-Rec `dxV`) — 한 줄. k = 정보 · 핸드아웃 · 적 · 추적자 · 아이템 · 엔딩. place · day · at = 얻은(만난 · 본) 곳과 때.
 * sec = 아직 비밀인 핸드아웃 · can = 내가 지금 공개할 수 있나 · how = 공개 방법 · flag · who(얻은 캐릭터) · kills = GM 쪽에게만
 */
export type DexRow = {
  k: "info" | "ho" | "enemy" | "tracker" | "item" | "end"; id: string; n: string; b: string; pic: string | null; fit?: import("./fit").Shot; place: string; day: number; at: string | null;
  cat?: string; have?: number; kill?: number; sec?: boolean; self?: boolean; can?: boolean; how?: HandOpen; flag?: string; who?: string[];
};
/**
 * 도감창 — char = 누구의 도감(GM 모드 · 구경꾼이면 null) · gm = 아무도 못 얻은 것까지 모두 · on = 켠 시스템(도감 · 엔딩 수집) · rows = 정보 · 핸드아웃 · 적 · 아이템 · ends = 엔딩.
 * all = 이 세계의 전체 수(물음표일 때만 · 숨김 · GM이면 null) · endAll = 엔딩의 전체 수(늘) · how = 못 얻은 것을 보이는 법 · cats = 아이템의 종류 이름(그 세계의 차례)
 */
export type DexView = {
  char: { id: string; name: string } | null; gm: boolean; on: { dex: boolean; end: boolean }; lore: { t: string; b: string; pic: { file: string; fit: import("./fit").IntroFit } | null };
  rows: DexRow[]; ends: DexRow[]; all: { info: number | null; enemy: number | null; item: number | null }; endAll: number; how: { end: DexHow; item: DexHow; enemy: DexHow; info: DexHow }; cats: string[];
};
/** 핸드아웃을 줄 수 있는 캐릭터 — had = 이미 받음 */
export type HandWho = { n: string; open: HandOpen; chars: { id: string; n: string; had: boolean }[] };

/** (제어판 › 멤버 › 세계형) 제때 오는 알림 — st: ok 켜짐 · off 아직 배포 전 · nourl 홈 주소를 모름 · absent 이 DB에 예약이 없음 · denied 켜지 못함(code) / hit = 마지막으로 우리 서버에 닿은 때 */
export type WakeLook = { st: "ok" | "off" | "nourl" | "absent" | "denied"; code: string; hit: string | null };

/* ── 펫(W7-④ · D11-W7-4 3장) ── 그 캐릭터의 주인 · GM 쪽에게만(P5-pet) */

/**
 * 펫창 — gone = 배고픔으로 떠난 펫의 이름(새 펫이 오기 전까지) · pet.n = 부르는 이름(지어 준 이름 · 없으면 종류) · pct · left = 다음 모습까지 · eats = 이 펫의 먹이 전부 · mine = 가진 먹이(쓸 수 있는 수) ·
 * full = 배부르고 다 자람 · to = 버프 줄 사람(away = 다른 방에 있어서 지금은 주인이 받음) · mates = 고를 수 있는 사람(이 방의 살아 있는 캐릭터)
 */
export type PetView = {
  char: { id: string; name: string }; can: boolean; gone: string | null;
  pet: {
    n: string; name: string; kind: string; pic: string | null; fit?: Shot; stage: string; help: string; hp: number; max: number; low: boolean; grow: number; pct: number; left: number; stages: boolean;
    role: PetRole; buff: string; withN: number; hunger: { when: HungerWhen; every: number; amt: number };
    eats: { n: string; grow: number; hp: number }[]; mine: { item: string; n: string; have: number; grow: number; hp: number }[]; full: boolean;
    to: { id: string; n: string; away: boolean }; mates: { id: string; n: string; own: boolean }[];
  } | null;
};

/* ── 유대 · 스킬 · 뽑기(W7-⑤ · D11-W7-5) ── */

/** 스킬의 겉 — kind: none 효과를 아직 안 붙임 · always 늘 붙어 있음 · bat 전투용 · use 누르면 씀 / eff · when · cnt · cost = 글 · aims = 누구에게 쓸지 골라요 */
export type SkillFace = { id: string; n: string; kind: SkillKind; eff: string; when: string; cnt: string; cost: string; pic: string | null; fit?: Shot; /** 주인이 적은 대사 · 설명 */ say: string; desc: string; /** 같은 방에서 몇 명까지 고르나(0 안 고름 · 1 한 명 · 2 이상 여러 명) */ aims: number; /** 사망한 사람을 고르나(부활) */ back: boolean; /** 변이한 사람을 고르나(변이 풀기 · 유예 늘리기 — W8-②-나) */ mut?: true };
/** GM의 붙이기 창에 채울 칸(효과는 lib/world/engine의 Effect 모양) */
export type SkillRaw = { /** 이미 있는 스킬의 번호(새로 붙이는 것이면 없음) */ id?: string; n: string; eff: unknown[]; cnt: SkillCnt; cntN: number; cost: SkillCost; costB: BarKey; costI: string; costA: SkillAct; costN: number; stack: number; /** 쓰는 때(W8-①-나 — 없으면 언제나) */ use?: SkillWhen };
/**
 * 유대 · 스킬창 — set · stages = 세계의 유대 설정과 단계 · others = 이 세계의 다른 캐릭터와의 유대(stage = 지금 단계의 이름 · open = 열린 협동 스킬) ·
 * pins = 내가 이 캐릭터의 창에 고정한 사람(본인만 — Y142) · coopFrom = 협동 스킬이 처음 열리는 유대(없으면 null)
 * skill = 내 스킬(그 캐릭터의 주인 · GM 쪽에게만 — 아니면 null): on 세계가 스킬을 쓰나 · wait 효과를 붙이기 전 · list · mates = 이 방에서 고를 수 있는 사람
 */
export type BondView = {
  char: { id: string; name: string }; own: boolean; can: boolean;
  set: { name: string; max: number; upChk: number; upBat: number; upHeal: number }; stages: { n: string; at: number; d: string }[];
  others: { id: string; n: string; v: number; stage: string; open: number[]; /** 이 캐릭터의 페어(W8-③-가) */ pair?: true }[]; /** 협동 스킬이 페어끼리만인 세계 */ coopPair?: true; pins: string[];
  coops: { n: string; d: string; ppl: "2" | "3"; bond: number; eff: string; cnt: string; cost: string }[]; coopFrom: number | null;
  skill: { on: boolean; wait: boolean; list: (SkillFace & { why: WorldReason | null; day: boolean })[]; mates: { id: string; n: string; hp: number }[]; /** 이 방의 사망한 캐릭터(부활 스킬의 대상) */ downs: { id: string; n: string }[]; /** 이 방의 변이한 캐릭터(변이를 푸는 스킬의 대상 — W8-②-나) */ muts: { id: string; n: string }[]; hpName: string } | null;
};
/** 뽑기 카드에서 그 사람 몫 — left = 천장까지 남은 수(천장이 없으면 null) · have = 가진 화폐 · 아이템의 글 · why = 못 뽑는 까닭 */
export type DrawLook = { rows: { id: string; n: string; mine: boolean; left: number | null; have: string; why: WorldReason | null }[] };
