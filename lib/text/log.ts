/**
 * TRPG 백업 로그 화면 글(F14 — 시안 9-3 · 9-4 로그 보기 · 9-5 · 9-6 로그 가져오기).
 * 시안의 따옴표 글 그대로 · 시안에 없는 글은 같은 말투로(2장 13번 표의 "시안에 없는데 더한 것").
 */

import { josa } from "./josa";
import { hoursText } from "@/lib/data/log";

/* ── 로그 보기 (9-3 · 9-4) ─────────────────────────────── */

export const VIEW = {
  title: "백업 로그",
  back: "← TRPG 세션 목록",
  playTime: "PLAY TIME",
  days: (n: number, list: string) => `${n}일 · ${list}`,
  fix: "로그 편집",
  book: "리플레이북 만들기",
  bookShort: "리플레이북",
  find: "로그에서 찾기",
  next: "다음 ▾",
  hits: (n: number) => (n ? `찾은 곳 ${n}군데` : "찾은 곳 없음"),
  toc: "목차",
  lines: (n: number) => `${n}줄`,
  cast: "등장인물",
  chapterNo: (n: number) => `CHAPTER ${String(n).padStart(2, "0")}`,
  foldOpen: (n: number) => `잡담 ${n}줄 펼치기`,
  foldClose: "잡담 접기",
  foldHits: (n: number) => ` · 찾은 것 ${n}`,
  doc: "받은 자료",
  dmg: "피해",
  target: (t: number) => `기준 ${t}`,
  hard: (t: number) => `어려움 ${t}`,
  extreme: (t: number) => `극단 ${t}`,
  tocFind: "목차 · 찾기",
  sheet: "목차 · 등장인물 · 찾기",
  sideClose: "옆 칸 접기",
  sideOpen: "옆 칸 펼치기",
  top: "맨 위로",
  bottom: "맨 아래로",
  toolsOpen: "도구 펼치기",
  toolsClose: "도구 접기",
  close: "닫기",
  noLog: "아직 가져온 로그가 없어요.",
  noLogWriter: "로그 가져오기에서 코코포리아 · Roll20 로그를 이 세션에 붙여요.",
  importNow: "+ 로그 가져오기",
  progress: "읽은 만큼",
  noChapter: "장 없이 가져온 로그예요.",
  /** 긴 로그를 앞쪽부터 받을 때 맨 아래(백엔드 B9) */
  moreLoading: "로그를 더 불러오는 중이에요…",
  moreFail: "로그를 다 못 불러왔어요.",
  moreRetry: "다시 불러오기",
} as const;

/** 처음 보일 모습의 이름(시안 9-3 · 9-4 — "테마 색 시험" · "로그 (시안)"은 시안 막대라 뺌) · 쓴 사람이 가져올 때만 골라요 */
export const OPTS = {
  mode: "보기",
  modes: { script: "대본형", novel: "소설형" },
  chat: "잡담",
  chats: { show: "넣기", fold: "접기", hide: "빼기" },
  dice: "주사위 카드",
  dices: { min: "미니멀", line: "한 줄", hud: "HUD", neon: "네온" },
  color: "판정 색",
  colors: { theme: "테마 색", signal: "구분 색" },
} as const;

/** 글 모양(요청 2026-12-04) — 가져오기 4단계 〈처음 보일 모습〉 창 */
export const TYPE = {
  head: "글 모양",
  font: "글꼴",
  fonts: { sans: "고딕", serif: "명조", hand: "손글씨", dot: "도트" } as Record<string, string>,
  size: "글자 크기",
  lh: "줄 간격",
  gap: "다른 종류 줄 사이",
  gapHelp: "나레이션 · 대사 · 주사위 · 상태 · 자료처럼 종류가 바뀌는 자리의 간격이에요. 줄 간격과 같은 단위예요.",
  same: "같은 종류 줄 사이",
  sameHelp: "나레이션끼리 · 대사끼리처럼 같은 종류 줄이 이어질 때의 간격이에요. 줄 간격과 같은 단위이고, 줄 간격보다 작게 하면 틈 없이 붙어요.",
  side: "양옆 여백",
  align: "정렬",
  aligns: { justify: "양쪽 맞춤", left: "왼쪽", center: "가운데", right: "오른쪽" } as Record<string, string>,
  alignHelp: "양쪽 맞춤은 마지막 줄만 왼쪽에 붙어요.",
  def: "기본",
  defFont: (mode: string) => (mode === "novel" ? "기본 (명조)" : "기본 (고딕)"),
  defNum: (v: number | string) => `기본 (${v})`,
  steps: ["아주 좁게", "좁게", "보통", "넓게", "아주 넓게"],
  reset: "글 모양 모두 기본으로",
  remember: "이 게시판의 다음 로그에도 이 글 모양 쓰기",
  rememberNote: "나만 쓰는 설정이에요. 다른 사람에게는 보이지 않아요.",
  fromMemory: "기억해 둔 글 모양으로 시작했어요.",
  preview: "미리보기",
  previewNote: "폰에서는 같은 값으로 글자 · 여백이 조금 작게 맞춰져요.",
  previewEmpty: "미리 보여 줄 줄이 없어요.",
  /* 미리보기 쪽 넘기기(2026-12-08) */
  pvPrev: "미리보기 앞쪽",
  pvNext: "미리보기 다음 쪽",
  pvPage: (cur: number, total: number) => `${cur} / ${total}쪽`,
  pvLines: (from: number, to: number, all: number) => `${from} ~ ${to}번째 줄 · 모두 ${all}줄`,
  done: "다 정했어요",
} as const;

