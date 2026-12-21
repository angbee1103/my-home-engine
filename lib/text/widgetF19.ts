/**
 * 위젯 안의 글 — 대사 이미지 · 스티커 보관함 · 꾸밈 창(F19).
 * 따옴표 글 · 단추 이름은 시안 8-11 · 8-12(Quote-Widget) · 8-15 · 8-16(Sticker-Widget) · 8-17 · 8-18(Popup-Widget)의
 * aria-label · 단추 글 · 알림 글 그대로예요. 시안에 없는 글(빈 모습 · 막힘 · 안내)은 F19가 정했어요 — 23-F19-followup.md 2장에 적어요.
 * 시안의 "[…]" 예시 글 · 예시 홈 이름은 옮기지 않았어요(꾸밈 창의 처음 글은 지어낸 예시 · 검색창 로고는 홈 이름).
 */

import type { PopupChrome, PopupFx, PopupIcon, PopupTxKey, PopupType, QuoteBubble, QuoteIdle, QuoteMotion, QuotePos } from "@/lib/widgets/f19Cfg";

export const QUOTE_W = {
  // 위젯 안(시안 aria-label)
  aria: "캐릭터 그림 · 누르면 대사가 나와요",
  /** 아래는 시안에 없는 글 */
  noImg: "그림을 넣어 주세요",
  noLines: "아직 대사가 없어요",
  // 설정 탭(D4 5-4 "그림 · 대사 · 모션 · 말풍선")
  tabPic: "그림",
  tabLines: "대사",
  tabMotion: "모션",
  tabBubble: "말풍선",
  hint: "창 없이 스티커처럼 홈에 붙는 위젯이에요. 그림을 누르면 저장한 대사가 말풍선으로 떠올랐다 사라져요.",
  picUp: "그림 바꾸기 (배경 투명 PNG)",
  picAlbum: "앨범에서 고르기",
  picTitle: "캐릭터 그림",
  picDone: "그림을 바꿨어요",
  picAlbumDone: "앨범에서 고른 그림을 넣었어요",
  picNone: "아직 그림이 없어요",
  picHint: "배경이 투명한 PNG · GIF가 좋아요. 크기는 [레이아웃·크기] 탭의 폭 막대에서 바꿔요.",
  flip: "좌우 뒤집기",
  flipNo: "그대로",
  flipYes: "뒤집기",
  linesHead: (n: number) => `대사 · ${n}개`,
  lineAria: (n: number) => `${n}번째 대사`,
  lineRemove: "이 대사 빼기",
  lineRemoveQ: "이 대사를 뺄까요?",
  lineRemoved: "대사를 뺐어요",
  lineAdd: "+ 대사 추가",
  lineNew: "새 대사",
  linesFull: (n: number) => `대사는 ${n}개까지 넣을 수 있어요`,
  up: "위로",
  down: "아래로",
  ord: "대사 고르는 방식",
  ords: { rand: "무작위", seq: "차례대로" } as Record<"rand" | "seq", string>,
  mo: "누를 때 모션 · 무작위는 누를 때마다 다른 모션",
  mos: { random: "무작위", bounce: "통통", jelly: "말랑", shake: "도리도리", jump: "깡총", spin: "빙글", heart: "하트 뿅", spark: "반짝", none: "없음" } as Record<QuoteMotion, string>,
  idle: "평소 움직임",
  idles: { float: "둥실둥실", breathe: "숨쉬기", none: "가만히" } as Record<QuoteIdle, string>,
  bub: "말풍선 모양",
  bubs: { round: "둥근", box: "네모", hand: "손글씨", cloud: "생각 구름" } as Record<QuoteBubble, string>,
  pos: "말풍선 자리",
  poses: { top: "위", right: "오른쪽", left: "왼쪽" } as Record<QuotePos, string>,
  dur: "말풍선 보이는 시간",
  durs: { 2: "짧게 2초", 3: "보통 3초", 5: "길게 5초" } as Record<number, string>,
  color: "말풍선 색",
  colorHome: "홈 테마 색",
  colorCustom: "따로 정하기",
  cols: { bb: "바탕", bt: "글자", bl: "테두리" } as Record<"bb" | "bt" | "bl", string>,
  colAria: (l: string) => `${l} 색`,
  tryIt: "말풍선 미리보기",
  motionNote: "기기의 \"동작 줄이기\"를 켠 사람에게는 움직이지 않고 말풍선만 떠요.",
  mobileNote: "모바일 홈에서는 말풍선이 그림 위에 떠요.",
};

