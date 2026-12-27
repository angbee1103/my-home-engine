/**
 * 자료의 모양 — 표의 한 줄(Row)과 문이 돌려주는 답(응답)의 형이에요.
 *
 * 기준: D3 16장 A · B(표 · 칸 이름), D5 15장 D · E(내용 묶음), D3 16장 C · D4 15장 C(목록 · 잠금 줄).
 * 백엔드는 이 형을 그대로 받아요(23 문서 10장 C). 칸 이름은 서버 표의 이름과 같게 둬요.
 */

import type { LogFrom, LogLine, LogSpeaker, LogType, LogView } from "./log";
import type { LogPart, LogToc } from "@/lib/log/parts";
import type { BookSettings } from "@/lib/book/settings";
import type {
  AppIconMode,
  Background,
  BaseFont,
  BgmRepeat,
  BgmStart,
  BoardKind,
  BoardView,
  BoardWrite,
  CoBackupWhat,
  WorldJoinWhat,
  WorldPairWhat,
  DelegateKey,
  FILE_STATES,
  LogoMode,
  MEMBER_STATES,
  NotifyKind,
  NotifyKindOptional,
  Role,
  SfxKey,
  Shadow,
  TabIconMode,
  Visibility,
  WidgetKind,
} from "@/lib/config/keys";
import type { Blocks } from "@/lib/richtext/blocks";
import type { ImageRef } from "@/lib/media/refs";
import type { CursorCfg, ScreenFxCfg } from "@/lib/effects/config";
import type { WallLookItem } from "@/lib/shell/wallLook";
import type { CardData, CardFont } from "./card";
import type { Cover, PostingSettings } from "./posting";
import type { BoardLook } from "./boardLook";
import type { WidgetColors } from "@/lib/widgets/colors";
import type { BannerSlide, DdayPhoto } from "@/lib/widgets/content";
import type { MyBanner } from "@/lib/widgets/f18bCfg";
import type { CalendarSticker } from "@/lib/config/keys";
import type { LockRow } from "./typesAdmin";

export type MemberState = (typeof MEMBER_STATES)[number];
export type JoinMode = "open" | "invite" | "closed";

/* ── 표의 한 줄 (서버 안쪽 — 화면은 이 모양을 직접 받지 않아요) ── */

export type HomePublicRow = {
  name: string;
  name_en: string;
  intro: string;
  join_mode: JoinMode;
  guest_calendar: boolean;
  guest_dday: boolean;
  motion_off: boolean;
  /** 대표 테마(손님이 처음 보는 테마 — D1 3-4) */
  main_theme: string;
  /** 가입 질문(빈 글 = 끔 · 답은 JOIN_ANS_MAX · 안 써도 됨 — D2 2-2) · 가입 화면에 보여서 누구나 읽어요(F6) */
  join_q: string;
  /** 연령 안내(켜면 확인 칸에 체크해야 신청돼요 — AGE_NOTICE) */
  age_on: boolean;
  age_text: string;
  /** 내 배너(배너창 위젯의 MY BANNER — D3 4장 · F18 ②) · 칸이 없으면 처음 값(lib/widgets/f18bCfg MY_BANNER_0) */
  my_banner?: MyBanner;
  /**
   * 로고 · 탭 아이콘 · 홈 화면 아이콘(F20 제어판 › 홈 정보 — 시안 12-1). 칸이 없으면 처음 값(lib/shell/homeLook.ts의 readHomeLook):
   * 로고 = 홈 이름 글자 · 탭 아이콘 = 로고에서 · 아이콘 이름 = 홈 이름 · 아이콘 = 첫 글자. 그림은 꾸밈 그림(공개 통)만.
   */
  logo?: { mode: LogoMode; img: ImageRef | null };
  tab_icon?: { mode: TabIconMode; img: ImageRef | null };
  app_name?: string;
  app_icon?: { mode: AppIconMode; img: ImageRef | null };
  /**
   * 검색 로봇에게 홈을 열어 둘까(24 문서 8장 ② · 백엔드 B14) — 칸이 없으면 막음(처음 값).
   * 켜면 robots.txt · 페이지의 robots 표시가 "들어와도 돼요"로 바뀌어요(진짜 서버만 · 한 시간 안). 백업에는 안 들어가요.
   */
  search_open?: boolean;
  v: 1;
};

/**
 * 테마 = 홈 한 벌(D5 5-3 · 00 문서 10-19). 테마는 홈을 보는 누구나 읽어요(숨길 것을 두지 않음).
 * 화면 효과 · 커서의 자세한 칸은 F19 ②(lib/effects/config.ts), 글꼴 파일 · 구글 폰트 · 내 음원은 F20에서 채워요.
 */
