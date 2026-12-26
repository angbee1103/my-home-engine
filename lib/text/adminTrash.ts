/**
 * 제어판 › 휴지통 · 백업 · 버전 · 공지 · 내 정보의 "내가 지운 것" · 홈 첫 화면의 보안 공지 띠 화면 글(F21 ② · 시안 12-7 · 12-8 그대로 —
 * 시안의 예시 이름 · 크기 · 날짜 · "(시안)" 알림은 뺐어요). 시안에 없는 문구(휴지통에 있는 것은 안 들어감 · 글쓴이를 이어 줄 사람 · 되돌리기 요약 두 줄 · 자동 백업 · 연결 점검에 더한 세 줄 · 보안 공지 띠 · 내가 지운 것 목록)는 설계 기록(D5 · D8 · X1)대로예요.
 * 엔진 이름은 상수(ENGINE_NAME)에서 · 숫자는 설정값 파일에서.
 */

import { ENGINE_NAME } from "@/lib/config/keys";
import { AUTO_BACKUP_KEEP, BACKUP_REMIND, PUSH_TEST, TRASH_DAYS } from "@/lib/config/limits";
import type { BoardKind } from "@/lib/config/keys";
import { josa, withJosa } from "./josa";

/** 휴지통 줄의 종류 이름(시안 TR0 — 글 · 사진 · 댓글 · 게시판 · 위젯 · 세션 · 메모 · 페어 · 프로필 · 할 일) */
export const TRASH_KIND: Record<BoardKind, string> = { posting: "글", album: "사진", memo: "메모", pair: "페어", card: "프로필", todo: "할 일", session: "세션", world: "세계" };