export const ROLE_LABEL: Record<string, string> = { pc: "PC", kpc: "KPC", npc: "NPC", kp: "KP", pl: "잡담", doc: "자료" };
export const FROM_LABEL: Record<string, { src: string; fmt: string }> = {
  ccfolia: { src: "코코포리아", fmt: "HTML 로그 출력" },
  roll20: { src: "Roll20", fmt: "채팅 기록 · 한 페이지로 저장" },
  paste: { src: "붙여넣기", fmt: "채팅 글" },
};

/* ── 로그 가져오기 (9-5 · 9-6) ─────────────────────────── */

export const IMPORT = {
  title: "로그 가져오기",
  fixTitle: "로그 편집",
  lead: "코코포리아·Roll20 로그를 이 홈의 로그 글로 바꿔요. 4단계예요. 앞 단계로 돌아가도 고친 내용은 남아요.",
  fixLead: "이미 가져온 로그의 캐릭터 · 줄 · 처음 보일 모습을 고쳐요. 새 파일로 바꾸려면 [처음부터 다시 가져오기]를 눌러요.",
  restart: "처음부터 다시 가져오기",
  steps: ["파일 올리기", "탭 · 줄 거르기", "캐릭터 연결", "장 나누기 · 줄 고치기"],
  stepLocked: "로그를 고칠 때는 3 · 4단계만 써요",
  cancel: "취소",
  prev: "← 이전",
  next: "다음 →",
  finish: "가져오기 끝내기",
  finishFix: "편집 내용 저장",
  sending: (a: number, b: number) => `로그를 보내는 중 · ${a} / ${b}줄`,
  faces: (a: number, b: number) => `얼굴 그림을 올리는 중 · ${a} / ${b}`,
  done: "로그를 가져왔어요",
  doneFix: "로그를 편집했어요",
  leaveAsk: "가져오던 로그를 두고 나갈까요?",
  leaveNote: "고른 파일과 고친 내용은 이 화면에만 있어서 나가면 사라져요. 세션은 그대로예요.",
  leaveYes: "나가기",
  leaveNo: "계속 가져오기",
  failed: "로그를 저장하지 못했어요 · 다시 해 주세요",
  bad: "보낼 수 없는 줄이 있어요 · 줄을 고친 뒤 다시 해 주세요",
} as const;