/** 테마 글꼴: 기본 글꼴 넷 / 구글 폰트 이름(X1-78) / 올린 글꼴 파일(꾸밈 그림처럼 공개 통 · name은 보일 이름 — F20) */
export type ThemeFont = BaseFont | { google: string } | { file: string; name?: string };
export type ThemeRow = {
  id: string;
  name: string;
  ord: number;
  colors: { bg: string; sf: string; tx: string; ac: string };
  font: { body: ThemeFont; title: ThemeFont };
  shadow: Shadow;
  /**
   * 바탕: 모눈 / 점 / 단색 / 사진(여러 장이면 WALL_SLIDE마다 차례로).
   * look = 사진마다 PC · 폰 맞춤(F20 ② 고침 · lib/shell/wallLook.ts) — 없는 사진은 화면 가운데를 꽉 채워요.
   */
  wall: { kind: Background; photos: ImageRef[]; look?: WallLookItem[] };
  /** 바탕화면 아이콘 크기(% — ICON_SIZE · 모든 아이콘 한꺼번에 · F20 ② 고침). 없으면 100 */
  icon_size?: number;
  /** 화면 효과(입자 하나 + 필터 하나와 그 설정 — F19 ② · lib/effects/config.ts) */
  fx: ScreenFxCfg;
  /** 커서 이펙트(모양 · 따라다니는 효과 · 누를 때 효과 — F19 ②) · 칸이 없는 옛 테마는 처음 값(모두 꺼짐) */
  cursor?: CursorCfg;
  /** 홈 브금(D5 15장 D) — 주소가 비면 브금 없음 */
  bgm: { url: string; skip: string[]; rep: BgmRepeat; start: BgmStart; vol: number; covers?: Record<string, ImageRef> };
  /** 클릭 효과음 — none · 기본 소리 열쇠 · custom(내 음원 sfx_file — F20) */
  sfx: SfxKey;
  sfx_file: ImageRef | null;
  v: 1;
};

export type HomePrivateRow = {
  home_id: string;
  delegates: Record<DelegateKey, boolean>;
  /** 설치를 마친 때 — 한 번 적히면 설치 화면은 영영 닫혀요(D8 7-1 · X1-08) */
  installed_at: string | null;
  /** 한 달마다 백업 알려 주기(D5 8-2 "백업 알림" · BACKUP_REMIND — F21 ②) · 없으면 켬 */
  backup_remind?: boolean;
  /** 백업 도장 열쇠(X1-03 — 서버만 읽음 · 어떤 답에도 안 실림 · 가짜는 글자 그대로) */
  backup_key?: string;
};

/** 백업 기록 한 줄(D2 4-6 "백업 기록" · 20 문서 5장 — 누가 언제 만들고 가져왔나) */
export type BackupLogRow = { id: string; at: string; by: string | null; what: "make" | "import_merge" | "import_replace" | "restore" };
/**
 * 자동 백업 한 줄(D8 5장 — 가져오기 직전 · 주마다). 내용은 비공개 통(가짜는 이 브라우저의 IndexedDB · `auto:<id>`)에만 있고
 * 화면에는 "언제 · 왜 · 크기"만 보여요. 아무도 내려받지 못하고 되돌리기만 돼요.
 */
/** 자동 백업 한 줄 — before_update = 업데이트 직전(빌드가 DB를 바꾸기 전 · 서버만 · 백엔드 B15) */
export type AutoBackupRow = { id: string; kind: "before_import" | "weekly" | "before_update"; at: string; bytes: number };
/** 앱 안 공지를 읽은 표시(사람마다 — D8 7-3 · 18장 B notice_read) */
export type NoticeReadRow = { member_id: string; notice_id: string };

/* ── 알림(F22 · D3 7장 · D8 4장 · 18장 B) ─────────────────── */

/**
 * 알림 한 줄 — 받는 본인만 읽어요(주인도 남의 것은 못 봄). **제목 · 내용은 저장하지 않고** 가리키는 번호만(D3 7장).
 * 볼 때마다 "지금도 이 사람이 볼 수 있나"를 다시 확인해서 제목을 채워요. 같은 group_key의 안 읽은 줄은 한 줄로 합쳐요(count).
 * ref_kind: post = 글(댓글 · 메모 타래) · event = 캘린더 일정 · member = 다시 정하기 코드의 대상 · world = 세계(초대받음) · room = 세계의 대화방(새 메시지 · 불림) · none = 가리키는 것 없음.
 * entry = 메모 타래에서 처음 새로 이어진 낱장(누르면 그 낱장으로) · 댓글 알림이면 안 읽은 첫 댓글(몇 개인지 세는 기준 — 화면에는 안 줘요) · what = 공동 작성자의 백업 일 · pct = 저장 공간 몇 %.
 */
