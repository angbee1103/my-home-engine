/**
 * 열쇠 이름 — 파일 · DB에 적는 "고른 것"의 영어 이름이에요.
 *
 * 기준: `claude/handoff/design/D5-file-formats.md` 15장 C · 10장, D2 12장 A · B.
 * **배포한 뒤에는 이 이름을 바꾸지도 지우지도 않아요.** 화면에 보이는 한글 이름만 바꿀 수 있어요.
 * 새 값은 끝에 더하기만 해요.
 */

/* ── 엔진 ───────────────────────────────────────────────── */

/** 엔진(이 프로그램)의 이름. 화면 글에 엔진 이름을 직접 쓰지 말고 이 상수를 써요. 홈 이름은 자료에서 와요. */
export const ENGINE_NAME = "V2";
/** 엔진 버전 — 배포 전까지는 0.x */
export const ENGINE_VERSION = "0.1.0";
/**
 * 앱 안 공지 파일의 주소(D8 7-3 · 18장 D) — 코드 안의 값 하나 · 설치한 사람이 바꾸는 칸이 없어요 · **배포한 뒤에는 못 바꿔요**.
 * 엔진 이름 · 저장소 이름이 정해지는 배포 전에 채워요(13 문서). 그때까지는 비어 있어서 공지는 가짜 자료의 것만 보여요.
 */
export const NOTICE_FILE_URL: string | null = null;
/**
 * 사용량 보러 가기(제어판 › 버전 · 공지 › 연결 점검 아래 두 줄 — 24 문서 8장 ① · 2026-12-14 공식 문서에서 본 주소).
 * 로그인한 사람의 그 서비스 화면으로 가요(_ · [team] 자리는 서비스가 지금 고른 조직 · 팀으로 바꿔 줘요). 주소에 우리 홈의 값은 안 실어요.
 */
export const USAGE_LINKS = {
  supabase: "https://supabase.com/dashboard/org/_/usage",
  vercel: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fusage&title=Go+to+Usage",
} as const;
/** 설치 · 업데이트 가이드 주소(버전 카드의 [업데이트 방법 (가이드)] — 엔진에 박아 둔 주소 하나) · 가이드를 쓰는 때(사용 가이드 단계)에 채워요 */
export const GUIDE_URL: string | null = null;
/** 파일 겉봉의 표식(D5 15장 A) */
export const FILE_MAGIC = "HOMEFILE";
export const FILE_KINDS = ["theme", "backup", "world"] as const;

/* ── 사람 (D2 12장 A) ───────────────────────────────────── */

/** 역할 6가지 + 상태 하나(거절됨). world_only는 V1에서 값만 있고 주는 길이 없어요(D1 2-3). */
export const ROLES = ["guest", "pending", "world_only", "member", "co", "owner"] as const;
export const MEMBER_STATES = ["owner", "co", "member", "world_only", "pending", "rejected"] as const;

/** 맡기기 스위치 10개(D2 3-1 · 12장 B). world는 V1 화면에 안 보여요. */
export const DELEGATE_KEYS = [
  "info",
  "theme",
  "boards",
  "perm",
  "approve",
  "members",
  "join",
  "world",
  "trash",
  "backup",
] as const;
export const DELEGATE_KEYS_V1 = DELEGATE_KEYS.filter((k) => k !== "world");

/**
 * 관리 기록의 일 이름(D3 4장 "관리 기록에 남는 일" · 25 문서 6장 B3) — DB(app.audit_log.action)에 적는 이름이라 배포 뒤 바꾸지 않아요.
 * 새 일은 끝에 더해요(게시판 · 휴지통 · 백업 · 테마 팩 · 손님에게 보이기는 그 문을 만드는 묶음이 더해요).
 * 화면의 한글 이름은 lib/text/adminTrash.ts의 audit.what — 모르는 이름(더 새 엔진이 적은 것)은 "그 밖의 일"로 보여요.
 */
