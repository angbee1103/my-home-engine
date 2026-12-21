/**
 * 위젯 창 · 위젯 서랍 · 색 패널 · 아이콘 꾸미기 화면 글(F16).
 * 따옴표 글은 시안 8-27 · 8-28 · 7-3 · 7-4 · 1-1 · 1-2의 글 그대로, 나머지는 시안에 없어 F16이 정한 글이에요(23-F16 덧붙임 2장).
 */

import { TRASH_DAYS, LAYOUT_HISTORY } from "@/lib/config/limits";
import { withJosa } from "./josa";

export const WIN = {
  minimize: "줄이기",
  expand: "펼치기",
  maximize: "크게 보기",
  restore: "원래 크기로",
  close: "닫기",
  settings: "위젯 설정",
  resize: "끌어서 크기 바꾸기",
  noName: "이름 없는 위젯",
  nameEdit: "위젯 이름 고치기",
  moveHint: "윗줄을 끌거나 화살표 키로 옮겨요",
  /** 서랍이 꺼져 있을 때 — 내 화면에서만(확정 2026-12-05) */
  moveLocalHint: "끌거나 화살표 키로 옮겨요 · 내 화면에서만 · 새로고침하면 원래 자리로",
  resizeLocal: "끌어서 크기 바꾸기 · 내 화면에서만",
  frameless: "창 없음",
  /** F17 ~ F19 전 자리 — 위젯 안 내용은 그 묶음에서 */
  soon: (stage: string) => `안의 모습은 ${stage}에서 만들어요`,
  closedTemp: (name: string) => `${name} · 잠깐 닫았어요 · 새로고침하면 다시 나와요`,
  stashed: (name: string) => `${name} · 서랍에 넣어 뒀어요`,
} as const;