export type NotificationRow = {
  id: string;
  to_id: string;
  kind: NotifyKind;
  ref_kind: "post" | "event" | "member" | "world" | "room" | "none";
  ref_id: string | null;
  group_key: string;
  count: number;
  /** 한 사람(공동 작성자의 백업 · 코드 / 가입 신청이 하나일 때) — 이름은 볼 때 자료에서 읽어요(나가면 "나간 멤버") */
  actor_id: string | null;
  entry?: string | null;
  what?: CoBackupWhat | WorldJoinWhat | WorldPairWhat | null;
  pct?: number | null;
  /** 일정 알림의 날짜(그날 — 누르면 캘린더의 그날) */
  day?: string | null;
  created_at: string;
  read_at: string | null;
};
/** 알림 설정(사람마다 하나 · 본인만) — 받는 방법 · 방해 금지 칸은 V1부터 둬요(D8 4-4 · 14장 12번 — V2가 같이 써요) */
export type NotifyPrefsRow = {
  member_id: string;
  kinds: Partial<Record<NotifyKindOptional, boolean>>;
  site: boolean;
  dnd: { on: boolean; from: string; to: string };
};
/** 기기 알림을 받을 기기(D8 4-5 · 18장 B · X1-14) — endpoint는 기기마다 · session_until = 그 로그인이 끝나는 때(지난 기기에는 안 보냄) */
export type PushDeviceRow = { member_id: string; endpoint: string; ua: string; added_at: string; session_until: string };
/** 날마다 도는 일이 어디까지 했나(서버만 읽음 — D8 18장 C의 job_state · 가짜는 날짜 하나) */
export type JobStateRow = { daily_on: string | null; /** 달마다 사용량 알림을 보낸 달(YYYY-MM · B14) — 칸이 없으면 아직 */ usage_month?: string | null };

/** 계정 비밀번호(가짜는 글자 그대로 — 진짜 서버는 되돌려 읽을 수 없는 모양으로만 · 아무에게도 안 나감) */
export type MemberSecretRow = { member_id: string; pw: string };

/** 초대 코드(D2 2-2 · INVITE_CODE · INVITE_FORM) — 쓸 수 있는 횟수 null = 제한 없음 · 끝나는 때 null = 없음 */
export type InviteCodeRow = {
  code: string;
  expires_at: string | null;
  uses_left: number | null;
  /** 만든 때(F21 · 시안 12-5 "11.20 만듦") — 옛 줄에는 없어요 */
  made_at?: string;
};

/** 다시 정하기 코드(D2 2-5 · RESET_TTL) — 한 사람에 살아 있는 코드 하나 · 한 번 쓰면 사라져요 */
export type ResetCodeRow = { member_id: string; code: string; expires_at: string };
/**
 * 관리 기록 한 줄(D3 4장 · D10-B1 ⑳ · 25 문서 6장 B3) — 누가 · 언제 · 무슨 일 · 무엇에(그때의 이름 글자).
 * 고치거나 지울 수 없고(서버는 DB가 막아요) 주인만 읽어요. 코드 · 비밀번호 · 글 내용 · 접속한 곳은 적지 않아요.
 * action은 DB에 적는 이름이라 배포 뒤 바꾸지 않아요(lib/config/keys.ts의 AUDIT_ACTIONS — 새 일은 끝에 더해요).
 */
export type AuditRow = { id: string; at: string; actor_id: string | null; actor_name: string | null; action: string; target_kind: string | null; target_label: string | null; meta: Record<string, unknown> };

export type MemberRow = {
  id: string;
  login_id: string;
  nickname: string;
  role: MemberState;
  applied_at: string;
  approved_at: string | null;
  /** 가입 질문의 답 — 승인하는 사람만 보고, 승인 · 거절이 끝나면 지워요(D2 2-2) */
  answer?: string | null;
  /** 가입 신청 때 연령 안내에 체크했나(F21 · 가입 승인 카드 "연령 안내 확인함") — 승인 · 거절 뒤 지워요 */
  age_ok?: boolean | null;
  /** 마지막으로 온 때(F21 · 멤버 탭 "마지막 접속") — 로그인할 때 적어요. 서버는 요청마다 하루 한 번쯤 */
  last_seen_at?: string | null;
};

export type BoardRow = {
  id: string;
  t: "board" | "link";
  kind: BoardKind | null;
  name: string;
  in_menu: boolean;
  on_desk: boolean;
  ord: number;
  view: BoardView;
  write: BoardWrite;
  comments: "on" | "off";
  show_pw: "lock" | "hide";
  show_member: "lock" | "hide";
  /** 목록 모양(D5 15장 C — 포스팅 list | thumb | photo · 그 밖의 종류는 그 묶음에서) · 제어판에서 고름(F20) */
  list_theme: string | null;
  per_pc: number;
  per_mob: number;
  /** 투두 / 위시 게시판의 종류(D3 16장 B boards.todo_mode · 게시판을 만들 때 · 제어판에서 고름 — F20). 다른 종류는 없음 */
  todo_mode?: "todo" | "wish" | null;
  /**
   * 목록 글꼴(프로필 — 이름 · 제목 / 본문 · F10). 게시판 전체에 걸리는 값이라 주인 · "게시판 설정"을 맡은 공동 작성자만 바꿔요(D4 11장 8번).
   * 없으면 테마 글꼴. 페어의 목록 글꼴(F11)도 이 칸을 써요.
   */
  list_font?: CardFont | null;
  /** 게시판 꾸밈 — 색 넷 · 뒷배경(요청 2026-12-04 · lib/data/boardLook.ts) · 없으면 홈 테마 따라가기 */
  look?: BoardLook | null;
  /**
   * 바탕화면 폴더 · 모바일 바로가기의 아이콘(D3 5-1 · D4 5-1 "아이콘 꾸미기" — F16). 없거나 folder면 폴더 그림.
   * image = 이 게시판의 꾸밈 그림(공개 통 · files.state "decor" · board_id) — 제어판 › 게시판 › 기본과 같은 값(F20).
   */
  icon?: BoardIcon | null;
  url: string | null;
  new_tab: boolean;
  /** 세계형 게시판만: 세계형 쓰기가 켜져 있나(표의 칸이 아니라 서버가 같이 적어 줘요 — 끈 동안 제어판 목록에 "세계형 꺼짐") */
  world_on?: boolean;
  deleted_at: string | null;
  deleted_by: string | null;
};

