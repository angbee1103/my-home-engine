/**
 * 페어 정리형 화면 글(시안 5-1 · 5-2 · 5-15 · 5-16 · 5-3 편집 줄 · D4 4-4).
 * 〈 〉 표시는 시안에 없어서 더한 글이에요.
 */

import type { PairFrame, PairListTheme } from "@/lib/data/pair";
import { withJosa } from "./josa";

/** 페어틀 테마 이름(시안 순서 — D5 15장 C full · poster · stream · store · rpg · chat) */
export const FRAME_NAME: Record<PairFrame, string> = {
  full: "기본형",
  poster: "풀스크린형",
  stream: "스트리밍풍",
  store: "게임 스토어풍",
  rpg: "RPG 정보창",
  chat: "메신저 대화형",
};

/** 목록 모양 이름(시안 5-1 — 제어판 F20에서 고름) */
export const LIST_THEME_NAME: Record<PairListTheme, string> = { receipt: "영수증형", cd: "CD형", ticket: "티켓형", obi: "띠지형", minimal: "미니멀" };

export const LIST = {
  newPair: "새 페어",
  /** 폰의 새 페어 버튼 이름(그림 버튼 — 시안 5-2 aria-label "새 페어") */
  newPairAria: "새 페어",
  open: (pair: string, a: string, b: string) => `${pair}, ${a} 그리고 ${b} 페어 정리 보기`,
  pick: (pair: string) => `${pair} 선택`,
  /** 시안 5-1 띠지형 안내 */
  obiNote: "페어 이름이 길면 그 띠지만 길어져요 · 이름 칸에는 글자 대신 사진을 가득 넣을 수도 있어요(페어마다) · 옆으로 밀어서 더 보기",
  nameImg: (pair: string) => `${pair} (이름 칸 사진)`,
} as const;

/** 새 페어 만들기 창(시안 5-1 · 5-2 · D4 4-4) */
export const NEW = {
  title: "새 페어 만들기",
  name: "페어 이름",
  namePh: "[페어 이름]",
  frame: "페어틀 테마 (나중에 바꿔도 돼요)",
  note: "만들면 페어 화면으로 들어가요. 빈 그림 칸과 글씨를 눌러서 바로 채워요.",
  cancel: "취소",
  go: "만들고 채우러 가기",
  /** 〈 〉 */
  needName: "페어 이름을 써 주세요",
  made: "페어를 만들었어요",
} as const;

/** 페어 바로 편집(시안 5-15 · 5-16) */
export const EDIT = {
  back: "← 목록",
  backAria: "목록으로",
  /** 〈 〉 페어틀 편집에서 [숨은 칸] · [목록 카드]로 왔을 때(2026-12-03) */
  backFrame: "← 페어틀로",
  backFrameAria: "페어틀 편집으로 돌아가기",
  title: "편집 중 · 눌러서 채우기",
  previewing: "미리보기 중",
  /** 2026-12-07: "페어틀" 탭이 진짜 페어틀(RPG 등)과 헷갈려서 "모든 칸"으로 — 영어 열쇠 pair · card 그대로 */
  tabs: { pair: "모든 칸", card: "목록 카드" },
  /** 〈 〉 모든 칸 탭 위 한 줄 */
  allHint: (frame: string) => `페어틀(${frame})에 안 보이는 칸까지 여기서 다 채워요. 페어틀에서 어떻게 보이는지는 [${frame} 화면]에서 봐요.`,
  /** 〈 〉 숨은 칸에서 그 페어틀 화면(편집 중)으로 */
  toFrame: (frame: string) => `${frame} 화면`,
  toFrameAria: (frame: string) => `${frame} 페어틀 화면에서 편집하기`,
  revert: "되돌리기",
  frameSel: "페어틀 테마",
  listSel: "목록 테마 미리보기",
  vis: "공개 범위",
  pw: "비밀번호",
  pwAria: "페어 글 비밀번호",
  /** 시안 5-15 */
  privateNote: "비공개 페어는 쓴 사람과 홈 주인에게만 보여요. 공동 작성자도 못 봐요.",
  saved: "자동 저장됨",
  /** 〈 〉 */
  saving: "저장 중…",
  font: "글꼴",
  preview: "미리보기",
  backToEdit: "편집으로 돌아가기",
  backToEditShort: "편집",
  done: "완료",
  /** 〈 〉 화면 효과(D4 3-12 — 시안에 없어서 더함) */
  fx: "화면 효과",
  fxTitle: "화면 효과",
  close: "닫기",
  /** 〈 〉 */
  pwNeed: (n: number) => `비밀번호를 ${n}자 이상 쓰면 저장돼요`,
  notMine: "쓴 사람만 이 페어를 고칠 수 있어요",
  frameChanged: (name: string) => `페어틀 테마를 ${withJosa(name, "으로/로")} 바꿨어요`,
} as const;

