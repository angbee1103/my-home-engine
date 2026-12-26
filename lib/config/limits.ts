/**
 * 숫자 표 — 글자 수 · 횟수 · 시간 같은 숫자는 전부 여기에만 적어요.
 *
 * 기준: 프로젝트 문서 `claude/handoff/design/D1-scope-terms-numbers.md` 4장(2026-12-01 판).
 * - 이름은 D1 4장의 이름 그대로예요. 값이 여러 개인 것은 안쪽 칸으로 나눴어요.
 * - D1의 상태가 "확인 필요"인 값은 `null`로 두고, 정해지는 묶음에서 채워요.
 * - 세계형(D1 4-7)과 바깥 서비스의 숫자(4-8)는 넣지 않았어요 — V2 때 더해요(V2 코드를 V1에 섞지 않기).
 * - 글자 수(4-13)는 시안의 칸에 다른 값이 있으면 시안 값을 따르고, 그때 D1과 여기를 같이 고쳐요.
 */

export const MB = 1024 * 1024;
const KB = 1024;

/* ── 4-1. 계정 · 로그인 ─────────────────────────────────── */

export const ID_LEN = { min: 4, max: 20, pattern: /^[a-z0-9]+$/ } as const;
export const NICK_LEN = { min: 2, max: 12 } as const;
export const PW_MIN = 10;
export const LOGIN_LOCK = { tries: 5, minutes: 5 } as const;
export const POSTPW_LOCK = { tries: 5, minutes: 5 } as const;
/** 한 번 연 비밀번호 글: 브라우저를 닫을 때까지, 길어야 24시간 · 비밀번호나 공개 범위가 바뀌면 바로 다시 물음 */
export const POSTPW_OPEN = { maxHours: 24 } as const;
/**
 * 글 비밀번호를 접속한 곳 하나에서 풀어 보는 횟수(글과 상관없이 · 백엔드 B4 · D10-B4).
 * 글마다의 잠금(POSTPW_LOCK)만으로는 글을 바꿔 가며 두드려 비밀번호 계산(CPU 시간 — Vercel 무료 한 달 4시간)을 태울 수 있어서
 * 로그인의 LOGIN_IP_LOCK과 같은 숫자로 막아요.
 */
export const POSTPW_IP_LOCK = { tries: 30, minutes: 10 } as const;
/** 로그인 유지: 체크하면 30일(올 때마다 다시 30일) / 안 하면 브라우저 닫을 때까지 */
export const KEEP_DAYS = 30;
/** 다시 정하기 코드: 30분 · 한 번만 · 한 사람에 살아 있는 코드 하나 */
export const RESET_TTL = { minutes: 30 } as const;
export const RESET_LOCK = { tries: 5, minutes: 5 } as const;
export const RESET_FORM = "R-XXXX-XXXX";
/** 연령 안내: 스위치 처음 값 켬 · 처음 문장(주인이 고칠 수 있음) */
export const AGE_NOTICE = { defaultOn: true, defaultText: "만 14세 미만은 가입할 수 없어요." } as const;
export const JOIN_ANS_MAX = 40;
/** 초대 코드: 끝나는 날(일 · null = 없음) · 쓸 수 있는 횟수(null = 제한 없음) */
export const INVITE_CODE = {
  expiryDays: [7, 30, null],
  uses: [1, 5, null],
  defaultExpiryDays: 7,
  defaultUses: 5,
} as const;
export const JOIN_FLOOD = { perHour: 3 } as const;
export const PENDING_MAX = 30;
export const REJECT_KEEP = { days: 7 } as const;
/** 맡기기 스위치 10개(V1 화면에는 9개 — "세계형 홈 설정"은 V2) · 처음엔 모두 켬 */
export const DELEGATES = { count: 10, visibleInV1: 9, defaultOn: true } as const;
export const OWNERS = 1;

/* ── 4-2. 댓글 · 알림 ───────────────────────────────────── */

/** 손님 댓글 도배 막기: 10분 안에 5개를 넘기면 10분 막음 */
export const GUEST_FLOOD = { windowMinutes: 10, max: 5, blockMinutes: 10 } as const;
export const GUEST_NAME_MAX = 12;
export const REPLY_DEPTH = 1;
export const TOAST_SEC = 4;
/**
 * 바꾸고 잠깐 기다렸다 저장(밀리초) — 막대 · 글자 칸 400 · 색 고르기 칸 300(끄는 동안 값이 빨리 바뀌어서).
 * 위젯 서랍 되돌리기 끝(번) · 서랍에서 고른 위젯이 깜빡이는 시간. 옛 값 그대로 한 곳에 모음(F23 가-09) · D1 옮길 숫자(D10-B16 8장).
 */
export const SAVE_WAIT = { ms: 400, colorMs: 300 } as const;
export const DRAWER_UNDO = 40;
export const DRAWER_FLASH = { ms: 1500 } as const;
export const MEMO_PHOTOS = 4;

/* ── 4-3. 휴지통 · 백업 · 운영 ──────────────────────────── */

export const TRASH_DAYS = 30;
export const TRASH_WARN = { daysLeft: 3 } as const;
export const LAYOUT_HISTORY = 5;
export const BACKUP_REMIND = { months: 1 } as const;
export const DB_WAKE = { perDay: 1 } as const;
export const DB_DUMP = { perWeek: 1 } as const;
/** 한 번에 올리는 파일(D8 제안 · 백엔드 실험 뒤 확정) — 세계 안의 영상은 V2 */
/**
 * videoBytes · videoSec = 영상 한 개(D1 4-3의 "(V2) 세계 안의 영상 30MB · 1분" 값을 V1 게시판에도 — 확정 2026-12-03:
 * "V1은 게시판과 그 기능 전부". 지금은 메신저 대화형의 사진 · 동영상 칸만 씀 · D1 옮길 숫자(D10-B16 8장))
 */
export const UPLOAD_MAX = { imageBytes: 20 * MB, fontBytes: 5 * MB, videoBytes: 30 * MB, videoSec: 60 } as const;
/** 비공개 사진의 잠깐 쓰는 주소(D8 제안 · 백엔드 실험 뒤 확정) */
export const SIGNED_URL_TTL = { viewMinutes: 60, downloadMinutes: 5, uploadMinutes: 10 } as const;

/* ── 4-4. 게시판 · 목록 · 제어판 ────────────────────────── */

export const BOARD_TYPES = 8;
export const LIST_THEMES = { posting: 3, pair: 5, todo: 4, session: 5, cardRatios: 3 } as const;
export const PER_PAGE = { min: 4, max: 48 } as const;
/**
 * 검색 칸에 치다가 멈춘 뒤 목록을 다시 받기까지 기다리는 시간(밀리초 · 백엔드 B4 — 25 문서 3장의 화면 조각 · D10-B4).
 * 한 글자 · 한 음절마다 서버를 부르지 않게 해요(24 문서 R7 · 호출 수). [검색](Enter)을 누르면 기다리지 않아요.
 */
export const SEARCH_WAIT = { ms: 400 } as const;
/** 한 쪽에 보일 개수의 처음 값 (PC · 모바일). TRPG와 페어 띠지형은 쪽 번호가 없어 안 씀 */
export const PER_PAGE_0 = {
  postingList: { pc: 8, mobile: 6 },
  postingThumb: { pc: 6, mobile: 6 },
  postingPhoto: { pc: 9, mobile: 6 },
  album: { pc: 24, mobile: 12 },
  memo: { pc: 6, mobile: 6 },
  pair: { pc: 12, mobile: 6 },
  card: { pc: 12, mobile: 6 },
  todo: { pc: 8, mobile: 6 },
} as const;
/** 휴지통 탭 한 쪽 줄 수(시안 12-7 — F21 ②의 TRASH_PAGE와 합침 · F23 다-07) */
export const TRASH_PER = { pc: 8, mobile: 5 } as const;
/**
 * 제어판 › 게시판(F20 ② · 시안 12-3): 게시판 · 바깥 링크 이름 12자(시안 값) · 바깥 링크 주소 500자(배너 주소와 같게 — 시안은 200) ·
 * 게시판 + 바깥 링크 수 끝 40(시안에 값이 없어 Claude가 정함 — 메뉴 한 줄이 너무 길어지지 않게). D1 옮길 숫자(D10-B16 8장).
 */
export const BOARD_LIMITS = { name: 12, url: 500, max: 40 } as const;
export const HOME_NAME_MAX = 20;
export const APP_NAME_MAX = 12;
/**
 * 홈 정보(F20 · 시안 12-1의 글자 수 칸 값): 영어 표기 20자(영어 글자 · 숫자 · 띄어쓰기만) · 한 줄 소개 40자 · D1 옮길 숫자(D10-B16 8장).
 */