export type PostRow = {
  id: string;
  board_id: string;
  kind: BoardKind;
  author_id: string | null;
  title: string;
  vis: Visibility;
  tags: string[];
  pinned: boolean;
  /** 프로필의 "내가 정한 순서"(D3 16장 B · 없으면 null — F10에서 씀) */
  manual_ord?: number | null;
  /** 대표 이미지(포스팅 — D3 16장 B posts.cover · { img, pc, mob }) */
  cover?: Cover | null;
  search_text: string;
  data: Record<string, unknown> & { v?: number };
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
};

/** 글 비밀 — 아무도 직접 못 읽어요(D3 5-2). 가짜 자료라 비밀번호를 그대로 두지만 문 밖으로는 안 나가요 */
export type PostSecretRow = { post_id: string; pw: string; rev: number };

export type CommentRow = {
  id: string;
  post_id: string;
  author_id: string | null;
  guest_name: string | null;
  parent_id: string | null;
  body: string;
  /** 붙인 사진(로그인한 사람만 · 글 설정이 허용일 때 — D4 4-1 · 11장 5번) */
  photo?: ImageRef | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
};

/**
 * 메모 낱장(D3 5-4 · 16장 A memo_entries · D5 7-4) — 그 타래를 읽을 수 있는 사람만 읽어요.
 * 내용은 굵게만 되는 서식 글(D5 7-1 끝줄) · 사진은 MEMO_PHOTOS장까지 · 바탕은 견본 여섯 가운데 하나(null = 면 색).
 * 타래에서 가장 먼저 쓴 낱장이 첫 메모예요(따로 못 지움 — 타래째 지움).
 */
export type MemoEntryRow = {
  id: string;
  post_id: string;
  author_id: string | null;
  body: Blocks;
  photos: ImageRef[];
  bg: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
};

/** 메모 타래를 어디까지 봤나(백엔드 B7 · 25 문서 3장) — 한 사람 · 한 타래에 한 줄. 줄이 없으면 승인한 때 */
export type MemoSeenRow = { member_id: string; post_id: string; seen_at: string };

/**
 * 연결(D3 5-4 · 16장 B post_links) — a에서 b로 · 갈래(연관 포스트 / 프로필의 로그 / 다른 버전) · 순서.
 * 양쪽 글을 **둘 다** 읽을 수 있는 사람에게만 줄이 보여요(D7 G7).
 */
export type PostLinkRow = { a: string; b: string; kind: "related" | "card_log" | "version"; ord: number };

/**
 * 쓰던 글 · 고치던 내용(D3 5-6 · D4 3-4) — **본인만** 읽어요(주인도 못 봄 · 백업에도 안 들어감).
 * 한 사람이 게시판마다 새 글 하나 + 고치는 글마다 하나(DRAFT_PER · 다시 저장하면 덮어씀).
 */
export type DraftRow = {
  id: string;
  owner_id: string;
  board_id: string;
  /** 고치는 중이면 그 글 · 새 글이면 null */
  post_id: string | null;
  data: DraftData;
  saved_at: string;
};

/** 쓰던 내용 — 글쓰기 화면의 칸 그대로. 서식 글은 blocks(F4 · D5 7-1) — 있으면 body(그냥 글자)보다 먼저 써요 */
export type DraftData = {
  v: 1;
  title: string;
  vis: Visibility | null;
  tags: string[];
  body: string;
  blocks?: Blocks;
  /** 포스팅 글 설정 · 대표 이미지 · 연관 포스트(F7) — 문이 다시 다듬어 담아요 */
  posting?: { settings: PostingSettings; cover: Cover | null; related: string[] };
  /** 새 메모(F9): 상태 · 맨 앞에 고정 · 첫 메모의 사진과 바탕(본문은 blocks — 굵게만) */
  memo?: { status: "open" | "done"; align?: "left" | "center" | "right" | "justify"; pinned: boolean; photos: ImageRef[]; bg: string | null };
  /** 프로필(F10): 카드 묶음 · 로그로 담은 글 · 이어붙인 다른 버전(번호) — 문이 다시 다듬어 담아요 */
  card?: { data: CardData; logs: string[]; versions: string[] };
};

