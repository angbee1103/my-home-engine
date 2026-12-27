/**
 * 자료의 모양(이어서) — 계정 · 설치 · 제어판(멤버 · 내 정보 · 휴지통 · 백업 · 버전 · 공지) · 그림 · 알림의 답.
 * types.ts가 그대로 내보내요(`@/lib/data/types`에서 가져오면 돼요). F23 가-10에서 types.ts를 나눴어요.
 */

import type {
  BoardKind,
  CoBackupWhat,
  WorldJoinWhat,
  WorldPairWhat,
  NotifyKind,
  NotifyKindOptional,
  Role,
  Visibility,
} from "@/lib/config/keys";
import type { Blocks } from "@/lib/richtext/blocks";
import type { ImageRef } from "@/lib/media/refs";
import type { CardVersion } from "./card";
import type { PushService } from "./pushEndpoint";
import type { SortKey } from "./sort";
import type { AutoBackupRow, BackupLogRow, BoardRow, CalendarEventRow, CalendarStickerRow, DdayRow, DraftData, JoinMode, PostRow, ThemeRow } from "./types";

/* ── 계정 · 설치(F6) ─────────────────────────────────────── */

/** 로그인한 뒤 어디로 — in = 오려던 곳 / pending · rejected = 승인 대기 화면(비밀번호까지 맞았을 때만 — D2 2-3) */
export type SignInResult = { status: "in" | "pending" | "rejected" };

/** 내 가입 신청(승인 대기 · 거절된 본인에게만) */
export type MyApplication = { nickname: string; login_id: string; applied_at: string; state: "pending" | "rejected" };

/**
 * 홈이 설치를 마쳤나(D8 7-1 · X1-08). 누구나 물어요 — 답에는 이 한 칸뿐이에요.
 * ready = 보통 / setup = 주인이 없고 설치를 마친 적도 없음 / broken = 설치를 마쳤는데 주인 줄이 없음
 */
export type InstallState = { state: "ready" | "setup" | "broken" };

/** 연결 점검 한 줄(D8 7-2) — 설치 비밀 값을 맞힌 사람에게만 */
export type SetupCheck = { key: "db" | "storage" | "rls" | "usage"; ok: boolean; note: string };

/** 테마 목록(누구나) — main = 대표 테마 */
export type ThemesResult = { main: string; themes: ThemeRow[] };

/** 화면에 나가는 게시판(지운 때 · 지운 사람은 안 나가요) */
export type BoardItem = Omit<BoardRow, "deleted_at" | "deleted_by">;
/** 제어판의 게시판 한 줄(F20 ②) — 게시판 줄 + 그 안의 글 수(보는 사람이 읽을 수 있는 것만) */
export type AdminBoardItem = BoardItem & { count: number };

/* ── 제어판 › 멤버 · 내 정보(F21 ①) ─────────────────────── */

/**
 * 멤버 탭의 한 줄(D2 2장 · 4-7 — 주인 · "멤버 관리"를 맡은 공동 작성자만 받아요).
 * 비밀번호 · 가입 질문 답 · 다시 정하기 코드는 실리지 않아요.
 */
export type AdminMember = {
  id: string;
  nickname: string;
  login_id: string;
  role: "owner" | "co" | "member" | "world_only";
  joined_at: string | null;
  last_seen_at: string | null;
};

/** 가입 승인 카드 한 장(주인 · "가입 승인"을 맡은 공동 작성자만 — 답은 승인 · 거절이 끝나면 지워져요) */
export type PendingApplicant = {
  id: string;
  nickname: string;
  login_id: string;
  applied_at: string;
  answer: string | null;
  age_ok: boolean | null;
  /** 세계 초대 링크로 온 신청만 — 어느 세계 · 링크를 만든 사람(세계형을 끈 동안에는 이름 없이) */
  via?: { world: string | null; by: string | null }[];
};

/** 초대 코드 한 줄(주인 · "가입 방식"을 맡은 공동 작성자만) */
export type InviteItem = { code: string; made_at: string | null; expires_at: string | null; uses_left: number | null };