/** 페어틀 탭(시안 5-15) */
export const PAIRTAB = {
  mainEmpty: "+ 메인 페어 그림 넣기 (PC 가로 · 폰 세로 따로 자르기)",
  mainEmptyM: "+ 메인 페어 그림 넣기\nPC 가로 · 폰 세로 따로 자르기",
  mainChip: "그림 바꾸기 · 자르기",
  mainAria: "메인 페어 그림 넣기·자르기",
  mainTitle: "메인 페어 그림 넣기",
  pcSlot: "PC 가로 16:9",
  mobSlot: "폰 세로 9:16",
  pairNo: "PAIR NO.",
  since: " · SINCE ",
  sinceAria: "시작한 날",
  sincePh: "날짜",
  noAria: "번호",
  tagsAria: "태그 · 띄어 쓰면 여러 개",
  tagsPh: "#태그",
  name: "페어 이름 쓰기",
  sub: "[영문 부제]",
  intro: "[한 줄 소개를 눌러서 쓰기]",
  charPh: (k: string) => `[캐릭터 ${k}]`,
  bustAria: (k: string) => `${k} 흉상 넣기`,
  bustEmpty: "+ 흉상",
  bustFull: "[흉상]",
  bustTitle: (k: string) => `${k} 흉상 넣기`,
  bustSlot: "흉상 1:1",
  height: "키",
  heightUnit: "cm",
  sex: "[성별]",
  sexLabel: "성별",
  feats: "[특징 · 줄마다 하나씩]",
  featsLabel: "특징",
  fullAria: (k: string) => `${k} 전신 넣기`,
  fullEmpty: (k: string) => `+ ${k} 전신 넣기`,
  fullTitle: (k: string) => `${k} 전신 넣기`,
  fullSlot: "전신 3:5",
  crop: "자르기",
  character: (k: string) => `CHARACTER ${k}`,
  hair: "머리",
  eye: "눈",
  point: "포인트 (띠·막대 색)",
  hairAria: "머리 색",
  eyeAria: "눈 색",
  pointAria: "포인트 색",
  line: "[대사를 눌러서 쓰기]",
  note: "그릴 때 참고",
  notePh: "[흉터 위치, 오른손잡이 등]",
  removeChar: "이 캐릭터 빼기",
  /** 캐릭터를 뺀 뒤 알림(+ [되돌리기] — 고침 2026-12-03) */
  charRemoved: (name: string) => `${withJosa(name, "을/를")} 뺐어요`,
  addChar: "+ 캐릭터 추가",
  heightHead: (d: number) => `HEIGHT · ${d}cm 차이`,
  heightNote: "키를 고치면 기본형 페어틀의 키 막대가 이 비율로 그려져요.",
  /** 〈 〉 키재기 눈금(요청 2026-12-02) — 바닥이 0cm가 아니라는 것을 알려요 */
  heightScaleNote: (floor: number) => `키재기 눈금처럼 ${floor}cm부터 그려요. 키를 고치면 기본형 페어틀의 키 막대도 이 눈금으로 그려져요.`,
  relation: "RELATION",
  relTitle: "관계",
  relTitlePh: "[관계]",
  relFrom: "보내는 쪽 바꾸기",
  relTo: "받는 쪽 바꾸기",
  call: "[호칭]",
  callAria: "호칭",
  relRemove: "관계 줄 빼기",
  addRel: "+ 관계 줄",
  memo: "메모",
  memoPh: "[자유 글칸]",
  extras: "SD · EXTRA",
  extraRemove: "이 그림 빼기",
  extraLabel: "[설명]",
  extraLabelAria: "설명",
  addExtra: "+ 그림 추가",
  extraTitle: "SD · 추가 그림 넣기",
  extraCrop: "추가 그림 자르기",
  extraWhole: "원본 비율 그대로",
  extraSq: "정사각 1:1",
} as const;

/** 목록 카드 탭(시안 5-15) */
export const CARDTAB = {
  intro1: "페어 목록에서 이 페어가 보일 카드예요. 글씨와 그림을 눌러서 바로 채워요.",
  intro2: "목록 테마는 게시판 전체가 같이 쓰고(제어판), 여기서는 이 페어 카드의 내용·색만 정해요.",
  color: "카드 색",
  nameFont: "이름 폰트",
  addFont: "+ 폰트 추가…",
  nameCell: "이름 칸",
  text: "글자",
  photo: "사진",
  obiPhotoHint: "이름 칸에 사진이 띠지 위 · 양옆 끝까지 가득 들어가요. 세로로 긴 그림(1:3)이 잘 맞아요. 페어 이름은 목록 찾기 · 가나다순에 그대로 써요.",
  minimalNote: "미니멀 카드에는 그림 한 장 · 번호 · 페어 이름 · 캐릭터 이름만 보여요. 캐릭터 이름은 페어틀에 쓴 이름을 따라가요.",
  shop: "가게 이름",
  item: "항목",
  value: "값",
  addLine: "+ 줄 추가",
  edit: "글 고치기",
  cdAria: "CD 사진 넣기",
  cdEmpty: "+ CD 사진",
  cdFull: "[CD 사진]",
  cdTitle: "CD 사진 넣기",
  cdSlot: "CD 원판 1:1",
  coverAria: (label: string) => `${label} 넣기`,
  nameImgEmpty: "+ 이름 칸 사진",
  nameImgTitle: "이름 칸 사진 넣기",
  nameSlots: ["세로로 길게 1:3", "세로 1:2"] as const,
  comm: "[커뮤 이름]",
  date: "날짜",
  charLine: "[캐릭터 A] · [캐릭터 B]",
  sub: "[커뮤] / #태그",
  small: "[작은 글 · 캐릭터, 날짜, 태그]",
  pairName: "[페어 이름]",
} as const;