export const ADMIN_TRASH = {
  tabs: { trash: "휴지통", backup: "백업", ver: "버전 · 공지" },
  tabList: "휴지통 · 백업 탭",
  failed: "하지 못했어요 · 다시 해 주세요",
  cancel: "취소",
  descCo: (all: boolean, backup: boolean) =>
    (all ? "모든 사람이 지운 것을 볼 수 있어요(주인이 맡김)." : "내가 지운 것만 보여요.") +
    (backup ? (all ? "" : " 휴지통 비우기는 \"모든 사람의 휴지통\"도 맡았을 때 해요.") : " 백업 · 휴지통 비우기는 주인만 해요."),

  /* ── 휴지통 탭 ── */
  trash: {
    filter: "종류로 거르기",
    filters: { all: "전체", post: "글", photo: "사진", comment: "댓글", board: "게시판", other: "그 밖" },
    empty: "휴지통이 비었어요",
    table: "휴지통",
    cols: { pick: "고르기", kind: "종류", title: "제목", board: "게시판", by: "지운 사람", at: "지운 날", left: "남은 날" },
    kind: { comment: "댓글", board: "게시판", memo_entry: "메모", widget: "위젯", world: "세계" },
    boardTitle: (name: string, n: number) => `${name} · 글 ${n}개`,
    priv: " · 비공개",
    left: (n: number) => `${n}일 남음`,
    noBoard: "—",
    gone: "나간 멤버",
    pickOf: (t: string) => `${t} 고르기`,
    pickPage: "이 쪽 모두 고르기",
    unpickPage: "이 쪽 고르기 풀기",
    restore: (n: number) => `되살리기 ${n}개`,
    purge: (n: number) => `영구 삭제 ${n}개`,
    total: (mine: boolean, n: number) => `${mine ? "내가 지운 것 " : ""}${n}개 · ${TRASH_DAYS}일이 지나면 저절로 영구 삭제돼요`,
    emptyBtn: "휴지통 비우기",
    emptyTitle: "휴지통을 비울까요?",
    emptyBody: (n: number) => `휴지통의 ${n}개가 모두 영구 삭제돼요. 되돌릴 수 없어요.`,
    emptyCoBoards: "지운 게시판은 주인만 영구 삭제할 수 있어서 남아요.",
    emptyWord: "비우기",
    emptied: (n: number) => `휴지통을 비웠어요 · ${n}개`,
    emptiedKept: (n: number) => `휴지통을 비웠어요 · ${n}개 · 지운 게시판은 남겨 뒀어요`,
    purgeTitle: (n: number) => `${n}개를 영구 삭제할까요?`,
    purgeBody: "휴지통에서도 사라지고 되돌릴 수 없어요. 사진은 저장소에서도 지워져요.",
    purgeOk: "영구 삭제",
    purged: (n: number) => `${n}개를 영구 삭제했어요`,
    restored: (n: number) => `${n}개를 되살렸어요 · 원래 자리로 돌아갔어요`,
    restoredBoard: (n: number) => `${n}개를 되살렸어요 · 게시판은 메뉴 맨 아래로 돌아왔어요`,
    boardFirst: "게시판이 휴지통에 있어요 · 게시판부터 되살려요",
    boardSkip: (n: number) => (n ? `${n}개를 되살렸어요 · ` : "") + "지운 게시판은 게시판 권한을 맡은 사람만 되살려요",
    coNoPurgeBoard: "지운 게시판은 주인만 영구 삭제해요",
    coNoPurgeWorld: "지운 세계는 주인만 영구 삭제해요",
    pages: "쪽",
  },

  /* ── 백업 탭 ── */
  backup: {
    card: "홈 전체 백업",
    never: "아직 만든 백업이 없어요. 한 달에 한 번은 권해요.",
    last: (date: string, days: number) => (days === 0 ? `마지막 백업 ${date} · 오늘` : `마지막 백업 ${date} · ${days}일 전이에요.${days > BACKUP_REMIND.months * 30 - 5 ? " 한 달에 한 번은 권해요." : ""}`),
    photos: "사진 원본도 넣기",
    videos: "영상도 넣기",
    videosHint: "영상은 크기가 커서 빼고 만들 수 있어요. 빼면 영상 칸은 주소만 들어가요.",
    sizeAddr: (mb: string) => `약 ${mb} (사진은 주소만)`,
    sizeAll: (size: string, n: number) => `약 ${size} (사진 원본 ${n.toLocaleString("ko-KR")}장 포함)`,
    sizeNoVideo: (size: string, n: number, v: number) => `약 ${size} (사진 원본 ${n.toLocaleString("ko-KR")}장 포함 · 영상 ${v}개 뺌)`,
    make: "백업 파일 만들기",
    makeHint: "글 · 댓글 · 설정 · 테마 · 멤버 이름 · 아이디가 들어가요. 비공개 글도 들어가요(만들 때 한 번 더 알려요). 계정 비밀번호 · 키는 안 들어가고, 글 비밀번호는 되돌려 읽을 수 없는 모양(해시)으로만 들어가요. 파일은 직접 보관해요(다른 곳으로 옮길 때도 이 파일).",
    makeTitle: "백업 파일을 만들까요?",
    makeBody: (co: boolean) => `이 파일에는 비공개 글도 들어가요. 파일만 있으면 누구나 열어 볼 수 있으니 안전한 곳에 보관해 주세요. 누가 언제 만들었는지 기록에 남아요${co ? " · 주인에게 알림이 가요." : "."}`,
    /** 세계형 게시판이 있는 홈에만 */
    makeWorld: "세계의 대화도 모두 들어가요 — 비공개 대화방 · 귓속말 · GM만 보는 글까지요.",
    makeTrash: "휴지통에 있는 것은 들어가지 않아요.",
    makeOk: "만들기",
    made: (name: string) => `${name}${josa(name, "을/를")} 내려받아요`,
    madeCo: (name: string) => `${name}${josa(name, "을/를")} 내려받아요 · 주인에게 알림이 가요`,
    remind: "한 달마다 백업 알려 주기",
    log: "백업 기록",
    logEmpty: "아직 기록이 없어요",
    logWhat: { make: "만들기", import_merge: "가져오기 (더하기)", import_replace: "가져오기 (바꾸기)", restore: "직전 백업으로 되돌리기" },
    logHint: "누가 언제 만들고 가져왔는지 남아요. 공동 작성자가 백업을 만들면 주인에게 알림이 가요.",
    gone: "나간 멤버",

    importCard: "백업 가져오기",
    importHint: "새로 설치한 홈으로 옮기거나, 망가진 홈을 되돌릴 때 써요.",
    pick: "백업 파일 고르기",
    picking: "파일을 살펴보는 중이에요…",
    openFail: {
      size: "파일이 너무 커요",
      format: "백업 파일(.zip)이 아니거나 망가진 파일이에요",
      magic: "이 홈 엔진의 백업 파일이 아니에요",
      data: "파일 안의 자료를 읽을 수 없어요",
      engine: "이 파일은 더 새 엔진에서 만들어져서 열 수 없어요",
    },
    sumLine: (c: { boards: number; posts: number; photos: number; themes: number; members: number }, made: string) =>
      `${ENGINE_NAME} ${made} · 게시판 ${c.boards} · 글 ${c.posts.toLocaleString("ko-KR")} · 사진 ${c.photos.toLocaleString("ko-KR")} · 테마 ${c.themes} · 멤버 ${c.members}`,
    madeAt: (date: string) => `${date}에 만든 파일`,
    sameHome: "이 홈에서 만든 파일이에요.",
    otherHome: "다른 홈에서 만든 파일이에요(또는 도장이 없거나 맞지 않아요).",
    linkTitle: "글쓴이를 이어 줄 사람",
    linkRow: (id: string, nick: string, n: number) => `${id} · ${nick} · 글 ${n}개`,
    linkNone: "같은 아이디로 승인된 사람이 없어서, 글은 모두 \"나간 멤버\" 글로 들어와요.",
    linkCo: "공동 작성자가 다른 홈의 파일을 가져오면 글쓴이는 비워 둔 채 들어와요(주인이 가져올 때만 이어요).",
    skipped: (n: number) => `빼고 가져올 것 ${n}개(이 홈에서 읽을 수 없는 줄)`,
    badFiles: (n: number) => `파일 ${n}개는 받을 수 없는 형식이라 뺐어요`,
    missing: (n: number) => `사진 ${n}장은 이 홈의 저장소에 없어서 빈칸으로 보여요`,
    how: "가져오는 방법",
    modes: { merge: "지금 홈에 더하기", replace: "지금 홈을 바꾸기" },
    mergeTxt: "같은 글은 건너뛰고 없는 것만 더해요. 설정 · 테마는 지금 것을 그대로 둬요. 역할 · 맡기기 값 · 주인도 그대로예요.",
    replaceTxt: "지금 홈의 글 · 설정 · 테마가 모두 파일 내용으로 바뀌어요. 멤버 계정 · 역할 · 맡기기 값 · 주인은 그대로예요(파일로는 바뀌지 않아요).",
    widenBack: (n: number) => `그사이 좁힌 글 · 게시판 ${n}개가 예전 범위로 돌아가요.`,
    trashGone: (n: number) => `지금 휴지통에 있는 ${n}개는 사라져요.`,
    afterReplace: "가입 방식 · 연령 안내 · 손님에게 보이기 · 맡기기는 파일로 옮겨지지 않아요. 옮긴 홈이면 다시 정해 주세요.",
    go: "가져오기",
    stop: "그만두기",
    importTitle: (merge: boolean) => (merge ? "백업 파일을 지금 홈에 더할까요?" : "지금 홈을 백업 파일로 바꿀까요?"),
    importBody: (home: string) => `가져오기 전에 지금 홈을 "가져오기 직전 백업"으로 저절로 남겨요. 계속하려면 홈 이름 "${home}"${josa(home, "을/를")} 써 주세요.`,
    imported: "가져왔어요 · 가져오기 전 홈은 \"가져오기 직전 백업\"으로 남겨 뒀어요",
    narrowed: (n: number) => `글 ${n}개는 게시판이 전보다 넓게 열려 있어서 좁혀서 가져왔어요`,

    autoTitle: "자동 백업",
    autoHint: `자동 백업은 내려받을 수 없고 되돌리기만 돼요. 사진 원본은 들어 있지 않아요. 가져오기 직전 · 업데이트 직전 · 일주일마다 저절로 남고, ${AUTO_BACKUP_KEEP.maxAgeDays}일이 지나면 지워져요.`,
    autoEmpty: "아직 자동 백업이 없어요",
    autoKind: { before_import: "가져오기 직전", weekly: "일주일마다", before_update: "업데이트 직전" },
    autoRow: (date: string, kind: string, size: string) => `${date} · ${kind} · ${size}`,
    restore: "직전 백업으로 되돌리기",
    restoreBtn: "되돌리기",
    restoreOf: (date: string) => `${date} 자동 백업으로 되돌리기`,
    restoreTitle: (date: string) => `${date} 백업으로 되돌릴까요?`,
    restoreBody: (home: string) => `지금 홈의 글 · 설정 · 테마가 그때 모습으로 바뀌어요. 되돌리기 전 모습도 "가져오기 직전 백업"으로 남겨요. 계속하려면 홈 이름 "${home}"${josa(home, "을/를")} 써 주세요.`,
    restored: "되돌렸어요 · 되돌리기 전 모습은 \"가져오기 직전 백업\"으로 남겨 뒀어요",
  },

  /* ── 버전 · 공지 탭 ── */
  ver: {
    card: "버전",
    engine: "엔진",
    engineV: (v: string) => `${ENGINE_NAME} ${v}`,
    latest: "새 버전",
    latestV: (v: string, sec: boolean) => `${v}${sec ? " · 보안 고침" : ""}`,
    upToDate: "지금이 새 버전이에요",
    installed: "설치한 날",
    guide: "업데이트 방법 (가이드)",
    guideSoon: "가이드는 사용 가이드 단계에서 생겨요",
    copyErr: "오류 정보 복사",
    copied: "오류 정보를 복사했어요 · 문의할 때 붙여 넣어요(비밀번호 · 키는 안 들어가요)",
    copyFail: "복사하지 못했어요 · 이 브라우저에서는 복사를 쓸 수 없어요",
    check: "연결 점검",
    checkNow: "지금 점검하기",
    checking: "점검하는 중이에요…",
    rows: {
      db: "DB 연결 (Supabase pooler 주소)",
      r2: "사진 저장소 (R2)",
      backup: "마지막 백업",
      rls: "보안 규칙(RLS) 꺼진 표",
      daily: "날마다 하는 정리",
      auto: "자동 백업",
      usage: "사진 저장 공간 (R2)",
      dbsize: "DB 크기 (Supabase)",
    },
    /** 사진 저장소가 안 될 때의 까닭(B14 — 새 저장소 계정은 인증서가 늦게 붙어요 · 설치 가이드 재료) */
    r2Why: {
      missing: "값이 비어 있어요 · Vercel 환경 값의 R2 계정 번호 · 열쇠 · 통 이름 둘을 봐 주세요",
      write: "쓰지 못했어요 · 열쇠 · 통 이름을 봐 주세요",
      read: "다시 읽지 못했어요 · 잠시 뒤 다시 점검해 주세요",
      cert: "보안 연결을 못 했어요 · 새로 만든 저장소 계정이면 인증서가 붙을 때까지(길면 하루) 기다렸다 다시 점검해 주세요",
    },
    dailyFails: (names: string) => `덜 된 일: ${names} · 내일 다시 해요`,
    dailyNever: "아직 한 번도 안 돌았어요 · 홈을 열면 아침 무렵에 돌아요",
    dailyStep: { notes: "알림", trash: "휴지통 정리", expired: "만료 정리", old_rows: "오래된 기록", files: "파일 정리", backup: "자동 백업", notice: "공지 읽기" },
    dbsizeWarn: (pct: number) => `${pct}%를 썼어요 · 무료 DB는 넘으면 쓰기가 막혀요. 오래된 로그 · 세션을 정리하거나 유료 요금제를 봐 주세요.`,
    dbBar: "DB 쓴 양",
    /** 시험 알림 보내기(주인만 · 2026-12-27 · 29 문서 4장 5번) — 지금 이 기기로 보내고 서비스의 답을 한 줄로 */
    pushTest: {
      button: "시험 알림 보내기",
      sending: "보내는 중이에요…",
      row: "시험 알림 (이 기기)",
      service: { google: "구글", apple: "애플", mozilla: "모질라", windows: "윈도우", other: "알림 서비스" },
      ok: (s: string, status: number, tries: number) => `${withJosa(s, "이/가")} 받았어요 (${status}${tries > 1 ? ` · ${tries}번째에` : ""}) · 곧 이 기기에 떠요`,
      gone: (s: string, status: number) => `${withJosa(s, "이/가")} 이제 없는 기기라고 했어요 (${status}) · 알림 설정 › 받는 방법에서 다시 켜 주세요`,
      refused: (s: string, status: number) => `${withJosa(s, "이/가")} 거절했어요 (${status})`,
      unreached: (s: string, why: string) => `${s}에 닿지 못했어요 (${why})`,
      off: "이 기기는 기기 알림을 안 켰어요 · 알림 설정 › 받는 방법에서 켜 주세요",
      denied: "이 기기의 알림 허용이 꺼져 있어요 · 폰(브라우저) 설정에서 허용해 주세요",
      fake: "가짜 자료라 실제로 보내지 않아요",
      flood: `${PUSH_TEST.minutes}분에 ${PUSH_TEST.tries}번까지예요 · 잠시 뒤 다시 눌러 주세요`,
      failed: "답을 받지 못했어요 · 다시 눌러 주세요",
    },
    usageLinks: "사용량 보러 가기",
    usageLinksHint: "한 달에 한 번 봐 주세요(주인에게 달마다 알림이 가요). 각 서비스에 로그인한 화면이 열려요.",
    usageSupabase: "Supabase 사용량 (DB · 나가는 양)",
    usageVercel: "Vercel 사용량 (서버 호출 · 요청 수)",
    good: "좋아요",
    none: "없어요",
    neverBackup: "아직 없어요 · 한 달에 한 번 권해요",
    daysAgo: (n: number) => (n === 0 ? "오늘" : `${n}일 전`),
    backupOld: (n: number) => `${n}일 전 · 한 달에 한 번 권해요`,
    fakeDaily: "가짜 자료라 아직 돌지 않아요 · 백엔드부터 날마다 돌아요",
    autoNone: "아직 없어요",
    usage: (used: string, limit: string, pct: number) => `${used} / ${limit} · ${pct}%`,
    usageWarn: (pct: number) => `${pct}%를 썼어요 · 넘으면 올리기가 막혀요. 영상을 정리하거나 사진 원본을 백업한 뒤 지워 주세요.`,
    usageBar: "사진 저장 공간 쓴 양",
    contact: "문의 · 보안 제보: 저장소의 SECURITY.md · 오류 정보 복사에는 비밀번호와 키가 안 들어가요.",
    notice: "앱 안 공지",
    noticeEmpty: "공지가 없어요",
    tag: { sec: "보안", info: "안내" },
    read: "읽음",
    readOf: (t: string) => `${t} 읽음으로`,
    readAll: "모두 읽음",
    noticeHint: `${ENGINE_NAME} 저장소의 공지 파일을 읽어 와요. 보안 공지는 주인에게 홈 첫 화면에도 띄워요.`,
    unread: (n: number) => `안 읽은 공지 ${n}개`,
  },

  /* ── 홈 첫 화면의 보안 공지 띠(주인에게만) ── */
  band: {
    label: "보안 공지",
    more: "버전 · 공지에서 보기",
    read: "읽음",
    readOf: (t: string) => `${t} 읽음으로`,
  },

  /* ── 내 정보 › 내가 지운 것(멤버는 여기서 되살려요 — D2 4-6) ── */
  me: {
    list: "내가 지운 것",
    empty: "휴지통에 내 것이 없어요",
    restore: "되살리기",
    restoreOf: (t: string) => `${t} 되살리기`,
    purge: "영구 삭제",
    purgeOf: (t: string) => `${t} 영구 삭제`,
    left: (n: number) => `${n}일 남음`,
  },
};

/** 바이트 → 읽기 쉬운 크기(18MB · 2.1GB) */
export function sizeText(bytes: number): string {
  const MB = 1024 * 1024;
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)}GB`;
  if (bytes >= MB) return `${Math.max(1, Math.round(bytes / MB))}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