/**
 * 올린 파일(D8 3장 · 18장 A의 files 표 흉내) — 내용은 가짜 사진 저장소(IndexedDB)에, 이 표에는 정보만.
 * - uploading = 올리기 주소만 받음 / temp = 올렸지만 아무 데도 안 붙음(올린 본인만 읽음)
 * - draft = 쓰던 글 · 고치던 내용에 들어감(본인만 · TEMP_KEEP으로 안 지움 — X1-15)
 * - post = 글에 붙음(그 글을 읽을 수 있는 사람만)
 * - decor = 꾸밈 그림(테마 바탕 사진 등 — 진짜는 공개 통 · 홈을 보는 누구나 · D8 3-1 · F5)
 * pattern이 있으면 가짜 자료의 그림(코드로 그린 무늬 · 저장소에 그림 파일을 넣지 않으려고 — 23 문서 7장 4번).
 */
export type FileRow = {
  id: string;
  owner_id: string | null;
  state: (typeof FILE_STATES)[number];
  post_id: string | null;
  draft_id: string | null;
  /** face = 기억해 둔 로그 화자의 얼굴 — 어느 게시판의 것인지(F14) */
  board_id?: string | null;
  /** 위젯에 직접 올린 사진(F17) — 어느 위젯에 처음 붙었는지(꾸밈 그림 decor · 디데이 사진 dday) */
  widget_id?: string | null;
  /** 스티커 보관함에 올린 그림(F17 ② — 꾸밈 그림 decor · 공개 통) */
  sticker_id?: string | null;
  /** 배너창의 배너 그림(F18 ② — 꾸밈 그림 decor · 공개 통) · "my" = 내 배너 그림 */
  link_banner_id?: string | null;
  type: string;
  bytes: number;
  w: number;
  h: number;
  name: string;
  /** shape = 배경이 투명한 그림 모양(스티커 · 대사 캐릭터 — F19) · 없으면 네모 무늬 */
  pattern?: { label: string; hue: number; shape?: "star" | "heart" | "blob" | "cloud" };
  created_at: string;
};

/** 로그 줄 한 줄(D3 5-4) — 어느 세션의 몇째 줄 */
export type LogLineRow = LogLine & { post_id: string };
/**
 * 로그 화자(D3 5-4 · D7 9장 1번).
 * - post_id가 있으면 그 세션의 화자(그 로그를 읽을 수 있는 사람에게 문이 붙여 줌)
 * - post_id가 null이면 "다음 로그에도 기억"한 화자(그 게시판에 쓸 수 있는 사람만 읽음 · 다음 가져오기의 처음 값)
 */
export type LogSpeakerRow = LogSpeaker & { id: string; board_id: string; post_id: string | null; updated_at: string };

/** 기억한 글 모양(요청 2026-12-04) — 사람마다 · 게시판마다 한 벌 · **본인만** 읽고 써요(주인도 남의 것은 못 봄 · 백업에 안 들어감) */
export type LogStyleRow = { owner_id: string; board_id: string; type: LogType; updated_at: string };

/**
 * 리플레이북 설정 묶음(F15 · D3 5-4 "책 설정 묶음") — 만든 사람 · 이름 · 설정(판형 · 여백 · 글꼴 …).
 * **본인만** 읽고 써요(주인도 남의 것은 못 봄 · 백업에 안 들어감 — D5 11장 5번). 표지 사진 · 글은 들어가지 않아요.
 */
export type BookPresetRow = { id: string; owner_id: string; name: string; settings: BookSettings; updated_at: string };
export type BookPreset = { id: string; name: string; settings: BookSettings; updated_at: string };

/**
 * 로그 보기가 받는 것 — 그 로그에 나오는 화자만 · 처음 모습 · 어디서 가져왔나 + **머리**(목차 · 묶음 목록 · 판 · 줄 수) +
 * 처음 받은 묶음의 줄(`lines` · 어느 묶음인지는 `loaded`). 나머지 묶음은 get_log_parts로 나눠 받아요(24 문서 8장 ⑤ · D10-B9).
 * 짧은 로그는 처음에 다 와요(loaded = 모든 묶음).
 */
export type LogDetail = {
  lines: LogLine[];
  speakers: LogSpeaker[];
  view: LogView;
  from: LogFrom | null;
  /** 로그 내용의 판(다시 가져오면 바뀜 — 나눠 받을 때 같이 보내요) · 빈 로그는 "" */
  rev: string;
  /** 줄 수(메인 + 잡담) */
  total: number;
  parts: LogPart[];
  toc: LogToc[];
  /** lines에 든 묶음 */
  loaded: string[];
};
/** 나눠 받기의 답 — 보낸 차례대로 묶음 하나씩 */
export type LogParts = { parts: { key: string; lines: LogLine[] }[] };