/** 글꼴 창(시안 5-15 · 5-3) */
export const FONT_SHEET = {
  title: "글꼴",
  tabs: { name: "이름·제목", body: "본문" },
  theme: "테마 기본",
  themeSub: "이 테마가 원래 쓰는 글꼴",
  sample: "가나다 Abc",
  added: "추가한 글꼴",
  googlePh: "구글 폰트 이름 (예: Gowun Dodum)",
  googleAria: "추가할 구글 폰트 이름",
  add: "추가",
  upload: "글꼴 파일 올리기 (.woff2 · .ttf)",
  hint: "글꼴은 지금 보고 있는 페어틀 테마에만 적용돼요. 글과 그림은 모든 테마가 같이 써요.",
  /** 〈 〉 목록 카드의 이름 폰트를 고를 때 */
  hintCard: "이름 폰트는 이 페어의 목록 카드에만 적용돼요.",
  close: "닫기",
  /** 〈 〉 X1-78 */
  badName: "구글 폰트 이름은 영어 글자 · 숫자 · 빈칸만 쓸 수 있어요",
  uploading: "글꼴 파일을 올리는 중…",
  badFile: "글꼴 파일(.woff2 · .ttf)만 올릴 수 있어요",
  tooBig: (mb: number) => `글꼴 파일은 ${mb}MB까지 올릴 수 있어요`,
  uploadFail: "글꼴 파일을 올리지 못했어요 · 다시 해 주세요",
} as const;

/** 페어틀 편집 줄(시안 5-3 · 5-4 — 페어틀 화면은 F12 · 지금은 자리 화면) */
export const FRAME_BAR = {
  back: "← 페어 목록",
  prev: "‹ 이전",
  next: "다음 ›",
  prevAria: "이전 페어",
  nextAria: "다음 페어",
  edit: "편집",
  editAria: "이 페어 편집하기",
  editing: "편집 중",
  vis: (label: string) => `공개 범위 · ${label}`,
  /** 〈 〉 2026-12-07 — 페어틀에서도 바로 바꿔요(누르면 작은 창) */
  visTitle: "공개 범위 바꾸기",
  fx: "화면 효과",
  /** 〈 〉 자료로 보기(기본형)에서 그 페어의 페어틀로 돌아가기 */
  toFrame: (frame: string) => `← ${frame}`,
  toFrameAria: (frame: string) => `${frame} 페어틀로 돌아가기`,
  theme: "테마",
  font: "글꼴",
  hidden: "숨은 칸",
  /** 기본형은 [숨은 칸] 대신(확정 2026-12-03 — 바로 편집의 [페어틀] 탭이 기본형과 겹쳐서) */
  card: "목록 카드",
  revert: "되돌리기",
  done: "완료",
  more: "⋯ 설정",
  moreAria: "편집 설정",
  /** 〈 〉 F12 자리 */
  soon: (frame: string) => `${frame} 페어틀 화면은 다음 묶음(F12)에서 만들어요. 지금은 이름과 편집 줄만 보여요.`,
  locked: "비밀번호를 입력하면 볼 수 있어요",
  lockedButton: "비밀번호 쓰기",
} as const;

/** 편집 설정 · 테마 바꾸기 · 되돌리기(시안 5-3 · 5-4) */
export const SETTINGS = {
  title: "편집 설정",
  theme: "페어틀 테마 바꾸기",
  font: "글꼴",
  hidden: "숨은 칸 (기본 편집)",
  card: "목록 카드 고치기",
  /** 고침 2026-12-03: 빈칸으로 지우는 "처음으로 되돌리기"는 없애고 편집 줄의 [되돌리기]와 같은 것(기준 = 마지막 [완료]) */
  revert: "되돌리기",
  /** 〈 〉 D4 3-12 */
  fx: "화면 효과",
  hint: "쓴 글과 넣은 그림은 저절로 저장돼요.",
  close: "닫기",
  themeTitle: "페어틀 테마 바꾸기",
  themeHint: "글과 그림은 그대로 두고 보이는 모양만 바뀌어요.",
  cancel: "취소",
  revertTitle: "편집 전으로 되돌릴까요?",
  revertBody: "이번 편집에서 고친 글과 그림이 모두 마지막으로 [완료]한 모습으로 돌아가요. 모든 페어틀 테마에 같이 적용되고, 되돌린 뒤에는 다시 가져올 수 없어요.",
  keep: "그대로 두기",
  go: "되돌리기",
  /** 〈 〉 */
  done: "편집 전으로 되돌렸어요",
} as const;