export const S1 = {
  head: "어디에서 가져올까요?",
  help: "로그를 어디에서 저장했는지 골라 주세요. 파일은 이 홈페이지 안에서만 읽고, 밖으로 보내지 않아요.",
  cards: {
    ccfolia: { t: "코코포리아", d: '방 메뉴의 "로그 출력"으로 저장한 HTML이에요. 합본 하나면 충분해요. 탭별 파일이 여러 개여도 시각으로 합치고 겹친 줄은 빼요.' },
    roll20: { t: "Roll20", d: '채팅 기록에서 "Show on One Page"로 저장한 HTML이에요. 여러 파일은 합쳐요. 얼굴 그림은 파일에 안 들어 있어서 나중에 직접 올려요.' },
    paste: { t: "복사해서 붙여넣기", d: "채팅창 글을 그대로 붙여넣어요. 시각이 없으면 플레이 시간은 직접 적어야 해요." },
  },
  drop: "파일을 여기에 끌어다 놓아요",
  dropHelp: "여러 개를 한꺼번에 놓아도 돼요 · HTML 파일",
  pick: "파일 고르기",
  paste: "붙여넣기",
  pastePh: "여기에 로그를 붙여넣어요",
  pasteLabel: "로그 붙여넣기",
  pasteRead: "붙여넣은 글 읽기",
  pasteNoTime: "붙여넣은 글에는 시각이 없어요. 플레이 시간과 날짜는 4단계에서 직접 적어 주세요.",
  files: "올린 파일",
  more: "+ 파일 더 올려 합치기",
  moreHelp: "시각으로 이어 붙이고, 겹치는 줄은 한 번만 남겨요",
  none: "아직 올린 파일이 없어요. 파일을 놓으면 몇 줄인지, 언제부터 언제까지인지 바로 알려 드려요.",
  read: "읽었어요",
  dupes: (n: number) => `겹치는 ${n}줄은 빼고 합쳤어요`,
  remove: "파일 빼기",
  found: (src: string, faces: number) => `${src} 형식으로 읽었어요${faces ? ` · 얼굴 그림 ${faces}개를 찾았어요` : ""}`,
  noFaces: "얼굴 그림은 파일에 안 들어 있어요(나중에 직접 올려요)",
  session: "세션",
  sessionNote: "이 세션에 로그가 붙어요. 세션 이름은 세션 편집 창에서 바꿔요.",
  tooBig: (name: string, mb: number) => `${name} · 파일이 너무 커요 · 한 파일에 ${mb}MB까지 읽을 수 있어요`,
  tooMany: (n: number) => `한 번에 ${n}개 파일까지 합칠 수 있어요`,
  notLog: (name: string) => `${name} · 로그로 읽을 수 있는 줄이 없어요`,
  notText: (name: string) => `${name} · 글자로 읽을 수 없는 파일이에요`,
  /** 넘어도 다음 단계로 갈 수 있어요 — 마지막 [가져오기 끝내기]만 막혀요(B9) */
  tooLong: (n: number, max: number) =>
    `로그가 ${n.toLocaleString()}줄이라 한 세션에 넣을 수 있는 ${max.toLocaleString()}줄을 넘어요. 2단계에서 잡담 탭을 [빼기]로 바꾸거나 4단계에서 줄을 지우면 가져올 수 있어요.`,
  meta: (size: string, lines: number, range: string) => [size, `${lines.toLocaleString()}줄`, range].filter(Boolean).join(" · "),
} as const;

export const S2 = {
  head: "어떤 줄을 가져올까요?",
  help: '탭마다 "본문 / 잡담 / 빼기"를 골라요. 잡담은 읽을 때 넣기·접기·빼기를 고를 수 있어요.',
  picks: { main: "본문", chat: "잡담", drop: "빼기" },
  tidy: "줄 정리",
  rows: {
    stat: "시스템 줄(\"[ 이름 ] SAN : 80 → 79\" 같은 줄)은 상태 칩으로 바꾸기",
    dice: "굴림 줄은 주사위 카드로 바꾸기 (오류 난 굴림은 뺌)",
    kp: "KP가 본문에 쓴 글은 나레이션으로 보기",
    pl: "잡담 역할로 정한 사람(플레이어 이름)의 줄은 잡담으로 보기",
    dot: '"." 한 글자만 있는 줄 지우기',
    follow: "연속 발화는 앞 줄의 이름·시각을 이어받기",
  },
  n: (n: number) => `${n.toLocaleString()}줄`,
  auto: "자동",
} as const;

export const S3 = {
  head: "누가 누구인지 정해요",
  help: "역할, 이름색, 얼굴을 정해요. [다음 로그에도 기억]을 켠 캐릭터만 같은 이름이 나오는 다음 로그에서 그대로 불러와요. 켜져 있는 것을 끄고 끝내면 기억을 지워요.",
  faceUp: "얼굴 올리기",
  faceChange: "얼굴 바꾸기",
  faceOf: (name: string) => `${name} 얼굴`,
  remember: "다음 로그에도 기억",
  orig: (c: string | null) => `로그 색 ${c ?? "없음"}`,
  color: (c: string) => `이름색 ${c}`,
  n: (n: number) => `${n.toLocaleString()}줄`,
  recolored: (names: string[]) => `${names.slice(0, 3).join("·")}${names.length > 3 ? ` 외 ${names.length - 3}명` : ""}의 이름색이 로그에서 회색이거나 서로 겹쳐서 구분이 안 돼요. 그래서 색을 새로 정해 뒀어요. 마음에 안 들면 바꿔 주세요.`,
  known: (n: number) => `기억해 둔 캐릭터 ${n}명의 역할 · 색 · 얼굴을 그대로 가져왔어요. 이번 로그와 다르면 기억을 꺼 주세요.`,
  knownFix: (n: number) => `이 가운데 ${n}명은 다음 로그에도 기억하고 있어요.`,
  forgetAll: "기억 모두 끄기",
  fileFaces: "HTML 파일에서 얼굴 가져오기",
  fileFacesHelp: "지금 올린 로그 파일에 든 얼굴로 한 번에 바꿔요.",
  fileFacesPick: "코코포리아 로그 HTML을 고르면 같은 이름의 얼굴만 가져와요. 로그 줄은 그대로예요.",
  fileFace: "파일 얼굴로",
  fileFacesDone: (n: number) => `${n}명의 얼굴을 파일에 든 그림으로 바꿨어요`,
  fileFacesNone: "이 파일에는 얼굴 그림이 없어요 · 코코포리아의 로그 출력 HTML을 골라 주세요",
  fileFacesNoName: "이 파일에 같은 이름의 캐릭터가 없어요",
  preview: "이렇게 보여요 · 대본형",
  none: "이름이 붙은 줄이 없어요. 나레이션만 있는 로그예요.",
  faceTitle: "얼굴 넣기",
} as const;