export const HOME_EN_MAX = 20;
export const HOME_INTRO_MAX = 40;
export const WIDGET_KINDS = 12;
export const THEME_COLORS = 4;
export const WIDGET_COLORS = 5;
export const COLOR_CHIPS = 8;
/**
 * 위젯 창(F16 · 시안 8-27 · 00 문서 10-6) — 저장하는 것은 폭뿐이고 높이는 내용이 정해요(가로세로 비율 유지).
 * min · max · wide는 시안 값(오른쪽 아래 모서리 끌기 200 ~ 520 · D-day 같은 넓은 위젯 720). step · keyMove는 Claude가 정함
 * (설정의 크기 막대 한 칸 · 편집 중 윗줄에서 화살표 한 번에 옮기는 거리 / Shift를 누르면 크게). D1 옮길 숫자(D10-B16 8장)
 */
export const WIDGET_SIZE = { min: 200, max: 520, wide: 720, step: 10, keyMove: 8, keyMoveBig: 40 } as const;
/** 위젯 이름(창 윗줄 글자) — 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장) */
export const WIDGET_NAME_MAX = 20;
/** 컬러 세트(모든 위젯 · 모든 테마가 같이 씀 — D3 6장) 개수 · 이름 — 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장) */
export const COLOR_SETS = { max: 20, name: 16 } as const;
/**
 * 위젯 안 설정의 끝(F17 — 슬라이드 배너 · 미니갤러리 · D-day). 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 * slides = 배너 사진 수 · cap = 배너 사진 글 · 미니갤러리 사진 글 · link = 누르면 열 주소 · mine = 미니갤러리에 골라 넣는 사진 수 ·
 * tx = 위젯 안의 바꿀 수 있는 글자 한 곳 · tag = 미니갤러리가 거르는 태그 · ddayName · ddayLine = 디데이 이름 · 한 줄 글 · ddays = 디데이 수
 */
export const WIDGET_CFG_LIMITS = { slides: 20, cap: 60, link: 500, mine: 24, tx: 40, tag: 30, ddayName: 30, ddayLine: 80, ddays: 30 } as const;
/**
 * 흐르는 공지(F18 ②): 한 위젯의 공지 수 · 공지 한 줄 글자(링크는 WIDGET_CFG_LIMITS.link) — 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const NOTICE_LIMITS = { msgs: 20, text: 100 } as const;
/**
 * 흐르는 공지의 한 벌 안에 공지 목록을 되풀이해 넣는 가장 많은 수(2026-12-08 — 짧은 공지를 넓은 칸에 둘 때 이음매 없이 돌게 ·
 * 아주 짧은 공지를 아주 넓은 띠에 둬도 끝없이 늘지 않게 · Claude가 정함).
 */
export const NOTICE_MARQUEE = { repsMax: 40 } as const;
/**
 * 배너창(F18 ②): 걸어 둘 배너 수(모든 테마가 같이 쓰는 기록 — D3 6장) · 배너 이름 · 주소 · 내 배너 이름 · 복사 단추 글자 —
 * 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const LINK_BANNER_LIMITS = { banners: 60, name: 40, url: 500, myName: 40, copy: 16 } as const;
/**
 * 대사 이미지(F19): 한 캐릭터의 대사 수 · 대사 한 줄 글자 — 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 * (크기 80 ~ 420 · 보이는 시간 2 · 3 · 5초는 DECO_RANGE.quote — 시안 값)
 */
export const QUOTE_LIMITS = { lines: 30, line: 80 } as const;
/** 꾸밈 창(F19): 창 안 글자 한 칸(제목 · 본문 · 단추 …) — 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장) */
export const POPUP_TX_MAX = 60;
/** 꾸밈 창 연달아 뜨기(F19 · 시안 8-17 값): 비껴 놓이는 거리 px · "저절로"의 한 걸음 초 */
export const POPUP_CASCADE = { step: 22, autoSec: 0.38 };
/** 스티커 보관함 위젯: 한 줄에 놓는 칸 · 굴리지 않고 보이는 줄 수(2026-12-16 — 세 줄을 넘으면 그 안에서 굴려요 · CSS의 높이 셈과 같은 수) */
export const STICKER_BOX = { cols: 4, rows: 3 } as const;
/**
 * 붙인 스티커(F19 · 테마마다 — D3 6장): 한 테마에 붙이는 수 · 크기(폭 px) · 처음 크기 · 돌리기(°) — 크기 24 ~ 420 · 처음 110은 시안 8-15 값,
 * 한 테마 200장은 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const STICKER_PLACE = { max: 200, w: { min: 24, max: 420 }, w0: 110, rot: { min: -180, max: 180 }, keyMove: 8, keyMoveBig: 40 } as const;
export const FX_STACK = { particles: 1, filters: 1 } as const;
/**
 * 화면 효과 · 커서 이펙트를 그리는 쪽의 끝값(F19 ② — 시안 8-23 · 8-25의 코드 값 · D1 옮길 숫자(D10-B16 8장)):
 * 화면 효과 입자 수 끝 · 커서 입자 수 끝 · 마우스가 비키게 하는 거리(px) · 그림 선명도 끝(PC · 폰) ·
 * 폰에서 입자 양(절반) · 트래킹 박스가 자리를 옮기는 간격(ms · 여기에 0 ~ 300 무작위를 더함).
 */
export const FX_ENGINE = { maxParticles: 260, maxCursorParticles: 220, avoidPx: 80, dprMax: 2, dprMaxMobile: 1.5, mobileShare: 0.5, trackHopMs: 420 } as const;

/* ── 4-5. 파일 · 사진 · 소리 ────────────────────────────── */

export const SFX_FILE = { types: ["audio/mpeg", "audio/ogg"], maxSeconds: 2, maxBytes: 200 * KB } as const;
export const SFX_BASE = 10;
export const IMG_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export const FONT_TYPES = [".woff2", ".ttf"] as const;
/**
 * 윈도우 커서 파일(.cur · 움직이는 .ani)을 브라우저가 PNG(움직이면 APNG)로 바꿔서 올려요 — 서버는 그대로 그림만 받아요(B10 뒤 커서 고침).
 * exts = 고르는 칸이 받는 이름 끝 · maxBytes = 바꾸기 전 파일 크기 끝 · side = 그림 한 변 끝(윈도우 커서의 끝 256) ·
 * steps = 움직이는 커서의 장 수 끝 · work = 장 수 × 가로 × 세로 끝(브라우저 메모리를 지키려고) ·
 * jiffyMin = 한 장을 보여 주는 가장 짧은 시간(1/60초 단위 — 0이면 너무 빨라서). Claude가 정함.
 */