export const STICKER_W = {
  // 위젯 안(시안)
  boxAria: "스티커 보관함",
  cellAria: (n: string) => `${n} 스티커 · 끌어서 붙이기`,
  upload: "올리기",
  countAll: (n: number) => `${n}장`,
  countPlaced: (n: number) => `붙인 스티커 ${n}개`,
  hintOwner: "끌어서 붙이기",
  hintGuest: "끌어서 붙이기 · 내 화면에서만",
  hintMobile: "붙이기는 PC에서",
  tabs: { all: "전체", recent: "최근 올린", used: "붙인 것" } as Record<"all" | "recent" | "used", string>,
  noneHere: "여기 보일 스티커가 없어요",
  tapMobile: "스티커 붙이기는 PC 화면에서 해요 · 모바일에서는 붙인 스티커가 숨겨져요",
  placed: "붙였어요 · 누르면 돌리기·크기·떼기",
  placedLocal: "붙였어요 · 내 화면에서만(새로고침하면 원래대로)",
  placedLocalOwner: "붙였어요 · 내 화면에서만 — 홈에 남기려면 위젯 서랍을 열고 붙여요",
  dropHere: "바탕화면이나 위젯 창 위에 놓아 주세요",
  backIn: "보관함에 다시 넣었어요",
  removed: "떼었어요 · 보관함에는 그대로 있어요",
  removedLocal: "떼었어요 · 내 화면에서만(새로고침하면 원래대로)",
  // 붙인 스티커의 손잡이(시안)
  rot: "끌어서 돌리기",
  resize: "끌어서 크기",
  front: "맨 앞",
  back: "맨 뒤",
  flip: "뒤집기",
  remove: "떼기",
  /** 아래는 시안에 없는 글 */
  empty: "아직 스티커가 없어요",
  emptyOwner: "설정 › 스티커에서 올려요",
  placedAria: (n: number) => `붙인 스티커 ${n} · Enter = 돌리기·크기 · 화살표 키로 옮겨요`,
  dragHint: "끌어서 바탕화면에 놓으면 붙어요 · 키보드면 Enter로 화면 가운데에",
  full: (n: number) => `한 테마에 스티커는 ${n}장까지 붙일 수 있어요`,
  saveFailed: "스티커를 저장하지 못했어요 · 다시 해 주세요",
  // 설정 › 스티커 탭(시안 패널)
  tab: "스티커",
  hint1: "보관함의 스티커를 끌어서 바탕화면에 놓으면 붙어요. 위젯 창 위에도 붙어요. 붙인 스티커를 누르면 돌리기(위 동그라미)·크기(오른쪽 아래 네모)·맨 앞/맨 뒤·뒤집기·떼기. 보관함 창 위로 끌어다 놓아도 떼어져요.",
  hintSave: "서랍을 연 동안 붙이고 고친 것은 저장돼요(처음 들어온 사람이 보는 모습). 서랍을 닫으면 누구나 위젯처럼 스티커를 옮기고 붙여 볼 수 있어요 — 그 사람 화면에서만, 새로고침하면 원래대로.",
  hint2: "스티커는 직접 올린 것만 들어가요(기본 스티커 없음). 보관함 창 색은 \"색\" 탭에서 바꿔요.",
  shareNote: "보관함과 붙인 자리는 테마마다 따로예요 · 이 테마의 캘린더 위젯과 같은 보관함이에요.",
  mine: (n: number) => `내가 올린 스티커 · ${n}장`,
  rmAria: "이 스티커 지우기",
  rmQ: "이 스티커를 지울까요? 붙여 둔 것도 같이 빠져요.",
  rmDone: "스티커를 지웠어요",
  up: "스티커 올리기 (배경 투명 PNG)",
  album: "앨범에서 고르기",
  added: (how: string, n = 1) => (n > 1 ? `${how} 스티커 ${n}장을 보관함에 넣었어요` : `${how} 스티커를 보관함에 넣었어요`),
  /** 여러 장 가운데 일부만 들어갔을 때 — 뒤에 까닭이 붙어요 */
  addedSome: (n: number, why: string) => (n ? `${n}장을 넣었어요 · ${why}` : why),
  howUp: "올린",
  howAlbum: "앨범에서 고른",
  boxFull: (n: number) => `스티커 보관함에는 ${n}장까지 넣을 수 있어요`,
  sel: "고른 스티커",
  selNone: "바탕화면에 붙인 스티커를 누르면 여기서 크기 · 돌리기를 바꿔요",
  size: "크기",
  turn: "돌리기",
  clear: "붙인 스티커 모두 떼기",
  clearQ: "붙인 스티커를 모두 뗄까요? 보관함에는 그대로 있어요.",
  clearDone: "붙인 스티커를 모두 떼었어요",
  clearNone: "이 테마에 붙인 스티커가 없어요",
  mobileNote: "모바일에서는 붙인 스티커가 숨겨져요(붙이기 · 옮기기는 PC에서).",
};