/** 가입 방식 탭(주인 · "가입 방식"을 맡은 공동 작성자만 · 가입 화면에 보이는 칸이라 값 자체는 누구나 읽어요 — get_home) */
export type JoinConfig = { mode: JoinMode; join_q: string; age_on: boolean; age_text: string; invites: InviteItem[] };

/**
 * 관리 기록 한 줄(주인만 · 25 문서 9장 ① — 백업 기록과 같은 모양의 목록).
 * by_name = 한 사람의 그때 닉네임 · target = 무엇에(그때의 이름 글자) · meta = 역할 바꾸기의 앞뒤 같은 덧붙임(코드 · 비밀번호는 없어요)
 */
export type AuditItem = { id: string; at: string; by_name: string | null; action: string; target: string | null; meta: Record<string, unknown> };

/** 내 정보(본인만) */
export type MyAccount = { nickname: string; login_id: string; role: Role };

/** 읽을 수 있는 글(찾기용 글 · 지운 칸은 안 나가요) */
export type PostItem = Omit<PostRow, "search_text" | "deleted_at" | "deleted_by"> & {
  author_name: string | null;
  /** 쓴 사람이 주인인가(권한 함수가 씀 — 공동 작성자는 주인의 글을 못 지움) */
  author_is_owner: boolean;
  /** 이 글은 읽을 수 있게 열려 온 글이에요(잠금 줄과 가르는 표시) */
  open: true;
  /** 목록의 본문 미리보기(꾸밈 뺀 글자 · 포스팅) */
  excerpt: string;
  /** 댓글 수(게시판 댓글이 꺼져 있으면 null — 댓글 칸이 안 보여요) */
  comment_count: number | null;
  /**
   * 앨범 묶음(F8): 이 칸에 함께 보이는 사진들(묶음 안의 차례 · **보는 사람이 읽을 수 있는 것만**).
   * 목록에서는 묶음이 1번 사진 한 칸이라 그 칸의 사진들 · 글 하나를 받을 때는 그 묶음의 사진들. 묶음이 아니면 없음.
   */
  group_ids?: string[];
  /**
   * 메모 타래(F9): 낱장 수 · 마지막 낱장의 때 · 내가 아닌 사람이 쓴 낱장의 때(목록의 "새 N" — 마지막 MEMO_NEW_SCAN개)
   * · 내가 이 타래를 어디까지 봤나(seen — 백엔드 B7).
   * 타래를 읽을 수 있는 사람에게만 실려요(잠금 줄에는 없음).
   */
  memo?: MemoInfo;
};

/**
 * seen = 이 사람의 본 곳(사람마다 · 서버 칸 — 25 문서 3장 B7 조각). 승인된 사람(can memo.seen)에게만 실려요:
 * 본 적이 없는 타래는 "승인한 때"(그 뒤에 남이 이은 낱장이 새것). 칸이 없으면(손님 쪽) 화면이 그 기기에 둔 본 곳을 써요.
 */
export type MemoInfo = { count: number; last_at: string | null; others: string[]; seen?: string };

/**
 * 잠금 줄(D3 13장 ② · 16장 C) — 칸이 정해져 있어요.
 * 비밀번호 글 = id · vis · title · created_at / 멤버 공개 글 = id · vis 만.
 */
export type LockRow =
  | { lock: "password"; id: string; vis: "password"; title: string; created_at: string }
  | { lock: "member"; id: string; vis: "member" };

export type ListRow = PostItem | LockRow;