/** 폴더 아이콘(F16) — 기본 폴더 / 올린 그림(정사각이 잘 맞음 · 투명 PNG · GIF 됨) */
export type BoardIcon = { type: "folder" } | { type: "image"; file: string };

/**
 * 위젯 한 줄(D3 6장 · 16장 B `widgets` · D5 5-4) — 테마마다.
 * - out: 꺼냄(바탕화면에 있음) / 넣어 둠(서랍에) · x · y · w = 바탕화면 자리 · 폭(px · 높이는 내용이 정함) · z = 겹치는 차례.
 * - color_mode follow = 홈 테마 색 따라가기 / custom = 이 위젯만 따로 정한 다섯 줄(colors).
 * - on_mobile · mobile_ord = 모바일 홈에 보일지 · 쌓이는 차례.
 * - cfg = 위젯 안 설정(종류마다 · D5 15장 D — F17 ~ F19가 채움) · cfg_v = 그 모양 번호.
 * - 넣어 둔 위젯 · 지운 위젯은 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만 읽어요(D3 8-3).
 */
export type WidgetRow = {
  id: string;
  theme_id: string;
  kind: WidgetKind;
  layout: string;
  name: string;
  out: boolean;
  x: number;
  y: number;
  w: number;
  z: number;
  color_mode: "follow" | "custom";
  colors: WidgetColors | null;
  on_mobile: boolean;
  mobile_ord: number;
  cfg: Record<string, unknown>;
  cfg_v: 1;
  created_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
};
/** 배치 한 칸 — 서랍을 닫을 때 저장하는 것 · 지난 배치에 남는 것 */
export type WidgetPlace = Pick<WidgetRow, "id" | "out" | "x" | "y" | "w" | "z" | "on_mobile" | "mobile_ord">;
/** 지난 배치(D3 6장 · LAYOUT_HISTORY — 테마마다 최근 5개). 스티커 자리는 F19에서 같은 줄에 더해요 */
export type LayoutHistoryRow = { id: string; theme_id: string; saved_at: string; items: WidgetPlace[] };
/** 컬러 세트(모든 위젯 · 모든 테마가 같이 씀 · D3 6장) */
export type ColorSetRow = { id: string; name: string; colors: WidgetColors; ord: number };

/**
 * 위젯 안에 보일 것(F17 · X1-07) — 문이 **지금 보는 사람에게 맞춰** 붙여 줘요.
 * 그 사람이 못 읽는 앨범 사진은 빠지고, 디데이는 "손님에게 디데이 보이기"를 따라요. 주인 쪽이 아니면 cfg에는 가리키는 칸이 없어서
 * 화면은 늘 이 칸으로만 그려요.
 */
/** look = 골라 넣은 사진의 맞춤(앨범 통째로면 없음 → 예전처럼 꽉 채우기 · 가운데 위쪽) */
export type GalleryPhotoView = { img: ImageRef; cap: string; post: { board_id: string; id: string } | null; look?: { fit: "cover" | "contain"; zoom: number; x: number; y: number } };
export type DdayView = { id: string; name: string; since: string; line: string; photo: DdayPhoto };
/**
 * 캘린더(F17 ②): cal_photos = 앨범 태그에서 달마다 고를 사진(보는 사람이 읽을 수 있는 것만 · 차례대로 — 화면이 달마다 하나씩 돌려 씀) /
 * cal_months = 달마다 직접 넣은 사진 가운데 보는 사람이 읽을 수 있는 것("YYYY-MM" → 그림)
 */
/**
 * 투두 / 위시 위젯의 안(F18 ①) — 보는 사람이 그 게시판을 볼 수 있을 때만 문이 줘요(못 보면 null · D7 G6 · 9장 6번).
 * can_add = 새 항목 · 체크를 할 수 있나(그 게시판에 쓸 수 있는 사람 — todo.item).
 */
export type TodoWidgetView = {
  board: { id: string; name: string; mode: "todo" | "wish"; theme: string };
  open: number;
  done: number;
  items: { id: string; title: string; tags: string[]; link: boolean }[];
  can_add: boolean;
};
export type WidgetView = {
  slides?: BannerSlide[];
  photos?: GalleryPhotoView[];
  ddays?: DdayView[];
  cal_photos?: ImageRef[];
  cal_months?: Record<string, ImageRef>;
  /** 투두 / 위시 위젯(F18 ①) — null = 볼 수 있는 게시판이 없음 */
  todo?: TodoWidgetView | null;
  /** 브금 위젯의 따로 올린 판 사진(F18 ①) — 보는 사람이 읽을 수 있을 때만 */
  disc?: ImageRef | null;
  /** 배너창(F18 ②) — 모든 테마가 같이 쓰는 배너 목록 · 내 배너 */
  links?: LinkBannerItem[];
  my_banner?: MyBanner;
  /** 테마 위젯의 테마마다 사진(F18 ① 6장) — 보는 사람이 읽을 수 있는 것만 · { 테마 번호: 사진 + 보이는 모양 } */
  theme_pics?: Record<string, { img: ImageRef; fit: "cover" | "contain"; zoom: number; x: number; y: number }>;
  /** 대사 이미지의 그림(F19) — 보는 사람이 읽을 수 있을 때만(앨범 글이면 그 글을 읽을 수 있는 사람에게만) */
  quote_img?: ImageRef | null;
};