export const S4 = {
  head: "장을 나누고 줄을 고쳐요",
  help: '장을 시작할 줄에서 "장 시작"을 누르면 목차가 돼요. 줄을 누르면 합치기·고치기·지우기 버튼이 나와요. 바뀌는 건 이 로그 안뿐이고 원본 파일은 그대로예요.',
  autoSplit: "90분 넘게 비면 새 장으로 나누기",
  gaps: (n: number) => `${n}군데를 찾았어요`,
  split: (n: number) => `90분 넘게 비는 곳 ${n}군데를 새 장으로 나눴어요`,
  gapAfter: (min: number) => `${hoursText(min)} 뒤`,
  gapChap: "여기서 새 장",
  chapStart: "장 시작",
  chapTitle: "장 제목",
  chapNew: "새 장",
  chapNext: "다음 날",
  chapRemove: "빼기",
  pickLine: (n: number) => `${n}번 줄 고르기`,
  merge: "위와 합치기",
  merged: (n: number) => `위 줄과 합친 ${n}줄 · `,
  unmerge: "합치기 풀기",
  edit: "고치기",
  editLabel: "줄 고치기",
  editDone: "고침 끝",
  del: "지우기",
  undel: "되살리기",
  page: (a: number, b: number) => `${a} / ${b}쪽`,
  prevPage: "앞 쪽",
  nextPage: "다음 쪽",
  dice: "굴림",
  undo: "되돌리기",
  undoLabel: (n: number) => `되돌리기 · 바로 앞으로 (${n}번 남음)`,
  undone: "바로 앞으로 되돌렸어요",
  noLines: "가져올 줄이 없어요. 2단계에서 탭을 \"본문\"이나 \"잡담\"으로 골라 주세요.",
} as const;

export const SUM = {
  total: "가져올 로그",
  none: "아직 없어요",
  lines: (n: number) => `${n.toLocaleString()}줄`,
  main: "본문",
  chat: "잡담",
  drop: "뺀 줄",
  play: "PLAY TIME · 자동 계산",
  playNote: "메인 탭 시각으로 90분 넘게 끊기면 다른 날로 나눠 더했어요.",
  noTime: "시각이 없어서 자동 계산을 못 했어요. 세션 카드에서 직접 적어 주세요.",
  fill: "세션 카드의 날짜별 플레이 시간에 채우기",
  toc: "목차",
  noToc: '아직 장이 없어요. 줄을 눌러 "장 시작"을 고르면 목차가 돼요. 장 없이 가져와도 괜찮아요.',
  untitled: "(제목 없음)",
  preview: "이렇게 보여요 · 대본형",
  look: "처음 보일 모습",
  lookNote: "로그를 여는 모든 사람에게 이 모습으로 보여요. 바꿀 수 있는 사람은 이 세션을 쓴 사람뿐이에요.",
  lookChange: "보기 · 글 모양 바꾸기",
} as const;

/** "솔방울을(를)" 대신 조사 함수 */
export const lookLine = (mode: string, chat: string, dice: string, color: string, type: string) => [mode, `잡담 ${chat}`, dice, color, type].join(" · ");
/** 글 모양 한 줄 — 다 기본이면 "글 모양 기본" */
export function typeLine(t: { font: string | null; size: number | null; lh: number | null; gap: number | null; same?: number | null; side: number | null; align: string | null }): string {
  const parts = [
    t.font ? TYPE.fonts[t.font] : null,
    t.size ? `${t.size}px` : null,
    t.lh ? `${TYPE.lh} ${t.lh}` : null,
    t.gap !== null ? `${TYPE.gap} ${t.gap.toFixed(1)}` : null,
    t.same != null ? `${TYPE.same} ${t.same.toFixed(1)}` : null,
    t.side !== null ? `${TYPE.side} ${TYPE.steps[t.side]}` : null,
    t.align ? TYPE.aligns[t.align] : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : `${TYPE.head} ${TYPE.def}`;
}
export const withObj = (name: string) => `${name}${josa(name, "을/를")}`;