export type ListPostsResult = {
  rows: ListRow[];
  /** 지금 거른 것(검색 · 태그)의 줄 수 = 쪽 번호의 바탕 */
  total: number;
  /** "전체 N" = 거르지 않았을 때 목록에 나오는 줄(읽을 수 있는 글 + 잠금 줄) */
  all: number;
  /** 문이 실제로 쓴 정렬(이 게시판에 없는 정렬을 보내면 처음 값) */
  sort: SortKey;
  page: number;
  pages: number;
  per: number;
  /** 읽을 수 있는 글에서만 센 태그 */
  tags: { name: string; count: number }[];
  /** 투두 / 위시(F9): 할 일 · 완료 개수(검색 · 태그와 상관없이 지금 개수 — 투두 위젯의 "남은 N"과 같은 숫자 · D4 4-6) */
  counts?: { open: number; done: number };
  /** 메모(F9): 이 사람이 읽을 수 있는 "맨 앞 고정" 타래 수(새 메모의 "(N/MEMO_PIN_MAX)") */
  pins?: number;
  /** TRPG 세션(F13): 읽을 수 있는 세션에서만 센 값(잠긴 세션의 룰 · 시간은 안 보냄) */
  session?: SessionSummary;
};

/**
 * TRPG 세션 목록의 머리 값(시안 9-1) — 읽을 수 있는 세션에서만 셈.
 * rules = 룰 줄(RULE) · all_min = 전체 플레이 시간 ·
 * max_min = 가장 긴 세션(플레이리스트의 막대 바탕)
 */
export type SessionSummary = { rules: { name: string; count: number }[]; all_min: number; max_min: number };

export type PostDetail = PostItem & {
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
  /** 연관 포스트 — 보는 사람이 읽을 수 있는 글만(D7 G7) · 쓴 사람이 정한 순서 */
  related: LinkedPost[];
  /**
   * 프로필(F10): 다른 버전 · 로그 탭의 글 — 양쪽을 다 읽을 수 있을 때만 줄이 실려요(D7 G7).
   * 다른 버전 = 이 카드와 이어진 카드(이 카드 먼저 · 이은 차례) · 로그 = 쓴 사람이 정한 차례
   */
  card?: { versions: CardVersion[]; logs: LinkedPost[] };
};

/** 이어진 글 한 줄(연관 포스트 · 찾는 창) — 제목 · 첫 태그 · 날짜만 */
export type LinkedPost = { id: string; board_id: string; title: string; tag: string | null; created_at: string };

export type CommentItem = {
  id: string;
  post_id: string;
  parent_id: string | null;
  /** 멤버면 닉네임, 손님이면 이름 + 늘 손님 표시, 나간 사람이면 null */
  name: string | null;
  guest: boolean;
  /** 권한 함수에 넘길 칸 */
  author_id: string | null;
  author_is_owner: boolean;
  body: string;
  photo: ImageRef | null;
  created_at: string;
  edited: boolean;
};

export type TrashItem = {
  id: string;
  kind: "post" | "comment" | "board" | "memo_entry" | "widget" | "world";
  label: string;
  deleted_at: string;
  deleted_by_name: string | null;
  days_left: number;
  /** 권한 함수에 넘길 칸 */
  deleted_by: string | null;
  author_id: string | null;
  author_is_owner: boolean;
  vis?: Visibility;
  board_deleted?: boolean;
  /** 세계 줄: 준비 중인 채로 지웠나 */
  prep?: boolean;
  /** 주인에게만: 비공개 글 표시 */
  private_mark?: boolean;
  /** 글 · 낱장 · 댓글이 있던 게시판의 종류(휴지통 "종류" 칸 · 거르기 — F21 ②) · 게시판 줄은 그 게시판의 종류 */
  post_kind?: BoardKind | null;
  /** 있던 게시판의 이름 — 보는 사람이 그 게시판을 볼 수 있을 때만(못 보면 null · F21 ②) */
  board_name?: string | null;
  /** 게시판 줄: 그 안의 글 수(보는 사람이 읽을 수 있는 글만 셈) */
  post_count?: number;
};

/** 쓰던 글을 저장할 때 화면이 보내는 것(문이 값을 다시 검사해요) */
export type DraftInput = { title?: unknown; vis?: unknown; tags?: unknown; body?: unknown; blocks?: unknown; posting?: unknown; memo?: unknown; card?: unknown };

/** 메모 낱장 한 장(타래를 읽을 수 있는 사람에게만 — 쓴 때 차례) */
export type MemoEntryItem = {
  id: string;
  post_id: string;
  /** 쓴 사람 닉네임(나간 사람이면 null) */
  name: string | null;
  author_id: string | null;
  author_is_owner: boolean;
  /** 타래의 첫 메모(따로 못 지움) */
  first: boolean;
  body: Blocks;
  photos: ImageRef[];
  bg: string | null;
  created_at: string;
  edited: boolean;
};