/** 문이 주는 위젯 한 줄(지운 칸은 안 나가요 · 주인 쪽이 아니면 cfg의 "가리키는 칸"을 뺌 — X1-07) */
export type WidgetItem = Omit<WidgetRow, "deleted_at" | "deleted_by"> & { view?: WidgetView };
/** list_widgets의 답 — manage = 이 사람이 서랍을 열 수 있나(넣어 둔 위젯까지 받았나) */
export type WidgetsResult = { theme_id: string; widgets: WidgetItem[]; manage: boolean };
export type LayoutHistoryItem = Omit<LayoutHistoryRow, "theme_id">;
export type ColorSetItem = ColorSetRow;

/** 캘린더 일정(D3 6장) — alarm = 알림(off 끔 · me 나만 · all 멤버에게도 — D5 15장 C `EVENT_ALERTS` · F17 ②에서 칸을 더함) */
export type CalendarEventRow = { id: string; name: string; start: string; end: string | null; color: number; alarm: "off" | "me" | "all"; by: string };
/** 일정 색 넷(CAL_COLORS)과 이름 — 홈 전체에 한 벌(D3 6장 "색마다 이름" · D5 15장 B calendar_colors) */
export type CalendarColorRow = { i: number; color: string; name: string };
/** 날짜에 붙인 스티커(날짜마다 하나 — 시안 8-7) · sticker = 기본 스티커 이름 또는 "u:<스티커 보관함 번호>"(D5 15장 C) */
/** 날짜 스티커 — size = 크기(%, 100 = 처음 크기) · x · y = 칸 안 자리(50 = 처음 자리 · 0 ~ 100) (확인 23-F17b 6장) */
export type CalendarStickerRow = { date: string; sticker: CalendarSticker | `u:${string}`; size: number; x: number; y: number };
/** 플래너의 이달 메모(D7 10장 ② · D8 — 달마다 따로 · 홈 전체에 한 벌 · 읽기는 일정과 같음) */
export type CalendarMemoRow = { month: string; body: string; updated_by: string; updated_at: string };
/**
 * 스티커 보관함(F17 ②에서 표를 만들고 F19 스티커 보관함 위젯이 같이 써요) — **테마마다 따로**(theme_id · 확정 2026-12-13 · D10-B12 190).
 * 캘린더 위젯은 지금 보는 테마의 보관함에서 골라요(날짜에 붙인 스티커는 홈 전체에 하나라 어느 테마에서나 보여요).
 * 그림은 직접 올린 꾸밈 그림(공개 통) 또는 앨범 글(그 글을 읽을 수 있는 사람에게만). 테마를 복사하면 같은 그림을 같이 가리켜요.
 */
export type StickerRow = { id: string; theme_id: string; img: ImageRef; name: string; ord: number; created_at: string };
/**
 * 붙인 스티커(F19 · 테마마다 — D3 6장 "어느 테마 · 어느 스티커 · 자리 · 크기 · 돌린 각 · 뒤집기 · 겹치는 차례").
 * x · y = 바탕화면 판 위의 자리(px · 왼쪽 위) · w = 폭(px · 높이는 그림 비율) · rot = 돌린 각(°) · z = 겹치는 차례(클수록 위).
 */
export type PlacedStickerRow = { id: string; theme_id: string; sticker_id: string; x: number; y: number; w: number; rot: number; flip: boolean; z: number; created_at: string };
/** 문이 주는 붙인 스티커 한 줄 — 그림은 보관함 스티커의 그림(보는 사람이 읽을 수 있는 것만 실어요) */
export type PlacedStickerItem = Omit<PlacedStickerRow, "theme_id" | "created_at"> & { img: ImageRef };
export type DdayRow = { id: string; name: string; since: string; line: string; ord: number };
/**
 * 배너창의 배너 한 줄(모든 테마가 같이 쓰는 기록 — D3 6장 · 00 문서 10-19 · F18 ②).
 * img = 배너 그림(직접 올린 꾸밈 그림만 · 없으면 글자 배너) · name = 이름 · url = 누르면 갈 주소(https만 · 비면 안 열림) · bc = 글자 배너 바탕색
 */
export type LinkBannerRow = { id: string; img: ImageRef | null; name: string; url: string; bc: string; ord: number; created_at: string };
/** 배너창 위젯이 받는 것 — 배너 목록 · 내 배너(손님도 읽어요 — 숨길 것 없음) */
export type LinkBannerItem = Omit<LinkBannerRow, "created_at">;