export const DRAWER = {
  title: "위젯 서랍",
  editing: "배치 편집 중",
  fold: "서랍 접기 (편집은 계속)",
  foldHint: "접기 · 편집은 계속돼요",
  close: "서랍 닫기",
  open: "위젯 서랍",
  guestNote: "손님에게는 위젯 서랍이 보이지 않아요",
  tabs: { out: "꺼낸 위젯", stash: "넣어 둔 위젯", new: "새 위젯", mobile: "모바일 홈" },
  // 꺼낸 위젯
  outEmpty: "홈에 꺼낸 위젯이 없어요",
  set: "설정",
  find: "찾기",
  stash: "넣어 두기",
  dup: "복제",
  del: "지우기",
  mobile: "모바일",
  mobileOn: "보임",
  mobileOff: "숨김",
  // 넣어 둔 위젯
  takeOut: "꺼내기",
  stashHint: "\"꺼내기\"를 누르면 원래 자리로 돌아가요. 끌어서 바탕화면 원하는 곳에 놓아도 돼요. 사진·글·색 설정은 그대로예요.",
  stashEmpty: "넣어 둔 위젯이 없어요 · 위젯 창의 ×를 누르면 여기로 와요",
  importTitle: "다른 테마에서 가져오기",
  importBtn: "복사해 오기",
  importEmpty: "다른 테마에 위젯이 없어요",
  dropHere: (name: string) => `${name} · 여기에 놓기`,
  dragHint: (name: string) => `${name} · 넣어 둠 · 누르거나 끌어서 꺼내기`,
  // 새 위젯
  groupF: "기능 위젯",
  groupD: "꾸밈 위젯",
  pickLayout: (kind: string) => `${kind} · 레이아웃 고르기`,
  noLayout: "레이아웃이 하나뿐이에요",
  todoLayout: "투두/위시 위젯은 고른 게시판의 목록 모양을 따라가요",
  newBtn: "새 위젯 꺼내기",
  newHint: "홈 빈자리에 놓여요",
  // 모바일 홈
  mobileHint: "위에서 아래로 쌓이는 순서예요. 꾸밈 위젯은 처음엔 꺼져 있고, 스티커는 모바일에서 늘 숨겨져요. 꺼진 위젯은 손님이 \"위젯\" 탭에서 따로 볼 수 있어요. 홈에 꺼낸 위젯만 여기 나와요.",
  mobileNever: "스티커는 모바일에서 늘 숨겨요",
  up: "위로",
  down: "아래로",
  phone: "폰 미리보기",
  // 아래 도구
  tidy: "줄 맞추기",
  stashAll: "모두 넣어 두기",
  undo: "한 동작 되돌리기",
  history: (n: number) => `지난 배치 ${n}`,
  historyTitle: "저장했던 배치 · 누르면 그 모습으로 돌아가요 (저장 전까지는 편집 중)",
  historyEmpty: `아직 없어요 · 저장할 때마다 남아요(테마마다 ${LAYOUT_HISTORY}개)`,
  historyItem: (when: string) => `저장 전 배치 · ${when}`,
  // 아래 줄 · 접은 줄
  miniBar: "서랍을 접었어요 · 화면 전체에 놓을 수 있어요",
  unfold: "서랍 펼치기",
  endEdit: "편집 끝내기",
  askTitle: "배치를 바꿨어요",
  askSub: "저장하면 손님에게도 이 배치로 보여요",
  save: "저장",
  revert: "원래대로",
  keep: "계속 편집",
  // 편집 중에 테마가 바뀜(확인 23-F18 7장) — 바뀐 게 있든 없든 같은 줄 · 같은 단추
  switchTitle: (from: string, dirty: boolean) => (dirty ? `${from} 배치를 바꿨어요 · 저장하면 손님에게도 이 배치로 보여요` : `${withJosa(from, "을/를")} 편집하던 중에 테마가 바뀌었어요`),
  switchSub: (from: string, to: string, dirty: boolean) =>
    `저장: ${dirty ? "저장하고 " : ""}편집 끝 · 원래대로: ${withJosa(from, "으로/로")} 돌아가 이어서 편집 · 계속 편집: ${dirty ? "저장하고 " : ""}${to} 편집`,
  ended: "편집을 끝냈어요",
  switchBack: (from: string) => `${withJosa(from, "으로/로")} 돌아왔어요 · 하던 편집을 이어서 해요`,
  switchSaved: (from: string) => `${from} 배치를 저장했어요 · 이제 이 테마를 편집해요`,
  // 알림
  savedLayout: "배치를 저장했어요 · 이전 배치는 \"지난 배치\"에 남아요",
  reverted: "서랍을 열기 전 배치로 돌아갔어요",
  takenOut: (name: string) => `${name} · 원래 자리로 꺼냈어요`,
  placed: (name: string) => `${name} · 놓은 자리에 꺼냈어요`,
  created: (name: string) => `${withJosa(name, "을/를")} 꺼냈어요`,
  full: (max: number) => `위젯은 테마 하나에 ${max}개까지예요(휴지통에 있는 것도 세요) · 안 쓰는 위젯을 지우고 휴지통에서 영구 삭제한 뒤 해 주세요`,
  copied: (name: string) => `${withJosa(name, "을/를")} 복사해 왔어요`,
  dupDone: (name: string) => `${name} · 복제했어요`,
  tidied: "모눈에 맞춰 줄을 맞췄어요",
  stashedAll: "바탕화면을 비웠어요 · 전부 서랍에 있어요",
  noUndo: "되돌릴 배치가 없어요",
  undone: "바로 전 배치로 되돌렸어요",
  restored: (when: string) => `${when} 배치로 돌려놨어요 · 닫을 때 저장해요`,
  delQuestion: (name: string) => `"${name}" 위젯을 지울까요? 휴지통에서 ${TRASH_DAYS}일 동안 되살릴 수 있어요.`,
  delDone: (name: string) => `${name} · 휴지통으로 옮겼어요 (${TRASH_DAYS}일 보관)`,
  saveFailed: "저장하지 못했어요 · 다시 해 주세요",
  themeLine: (theme: string) => `${theme} 테마의 서랍`,
  counts: (out: number, stash: number) => `${out}개 꺼냄 · ${stash}개 넣어 둠`,
  homeOnly: "위젯 서랍은 홈 바탕화면에서 열려요",
} as const;

export const CFG = {
  back: "← 서랍으로",
  tabs: { ly: "레이아웃·크기", content: "내용", color: "색", text: "글자" },
  layoutTitle: "레이아웃 · 바꾸면 홈의 위젯이 바로 바뀌어요",
  sizeTitle: "크기 · 가로세로 비율을 유지해요",
  sizeHint: "위젯 오른쪽 아래 모서리를 끌어도 돼요(표시는 없지만 마우스를 대면 화살표가 바뀌어요).",
  width: "폭",
  bandSize: "상단 띠는 메뉴줄 바로 아래 홈 폭 가득 붙어서 폭을 바꾸지 않아요.",
  contentSoon: (kind: string, stage: string) => `${kind} 위젯의 "내용" 탭이 들어오는 자리예요. 안의 설정은 ${stage}에서 만들어요.`,
  nameLabel: "위젯 이름 (윗줄 글자)",
  nameHint: "위젯 안 글자는 위젯을 눌러서도 바로 고쳐요.",
  findHome: "홈에서 찾기",
  layoutChanged: (label: string) => `레이아웃을 ${withJosa(label, "으로/로")} 바꿨어요`,
  nameSaved: "이름을 바꿨어요",
  nameBad: "이름을 써 주세요",
} as const;