/* ── 그림 (F4 · D8 3장) ─────────────────────────────────── */

/**
 * 그림이 닿는 사람의 넓이 — 앨범 사진(게시판의 "볼 수 있는 사람"과 글의 공개 범위 가운데 좁은 쪽)과
 * 그림을 붙일 곳을 견줘서, 좁게 열린 사진을 고르면 한 줄로 알려요(D4 3-11).
 */
export type Reach = "all" | "member" | "co" | "password" | "private";

/** 앨범에서 고르기의 한 칸 — 내가 읽을 수 있는 앨범 사진만 와요 */
export type AlbumPhoto = { post_id: string; title: string; reach: Reach; w: number; h: number; url: string; created_at: string };
export type AlbumPhotoPage = { rows: AlbumPhoto[]; page: number; pages: number; total: number };

/** 그림 한 장의 보기 주소(비공개 통이면 잠깐 쓰는 주소 — D8 3-3) */
/** video = 영상 파일일 때만 true — 파일 이름은 폰에서 고르면 .mp4가 없을 수 있어서 이름으로 가리지 않아요(2026-12-28) */
export type ImageUrl = { url: string; w: number; h: number; name: string; video?: true };

/** 올리기 첫 걸음의 답(D8 3-2 1번 — 임시 자리의 올리기 주소) */
export type UploadTicket = { upload_id: string; put_url: string };
/** 올리기 끝 — 서버가 진짜 내용을 확인한 파일 */
export type UploadDone = { ref: ImageRef; w: number; h: number; type: string; bytes: number };

/** 쓰던 글 · 고치던 내용 한 벌(본인에게만 나가요) */
export type DraftItem = { board_id: string; post_id: string | null; data: DraftData; saved_at: string };

/** 일정 목록 — 만든 사람 번호(by)는 싣지 않아요(D7 H12) */
export type CalendarResult = { visible: boolean; events: CalendarEventItem[] };
/** 캘린더 한 달에 보일 일정 한 줄(만든 사람 번호는 안 실어요) */
export type CalendarEventItem = Omit<CalendarEventRow, "by">;
/**
 * calendar_month의 답(F17 ②).
 * visible = 이 사람이 일정을 볼 수 있나(멤버부터 · "손님에게 일정 보이기"를 켜면 누구나 — D3 6장 · D4 5-5).
 * 못 보면 events · stickers는 빈 목록 · memo는 null · colors의 이름은 빈 글자(색은 공휴일 칸에도 써서 줘요).
 * anns = 그달의 디데이 기념일 — "손님에게 디데이 보이기"를 따라요(캘린더 스위치와 따로 · D7 H2 · H3).
 */
export type CalendarMonth = {
  ym: string;
  visible: boolean;
  manage: boolean;
  events: CalendarEventItem[];
  stickers: CalendarStickerRow[];
  /**
   * 그달 날짜에 붙인 "내 스티커"(u:)의 그림 — 보관함이 테마마다라서(D10-B12 190) 다른 테마의 보관함 스티커도 그릴 수 있게 같이 줘요.
   * 보는 사람이 읽을 수 있는 것만(stickers에 남은 u: 줄과 같은 것).
   */
  mine: StickerItem[];
  memo: string | null;
  anns: { date: string; name: string }[];
  colors: { color: string; name: string }[];
};
/** calendar_sticker_days의 답 — 그달에 붙인 스티커만(일정 · 메모 · 이름 없음). 이 위젯이 "모두에게"가 아니고 일정도 못 보면 빈 목록 */
export type CalendarStickerDays = { ym: string; stickers: CalendarStickerRow[]; mine: StickerItem[] };
export type StickerItem = { id: string; name: string; img: ImageRef };
export type DdayResult = { visible: boolean; ddays: DdayRow[] };