export const AUDIT_ACTIONS = [
  "owner.setup",
  "join.approve",
  "join.reject",
  "member.role",
  "member.kick",
  "member.leave",
  "reset.create",
  "invite.create",
  "invite.delete",
  "delegate.set",
  "join.config",
  // B4 — 게시판(D3 4장 "게시판 만들기 · 권한 바꾸기 · 지우기 · 되살리기" — 되살리기는 휴지통 문이 생기는 B6에서)
  "board.create",
  "board.perm",
  "board.delete",
  // B6 — 휴지통 · 남의 글과 댓글(D3 4장 "게시판 … 되살리기 / 남의 글 · 댓글 지우기 / 영구 삭제 · 휴지통 비우기")
  "board.restore",
  "post.remove",
  "comment.remove",
  "trash.purge",
  "trash.empty",
  // B7 — 남의 메모 낱장 지우기(D3 4장 "남의 글 · 댓글 지우기"와 같은 무게 — 댓글처럼 낱장도 남의 것)
  "memo.remove",
  // B11 — 손님에게 보이기 스위치 둘(D7 H8-b "스위치를 바꾸면 관리 기록" · D10-B10 162) — meta에 바꾼 스위치만(dday · calendar)
  "guest.show",
  // B14 — 검색 로봇 스위치(24 문서 8장 ② — 손님에게 보이기 스위치와 같은 "문 여닫는 칸" · 바뀌었을 때만 · meta { open })
  "home.search",
  // B14 — 날마다 도는 일에서 실패한 일(D8 2장 7번 "실패하면 관리 기록에" · meta { steps } — 일 이름만)
  "daily.fail",
  // B15 ② — 홈 백업 가져오기(meta { mode: merge · replace }) · 자동 백업으로 되돌리기(meta { kind }) — 백업 기록과 같은 때 한 줄(D10-B3 6장)
  "backup.import",
  "backup.restore",
  // 세계형 W1-① — 세계형 쓰기를 켜고 끔(meta { on }) · 세계 만들기 · 지우기(주인이 닫기 포함) · 되살리기 · GM이 없어진 세계의 새 GM(D6a 7장)
  "world.use",
  "world.create",
  "world.delete",
  "world.restore",
  "world.gm",
  // 세계형 W1-② — GM이 나가거나 내려가서 세계에 GM이 없어짐(홈이 스스로 · 주인이 새 GM을 정해요 — X1-21)
  "world.nogm",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/* ── 게시판 · 글 ────────────────────────────────────────── */

/** 게시판 종류 8가지. world는 V1에서 값만 있고 만들 수 없어요. */
export const BOARD_KINDS = ["posting", "album", "memo", "pair", "card", "todo", "session", "world"] as const;
export const BOARD_KINDS_V1 = BOARD_KINDS.filter((k) => k !== "world");

/** 공개 범위 — 이 순서가 화면의 순서예요(전체 공개 · 멤버 공개 · 비밀번호 · 비공개) */
export const VISIBILITY = ["all", "member", "password", "private"] as const;
/** 게시판의 "볼 수 있는 사람" */
export const BOARD_VIEW = ["all", "member", "co"] as const;
/** 게시판의 "글을 쓸 수 있는 사람" */
export const BOARD_WRITE = ["owner", "co", "member"] as const;
/** 권한 없는 글 표시 */
export const LOCKED_SHOW = ["lock", "hide"] as const;

export const LIST_THEMES = {
  posting: ["list", "thumb", "photo"],
  pair: ["receipt", "cd", "ticket", "obi", "minimal"],
  todo: ["note", "mag", "os", "pad"],
  session: ["grid", "play", "log", "box", "strip"],
} as const;
export const TODO_MODES = ["todo", "wish"] as const;
/** 메모 타래의 상태(D5 15장 E memo.status) — 진행 중 · 완결 */
export const MEMO_STATUS = ["open", "done"] as const;
/** 메모 타래의 글 정렬(타래 하나에 하나 · 2026-12-16) — justify = 양쪽 맞춤 · 문단의 끝줄은 왼쪽 */
export const MEMO_ALIGNS = ["left", "center", "right", "justify"] as const;
export const CARD_RATIOS = ["3x5", "3x4", "1x1"] as const;
export const PAIR_FRAMES = ["full", "poster", "stream", "store", "rpg", "chat"] as const;

/* ── 위젯 ───────────────────────────────────────────────── */

export const WIDGET_KINDS = [
  "banner",
  "gallery",
  "dday",
  "calendar",
  "bgm",
  "notice",
  "links",
  "todo",
  "theme",
  "quote",
  "stickers",
  "popup",
] as const;

export const WIDGET_LAYOUTS = {
  banner: ["web", "edit", "tall", "full"],
  gallery: ["cap", "grid", "film"],
  dday: ["row", "list", "poster"],
  calendar: ["poster", "sheet", "dots", "plan", "photo", "ovl"],
  bgm: ["turn", "retro", "card", "pill"],
  notice: ["text", "bar", "tick", "tape", "win"],
  links: ["list", "grid", "flow"],
  theme: ["list", "card", "dots"],
  stickers: ["sheet", "tin", "tabs"],
  todo: [],
  quote: [],
  popup: [],
} as const;

export const POPUP_TYPES = ["error", "download", "message", "search", "notfound", "trash"] as const;
export const POPUP_CHROMES = ["flat", "retro", "round"] as const;
export const POPUP_FX = ["none", "shine", "glitch", "glitch2", "shake", "blink", "float", "cascade", "auto"] as const;
export const POPUP_ICONS = ["x", "warn", "info", "q"] as const;

/** 위젯 색 다섯 줄 */
export const WIDGET_COLOR_LINES = ["line", "bar", "bg", "tx", "ac"] as const;

/* ── 테마 · 꾸미기 ──────────────────────────────────────── */

export const BASE_FONTS = ["sans", "serif", "hand", "dot"] as const;
export const BACKGROUNDS = ["grid", "dots", "plain", "photo"] as const;
/** 바탕 사진 맞춤: 화면 채우기(확대 · 위치 맞춤) / 사진 전체 보이기(남는 곳은 바탕색) — F20 ② 고침 */
export const WALL_FITS = ["cover", "contain"] as const;
export const SHADOWS = ["0", "2", "4", "6"] as const;
/** 테마 색 4개 */
export const THEME_COLOR_KEYS = ["bg", "sf", "tx", "ac"] as const;

export const FX_PARTICLES = [
  "none", "snowdot", "snowflake", "snowreal", "rain", "rainslant", "heart", "heartdot", "heartline",
  "star5", "star6", "star4", "petal", "ginkgo", "maple", "bubble", "rise", "meteor", "paw", "mine",
  "night", "firefly", "overlay",
] as const;
export const FX_FILTERS = ["none", "noise", "scan", "crt", "glitch", "sig", "vhs", "track"] as const;
/** 글마다 화면 효과: 테마 따라가기 / 끄기 / 직접 고르기 */
export const FX_MODES = ["theme", "off", "custom"] as const;

export const CURSOR_SHAPES = ["sys", "tak", "ring", "cross", "hand", "mine"] as const;
export const CURSOR_TRAILS = ["star6", "star4", "heart", "heartdot", "heartline", "line", "bubble", "snow", "petal", "paw", "mine"] as const;
export const CURSOR_CLICKS = ["star", "heart", "ripple"] as const;

/*
 * 테마의 화면 효과 · 커서 이펙트 설정 안의 고른 값(F19 ② · 시안 8-23 · 8-25의 cfg — 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기).
 * 칸 이름은 lib/effects/config.ts의 ScreenFxCfg · CursorCfg.
 */
/** 입자 · 커서 효과 색: 테마 포인트 색 따라가기 / 두 색 그라데이션(입자마다 두 색 사이 하나) */
export const FX_COLOR_MODES = ["theme", "grad"] as const;
export type FxColorMode = (typeof FX_COLOR_MODES)[number];
/** 화면 효과 방향: 아래로 · 위로 · 바람 ← · 바람 → */
export const FX_DIRS = ["down", "up", "wl", "wr"] as const;
/** 놓이는 자리: 위젯(글) 뒤 · 위젯(글) 앞 */
export const FX_LAYERS = ["back", "front"] as const;
/** 마우스가 다가가면: 그대로 · 살짝 비켜 감 */
export const FX_MOUSE = ["none", "avoid"] as const;
/** CRT 모니터 색 · 나오는 방식(계속 / 가끔 전환됐다 돌아오기) */
export const CRT_COLORS = ["green", "amber", "blue", "theme"] as const;
export const CRT_MODES = ["always", "flash"] as const;
/** 트래킹 박스 색: 흰색 · 검정 · 테마 색 · 직접 고르기 */
export const TRACK_COLORS = ["white", "black", "theme", "custom"] as const;
/** 커서 모양의 세 때: 평소 · 버튼 위 · 누를 때 */
export const CURSOR_STATES = ["n", "h", "p"] as const;
/** 따라다니는 효과가 흐르는 방향 · 나오는 곳(홈 바탕화면만 / 어디서나) */
export const CURSOR_DIRS = ["up", "down", "none"] as const;
export const CURSOR_SCOPES = ["home", "all"] as const;

/*
 * 홈 정보의 로고 · 아이콘(F20 · 시안 12-1 "로고 · 탭 아이콘" · "홈 화면에 추가했을 때" — 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기).
 * 홈 공개 설정의 칸: logo { mode, img } · tab_icon { mode, img } · app_name · app_icon { mode, img }.
 */
/** 메뉴줄 로고: 홈 이름 글자 / 그림 */
export const LOGO_MODES = ["text", "image"] as const;
export type LogoMode = (typeof LOGO_MODES)[number];
/** 브라우저 탭 아이콘: 로고에서 만들기 / 따로 올리기 */
export const TAB_ICON_MODES = ["logo", "own"] as const;
export type TabIconMode = (typeof TAB_ICON_MODES)[number];
/** 홈 화면에 추가했을 때의 아이콘: 첫 글자 / 로고 그림 / 따로 올리기 */
export const APP_ICON_MODES = ["letter", "logo", "own"] as const;
export type AppIconMode = (typeof APP_ICON_MODES)[number];

/** 클릭 효과음(D5 10장) — none · 기본 10개 · custom(내 음원) */
export const SFX_KEYS = ["none", "tok", "ttalkkak", "ppyong", "pong", "taja", "mouse", "light", "quiet", "ttogak", "bubble", "custom"] as const;

export const CALENDAR_STICKERS = ["ring", "star", "heart", "check", "spark"] as const;
export type CalendarSticker = (typeof CALENDAR_STICKERS)[number];
export const EVENT_ALERTS = ["off", "me", "all"] as const;

export const QUOTE_MOTIONS = ["random", "bounce", "jelly", "shake", "jump", "spin", "heart", "spark", "none"] as const;
export const QUOTE_IDLE = ["float", "breathe", "none"] as const;
export const QUOTE_BUBBLES = ["round", "box", "hand", "cloud"] as const;
export const QUOTE_POSITIONS = ["top", "right", "left"] as const;
export const QUOTE_ORDER = ["rand", "seq"] as const;
/** 대사 이미지: 말풍선 보이는 시간(초) · 말풍선 색(홈 테마 / 따로) — F19 · F23에서 D5 15장 C에 */
export const QUOTE_COLOR_MODES = ["home", "custom"] as const;
/** 붙인 스티커의 겹치는 차례 바꾸기(F19) — 맨 앞 · 맨 뒤 */
export const STICKER_ORDER = ["front", "back"] as const;

/* ── TRPG 로그 ──────────────────────────────────────────── */

export const LOG_ROLES = ["pc", "kpc", "npc", "kp", "pl", "doc"] as const;
export const LOG_TABS = ["main", "chat"] as const;
export const LOG_LINE_KINDS = ["say", "narr", "dice", "stat", "sep", "end", "doc"] as const;
export const LOG_VIEWS = ["script", "novel"] as const;
export const LOG_CHAT = ["fold", "show", "hide"] as const;
export const LOG_DICE_CARDS = ["min", "line", "hud", "neon"] as const;
export const LOG_DICE_COLORS = ["theme", "signal"] as const;

/* ── 이 기기에 남기는 칸(브라우저 저장소) ───────────────── */

/**
 * 브라우저 저장소(localStorage · sessionStorage)에 쓰는 이름은 여기에만 적어요.
 * 로그아웃 · 보는 사람 바꾸기 때 무엇을 지우고 무엇을 남기는지도 여기서 정해요(X1-80).
 * - 사람마다 다른 것(personal: true) = 로그아웃하면 지워요.
 * - 기기의 것(소리 끄기 등) = 사람이 바뀌어도 남아요(D2 9장 ⑤ — 이 기기에서만).
 * 가짜 자료(fake*)는 "서버 흉내"라 로그아웃해도 남아요. [가짜 자료 처음으로]로만 지워요.
 */
export const LOCAL_KEYS = {
  /** 가짜 자료 전체(서버 흉내 · localStorage) */
  fakeDb: { name: "v2.fake.db", personal: false },
  /** 가짜 로그인 — 지금 보는 사람의 번호(localStorage) */
  fakeSession: { name: "v2.fake.session", personal: true },
  /** 비밀번호를 푼 글의 통과표(sessionStorage · 브라우저를 닫으면 사라짐) */
  postPass: { name: "v2.postpass", personal: true },
  /** 이 기기에서 브금 끄기 · 클릭 효과음 끄기(F5) */
  bgmOff: { name: "v2.bgmOff", personal: false },
  sfxOff: { name: "v2.sfxOff", personal: false },
  /** 이 기기에서 화면 효과 끄기 · 커서 효과 끄기(F19 ② · 2026-12-07 — 보는 사람이 끌 수 있게) */
  fxOff: { name: "v2.fxOff", personal: false },
  cursorOff: { name: "v2.cursorOff", personal: false },
  /** 세계의 플레이 화면을 다크로 보기(세계형 W9-①) — 이 기기에서 세계 전체에 하나 · 다크 컬러칩이 없는 세계는 그대로 라이트 */
  worldDark: { name: "v2.world.dark", personal: false },
  /** 가짜 사진 저장소(R2 흉내 · IndexedDB) — 올린 사진의 내용. 가짜 자료와 같이 [가짜 자료 처음으로]로만 지워요 */
  fakeFiles: { name: "v2.fake.files", personal: false },
  /** 가짜 문의 고장 흉내(서버에 못 닿음 · 저장 실패 — F6 확인용 · sessionStorage) */
  fakeSim: { name: "v2.fake.sim", personal: false },
  /**
   * 테마 목록을 이 기기에 받아 둔 것(백엔드 B10 · 24 문서 R10 — 판이 같으면 서버가 테마 줄을 다시 안 보내요 · localStorage).
   * 테마는 누구에게나 같은 자료라(숨길 칸이 없음 — D3 8-3) 사람마다 다른 것이 아니에요. 그래도 로그아웃 때 남겨 둬도 되는 것만 담아요.
   */
  themeCache: { name: "v2.cache.themes", personal: false },
  /**
   * 대표 테마가 아닌 테마를 "내 화면에서만" 구경하는 중이면 그 테마 번호(sessionStorage · F5).
   * 사람마다 다른 것이라 로그아웃 · 보는 사람 바꾸기 때 지워요(대표 테마로 돌아감).
   */
  themeView: { name: "v2.themeView", personal: true },
  /**
   * 메모 타래를 어디까지 봤나(F9 · "새 N" · "새로 이어진 메모 N개 ↓") — 이 기기에만 · 사람마다 다른 것이라 로그아웃 · 보는 사람 바꾸기 때 지워요.
   * 서버 칸은 없어요(D3에 "읽은 곳" 표가 없음 — 백엔드에서 알림(F22)과 같이 다시 봐요).
   */
  memoSeen: { name: "v2.memoSeen", personal: true },
  /**
   * 세계 초대 링크의 값(sessionStorage · 세계형 W1-② · lib/world/linkCarry.ts) — 링크 화면 → 로그인 · 가입 신청까지 들고 가는 것.
   * 로그인하면서 지워지면 안 돼서 personal이 아니에요. 로그아웃 · 신청 취소 · 탈퇴 때는 lib/data/index.ts가 따로 지워요.
   */
  worldLink: { name: "v2.worldLink", personal: false },
  /** 세계 대화방에 쓰던 글 · 말할 캐릭터(방마다 · sessionStorage · 세계형 W2-①) — 방을 옮기거나 새로 열어도 남게. 로그아웃하면 지워요 */
  playDraft: { name: "v2.play.draft", personal: true },
  /** 플레이 화면의 멤버 목록을 접어 뒀나(localStorage · 세계형 W3-①) — 이 기기의 화면 모양일 뿐이라 로그아웃해도 남아요 */
  membersFold: { name: "v2.play.fold", personal: false },
  /** 입장 주의사항을 다 읽은 세계(localStorage · 구경하기 · 세계형 W2-①) — 이 기기에서 세계마다 한 번만 묻게. 로그아웃하면 지워요 */
  worldRead: { name: "v2.world.read", personal: true },
  /**
   * 편집을 시작할 때(= 마지막 [완료]) 모습 — [되돌리기]의 기준(고침 2026-12-03 · sessionStorage · 글 번호마다).
   * 페어틀 편집 ↔ 바로 편집(?back=frame)을 오가도 같은 기준을 쓰려고 기기에 잠깐 들고 있어요. 남의 글 내용이라 로그아웃 때 지워요.
   */
  editBase: { name: "v2.editBase", personal: true },
  /**
   * TRPG 세션의 스포일러 가림을 이 화면에서만 켜고 끈 것(F13 · D4 4-7 "보는 사람이 자기 화면에서만") — sessionStorage · 세션 번호마다.
   * 사람마다 다른 것이라 로그아웃 · 보는 사람 바꾸기 때 지워요.
   */
  sessionSpoil: { name: "v2.sessionSpoil", personal: true },
  /**
   * 이 기기의 기기 알림 주소 흉내(F22 · 가짜만 — 진짜는 브라우저가 주는 구독 주소). 기기의 것이라 로그아웃해도 남고,
   * 로그아웃하면 서버(가짜 문)가 이 주소의 기기 알림 줄을 지워요(D8 4-5).
   */
  device: { name: "v2.device", personal: false },
  /**
   * 이 기기에서 지금 로그인한 사람이 기기 알림을 켜 뒀다는 표(값 = 서버의 공개 열쇠 · 2026-12-27 · 29 문서 4장 2번).
   * 앱을 열 때 주소가 바뀌었으면 이 표가 있을 때만 다시 등록해요. [끔]을 누르거나 로그아웃하면 지워요(그 기기를 저절로 다시 켜지 않게).
   */
  pushOn: { name: "v2.pushOn", personal: true },
  /** 기기 알림 첫 안내 줄에서 [나중에]를 눌렀나(F22 · D8 4-5 "그 기기에서 다시 안 떠요" · 기기의 것) */
  pushHintOff: { name: "v2.pushHintOff", personal: false },
} as const;

/* ── 알림(F22 · D3 7장 · D8 4장 — 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기) ── */

/**
 * 홈(V1)의 알림 종류(D8 4-2). 알림 줄(`notifications.kind`) · 알림 설정(`notify_prefs.kinds`)에 이 이름으로 적어요.
 * memo = 메모 타래가 이어짐 · comment = 내 글에 댓글 · 내 댓글에 답글 · calendar = 캘린더 일정 · join = 가입 신청이 들어옴 ·
 * co_backup = 공동 작성자가 백업을 만들거나 가져옴(되돌리기 포함) · co_reset = 공동 작성자가 다시 정하기 코드를 만듦 ·
 * backup_due = 백업할 때가 됨 · storage = 사진 저장 공간이 거의 참 · usage_check = 달마다 "이번 달 사용량을 확인해 주세요"(주인 · 24 문서 8장 ① · B14).
 * V2(세계) 종류는 더하기만 해요(D1 2-3).
 */
export const NOTIFY_KINDS = ["memo", "comment", "calendar", "join", "co_backup", "co_reset", "backup_due", "storage", "usage_check", "w_invite", "w_join", "w_char_wait", "w_msg", "w_call", "w_vote", "w_story", "w_done", "w_ask", "w_hand", "w_pet", "w_skill", "w_battle", "w_tracker", "w_pair", "w_gm"] as const;
/** 알림 설정 › 알림 종류에서 켜고 끄는 것(D8 4-2 "끌 수 있나 ○") — 나머지는 늘 와요(backup_due는 백업 탭의 스위치) */
export const NOTIFY_KINDS_OPTIONAL = ["memo", "comment", "calendar", "join"] as const;
/** 받는 방법(D8 4-4) — site = 사이트 안(종 모양) · push = 기기 알림(이 기기에서만). 디스코드는 뺐어요(실험 24에서 기기 알림이 제때 와서 — D10-B13 211) */
export const NOTIFY_HOW = ["site", "push"] as const;
/** 공동 작성자의 백업 알림이 무슨 일이었나 */
export const CO_BACKUP_WHAT = ["make", "import", "restore"] as const;
/** (세계형 · w_join) 참여 신청의 결과 — 알림 줄의 what 칸에 */
export const W_JOIN_WHAT = ["approved", "rejected"] as const;
/** 페어 알림의 what(W8-③-가) — 신청 옴 · 맺어짐 · 풀림 */
export const W_PAIR_WHAT = ["asked", "made", "ended"] as const;

/* ── 서식 글 (D5 7-1 · 15장 E) ──────────────────────────── */

/** 문단 정렬 — justify = 양쪽 맞춤 + 마지막 줄 왼쪽(2026-12-19 · 26 문서 8장) */
export const TEXT_ALIGNS = ["left", "center", "right", "justify"] as const;
/** 글자색을 테마 색에서 고를 때의 열쇠(테마가 바뀌면 같이 바뀜) */
export const TEXT_THEME_COLORS = ["tx", "ac", "sf", "bg"] as const;
/** 그림이 어디에 붙어 있나(D8 18장 A owner_kind · X1-15) — 가짜 문의 파일 표가 써요 */
/** 포스팅 글 배경(D5 15장 E posting.bg) — 없음 · 단색 · 사진 / 사진 위 글자 흰 · 검 */
export const POST_BG_MODES = ["none", "color", "photo"] as const;
export const POST_BG_TEXT = ["white", "black"] as const;
/** face = 로그 화자 "다음 로그에도 기억"의 얼굴 그림(F14 · 그 게시판에 쓸 수 있는 사람만 읽음 — D7 9장 1번) */
/** dday = D-day 위젯에 넣은 사진(비공개 통 · 디데이를 볼 수 있는 사람만 — D8 15장 ② · F17) */
export const FILE_STATES = ["uploading", "temp", "draft", "post", "decor", "face", "dday"] as const;

/* ── 게시판 꾸밈(F14 고침 · 요청 2026-12-04 — 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기) ── */
/** 게시판 뒷배경: theme = 홈 테마 따라가기 · color = 단색 · photo = 사진(GIF 포함) */
export const BOARD_BACK_MODES = ["theme", "color", "photo"] as const;

/* ── TRPG 백업 로그 더하기(F14 — 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기) ── */

/** 판정 결과의 등급(주사위 카드 색): 대성공 · 극단 · 어려움 · 보통 성공 · 실패 · 대실패 · 없음 */
export const ROLL_GRADES = ["crit", "extreme", "hard", "success", "fail", "fumble", "none"] as const;
/** 어디서 가져왔나: 코코포리아 · Roll20 · 붙여넣기 */
export const LOG_FROM = ["ccfolia", "roll20", "paste"] as const;

/* ── 홈 브금 (D5 15장 D — theme.bgm) ────────────────────── */

/** 반복: 전체 반복 · 한 곡 반복 · 끝나면 멈춤 */
export const BGM_REPEAT = ["all", "one", "off"] as const;
/** 처음 곡: 첫 곡부터 · 아무 곡이나 */
export const BGM_START = ["first", "rand"] as const;

/* ── 형 ─────────────────────────────────────────────────── */

export type Role = (typeof ROLES)[number];
export type DelegateKey = (typeof DELEGATE_KEYS)[number];
export type BoardKind = (typeof BOARD_KINDS)[number];
export type Visibility = (typeof VISIBILITY)[number];
export type BoardView = (typeof BOARD_VIEW)[number];
export type BoardWrite = (typeof BOARD_WRITE)[number];
export type WidgetKind = (typeof WIDGET_KINDS)[number];
export type SfxKey = (typeof SFX_KEYS)[number];
export type TextAlign = (typeof TEXT_ALIGNS)[number];
export type TextThemeColor = (typeof TEXT_THEME_COLORS)[number];
export type FxMode = (typeof FX_MODES)[number];
export type FxParticle = (typeof FX_PARTICLES)[number];
export type FxFilter = (typeof FX_FILTERS)[number];
export type CursorShape = (typeof CURSOR_SHAPES)[number];
export type CursorTrail = (typeof CURSOR_TRAILS)[number];
export type CursorClick = (typeof CURSOR_CLICKS)[number];
export type CursorState = (typeof CURSOR_STATES)[number];
export type BaseFont = (typeof BASE_FONTS)[number];
export type Background = (typeof BACKGROUNDS)[number];
export type WallFit = (typeof WALL_FITS)[number];
export type Shadow = (typeof SHADOWS)[number];
export type BgmRepeat = (typeof BGM_REPEAT)[number];
export type BgmStart = (typeof BGM_START)[number];
export type PostBgMode = (typeof POST_BG_MODES)[number];
export type PostBgText = (typeof POST_BG_TEXT)[number];
export type NotifyKind = (typeof NOTIFY_KINDS)[number];
export type NotifyKindOptional = (typeof NOTIFY_KINDS_OPTIONAL)[number];
export type NotifyHow = (typeof NOTIFY_HOW)[number];
export type CoBackupWhat = (typeof CO_BACKUP_WHAT)[number];
export type WorldJoinWhat = (typeof W_JOIN_WHAT)[number];
export type WorldPairWhat = (typeof W_PAIR_WHAT)[number];

/* ── 리플레이북 설정 묶음(F15 — book_presets.settings 안의 고른 값 · 배포 뒤 못 바꾸는 열쇠 이름 · F23에서 D5 15장 C에 적기) ── */

export const BOOK_SIZE_KEYS = ["a5", "b6", "shin", "p46", "custom"] as const;
export const BOOK_PAPER_KEYS = ["mojo80", "ivory100", "white70"] as const;
/** 책 글꼴: 고운바탕 · 본명조 · 나눔명조 · 고운돋움 · 본고딕 · 이 기기에서 올린 글꼴 */
export const BOOK_FONT_KEYS = ["gowun-batang", "noto-serif-kr", "nanum-myeongjo", "gowun-dodum", "noto-sans-kr", "custom"] as const;
export const BOOK_OUT = ["single", "spread"] as const;
export const BOOK_BIND = ["perfect", "saddle"] as const;
export const BOOK_COLOR = ["color", "bw"] as const;
export const BOOK_READ = ["script", "novel"] as const;
export const BOOK_CHAT = ["drop", "keep"] as const;
export const BOOK_PNO = ["center", "outer", "none"] as const;
export const BOOK_COVER_MODE = ["sep", "merge"] as const;
export const BOOK_COVER_SHAPE = ["spread", "single"] as const;
export const BOOK_TITLE_POS = ["top", "mid", "low"] as const;
export const BOOK_TEMPLATE_KEYS = ["t3", "t5"] as const;
/** 리플레이북 목차 모양(요청 2026-12-04 — 세계형 책 시안 10-19 목차 모양 셋 + 지금 모양 "점선") */
export const BOOK_TOC_STYLES = ["dots", "classic", "archive", "minimal"] as const;
/**
 * 글 정렬(로그 보기 · 리플레이북 — 요청 2026-12-04). justify = 양쪽 맞춤 + 마지막 줄 왼쪽(text-align-last: left · 처음 값) /
 * left 왼쪽 / center 가운데 / right 오른쪽. 열쇠 이름은 배포 뒤 못 바꿔요(F23에서 D5 15장 C에).
 */
export const READ_ALIGNS = ["justify", "left", "center", "right"] as const;