export const CURSOR_FILE = { exts: [".cur", ".ani"], maxBytes: 4 * MB, side: 256, steps: 120, work: 4_000_000, jiffyMin: 1 } as const;
/** 바깥 링크는 https만 · 브금은 유튜브 주소만 */
export const URL_RULE = { linkProtocol: "https:", bgmHosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"] } as const;

/* ── 4-6. 화면 · 디자인 ─────────────────────────────────── */

export const TOUCH_MIN = 44;
/** 보이는 높이가 이만큼(px) 넘게 줄면 화면 자판이 올라온 것 — 주소 줄 + 브라우저 아래 메뉴줄(합쳐 약 112px)보다 크고 자판(약 250px)보다 작게. Claude가 정함 */
export const KEYBOARD_MIN = 150;
export const BORDER = 1.5;
export const SHADOW_STEPS = [0, 2, 4, 6] as const;
export const SCREEN_W = { pc: 1440, mobile: 390 } as const;
/** 들어올 때 움직임: 4px · 0.26초 · 사이 0.02초(최대 0.16초) / 화면 나타남 0.2초 */
export const MOTION_IN = { distancePx: 4, durationSec: 0.26, staggerSec: 0.02, staggerMaxSec: 0.16, screenSec: 0.2 } as const;
export const CONTRAST = { body: 4.5, large: 3 } as const;

/* ── 4-9. 글 · 기록 ─────────────────────────────────────── */

export const PAIR_CHARS = { min: 2, max: 6 } as const;
export const STAT_MAX = [5, 10, 20, 100] as const;
export const CAL_COLORS = 4;
/**
 * 캘린더(F17 ② — 시안 8-7에 값이 없어서 Claude가 정함 · D1 옮길 숫자(D10-B16 8장)):
 * 일정 이름 40자 · 일정 색 이름 10자 · 이달 메모 500자 · 일정 1,000개 · 내 스티커(스티커 보관함) 60개 ·
 * 사진을 달마다 직접 넣는 칸 120달 · 앨범 태그에서 달마다 고를 때 훑는 사진 60장
 */
export const CAL_LIMITS = { name: 40, colorName: 10, memo: 500, events: 1000, stickers: 60, months: 120, albumScan: 60 } as const;
export const DRAFT_PER = { newPerBoard: 1, perEditedPost: 1 } as const;
export const AUDIT_KEEP = { years: 1 } as const;
/** 제어판에서 보이는 관리 기록 줄 수(25 문서 9장 ① "백업 기록과 같은 모양" — 백업 기록이 보여 주는 8줄과 같게 · 최근 것부터 · 2026-12-09 B3) */
export const AUDIT_SHOW = 8;

/* ── 4-10. 파일 ─────────────────────────────────────────── */

export const FILE_SPEC = "1.0";
export const THEME_NAME_MAX = 16;
/**
 * 테마 한 벌의 홈 브금 칸(F18 ① 브금 플레이어 위젯 › 플레이리스트 — 시안 8-9에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장)):
 * 뺀 곡 200개 · 곡마다 따로 넣은 그림 200개(유튜브 플레이리스트 한 개가 보통 이보다 짧아요)
 */
export const THEME_BGM = { skip: 200, covers: 200 } as const;
/**
 * 브금 플레이어가 준비됐다고 알려 주기를 기다리는 시간(초) — 넘으면 플레이어를 버리고 "못 불러왔어요 · 다시 불러오기"로
 * (F18 ① 확인 8장 · 유튜브가 아무 답도 안 하면 멈춰 있던 것 · Claude가 정함 · D1 옮길 숫자(D10-B16 8장))
 */
export const BGM_READY_WAIT_SEC = 10;
/** 한 홈의 테마 수 끝(F18 ① [+ 지금 홈을 새 테마로] — 테마 하나 = 위젯 배치 한 벌이라 너무 늘지 않게 · Claude가 정함 · D1 옮길 숫자(D10-B16 8장)) */
export const THEMES_MAX = 20;
/**
 * 테마 하나의 위젯 수 끝 — 휴지통에 있는 것도 세요(되살리면 다시 그 테마의 것이라). 테마 팩 · 다른 홈의 백업 파일에 위젯이 수천 개
 * 들어 있어도 홈이 무거워지지 않게(넉넉히 · Claude가 정함 · SEC1 · 2026-12-15 · 27 문서 8장 ⑥ · D1 옮길 숫자).
 */
export const THEME_WIDGETS_MAX = 200;
/**
 * 테마 한 벌의 바탕 사진 수(F20 제어판 › 바탕 · 효과 — 여러 장이면 WALL_SLIDE마다 넘어가요).
 * 시안에 값이 없어 Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const WALL_PHOTOS_MAX = 12;
/**
 * 바탕 사진 맞추기(F20 ② 고침 · 2026-12-07) — 사진마다 PC · 폰 따로 확대(%) · 좌우 · 위아래(%).
 * 확대 100 = 화면을 꽉 채운 크기(그림 넣기 창 CROP과 같은 셈). Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 * 폰 화면 비율은 미리보기 · 맞추기 창에서 쓰는 기준 폰(390 × 844).
 */
export const WALL_ADJ = { zoom: { min: 100, max: 300, default: 100 }, phone: { w: 390, h: 844 } } as const;
/**
 * 바탕화면 아이콘 크기(%) — 테마마다 · 모든 아이콘을 한꺼번에(2026-12-07). PC는 그대로 · 폰은 4칸 격자라 80 ~ 125만 따라가요.
 * Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const ICON_SIZE = { min: 70, max: 160, step: 10, default: 100, phone: { min: 80, max: 125 } } as const;
/** 투두 / 위시 항목의 내용 글씨(px · 게시판마다 하나 · 2026-12-16 — 17이 너무 커서 처음 값을 15로 · 제어판에서 1씩 바꿔요) */
export const TODO_BODY_SIZE = { min: 11, max: 24, default: 15 } as const;
export const MEMO_PIN_MAX = 4;
/** 메모 낱장에 까는 바탕의 진하기 — 견본 색이 이만큼 · 나머지는 흰색(2026-12-16 — 처음 0.5는 견본이 원래 옅어 티가 안 나서 0.3으로) */
export const MEMO_BG_SOFT = 0.3;
export const PACK_MAX = { bytes: 50 * MB, files: 300 } as const;
/**
 * 백업 가져오기에서 서버가 한 번에 읽는 자료 묶음의 끝(백엔드 B15 ② · 실험 21 · 23 · D10-B15 ②).
 * 브라우저가 자료 묶음(겉봉 + data)을 눌러 담아 비공개 통의 임시 자리(`bk/in-…`)에 바로 올리고, 서버가 한 번에 꺼내 읽어요
 * (서버 함수가 받는 몸 4.5MB를 넘으니까). gzBytes = 눌러 담은 크기 · jsonBytes = 푼 글자 크기(부풀린 압축 막기).
 * 사진은 이 묶음에 안 들어가요 — 한 장씩 공통 올리기 세 걸음(BACKUP_UPLOAD)으로. 자동 백업을 되돌릴 때 읽는 끝도 같아요.
 * 실험(2026-12-14 · 작업 공간): 글 1,000개 + 로그 3만 줄 홈 = 자료 묶음 4.2MB → 눌러 담기 2.2MB(무작위 한글 — 나쁜 쪽) ·
 * 요약 0.25초 · 다른 홈 바꾸기 0.8초 · 되돌리기 0.6초. 끝 40MB는 그 홈의 약 18배 · 푼 크기 160MB는 서버 메모리(2GB)를 넉넉히 남기려고.
 * Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const BACKUP_PART = { gzBytes: 40 * MB, jsonBytes: 160 * MB } as const;
/**
 * 백업 가져오기의 사진 올리기 한도(백엔드 B15 ②) — 'backup.import'를 할 수 있는 사람이 백업 안의 사진을 올릴 때만 UPLOAD_QUOTA · UPLOAD_IP_LOCK 대신 써요.
 * 사진이 많은 홈을 하루에 옮길 수 있게(평소 한도 600장/일이면 며칠이 걸려요). dayBytes = R2 무료 저장 공간과 같은 값. Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const BACKUP_UPLOAD = { dayFiles: 5000, dayBytes: 10 * 1024 * MB, ipTries: 5000 } as const;
/** 가져오기 요약을 본 뒤 [가져오기]까지 기다리는 시간(분) — 그 뒤에는 파일을 다시 골라요(X1-77). Claude가 정함 · D1 옮길 숫자(D10-B16 8장) */
export const BACKUP_STAGE = { minutes: 60 } as const;
/** 홈 백업 파일을 열 때의 끝(F21 ② · 브라우저 쪽 미리 살펴보기) — 크기 · 안에 든 파일 수 · 자료 파일 하나의 글자 수 · 깊이. 백엔드 첫머리 실험(BACKUP_PART)에서 다시 정해요 */
export const BACKUP_FILE_MAX = { bytes: 1024 * MB, entries: 20_000, jsonChars: 60_000_000, depth: 40 } as const;
/**
 * 백업 · 테마 팩 · 올린 파일을 **읽을 때** 칸마다의 글자 끝(받은 파일은 믿지 않아요 — 넉넉하게 잡은 바깥 끝).
 * id = 번호 · url = 바깥 주소 · name = 게시판 · 링크 이름 · madeWith = 만든 엔진 이름 · title = 백업 제목 · photoName = 사진 파일 이름.
 * 옛 값 그대로 한 곳에 모음(F23 가-09) · D1 옮길 숫자(D10-B16 8장).
 */
export const FILE_READ_LIMITS = { id: 120, url: 2000, name: 40, madeWith: 20, title: 40, photoName: 120 } as const;
export const CREDIT_MAX = { by: 40, terms: 200, from: 200 } as const;
/**
 * 바탕 사진이 넘어가는 간격(F5에서 정함 — 시안 1-1의 바탕이 6초마다 1.4초 동안 겹쳐 바뀌는 값).
 * 기기의 "동작 줄이기"를 켠 사람에게는 넘기지 않고 첫 사진만 보여요. 홈의 "모션 끄기"면 겹치지 않고 바로 바뀌어요.
 */
export const WALL_SLIDE = { sec: 6, fadeSec: 1.4 } as const;

/* ── 4-11. 꾸미기 설정의 범위 ───────────────────────────── */

export const DECO_RANGE = {
  banner: { autoSec: [0, 3, 5, 8], zoomPct: { min: 100, max: 300 } },
  gallery: { maxPhotos: [6, 9, 12], zoomPct: { min: 100, max: 300 } },
  /** D-day: 한 장씩 모양의 자동 넘김(초 · 0 = 끔 · 2026-12-16) */
  dday: { autoSec: [0, 3, 5, 8, 12, 20], zoomPct: { min: 50, max: 300 } },
  /** 캘린더: 연도 고르기는 앞뒤 3년 · 포토 캘린더 사진 확대 50 ~ 300%(시안 8-7 사진 탭 막대) */
  calendar: { yearSpan: 3, zoomPct: { min: 50, max: 300 }, stickerPct: { min: 50, max: 300 } },
  /** 브금: 판 도는 속도 · 따로 올린 판 사진 확대(F18 ① 확인 — 시안에 값이 없어 Claude가 정함 · F23에서 D1 4-11에) */
  bgm: { rpmPresets: [16, 33, 45, 78], rpm: { min: 5, max: 90 }, discZoomPct: { min: 100, max: 300 } },
  /** 테마 위젯: 미리보기 카드 · 동그라미에 넣는 사진 확대(F18 ① 확인 — Claude가 정함 · F23에서 D1 4-11에) */
  theme: { zoomPct: { min: 100, max: 300 } },
  quote: { size: { min: 80, max: 420 }, bubbleSec: [2, 3, 5] },
  /** 흐르는 공지: 폭 · 기울기는 시안 값(D1 4-11) · 흐르는 속도 · 글자 크기는 시안 8-13 막대 값(F18 ② — F23에서 D1 4-11에) */
  notice: { width: { min: 160, max: 900 }, rotateDeg: { min: -15, max: 15 }, speed: { min: 10, max: 160, default: 60 }, fontPx: { min: 10, max: 64 } },
  popup: { width: { min: 220, max: 520 }, cascadeMax: { min: 2, max: 12, default: 4 } },
  /** 배너창: 내 배너 크기(D1 4-11) · 흐르는 띠 속도는 시안 8-19 막대 값(F18 ② — F23에서 D1 4-11에) */
  links: { myBanner: [{ w: 200, h: 40 }, { w: 88, h: 31 }], speed: { min: 10, max: 120, default: 40 } },
  /**
   * 커서 이펙트(시안 8-23 막대 값 그대로 — F19 ②에서 아래 칸을 더함 · F23에서 D1 4-11에):
   * 커서 크기 · 입자 크기 · 양 · 사라지는 시간(0.1초 단위 — 3 = 0.3초 ~ 25 = 2.5초)
   */
  cursor: { size: { min: 16, max: 80 }, particle: { min: 6, max: 40 }, amount: { min: 1, max: 10 }, lifeTenths: { min: 3, max: 25 } },
  /**
   * 화면 효과(시안 8-25 막대 값 그대로). 전환 길이 · 끊김 길이는 0.1초 단위로 저장해요(crtSwitchSec 0.1 ~ 4초 = 1 ~ 40).
   * amount · size · speed · sway는 F19 ②에서 더함(F23에서 D1 4-11에).
   */
  screenFx: {
    crtSwitchSec: { min: 0.1, max: 4 },
    crtEverySec: { min: 2, max: 30 },
    glitch2Strength: { min: 1, max: 10 },
    glitch2LengthSec: { min: 0.1, max: 3 },
    glitch2EverySec: { min: 1, max: 20 },
    trackingBoxes: { min: 2, max: 6 },
    amount: { min: 1, max: 10 },
    size: { min: 4, max: 30 },
    speed: { min: 1, max: 10 },
    sway: { min: 0, max: 10 },
  },
  posting: { lineHeights: [1.4, 1.6, 1.9, 2.2, 2.6], bgDimPct: { min: 0, max: 80 } },
  /** 프로필 소개 글: 줄 간격 · 글자 사이(시안 6-5 Card-Write) */
  card: { backBlur: { min: 0, max: 80 }, zoom: { min: 40, max: 480, default: 120 }, lineHeights: [1.4, 1.6, 1.85, 2.2, 2.6], letterSpacingEm: [0, 0.02, 0.05, 0.1] },
} as const;

/* ── 그림 넣기 · 자르기 · 서식 글 (F4 · 시안 값 — 23 문서 10장 M) ── */

/**
 * 그림 넣기 창의 맞춤(시안 5-15 Pair-Edit "그림 넣기" 창 · 2-5 대표 이미지).
 * 확대는 칸을 꽉 채운 크기를 100%로 셈 · 좌우 · 위아래는 0 ~ 100%(가운데 50).
 * 버튼 · 휠 · 화살표 한 번에 움직이는 만큼은 시안 2-5의 −/+ 칸 값이에요.
 */
export const CROP = { zoomPct: { min: 100, max: 300, default: 100 }, zoomStep: 10, posStep: 5 } as const;
/** 앨범에서 고르기: 한 번에 보이는 사진 수(PC · 모바일) */
export const ALBUM_PICK_PER = { pc: 12, mobile: 9 } as const;
/** 서식 글의 글자 크기(시안 2-5: 8 ~ 96 · 처음 17 · 자주 쓰는 크기) */
export const RICH_SIZE = { min: 8, max: 96, default: 17, presets: [10, 12, 14, 15, 16, 17, 18, 20, 24, 28, 32, 40, 48, 64, 72] } as const;
/**
 * 서식 글 한 편에 넣는 사진 · 유튜브 수 — 시안에 값이 없어서 정한 값(D1에 적음 · 바꿀 수 있음).
 * files = 올린 영상 파일 수(포스팅 본문만 — 확정 2026-12-03 · Claude가 정한 값 · D1 옮길 숫자(D10-B16 8장))
 */
export const RICH_MEDIA_MAX = { images: 50, videos: 10, files: 5 } as const;
/** 포스팅 본문의 사진 묶음(‹ ›로 넘겨 보기) 한 칸에 드는 사진 수 — 글 전체의 사진 수(RICH_MEDIA_MAX.images)에도 같이 세요(2026-12-16) */
export const RICH_GALLERY = { max: 30 } as const;
/**
 * 포스팅 본문의 사진 크기 · 나란히 놓기(2026-12-16).
 * wPct = 본문 폭의 몇 %로 보일지(모퉁이를 끌어서) · step = [작게] · [크게] 한 번 · rowMax = 한 줄에 나란히 놓는 수.
 * drag = 이만큼(px) 움직이면 끌기로 봐요 · hold = 손가락은 이만큼(ms) 누르고 있으면 잡혀요(굴리기와 헷갈리지 않게) · edge = 화면 끝에서 이 안이면 굴려요.
 */
export const RICH_PHOTO = { wPct: { min: 10, max: 100 }, step: 10, rowMax: 4, drag: 6, hold: 350, edge: 72 } as const;
/** 접은 글: 제목 글자 · 한 글에 넣는 수(2026-12-16) */
export const RICH_FOLD = { title: 60, count: 30 } as const;
/** 가짜 올리기의 진행률을 보여 주는 걸음(가짜 문만 · 진짜는 브라우저가 실제로 보낸 양) */
/* ── 포스팅형 (F7 — 시안에 값이 없어서 정한 값 · D1 옮길 숫자(D10-B16 8장) — 23 문서 10장 P) ── */

/**
 * 쓰는 동안 저절로 임시저장(D4 3-4 · F3에서 넘김): 바뀐 것이 있으면 마지막으로 친 뒤 idleSec 뒤에 저장하고,
 * 계속 치고 있어도 maxSec마다 한 번은 저장해요. 화면을 떠날 때(다른 화면 · 창 닫기)도 한 번 저장해요.
 */
export const DRAFT_AUTOSAVE = { idleSec: 3, maxSec: 30 } as const;
/** 글 한 편에 묶는 연관 포스트 수 · 찾는 창에 한 번에 보이는 글 수 */
export const RELATED_MAX = 10;
export const RELATED_FIND = 8;
/** 댓글 하나에 붙이는 사진 수(시안 2-3: 한 장) */
export const COMMENT_PHOTOS = 1;
export const FAKE_UPLOAD = { steps: 8, stepMs: 60 } as const;

/* ── 앨범형 (F8 — 시안에 값이 없어서 정한 값 · D1 옮길 숫자(D10-B16 8장) — 23 문서 10장 Q) ── */

/** 한 번에 올리는 사진 수(올리기 화면 한 번 · 묶음 하나도 이만큼까지) — 폰에서도 한 장씩 차례로 올려요 */
export const ALBUM_UPLOAD_MAX = 30;
/** 사진 설명(검색에 쓰여요 — D4 3-10) */
export const ALBUM_DESC_MAX = 200;

/* ── 프로필형 (F10 — 시안에 값이 없어서 정한 값 · D1 옮길 숫자(D10-B16 8장) — 23 문서 10장 S) ── */

/**
 * 프로필 한 장의 칸 수 끝(Claude가 정함 · 다른 버전 여섯만 시안 6-3 "다른 버전 글 이어붙이기는 여섯까지" — D7 13장 F).
 * blocks = 소개 블록(글 · 표 · 스탯창) / rows = 기본 정보 줄 · 표 한 개의 줄 · 스탯창 한 개의 능력치 / rels = 관계 줄 /
 * field = 줄 하나의 칸 이름 · 내용 · 소속 · 날짜 · 한 줄 소개 · 브금 제목 · 버전 이름 글자 수 / logs = 로그로 담는 포스팅 글 / versions = 이어붙이는 다른 버전 /
 * find = 다른 버전 고르는 창에 한 번에 보이는 카드 / batch = 편집 모드에서 한 번에 고치는 카드(태그 바꾸기)
 */
export const CARD_LIMITS = { blocks: 20, rows: 30, rels: 30, field: 200, logs: 30, versions: 6, find: 24, batch: 200 } as const;
/** 뒷배경(전신 흐리게)의 처음 값 — 시안 6-5 Card-Write: 흐리게 44 · 확대 120 · 좌우 50 · 위아래 22 · 단색 #e8e4dc */
export const CARD_BACK_0 = { blur: 44, zoom: 120, x: 50, y: 22, color: "#e8e4dc" } as const;

/* ── 페어 정리형 (F11 — 시안에 값이 없어서 정한 값 · D1 옮길 숫자(D10-B16 8장) — 23 문서 10장 T) ── */

/**
 * 페어 한 개의 칸 수 끝(Claude가 정함).
 * field = 칸 하나의 글자 수(이름 · 성별 · 키 · 대사 · 참고 · 호칭 · 카드 글자 …) / memo = 메모 · 띠지 작은 글 · 특징 한 칸 /
 * feats = 캐릭터 한 명의 특징 줄 / rels = 관계 줄 / extras = SD · 추가 그림 / lines = 영수증 줄 / fontName = 구글 폰트 이름 글자 수
 */
/** short = 번호 · 키 · 레벨 같은 짧은 칸 / since = 사귄 날 · 메시지 시각 칸(F23 가-09 — 옛 값 그대로 · D1 옮길 숫자(D10-B16 8장)) */
export const PAIR_LIMITS = { field: 200, memo: 2000, feats: 20, rels: 30, extras: 30, lines: 20, fontName: 60, short: 12, since: 20 } as const;
/** 키 막대(시안 5-15 HEIGHT) — 0 ~ 400cm로 읽어요 */
export const PAIR_HEIGHT = { min: 0, max: 400 } as const;
/**
 * 키 막대(페어틀 탭 HEIGHT · 기본형 페어틀) — 키재기 눈금처럼 그려요(요청 2026-12-02: 0cm부터 그리면 17cm 차이가 거의 안 보여서).
 * px = 가장 큰 키의 눈금 꼭대기까지 높이 · below = 가장 작은 키 아래로 남기는 cm(10 단위로 내림) · tick = 눈금 간격 cm. 시안에 없는 값이라 Claude가 정함(D1 옮길 숫자(D10-B16 8장)).
 */
export const PAIR_HEIGHT_BAR = { px: 120, below: 30, tick: 10 } as const;
/**
 * 페어틀에만 있는 칸의 줄 수 끝(F12 — 시안에 값이 없어서 Claude가 정함 · D1 옮길 숫자(D10-B16 8장)).
 * eps = 스트리밍풍 회차 / quotes = 스트리밍풍 명대사
 * F12 ②: reviews = 게임 스토어풍 사용자 평가 / utags = 사용자 태그 / media = 스토어 미디어 줄에 더한 그림 /
 *   stats = RPG 캐릭터 하나의 능력치 줄 / statMax = 능력치 수치 · 최대치의 끝 / msgs = 메신저 대화 줄 / pics = 메신저 사진 · 동영상 칸 /
 *   arts = RPG 그림 탭의 그림(고침 2026-12-03)
 */
export const PAIR_FRAME_LIMITS = { eps: 20, quotes: 20, reviews: 20, utags: 12, media: 20, stats: 12, statMax: 9999, msgs: 100, pics: 30, arts: 30 } as const;
/** 원본 한 번에 받기(zip) — 한 번에 묶는 그림 수 끝(F12 · Claude가 정함) */
export const PAIR_ZIP_MAX = 80;

/* ── 4-12. 운영 (D8 제안 · 백엔드 실험 뒤 확정 — DND_0만 시안 값) ── */

export const TEMP_KEEP = { hours: 24 } as const;
export const AUTO_BACKUP_KEEP = { weekly: 4, beforeImport: 3, beforeUpdate: 3, maxAgeDays: TRASH_DAYS } as const;
/**
 * 자동 백업을 만드는 때(백엔드 B15 · D10-B15) — 주마다 = 마지막 주마다 백업에서 everyDays가 지났을 때(날마다 도는 일).
 * 그사이 바뀐 것이 없으면 건너뛰어요(R12) — 다만 남은 백업이 freshDays보다 오래됐으면(곧 maxAgeDays로 지워지니까) 같아도 새로 만들어요.
 * Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const AUTO_BACKUP_EVERY = { everyDays: 7, freshDays: TRASH_DAYS - 7 } as const;
/**
 * 백업 만들기의 내려받는 주소(백엔드 B15) — 자료 묶음 · 사진 원본의 잠깐 쓰는 주소가 열려 있는 시간(분).
 * 사진이 많은 백업은 브라우저가 한 장씩 받아서 SIGNED_URL_TTL.downloadMinutes(5분)로는 모자라요.
 * 자료 묶음 파일(비공개 통 `bk/`)은 날마다 도는 일이 DAILY_RUN.orphanHours 뒤에 지워요. Claude가 정함 · D1 옮길 숫자(D10-B16 8장).
 */
export const BACKUP_LINK = { minutes: 60 } as const;
export const NOTI_KEEP = { days: 90 } as const;
export const PUSH_DEVICES = 5;
/**
 * 기기 알림을 다시 보내기까지 쉬는 시간(밀리초 · 칸 수 = 다시 보내는 횟수 · 29 문서 4장 4번) — 연결이 끊기거나 429 · 5xx일 때만.
 * 같은 Topic이라 두 번 닿아도 폰에는 하나만 남아요. Claude가 정함(2026-12-27).
 */
export const PUSH_RETRY = { waitsMs: [500, 1500] } as const;
/** 제어판의 [시험 알림 보내기]를 누를 수 있는 횟수(주인 한 사람 · 29 문서 4장 5번) — Claude가 정함(2026-12-27) */
export const PUSH_TEST = { tries: 5, minutes: 5 } as const;
export const LINK_GC = { daysAfterExpiry: 30 } as const;
export const USAGE_WARN = { ratio: 0.8 } as const;
/** 저장 공간 한도(연결 점검의 "DB · 사진 저장 공간" 막대 — F21 ②) · 무료 요금제 값이라 바뀔 수 있어요(백엔드 첫머리에 공식 문서로 다시 · D8 9장 A2) */
export const STORAGE_FREE = { r2Bytes: 10 * 1024 * MB, dbBytes: 500 * MB } as const;
export const SETUP_LOCK = LOGIN_LOCK;
export const NOTICE_MAX = { title: 60, body: 300, keep: 20 } as const;
/** 방해 금지 처음 값: 끔 · 켜면 23:00 ~ 08:00 (V2의 "전투 알림" 칸은 V1에서 안 씀) */
export const DND_0 = { on: false, from: "23:00", to: "08:00" } as const;
/** 알림 창 한 쪽 줄 수(시안 10-5 — PC 6 · 모바일 5 · D8 4-3 · F22) */
export const NOTI_PAGE = { pc: 6, mobile: 5 } as const;
/**
 * 켜 둔 탭이 보이는 동안 종 숫자를 다시 받는 간격(B13 · Claude가 정함 — 24 문서 5-1 "켜 둔 탭 1시간 4번"에 맞춤 · R7 "몇 초마다 묻지 않기").
 * 기기 알림이 오면 · 탭으로 돌아오면 바로 다시 받아요(이 간격과 상관없이) — D1 옮길 숫자(D10-B16 8장)
 */
export const NOTI_POLL = { minutes: 15 } as const;
/**
 * 날마다 도는 일이 만드는 "때가 된" 알림을 다시 보내기까지의 날(F22 · Claude가 정함 — D1 옮길 숫자(D10-B16 8장)):
 * 백업할 때가 됨 = 한 번 보내면 30일 뒤에 다시 · 저장 공간 = 7일 뒤에 다시(안 읽은 것이 있으면 새로 안 만들어요)
 */
export const NOTI_REPEAT = { backupDueDays: 30, storageDays: 7 } as const;
export const HOME_TZ = { default: "Asia/Seoul" } as const;
/**
 * 날마다 도는 일(D8 6장 · 백엔드 B14 · Claude가 정함 — D10-B14).
 * - fromHour = 홈 시간대로 이 시(時) 전에는 예비 길(누가 홈을 열 때)이 시작하지 않아요 — 일정 알림이 "그날 아침 무렵"에 가게(D8 4-2).
 *   예약 실행(vercel.json — 06시대 한국 시간)은 비밀 값(CRON_SECRET)이 맞으면 이 시각과 상관없이 돌아요.
 * - lockMinutes = 한 번 도는 동안 다른 실행(예약 · 예비 길)이 못 시작하는 시간(S19) · checkMinutes = 서버 하나가 예비 길을 다시 살피기까지
 * - budgetSec = 한 번에 쓰는 시간(넘으면 남은 일은 다음 날 이어서 — D8 6-1) · trashPer · rowsPer = 한 번에 지우는 휴지통 줄 · 만료 줄
 * - scanMax = 저장소 자리를 훑는 끝(떠도는 파일 · 저장 공간 크기) · orphanHours = 표에 줄이 없는 파일도 이만큼 지난 것만 지움(올리는 중인 것을 안 건드리게)
 */
export const DAILY_RUN = { fromHour: 5, lockMinutes: 5, checkMinutes: 10, budgetSec: 45, trashPer: 200, rowsPer: 5000, scanMax: 50_000, orphanHours: 2 } as const;
/** 공지 파일 읽기(D8 7-3 · 18장 D) — 탭을 열 때 지난번에 읽은 지 이만큼 지났으면 다시(답을 보낸 뒤에) · 파일 크기 끝 · 기다리는 끝 */
export const NOTICE_FETCH = { refreshMinutes: 10, maxBytes: 64 * 1024, timeoutMs: 5000 } as const;

/* ── 4-13. 교차 검토에서 더한 것 (X1 제안 · MEMO_MAX만 확정) ── */

export const SETUP_SECRET_MIN = 24;
export const POSTPW_MIN = 6;
export const COMMENT_MAX = 1000;
export const TITLE_MAX = 100;
export const BODY_MAX = 50_000;
/** 메모 낱장 한 칸 2만 자 · 타래 전체의 합은 제한 없음 */
export const MEMO_MAX = 20_000;
/**
 * 투두 / 위시 항목 하나에 붙이는 링크 수(F9 · 시안 7-1에 값이 없어 Claude가 정함 — D1 옮길 숫자(D10-B16 8장)).
 * 항목의 내용(굵게만)은 메모 낱장과 같은 MEMO_MAX까지예요.
 */
export const TODO_LINKS = 10;
/**
 * 투두 / 위시 위젯(F18 ① · 시안 7-3 "4줄 높이 · 나머지는 위젯 안에서 스크롤") — 보이는 줄 4 · 위젯에 싣는 남은 항목 50개까지
 * (그보다 많으면 [전체 보기 ›]로 게시판에서 — Claude가 정함 · D1 옮길 숫자(D10-B16 8장)).
 * 보이는 줄은 처음 폭(260px)에서 4줄이고, 창 폭을 늘리면 줄도 같은 비율로 늘어 가로세로 비율이 유지돼요(시안 10-6 ·
 * F18 ① 확인 6장) — 2 ~ 14줄 사이.
 */
export const TODO_WIDGET = { rows: 4, rowsMin: 2, rowsMax: 14, max: 50 } as const;
/** 메모 목록의 "새 N" — 문이 타래마다 보내 주는 "남이 쓴 낱장의 때"의 끝(그 넘게 쌓이면 "새 99+" · F9 · Claude가 정함) */
export const MEMO_NEW_SCAN = 99;
export const TAG_MAX = { length: 20, perPost: 10 } as const;
/** 초대 코드: 서버가 무작위로 · 헷갈리는 글자를 뺀 영어 대문자 + 숫자 · 10자 이상 */
export const INVITE_FORM = { minLength: 10, alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" } as const;

/* ── TRPG 세션 카드형 (F13 — 시안에 값이 없어서 정한 값 · D1 옮길 숫자(D10-B16 8장) — F13 덧붙임 문서) ── */

/**
 * 세션 한 장의 칸 끝(Claude가 정함).
 * rule = 룰 이름 글자 수 / field = 참여자 한 명 · 티알방 이름 · 타래 이름 글자 수 / url = 주소 글자 수 /
 * dates = 플레이한 날 줄 수 / who = 참여자 수 / threads = 타래 링크 수 / memo = 메모 글자 수 / dayMin = 하루에 적을 수 있는 시간(분)
 */
export const SESSION_LIMITS = { rule: 40, field: 40, url: 500, dates: 30, who: 20, threads: 10, memo: 1000, dayMin: 24 * 60 } as const;
/** 세션카드 그림의 비율(가로 ÷ 세로) 끝 — 이보다 가늘거나 넓으면 끝 값으로 읽어요(카드는 자르지 않고 원본 비율 그대로 — 시안 9-1) */
export const SESSION_AR = { min: 0.25, max: 4, default: 0.75 } as const;
/**
 * 아카이브 그리드 카드의 가장 좁은 폭(px) — 아주 길쭉한(1:4) 그림도 손가락으로 누를 수 있게(TOUCH_MIN보다 넓게).
 * 그림은 가운데를 맞춰 잘라 보여요. F23 나-02 · Claude가 정함 · **3번(설계 기록 정리)에서 D1 옮길 숫자(D10-B16 8장)**.
 */
export const SESSION_CARD_MIN_W = 64;

/**
 * TRPG 백업 로그(F14 — D4 4-7 · D5 7-7 · D8 7-5). **D1 옮길 숫자(D10-B16 8장) · 모두 시안에 값이 없어 Claude가 정함**(gapMin 90만 시안 9-5 값).
 * - fileBytes · files: 가져오기에 한 번에 놓는 파일 하나의 크기 · 파일 수(시안의 실제 로그는 1.5MB · 3MB)
 * - lines: 세션 하나의 로그 줄 수 끝(10,000 → 30,000 — B9 실험 2026-12-12: 3만 줄까지 가져오기 · 보기 · 서버가 괜찮음 · D10-B9) · text: 줄 하나의 글자 · chapter: 장 제목 글자
 * - speakers: 세션 하나의 화자 수 · name: 화자 이름 글자 · faces: 로그 파일에서 꺼내 올리는 얼굴 그림 수
 * - part: 한 번에 서버로 보내는 줄 수(큰 로그는 나눠 보내요 — D8 7-5) · editPer: 4단계 한 쪽에 보이는 줄
 * - gapMin: 이만큼(분) 비면 다른 날 · 새 장으로 봐요(시안 9-5 "90분 넘게 비면")
 */
/** 로그 한 줄의 주사위 칸 글자 끝(expr · skill · result · stat = 능력치 이름 · at = 시각 글자) · dice = 주사위 눈 수 — 옛 값 그대로(F23 가-09 · D1 옮길 숫자(D10-B16 8장)) */
export const LOG_ROLL_LIMITS = { expr: 120, skill: 60, result: 40, stat: 40, at: 40, dice: 40 } as const;
export const LOG_LIMITS = {
  fileBytes: 20 * MB,
  files: 10,
  lines: 30000,
  text: 4000,
  chapter: 60,
  speakers: 60,
  name: 40,
  faces: 30,
  part: 500,
  editPer: 150,
  gapMin: 90,
  /** 4단계 [되돌리기]로 거슬러 갈 수 있는 걸음 수(요청 2026-12-04 — Claude가 정함) */
  undo: 100,
} as const;

/**
 * TRPG 로그의 묶음 저장 · 나눠 받기(24 문서 8장 ⑤ · 백엔드 B9 · 값은 Claude가 정함 — D10-B9 2장).
 * - lines: 묶음 하나의 줄 수(메인 · 잡담 따로 묶어요) · bytes: 묶음 하나의 크기 끝(긴 줄이 많으면 lines보다 일찍 끊어요 —
 *   받는 답 하나가 Vercel의 응답 끝 4.5MB에 닿지 않게)
 * - first: 로그를 열 때 처음 받는 양(24 문서 5-1 "메인 묶음 1 ~ 2개") — 그 뒤는 내려가면 다음 묶음
 * - firstMax: 로그를 열 때 받는 묶음 + 묶음 목록 · 목차 · 화자 이름의 합이 넘지 않게(로그 열기 예산 200KB 안 · 긴 로그는 목록이 커져서 — B9 실험 3만 줄)
 * - perCall: 다음 묶음을 한 번에 받는 묶음 수(perCall × bytes가 응답 끝보다 한참 작게)
 * - partBytes: 가져오기에서 한 번에 보내는 줄의 크기 끝(문에 보내는 몸의 끝 DOOR_BODY_MAX 4MB 아래 · 줄 수는 LOG_LIMITS.part)
 * - keepMin: 보내는 중인 가져오기를 서버에 남겨 두는 시간(분 · 가짜 문의 30분과 같음)
 */
export const LOG_CHUNK = { lines: 300, bytes: 96 * KB, first: 128 * KB, firstMax: 180 * KB, perCall: 8, partBytes: 1 * MB, keepMin: 30 } as const;

/** 게시판 뒷배경 사진 위 덮개(바탕색을 %만큼 덮어 글을 읽기 쉽게 · 요청 2026-12-04 — 값은 Claude가 정함) */
export const BOARD_BACK_DIM = { min: 0, max: 80, step: 10, default: 40 } as const;

/**
 * 로그 보기의 글 모양(요청 2026-12-04 — 가져올 때 쓴 사람이 정함 · 값은 모두 Claude가 정함 · D1 옮길 숫자(D10-B16 8장)).
 * - size · lh: 고르는 값(px · 배수). 안 고르면(기본) 보기 방식마다 처음 값(script · novel).
 * - gap: 다른 종류 줄 사이(숫자 · 줄 간격과 같은 단위) · side: 다섯 걸음(0 ~ 4 · 2 = 보통). sidePc = PC 글 칸의 가장 넓은 폭(px) · sideM = 폰 양옆 여백(px).
 * - 폰 글자 = PC 글자에서 1px(17px부터는 2px) 작게 · 13px보다 작아지지 않게(mobileSize).
 */
export const LOG_TYPE = {
  size: [14, 15, 16, 17, 18, 20],
  lh: [1.5, 1.7, 1.85, 2.05, 2.3],
  steps: 5,
  /** 다른 종류 줄 사이(BOOK_TEXT.gap과 같은 뜻 · 숫자로 — 요청 2026-12-04 · 범위와 보기 방식마다 처음 값은 Claude가 정함) */
  gap: { min: 1, max: 6, step: 0.1 },
  sidePc: [1040, 900, 780, 680, 600],
  sideM: [8, 12, 18, 24, 30],
  /**
   * 같은 종류 줄 사이(2026-12-08 · "같은 종류 줄이 따닥따닥 붙어 있음") — 다른 종류 줄 사이(gap)와 같은 단위 · 같은 범위.
   * 처음 값은 줄 간격보다 조금 넓게(대본형 2.4 · 소설형 2.6 — 줄 사이에 글자 반 줄쯤 틈) · Claude가 정함.
   * 줄 간격보다 작게 고르면 틈 없이(줄 간격대로) 붙어요.
   */
  same: { min: 1, max: 6, step: 0.1 },
  script: { size: 15, lh: 1.85, gap: 3, same: 2.4 },
  novel: { size: 17, lh: 2.05, gap: 3.2, same: 2.6 },
  mobileMin: 13,
} as const;


/* ── 리플레이북 PDF(F15 · 시안 9-7 · 9-8 — 값은 시안 그대로 · "Claude가 정함"이라 적은 것만 시안에 값이 없었어요 · D1 옮길 숫자(D10-B16 8장)) ── */

/**
 * 판형(mm · 시안 SIZES) · 직접 쓰는 판형의 범위(시안 80 ~ 250 × 120 ~ 300).
 */
export const BOOK_SIZES = {
  a5: { w: 148, h: 210 },
  b6: { w: 128, h: 182 },
  shin: { w: 152, h: 225 },
  p46: { w: 127, h: 188 },
  custom: { wMin: 80, wMax: 250, hMin: 120, hMax: 300 },
} as const;

/** 내지 여백(mm · 시안 MARG) — 좁게 · 보통(처음 값) · 넓게 / 한 칸씩 1mm · 5 ~ 40 */
export const BOOK_MARGINS = {
  narrow: { in: 16, out: 10, top: 12, bot: 14 },
  normal: { in: 18, out: 14, top: 16, bot: 18 },
  wide: { in: 22, out: 18, top: 20, bot: 22 },
  step: 1,
  min: 5,
  max: 40,
} as const;

/** 재단 여백(mm · 시안 없음 · 3 · 5) · 재단선은 재단 여백 바깥 offset(재단 여백보다 작으면 이 값)에서 len 길이로 */
export const BOOK_BLEEDS = [0, 3, 5] as const;
export const BOOK_MARKS = { offsetMin: 2, len: 5, slug: 1 } as const;

/** 종이 한 장 두께(mm — 책등 = 쪽 수 ÷ 2 × 두께 · 시안 PAPERS) */
export const BOOK_PAPERS = { mojo80: 0.1, ivory100: 0.12, white70: 0.09 } as const;

/** 본문 글자(pt) · 줄 간격(배수) — 시안 9-7의 처음 값 9.5pt · 170% */
export const BOOK_TEXT = {
  pt: { min: 7, max: 14, step: 0.5, default: 9.5 },
  lh: { min: 1.3, max: 2.4, step: 0.1, default: 1.7 },
  /**
   * 다른 종류 줄 사이(요청 2026-12-04): 나레이션 · 대사 · 주사위 · 상태 칩 · 자료 · 잡담 · 구분 · 엔딩이 바뀌는 자리의 간격 —
   * 줄 간격과 같은 단위(글자 크기의 배수 · 윗줄 바닥선 → 아랫줄 바닥선). 같은 종류끼리는 줄 간격을 따라요. 범위 · 처음 값은 Claude가 정함.
   */
  gap: { min: 1, max: 6, step: 0.1, default: 2.8 },
  /**
   * 같은 종류 줄 사이(2026-12-08 · 로그 보기와 같은 규칙): 나레이션끼리 · 대사끼리처럼 같은 종류 덩어리가 이어지는 자리 —
   * 같은 단위 · 같은 범위. 처음 값 2.2(책 줄 간격 1.7보다 0.5줄 넓게 · Claude가 정함). 줄 간격보다 작게 고르면 틈 없이 붙어요.
   */
  same: { min: 1, max: 6, step: 0.1, default: 2.2 },
} as const;

/** 표지 — 제목 크기(%) · 사진 확대(%) · 보이는 곳(0 ~ 100) · 덮는 정도(%) · 표지 글 길이(Claude가 정함) */
export const BOOK_COVER = {
  titleSize: { min: 70, max: 150, step: 10, default: 100 },
  zoom: { min: 100, max: 300, step: 10 },
  pos: { min: 0, max: 100, step: 10 },
  dim: { min: 0, max: 80, step: 10, default: 40 },
  basePt: 9.5,
  title: 60,
  sub: 80,
  author: 40,
  date: 20,
  back: 400,
} as const;

/** 권 나누기(한 권 최대 쪽 · 시안 40 ~ 400 · 20씩 · 처음 120) · 샘플(앞에서 N쪽 · 2 ~ 40 · 2씩 · 처음 10) */
export const BOOK_SPLIT = { min: 40, max: 400, step: 20, default: 120 } as const;

/**
 * 리플레이북 PDF를 한 번에 만드는 내지 쪽 수 끝(백엔드 B9 실험 2026-12-12 · D10-B9 — 값은 Claude가 정함).
 * 만드는 동안 쪽마다 메모리가 약 1.3MB 들어요(434쪽 600MB · 2,106쪽 2.7GB). 폰 브라우저는 1GB 안팎에서 창을 닫아요.
 * - touch: 손가락이 주된 기기(폰 · 태블릿) · pc: 그 밖. 권 하나가 끝을 넘으면 [권 나누기]를 먼저 · 권들의 합이 넘으면 권을 하나씩 골라 만들어요.
 */
export const BOOK_MAKE = { touch: 400, pc: 1000 } as const;
export const BOOK_SAMPLE = { min: 2, max: 40, step: 2, default: 10 } as const;

/**
 * 점검표의 기준(시안 9-7 점검표 그대로):
 * 안쪽 여백(무선 13 · 중철 10mm) · 바깥 · 위 · 아래 10mm · 글자 8.5pt · 중철 64쪽 · 책등 5mm(글자 넣기) · 사진 300 / 200dpi
 */
export const BOOK_CHECK = { innerPerfect: 13, innerSaddle: 10, sideMin: 10, ptMin: 8.5, saddleMax: 64, spineMin: 5, dpiGood: 300, dpiOk: 200 } as const;

/** 설정 묶음(D3 5-4 책 설정 묶음 · 본인만) — 한 사람이 둘 수 있는 수 · 이름 글자(Claude가 정함) */
export const BOOK_PRESETS = { max: 20, name: 40 } as const;

/** 인쇄소 템플릿(시안의 예시 둘 — 재단 · 안전 mm) */
export const BOOK_TEMPLATES = { t3: { bleed: 3, safe: 5 }, t5: { bleed: 5, safe: 8 } } as const;

/** 표지 사진을 PDF에 넣을 때 긴 쪽 픽셀 끝(이보다 크면 줄여요 — 휴대폰 메모리 · Claude가 정함) · 올린 글꼴 · 템플릿 그림 크기는 UPLOAD_MAX */
export const BOOK_IMAGE_PX = 6000;

/* ── 제어판 › 멤버 · 내 정보(F21 ① · 시안 12-5 · 12-6 · 12-8) ── */

/** 가입 질문 글자(시안 12-5 "/ 40" — 답의 JOIN_ANS_MAX와 같은 값) · 연령 안내 문장 글자(시안 60) — D1 옮길 숫자(D10-B16 8장) */
export const JOIN_Q_MAX = 40;
export const AGE_TEXT_MAX = 60;
/** 멤버 목록 한 쪽 사람 수(시안 PC 6 · 모바일 5) */
export const MEMBER_PAGE = { pc: 6, mobile: 5 } as const;

/* ── 4-14. 백엔드(V1)에서 더한 것 (D10 · B1부터) ── */

/**
 * 표의 줄 번호(id) — 서버가 무작위로 만들어요(짐작할 수 없게 · 헷갈리는 글자를 뺀 영어 소문자 + 숫자 · INVITE_FORM과 같은 글자).
 * length = 새로 만드는 번호의 글자 수(한 글자 5비트 → 100비트) · max = DB가 받는 번호의 가장 긴 길이
 * (가져온 백업 · 가짜 자료의 처음 모습에는 다른 모양의 번호가 있어서 넉넉히 — FILE_READ_LIMITS.id와 같은 값). Claude가 정함(D10 B1).
 */
export const ROW_ID = { length: 20, alphabet: "abcdefghjklmnpqrstuvwxyz23456789", max: 120 } as const;

/**
 * 계정 비밀번호를 되돌려 읽을 수 없는 모양으로 바꾸는 세기(D10 B2 — scrypt).
 * logN = 2의 몇 제곱(16 = 65,536번 · 자동 시험 기계에서 한 번에 약 0.18초) · r · p · keyLen = 바이트.
 * 세게 할수록 DB가 새도 안전하지만 Vercel의 CPU 시간(한 달 4시간 — D10 1장 "B2")을 빨리 써요.
 * 지문마다 그때의 세기를 같이 적어서, 나중에 값을 올려도 옛 비밀번호로 로그인되고 그때 새 세기로 다시 바꿔 둬요.
 * Claude가 정함(D10 2장 "B1 · B2가 정할 것"의 추천 그대로).
 */
export const PW_HASH = { logN: 16, r: 8, p: 1, keyLen: 32 } as const;
/**
 * 계정 비밀번호의 가장 긴 길이(글자) — 아주 긴 값으로 서버의 계산을 붙잡지 못하게. 화면은 이보다 짧게만 받아요.
 * Claude가 정함(D10 B2).
 */
export const PW_MAX = 200;
/**
 * 로그인 유지를 안 켰을 때 서버가 그 로그인을 기억하는 시간(시) — 브라우저를 닫으면 쿠키가 먼저 사라지고,
 * 닫지 않고 두면 마지막으로 쓴 때부터 이만큼 뒤에 끝나요(올 때마다 다시). Claude가 정함(D10 B2).
 */
export const SESSION_SHORT = { hours: 24 } as const;
/** 로그인을 "마지막으로 쓴 때"를 다시 적는 간격(분) — 요청마다 DB에 쓰지 않으려고. Claude가 정함(D10 B2) */
export const SESSION_TOUCH = { minutes: 60 } as const;
/**
 * 접속한 곳 하나에서 로그인 · 다시 정하기를 해 보는 횟수의 끝(아이디와 상관없이) — 아이디를 바꿔 가며 두드려
 * 비밀번호 계산(CPU 시간)을 태우는 길을 막아요(D10 7장). 넘으면 그 시간이 지날 때까지 잠깐 막혀요. Claude가 정함(D10 B2).
 */
export const LOGIN_IP_LOCK = { tries: 30, minutes: 10 } as const;
/**
 * 접속한 곳 하나에서 가입 신청을 보내 보는 횟수의 끝(한 시간 · 값이 틀려 거절된 신청도 셈) — 가입 화면은 "이미 쓰는 아이디 /
 * 닉네임"을 알려 주는데(확정 — D2 2-2), JOIN_FLOOD는 된 신청만 세서 틀린 값만 보내면 끝없이 물어볼 수 있었어요.
 * 사람이 칸을 고쳐 가며 다시 눌러도 닿지 않게 넉넉히. Claude가 정함(27 문서 2장 라의 예 그대로 · V1 보안 점검 1차 · 2026-12-15).
 */
export const JOIN_TRY = { perHour: 30 } as const;
/**
 * 설치를 마칠 때 채우는 홈의 처음 값(D10 B1 ⑰ — 설치 전 DB의 값은 닫힌 쪽). 가입 방식은 "신청 받고 승인"
 * (승인을 거쳐야 들어오니까 열어 둬도 바로 들어오지 못해요 · 제어판 › 가입 방식에서 바꿈). Claude가 정함(D10 B2).
 */
export const HOME_0 = { join_mode: "open", join_q: "", guest_calendar: false, guest_dday: false, motion_off: false } as const;
/**
 * 그림의 가로세로 끝(D10-B5 · X1-75) — 작은 파일이 풀면 아주 커지는 그림(압축 폭탄)으로 서버 메모리 · 시간을 태우지 못하게.
 * pixels = 가로 × 세로(6천만 = 약 9,000 × 6,600) · side = 한 변(WebP가 담을 수 있는 끝) — 넘으면 올리기 거절.
 * animatedWork = 움직이는 그림의 장 수 × 가로 × 세로 — 넘으면 보기용 사본을 만들지 않고 원본(위치 정보만 지운 것)을 그대로 보여요.
 * Claude가 정함(D10-B5 · 실험 18 뒤 시험용 홈에서 다시 봐요).
 */
export const IMG_LIMIT = { pixels: 60_000_000, side: 16_384, animatedWork: 80_000_000 } as const;
/**
 * 서버가 올린 그림에서 만드는 사본(D8 3-2 4번 · 24 문서 R9 — 그림 줄이기를 Vercel에 맡기지 않아요).
 * view = 보기용(긴 변 · 원본이 이보다 작고 가벼우면 사본 없이 원본을 보여요) · thumb = 작은 그림(앨범에서 고르기 창 · 긴 변).
 * quality = WebP 화질(0 ~ 100). Claude가 정함(D10-B5).
 * tall = 세로가 가로의 ratio배를 넘는 긴 그림(웹툰 · 만화)은 긴 변이 아니라 **가로**를 wide에 맞춰요 — 긴 변으로 줄이면 800×10000이
 * 가로 164가 되어 흐려요(2026-12-16). high = WebP가 담을 수 있는 세로 끝. */
export const IMG_VARIANT = { viewLong: 2048, tall: { ratio: 2, wide: 1280, high: 16_383 }, viewBytes: 1536 * KB, viewQuality: 82, thumbLong: 480, thumbQuality: 72 } as const;
/**
 * 한 사람의 올리기 한도(D10-B5 · X1-74 — 올리기 주소는 크기 "범위"를 못 묶어서 사람마다 셉니다).
 * open = 아직 마치지 않은 올리기(SIGNED_URL_TTL.uploadMinutes 안의 것만 셈) · dayFiles · dayBytes = 지난 24시간에 올린 수 · 양.
 * 앨범 한 번(ALBUM_UPLOAD_MAX)은 한 장씩 차례로 올려서 open에 안 걸려요. Claude가 정함(D10-B5).
 */
export const UPLOAD_QUOTA = { open: 10, dayFiles: 600, dayBytes: 3 * 1024 * MB } as const;
/**
 * 그림 주소를 한 번에 묶어 받는 수(D10-B5 · 24 문서 5-1 "화면 하나 5번") — 화면은 그림마다 file_url을 부르고,
 * 브라우저 쪽 문이 waitMs 동안 모은 것을 file_urls 한 번으로 보내요. Claude가 정함(D10-B5).
 */
export const FILE_URL_BATCH = { max: 40, waitMs: 15 } as const;
/**
 * 여러 읽기 문을 한 번에 보내는 묶음(B16 · 홈을 새로 열 때 화면 틀의 문 6 ~ 8개 + 그 화면의 문을 따로 부르던 것 — D10-B16).
 * 브라우저 쪽 문이 waitMs 동안 모은 읽기 문을 `POST /api/door/_batch` 한 번으로(max개까지) · 서버는 한 요청 안에서 parallel개씩 돌려요
 * (lib/server/db.ts의 연결 수와 같게). 쓰기 문은 늘 하나씩. 확정 2026-12-14 · D10-B16(문 합치기).
 */
export const DOOR_BATCH = { max: 20, waitMs: 10, parallel: 3 } as const;
/**
 * 잠깐 쓰는 주소의 시간 창(D8 18장 A · 24 문서 R9 · 실험 19) — 같은 창 안에서는 같은 그림에 같은 주소가 나가서 브라우저가 다시 받지 않아요.
 * 서명한 때를 창의 처음으로 고정하므로 주소의 남은 수명은 SIGNED_URL_TTL − 창 ~ SIGNED_URL_TTL이에요(보기 30 ~ 60분).
 * Claude가 정함(D10-B5).
 */
export const SIGNED_URL_WINDOW = { viewMinutes: 30, downloadMinutes: 2 } as const;
/**
 * 내 배너 그림의 고정 길(`/api/my-banner` — 남의 홈에 건 배너 코드의 그림 주소 · D10-B12)이 넘겨 주는 답을 들고 있는 시간(초).
 * cdnSec = Vercel CDN(남의 홈에서 많이 열려도 그동안 우리 서버는 한 번) · browserSec = 보는 사람의 브라우저 · missSec = 그림이 없을 때(404).
 * cdnSec는 잠깐 쓰는 주소의 가장 짧은 남은 수명(SIGNED_URL_TTL − SIGNED_URL_WINDOW = 30분)보다 짧아야 해요(시험이 봐요).
 * 주인이 그림을 바꾸면 남의 홈에는 길어야 cdnSec 뒤에 새 그림이 보여요. Claude가 정함(D10-B12).
 */
export const MY_BANNER_CACHE = { cdnSec: 600, browserSec: 300, missSec: 60 } as const;
/**
 * 접속한 곳 하나에서 올릴 자리를 받는 횟수의 끝(한 시간) — 내용이 틀린 파일을 되풀이해 올려 저장소 요청 · 서버 시간을 태우는 길을 막아요
 * (거절된 올리기는 줄이 남지 않아 UPLOAD_QUOTA에 안 잡혀서). 앨범 30장 × 10번도 넉넉해요. Claude가 정함(D10-B5).
 */
export const UPLOAD_IP_LOCK = { tries: 300, minutes: 60 } as const;