/** 가짜 자료 전체 = 서버 DB 흉내 */
export type FakeDb = {
  v: number;
  home_public: HomePublicRow;
  home_private: HomePrivateRow;
  members: MemberRow[];
  boards: BoardRow[];
  posts: PostRow[];
  post_secrets: PostSecretRow[];
  comments: CommentRow[];
  /** 메모 낱장(F9) */
  memo_entries: MemoEntryRow[];
  /** TRPG 로그 줄 · 로그 화자(F14 — D3 5-4) */
  log_lines: LogLineRow[];
  log_speakers: LogSpeakerRow[];
  /** 기억한 로그 글 모양(F14 고침 — 본인만) */
  log_styles: LogStyleRow[];
  /** 리플레이북 설정 묶음(F15 — 본인만) */
  book_presets: BookPresetRow[];
  post_links: PostLinkRow[];
  drafts: DraftRow[];
  files: FileRow[];
  calendar_events: CalendarEventRow[];
  /** 일정 색 · 날짜 스티커 · 이달 메모 · 스티커 보관함(F17 ②) */
  calendar_colors: CalendarColorRow[];
  calendar_stickers: CalendarStickerRow[];
  calendar_memos: CalendarMemoRow[];
  stickers: StickerRow[];
  /** 붙인 스티커(F19 · 테마마다) */
  placed_stickers: PlacedStickerRow[];
  ddays: DdayRow[];
  /** 배너창의 배너 목록(F18 ② — 모든 테마가 같이) */
  link_banners: LinkBannerRow[];
  themes: ThemeRow[];
  /** 위젯 · 지난 배치 · 컬러 세트(F16) */
  widgets: WidgetRow[];
  layout_history: LayoutHistoryRow[];
  color_sets: ColorSetRow[];
  member_secrets: MemberSecretRow[];
  invite_codes: InviteCodeRow[];
  reset_codes: ResetCodeRow[];
  /** 백업 기록 · 자동 백업 목록 · 공지를 읽은 표시(F21 ②) */
  backup_log: BackupLogRow[];
  auto_backups: AutoBackupRow[];
  notice_reads: NoticeReadRow[];
  /** 알림 · 알림 설정 · 기기 알림 기기 · 날마다 도는 일의 자리(F22) */
  notifications: NotificationRow[];
  notify_prefs: NotifyPrefsRow[];
  push_devices: PushDeviceRow[];
  job_state: JobStateRow;
  /** 관리 기록(B3 — 주인만 읽어요) */
  audit_log: AuditRow[];
  /** 메모 타래의 본 곳(B7 — 본인만 · 사람마다 "새 N") */
  memo_seen: MemoSeenRow[];
};

/* ── 문이 돌려주는 답 (화면이 받는 모양) ─────────────────── */

export type Fail = {
  ok: false;
  /**
   * notfound = 없는 것처럼(진짜 없는 것과 똑같은 답)
   * forbidden = 권한 없음(게시판 · 멤버 공개 글 — 화면이 보는 사람에 따라 로그인 / 권한 없음을 그림)
   * locked = 비밀번호를 풀어야 함(잠금 줄의 칸만 같이 옴)
   * blocked = 보이되 막힘(까닭 · 남은 횟수)
   * invalid = 값이 올바르지 않음(어느 칸인지)
   */
  error: "notfound" | "forbidden" | "locked" | "blocked" | "invalid";
  reason?: string;
  left?: number;
  fields?: string[];
  /** (invalid일 때) fields 가운데 "너무 길어서" 틀린 칸 — 빈 칸과 너무 긴 칸을 화면이 다른 글로 알려요(D9 3장 12번 · 백엔드 B6) */
  long?: string[];
  lock?: LockRow;
};
export type Ok<T> = { ok: true; data: T };
export type Result<T> = Ok<T> | Fail;

/** 지금 보는 사람 — 공동 작성자에게는 자기가 맡은 것만 알려 줘요 */
export type ViewerInfo = {
  id: string | null;
  role: Role;
  nickname: string | null;
  delegate: Record<DelegateKey, boolean>;
  keepLogin: boolean;
  /** 가입이 거절된 사람(권한은 승인 대기와 같아요 — 화면 글만 "가입이 어려워요") */
  rejected: boolean;
};

export type HomeInfo = Pick<HomePublicRow, "name" | "name_en" | "intro" | "join_mode" | "guest_calendar" | "guest_dday" | "motion_off" | "main_theme" | "join_q" | "age_on" | "age_text"> &
  Required<Pick<HomePublicRow, "logo" | "tab_icon" | "app_name" | "app_icon" | "search_open">>;

/* 계정 · 제어판 · 그림 · 알림 답의 모양은 typesAdmin.ts에(한 파일 500줄 안팎 — F23 가-10) */
export * from "./typesAdmin";