/* ── 제어판 › 휴지통 · 백업 · 버전 · 공지 (F21 ②) ───────────── */

/** 백업 탭에 보이는 것(backup.create · 기록은 backup.log) */
export type BackupStatus = {
  last_at: string | null;
  remind: boolean;
  /** 크기 짐작 — 사진은 주소만 / 사진 원본까지 / 영상을 뺀 원본까지 */
  size: { base: number; photos: number; videos: number; photo_n: number; video_n: number };
  log: { id: string; at: string; by_name: string | null; what: BackupLogRow["what"] }[];
  auto: AutoBackupRow[];
};
/** 홈 백업 파일의 겉봉(D5 4-1 · 15장 A · X1-03 도장) */
export type BackupManifest = {
  magic: string;
  kind: "backup";
  spec: string;
  engine_min: string;
  made_with: string;
  made_at: string;
  title: string;
  home_id: string;
  counts: { boards: number; posts: number; photos: number; themes: number; members: number; /** 세계형을 쓰는 홈만 */ worlds?: number };
  files: { id: string; path: string; type: string; bytes: number; sha256: string }[];
  seal: string;
};
/** 백업 파일의 자료 묶음 — 표 이름(D5 15장 B) → 줄 목록 */
export type BackupData = Record<string, unknown>;
export type BackupMade = { manifest: BackupManifest; data: BackupData; files: { id: string; path: string; type: string; bytes: Uint8Array }[] };
/**
 * 서버 문 backup_make의 답(백엔드 B15) — 자료 묶음 · 사진 원본은 몸이 아니라 **잠깐 쓰는 주소**로 와요(서버 함수의 몸 한도 4.5MB).
 * 브라우저 쪽 문(lib/data/server/backup.ts)이 받아 BackupMade(가짜 문과 같은 모양)로 바꿔요. manifest.files는 비어 있고 브라우저가 채워요.
 */
export type BackupMadeLinks = { manifest: BackupManifest; data_url: string; files: { id: string; path: string; type: string; bytes: number; url: string }[] };
/** 가져오기 전 요약(D5 8-6 · X1-10 · 8-3 글쓴이) */
export type BackupPreview = {
  title: string;
  made_at: string;
  made_with: string;
  counts: BackupManifest["counts"];
  same_home: boolean;
  /** 다른 홈의 파일을 주인이 가져올 때 글쓴이를 이어 줄 사람(아이디 · 닉네임 · 글 수) */
  link_people: { login_id: string; nickname: string; posts: number }[];
  /** 다른 홈 · 공동 작성자가 가져오면 글쓴이는 비워요 */
  authors_kept: boolean;
  /** 바꾸기 · 되돌리기 때: 그사이 좁힌 글 · 게시판이 예전 범위로 돌아가는 수 / 지금 휴지통에서 사라지는 수(X1-10) */
  widen_back: number;
  trash_gone: number;
  /** 빼고 가져올 것(모르는 표 · 줄 · 칸) */
  skipped: number;
  /** 원본이 없어 빈칸으로 보일 사진 수 */
  missing_photos: number;
};
export type VersionInfo = { engine: string; latest: string | null; latest_note: string | null; installed_at: string | null; guide_url: string | null };
export type NoticeItem = { id: string; tag: "sec" | "info"; date: string; title: string; body: string; read: boolean };
/** 연결 점검 한 줄(D8 7-2) — n = 며칠 전(null = 아직 없음) · 꺼진 표 수 / used · limit = 쓴 양과 한도(바이트) · fake = 가짜 자료라 아직 돌지 않는 일 */
/**
 * 연결 점검의 한 줄(D8 7-2 · 백엔드 B14). key마다 쓰는 칸:
 * - db · r2: state만(r2가 안 되면 why — 값이 빔 · 쓰기 · 읽기 · 보안 연결(새 저장소 계정의 인증서 대기일 수 있음))
 * - backup · auto: n = 며칠 전(없으면 null) / rls: n = 잠금 규칙이 꺼진 표 수
 * - daily: n = 마지막으로 끝까지 돈 지 며칠(없으면 null) · fails = 지난번에 실패한 일 이름 · fake = 가짜 자료(날마다 도는 일이 없음)
 * - usage(사진 저장 공간) · dbsize(DB 크기): used · limit(바이트)
 */