export const COLOR = {
  title: "색",
  picked: (name: string) => `고른 위젯 · ${name}`,
  follow: "홈 테마 색 따라가기",
  custom: "이 위젯만 따로 정하기",
  note: "홈 테마 색이 바뀌면 이 위젯도 같이 바뀌어요. 아래 색을 하나라도 바꾸면 이 위젯만 따로 정한 색이 돼요.",
  off: "이 모양에는 이 색을 쓰는 곳이 없어요",
  hex: (line: string) => `${line} 색 코드`,
  hexBad: "#과 숫자 · 영문 여섯 자리로 써 주세요(예: #c4553f)",
  setsTitle: "컬러 세트 · 모든 위젯이 같이 써요. 누르면 고른 위젯에 적용돼요",
  applySet: (name: string) => `${name} 색 세트를 이 위젯에 적용`,
  delSet: (name: string) => `${name} 세트 지우기`,
  delSetQ: (name: string) => `"${name}" 세트를 지울까요?`,
  delSetDone: (name: string) => `"${name}" 세트를 지웠어요`,
  saveSet: "지금 색 저장",
  applyAll: "모든 위젯을 이 색으로",
  setSaved: (name: string) => `${withJosa(name, "으로/로")} 저장했어요`,
  setFull: "컬러 세트가 꽉 찼어요 · 안 쓰는 세트를 지운 뒤 저장해 주세요",
  appliedAll: (n: number) => `위젯 ${n}개를 이 색으로 바꿨어요`,
  setApplied: (name: string) => `${name} 세트를 적용했어요`,
  frameless: "대사 이미지는 창이 없어서 색 줄을 쓰지 않아요",
  framelessNotice: "창 없이 붙이는 공지는 색 줄을 쓰지 않아요 · 글자색 · 띠 바탕은 [모양] 탭에서 바꿔요",
  empty: "아직 세트가 없어요 · [지금 색 저장]으로 만들어요",
} as const;

export const WMENU = {
  closedNote: "닫은 위젯은 여기서 다시 열어요",
  reopen: (name: string) => `${name} 다시 열기`,
  open: "열려 있음",
  closed: "닫힘",
  none: "아직 꺼낸 위젯이 없어요",
  drawer: "위젯 서랍",
  /** 내 화면에서 옮긴 것이 있을 때 */
  resetLocal: "원래 배치로",
  resetLocalSub: "내 화면에서 옮긴 위젯 · 스티커 되돌리기",
  resetLocalDone: "원래 배치로 돌아왔어요",
} as const;

export const MWIDGET = {
  title: "위젯",
  hint: "홈에 안 나온 위젯도 여기서 하나씩 열어봐요",
  notOnHome: "모바일 홈에 없는 위젯",
  guestNote: "손님은 여기서 홈에 안 보이는 위젯을 구경해요.",
  onHome: "모바일 홈에 있음",
  hidden: "홈에 없음",
  closedTemp: "잠깐 닫음",
  openOne: (name: string) => `${name} 열기`,
  closeOne: (name: string) => `${name} 접기`,
  more: (n: number) => `위젯 ${n}개 더 있음 · 위젯 탭에서 보기`,
  empty: "더 볼 위젯이 없어요",
  ownerTitle: "위젯 서랍 · 아이콘 꾸미기",
  ownerNote: "주인과 \"테마 · 꾸미기\"를 맡은 공동 작성자에게만 보여요",
} as const;

export const ICON = {
  start: "아이콘 꾸미기",
  startMobile: "홈 아이콘 꾸미기",
  end: "꾸미기 끝",
  hint: "바꿀 폴더를 눌러요 · 주인에게만 보여요",
  dialog: (name: string) => `${name} 아이콘`,
  folder: "폴더 (기본)",
  image: "그림",
  picNote: "정사각 그림이 잘 맞아요(투명 배경 PNG · GIF도 돼요). 게시판 이름은 그대로 아래에 보여요.",
  upload: "그림 올리기 · 바꾸기",
  close: "닫기",
  saved: (name: string) => `${name} 아이콘을 바꿨어요`,
  uploading: "올리는 중…",
} as const;