export const POPUP_W = {
  aria: (type: string) => `${type} 꾸밈 창`,
  close: "닫기",
  deco: "꾸밈용 창이에요 · 버튼은 장식이에요",
  tooMany: "너무 많아서 다 닫혔어요",
  // 설정 › 창 탭(시안 패널)
  tab: "창",
  tabText: "문구",
  hint: "기능 없는 꾸밈용 위젯이에요. 인터넷에서 흔히 보는 창을 바탕화면에 붙여요. 윗줄을 끌어서 옮겨요.",
  typeNote: (t: string) => `지금 창 종류 · ${t} — 종류는 [레이아웃·크기] 탭에서 바꿔요`,
  fx: "효과",
  fxs: { none: "없음", shine: "올리면 반짝", glitch: "올리면 글리치", glitch2: "계속 글리치", shake: "올리면 흔들", blink: "깜빡깜빡", float: "둥실", cascade: "누르면 연달아 뜨기", auto: "저절로 연달아 뜨기" } as Record<PopupFx, string>,
  max: "최대 몇 개까지",
  maxNote: "원래 창까지 센 수예요.",
  chrome: "창 모양",
  chromes: { flat: "기본", retro: "옛날 윈도우", round: "둥근 창" } as Record<PopupChrome, string>,
  icon: "그림",
  icons: { x: "오류", warn: "경고", info: "안내", q: "물음" } as Record<PopupIcon, string>,
  colorNote: "옛날 윈도우 모양은 윗부분 색이 포인트 색을 따라가요(색을 따로 정하면 윗부분 색).",
  motionNote: "기기의 \"동작 줄이기\"를 켠 사람에게는 효과가 움직이지 않아요.",
  // 설정 › 문구 탭(공통 [글자] 탭 = 글꼴과 이름이 겹치지 않게)
  textHint: "창 안의 글자를 전부 고쳐요(버튼 글자 포함). 서랍을 연 동안에는 창 안에서 바로 고칠 수도 있어요. 비우면 처음 글자로 돌아가요.",
  field: { title: "윗줄 제목", msg: "본문", sub: "작은 글", b1: "첫째 버튼", b2: "둘째 버튼", file: "파일 이름", status: "진행 글", from: "보낸 사람", time: "때", logo: "로고 글자", q: "검색 칸", hint: "아래 글", code: "큰 숫자" } as Record<PopupTxKey, string>,
  editAria: (f: string) => `${f} 고치기`,
};

/** 꾸밈 창의 처음 글자(시안 DEF의 모양 · 글은 지어낸 예시 — 시안의 "[…]" · 예시 홈 이름은 옮기지 않았어요) — 검색창 로고는 홈 이름 */
export function popupDefaults(type: PopupType, homeName: string): Record<PopupTxKey, string> {
  const blank = { title: "", msg: "", sub: "", b1: "", b2: "", file: "", status: "", from: "", time: "", logo: "", q: "", hint: "", code: "" };
  const t: Record<PopupType, Partial<Record<PopupTxKey, string>>> = {
    error: { title: "오류", msg: "알 수 없는 오류가 발생했어요", sub: "오류 코드 0x0000", b1: "확인", b2: "취소" },
    download: { title: "다운로드 중", file: "새 그림_최종_진짜최종.png", status: "남은 시간 약 3초", b1: "취소" },
    message: { title: "새 메시지", from: "친구", msg: "오늘 뭐 해?", time: "방금", b1: "답장", b2: "나중에" },
    search: { title: "검색", logo: homeName || "검색", q: "보고 싶은 그림", b1: "검색", hint: "인기 검색어 · 일기 · 사진" },
    notfound: { title: "없는 페이지", code: "404", msg: "페이지를 찾을 수 없어요", sub: "주소를 다시 확인해 주세요", b1: "홈으로" },
    trash: { title: "휴지통", msg: "정말로 마음을 비울까요?", sub: "비운 마음은 되돌릴 수 없어요", b1: "예", b2: "아니요" },
  };
  return { ...blank, ...t[type] };
}