export type HealthKey = "db" | "r2" | "backup" | "rls" | "daily" | "auto" | "usage" | "dbsize";
/** 날마다 도는 일의 이름 — backup = 주마다 자동 백업(백엔드 B15) */
export type DailyStep = "trash" | "expired" | "old_rows" | "files" | "notes" | "notice" | "backup";
export type HealthRow = {
  key: HealthKey;
  state: "ok" | "warn";
  n?: number | null;
  used?: number;
  limit?: number;
  fake?: boolean;
  why?: "missing" | "write" | "read" | "cert";
  fails?: DailyStep[];
};

/**
 * [시험 알림 보내기]의 답(연결 점검 칸 · 주인만 · 29 문서 4장 5번) — 이 기기의 기기 알림 서비스가 뭐라고 했나.
 * off = 이 기기는 기기 알림을 안 켬 · ok = 받음 · gone = 이제 없는 기기(404 · 410 — 서버의 줄도 지움) ·
 * refused = 거절(그 밖의 숫자) · unreached = 서비스에 못 닿음(why = 오류의 짧은 이름) · fake = 가짜 자료라 안 보냄
 */
export type PushTestView =
  | { state: "off" }
  | { state: "fake" }
  | { state: "ok" | "gone" | "refused" | "unreached"; service: PushService; status: number | null; why: string | null; tries: number };

/* ── 알림(F22) — 화면이 받는 모양 ─────────────────────────── */

/**
 * 알림 창의 한 줄. 문이 그때의 권한으로 채워요: 볼 수 없게 된 글이면 gone = true · title = null · to = null(눌러도 안 가요).
 * where = 어디(게시판 이름 · "캘린더" · "제어판" — 볼 수 있을 때만) · who / whom = 닉네임(나갔으면 null — 화면이 "나간 멤버").
 */
export type NotifyItem = {
  id: string;
  kind: NotifyKind;
  count: number;
  at: string;
  read: boolean;
  gone: boolean;
  title: string | null;
  where: string | null;
  who: string | null;
  whom: string | null;
  what: CoBackupWhat | WorldJoinWhat | WorldPairWhat | null;
  pct: number | null;
  to: NotifyTarget | null;
};
/** 알림을 누르면 가는 곳(주소는 화면이 lib/routes로 만들어요) */
export type NotifyTarget =
  | { t: "post"; board: string; post: string; entry?: string | null; comments?: boolean }
  | { t: "day"; date: string }
  | { t: "admin"; section: "members" | "trash"; tab: string }
  | { t: "world"; board: string; world: string }
  | { t: "room"; board: string; world: string; room: string };
export type NotifyPage = { items: NotifyItem[]; total: number; page: number; pages: number; unread: number };
/** 메뉴줄 종 모양의 숫자 — site가 꺼져 있으면 숫자를 안 보여요(목록에는 그대로 쌓임 — D8 4-1) */
export type NotifyCount = { unread: number; site: boolean };
/** 알림 설정 창이 받는 것 — 이 사람에게 오는 종류만 · 이 기기의 기기 알림이 켜져 있나 */
export type NotifyPrefsView = {
  kinds: { key: NotifyKindOptional; on: boolean }[];
  /** 늘 오는 종류(끌 수 없음 · backup_due는 백업 탭의 스위치) */
  always: NotifyKind[];
  backup_due: { on: boolean; can_switch: boolean } | null;
  site: boolean;
  push_here: boolean;
  push_devices: number;
  dnd: { on: boolean; from: string; to: string };
  /**
   * 기기 알림의 공개 열쇠(VAPID 공개 쪽 · base64url — 브라우저가 구독할 때 써요 · 공개해도 되는 값). 비밀 쪽은 서버만.
   * 가짜 자료는 null(실제로 보내지 않아요 — 이 기기의 주소 흉내만 · B13).
   */
  push_key: string | null;
};
