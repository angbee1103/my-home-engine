/**
 * 프로필형 화면의 글(F10 · 시안 6-1 ~ 6-6 · D4 4-5).
 * 따옴표 글은 시안 그대로예요. 〈 〉로 적은 줄은 시안에 없어서 Claude가 정한 글이에요(23 문서 10장 S).
 * 이름 뒤 조사는 withJosa(lib/text/josa.ts)로만 붙여요. 숫자는 limits.ts에서만 와요.
 */

import type { BaseFont } from "@/lib/config/keys";
import { CARD_LIMITS } from "@/lib/config/limits";
import { withJosa } from "./josa";

/** 글꼴 고르기의 이름(기본 글꼴 넷 — 구글 폰트 · 올린 글꼴은 F20) */
export const FONT_NAME: Record<BaseFont, string> = { sans: "고딕", serif: "명조", hand: "손글씨", dot: "도트" };

export const LIST = {
  newCard: "새 카드",
  /** 〈 〉 폰의 새 카드 버튼 이름(그림 버튼) */
  newCardAria: "새 카드 만들기",
  open: (name: string, line: string) => [name, line].filter(Boolean).join(", "),
  pick: (name: string) => `${name} 선택`,
  tagButton: "태그 바꾸기",
  up: "앞으로 옮기기",
  down: "뒤로 옮기기",
  font: "글꼴",
  revert: "되돌리기",
  editing: "편집 중",
  /** 〈 〉 글자 바로 고치기 칸 이름 */
  nameField: (name: string) => `${name} · 이름 고치기`,
  lineField: (name: string) => `${name} · 한 줄 소개 고치기`,
  /** 〈 〉 */
  saved: "고친 글자를 저장했어요",
  moved: "순서를 바꿨어요 · 내가 정한 순서로 보여요",
  notMineText: "내가 쓴 카드만 글자를 고칠 수 있어요",
  /** 목록 편집의 카드마다 [그림 넣기 · 자르기](시안 6-1 · 6-2 · 확인 2026-12-02 ⓒ) */
  bustPick: (name: string) => `${name} · 목록 그림 넣기 · 자르기`,
  bustSaved: "목록 그림을 바꿨어요",
} as const;

/** 편집 모드의 [태그 바꾸기](시안 6-1 · 6-2 · D4 4-5) */
export const TAG_SHEET = {
  title: (n: number) => `카드 ${n}명의 태그 바꾸기`,
  /** 시안 6-1 "고른 카드의 태그 바꾸기 ·" */
  note: "고른 카드의 태그 바꾸기 · 고른 태그로 바뀌어요(하나도 안 골라도 돼요)",
  newTag: "+ 새 태그",
  newTagLabel: "새 태그 이름",
  addNew: "더하기",
  apply: "바꾸기",
  cancel: "취소",
  /** 시안 6-1 "N명의 태그를 바꿨어요 · #태그" */
  done: (n: number, tags: string[]) => `${n}명의 태그를 바꿨어요${tags.length ? ` · ${tags.map((t) => `#${t}`).join(" ")}` : " · 태그 없음"}`,
  /** 〈 〉 남의 카드는 고칠 수 없어서(D2 4-2) 내 카드에만 바꿔요 */
  skipped: (n: number) => `내가 쓰지 않은 카드 ${n}명은 그대로예요`,
  noneMine: "내가 쓴 카드만 태그를 바꿀 수 있어요",
  tooMany: "한 카드에 붙일 수 있는 태그 수를 넘어요",
} as const;

/** 글꼴 창(시안 6-1 · 6-3 "글꼴") */
export const FONT_SHEET = {
  title: "글꼴",
  tabs: { name: "이름·제목", body: "본문" },
  theme: "테마 기본",
  themeSub: "이 테마가 원래 쓰는 글꼴",
  sample: "가나다 Abc",
  forList: "글꼴은 프로필 목록 전체에 적용돼요.",
  forCard: "글꼴은 이 카드에만 적용돼요.",
  /** 〈 〉 */
  more: "구글 폰트 · 글꼴 파일 올리기는 제어판의 테마 글꼴과 같이 열려요.",
  close: "닫기",
} as const;

/** 처음으로 되돌리기(시안 6-1 · 6-3 · D4 3-1 다) */
export const REVERT = {
  /** 고침 2026-12-03: 기준 = 마지막 [완료] 모습(처음 쓴 글이 아니라) */
  title: "편집 전으로 되돌릴까요?",
  list: "이번 편집에서 고친 이름 · 한 줄 소개 · 목록 그림이 모두 마지막으로 [완료]한 모습으로 돌아가요. 되돌린 뒤에는 다시 가져올 수 없어요.",
  card: "이번 편집에서 고친 글과 그림이 모두 마지막으로 [완료]한 모습으로 돌아가요. 되돌린 뒤에는 다시 가져올 수 없어요.",
  keep: "그대로 두기",
  go: "되돌리기",
  done: "편집 전으로 되돌렸어요",
} as const;

/** 프로필 보기(시안 6-3 · 6-4) */
export const VIEW = {
  back: "프로필 목록으로",
  prev: "앞 글로 가기",
  next: "다음 글로 가기",
  edit: "편집",
  editAria: "이 카드 편집하기",
  editing: "편집 중",
  /** 시안 6-3 "공개 범위 · 멤버 공개" + title "바꾸려면 [쓰기 화면]에서" */
  vis: (name: string) => `공개 범위 · ${name}`,
  visHint: "바꾸려면 [쓰기 화면]에서",
  font: "글꼴",
  writer: "쓰기 화면",
  revert: "되돌리기",
  done: "완료",
  panel: "정보 패널 열고 닫기",
  tabs: { profile: "프로필", log: "로그", rel: "관계" },
  tabsLabel: "카드 정보",
  dockFold: "다른 버전 접기",
  dockOpen: "다른 버전 펼치기",
  verAria: (name: string, now: boolean) => `${name}${now ? " · 지금 보는 버전" : " 버전으로 가기"}`,
  verAdd: "다른 버전 글 이어붙이기",
  verUnnamed: "이름 없는 버전",
  verName: "이 버전 이름 · 다른 카드의 동그라미 이름도 같이 바뀌어요",
  stats: "능력치",
  statMax: (n: number) => `${n}점 만점`,
  line: "한 줄",
  logIntro: "이 캐릭터가 나온 글이에요. 포스팅형 게시판과 이어져요.",
  logEmpty: "아직 담은 글이 없어요.",
  logAdd: "+ 포스팅형 글 이어붙이기",
  relIntro: "다른 캐릭터와의 관계예요.",
  relEmpty: "아직 적은 관계가 없어요.",
  relAdd: "+ 관계 더하기",
  relName: "상대 캐릭터 이름",
  relRel: "관계 이름",
  relLine: "둘 사이 한 줄",
  relRemove: (n: string) => `${n || "이 관계"} 빼기`,
  relFace: (n: string) => `${n || "상대"} 얼굴 그림 넣기`,
  noTabs: "탭을 다 꺼 둔 카드예요.",
  /** 캐릭터 브금 — 들어오면 바로 나와요(포스팅 글 브금과 같음 · 확정 2026-12-02) */
  bgmPlay: "캐릭터 브금 틀기",
  bgmPause: "캐릭터 브금 멈추기",
  bgmUntitled: "캐릭터 브금",
  /** 〈 〉 브라우저가 처음 누르기 전에는 소리를 막아서(D4 6장) */
  bgmWaiting: "♪을 누르면 브금이 나와요",
  bgmLoading: "불러오는 중…",
  bgmError: "재생할 수 없어요",
  bgmOff: "이 기기에서 브금을 꺼 두었어요",
  /** 바로 고치기 — 무대 위 칸(시안 6-3 · 6-4) */
  backLabel: "배경",
  /** 폰에서 접고 펴는 머리 단추 */
  backFold: "배경",
  bgmFold: "브금",
  bgmTitleField: "캐릭터 브금 보일 제목",
  bgmUrlField: "캐릭터 브금 유튜브 주소 · 영상이나 플리",
  verPic: "이 버전 동그라미 그림 넣기 · 자르기",
  /** 그림이 마우스를 피하는 효과(시안 6-3 · 6-4) */
  dodgeOn: "그림이 마우스를 피하는 효과 끄기",
  dodgeOff: "그림이 마우스를 피하는 효과 켜기",
  dodgeSaidOn: "그림이 마우스를 피해요",
  dodgeSaidOff: "그림이 가만히 있어요",
  autosave: "쓴 글과 넣은 그림은 저절로 저장돼요.",
  /** 〈 〉 */
  saving: "저장하는 중…",
  saved: "저장했어요",
  fullPick: "전신 그림 넣기",
  headPick: "두상 그림 넣기",
  up: "위로",
  down: "아래로",
  blockMove: (kind: string) => `${kind} 순서 바꾸기`,
  barColor: (k: string) => `${k || "능력치"} 막대 색`,
  noFull: "전신 그림이 없어요",
  locked: "비밀번호가 걸린 카드예요",
  lockedButton: "비밀번호 쓰기",
} as const;

export const BLOCK_NAME = { text: "글", table: "표", stat: "스탯창" } as const;

/** 고르는 창(로그 · 다른 버전) */
export const PICK = {
  logTitle: "포스팅형 글 고르기",
  logSearch: "제목으로 찾기",
  logNone: "맞는 글이 없어요",
  verTitle: "이어붙일 프로필 글을 골라요",
  /** 〈 〉 D7 10장 ① */
  verNote: "내가 쓴 카드만 나와요. 이어붙이면 저쪽 카드에도 이 카드가 같이 걸려요.",
  verSearch: "이름이나 버전 이름으로 찾기",
  verNone: "이어붙일 수 있는 내 카드가 없어요",
  add: "담기",
  added: "담김",
  close: "닫기",
  full: (n: number) => `${n}개까지 담을 수 있어요`,
} as const;

/** 프로필 쓰기(시안 6-5 · 6-6) */
export const WRITE = {
  newTitle: "프로필 쓰기",
  editTitle: "프로필 고치기",
  back: "← 프로필 목록",
  save: "임시저장",
  savedJust: "방금 임시저장됨",
  savedAt: (t: string) => `${t}에 임시저장`,
  preview: "미리보기",
  backToEdit: "쓰기로 돌아가기",
  editingNote: "이미 올린 카드를 고치는 중이에요. 저장하면 게시글에 바로 반영돼요.",
  submit: "올리기",
  saveEdit: "고친 내용 저장",
  quit: "그만두기",
  cancelEdit: "고치지 않고 돌아가기",
  posted: "카드를 올렸어요",
  updated: "고친 내용을 저장했어요",
  failed: "올리지 못했어요. 다시 해 주세요.",
  fixList: (names: string[]) => `고칠 곳 · ${names.join(" · ")}`,
  full: "전신 그림",
  fullSub: "배경이 투명한 그림을 넣어요. 칸을 누르면 그림을 고르고 맞춰요.",
  fullPick: "[전신 그림 넣기]",
  fullChange: "전신 그림 바꾸기",
  fullRemove: "전신 그림 빼기",
  back2: "뒷배경",
  backModes: { blur: "전신 흐리게", color: "단색", photo: "사진" },
  backPhoto: "[배경 사진 넣기]",
  backPhotoChange: "배경 사진 바꾸기",
  backPreview: "미리보기",
  blur: "흐리게",
  zoom: "확대",
  x: "좌우",
  y: "위아래",
  color: "배경 색 고르기",
  colorCode: "배경 색 코드",
  bust: "목록에 보일 흉상",
  bustSub: "전신에서 보일 부분만 끌어서 맞춰요. 한 번 맞추면 PC와 폰에 같이 보여요. 전신을 바꾸면 여기도 같이 바뀌어요.",
  bustPick: "목록 흉상 자르기",
  bustFrom: "게시글 전신에서 자르기",
  bustFromHint: "게시글에 넣은 전신 그림에서 보일 부분만 잘라요. 전신을 바꾸면 여기도 같이 바뀌어요.",
  names: "이름과 태그",
  name: "캐릭터 이름",
  nameEmpty: "캐릭터 이름을 써 주세요",
  aff: "소속 · 커뮤 이름",
  date: "날짜 · 목록과 게시글에 보여요",
  line: "한 줄 소개 · 목록 카드의 이름 아래에 보여요",
  tags: "태그 · 몇 개든 넣고 뺄 수 있어요. 하나도 없어도 돼요.",
  tagPlaceholder: "태그 쓰고 엔터",
  tagRemove: (t: string) => `${t} 태그 빼기`,
  charColor: "캐릭터 색 · 스탯 막대와 강조색이 이 색을 따라가요. 줄마다 따로 바꿀 수도 있어요.",
  charColorPick: "캐릭터 색 고르기",
  charColorCode: "캐릭터 색 코드",
  vis: "공개 범위",
  tabs: "탭 구성",
  tabsSub: "게시글에 보일 탭을 골라요. 안 쓰는 탭은 꺼두면 게시글에 안 나와요. 프로필을 통째로 꺼도 괜찮아요.",
  noTab: "탭을 다 끄면 게시글에는 전신 그림과 이름만 보여요.",
  basics: "얼굴과 기본 정보",
  basicsSub: "칸 이름도 직접 고쳐요. 줄은 마음대로 더하고 뺄 수 있어요.",
  headPick: "[두상 그림 넣기]",
  rowKey: "칸 이름",
  rowVal: (k: string) => `${k || "칸"} 내용`,
  addRow: "+ 줄 더하기",
  up: "위로",
  down: "아래로",
  removeRow: "이 줄 빼기",
  intro: "소개 쓰기",
  introSub: "아래에서 글 · 표 · 스탯창을 꺼내 써요. 넣은 뒤에 순서를 바꿔도 돼요.",
  addText: "글",
  addTable: "표",
  addStat: "스탯창",
  addTextAria: "글 칸 더하기",
  addTableAria: "표 넣기",
  addStatAria: "스탯창 넣기",
  noBlocks: "글 · 표 · 스탯창을 눌러서 넣어요.",
  removeBlock: "이 칸 빼기",
  introPlaceholder: "여기에 소개를 써요. 성격, 말투, 지금 뭘 하고 있는지 자유롭게요. 길어져도 괜찮아요.",
  statMax: "만점",
  statMaxAria: "이 스탯창 만점",
  statChar: "캐릭터 색으로 맞추기",
  statKey: "능력치 이름",
  statNum: (k: string, max: number) => `${k || "능력치"} 수치 0부터 ${max}`,
  statColor: (k: string) => `${k || "능력치"} 막대 색`,
  addStatRow: "+ 능력치 더하기",
  blockAdded: (name: string) => `${withJosa(name, "을/를")} 넣었어요`,
  blocksFull: `소개 칸은 ${CARD_LIMITS.blocks}개까지 넣을 수 있어요`,
  logs: "로그",
  logsSub: "이 캐릭터가 나온 포스팅형 글만 골라 담아요. 게시글에서 누르면 그 글로 넘어가요. AU가 다르면 그 AU 글만 담으면 돼요.",
  logsPick: "+ 포스팅형 글 고르기",
  logsCount: (n: number) => `${n}개`,
  rels: "관계",
  relsSub: "다른 캐릭터와의 관계예요. 줄은 마음대로 더하고 뺄 수 있어요.",
  relsCount: (n: number) => `${n}명`,
  vers: "다른 버전",
  versSub: "같은 캐릭터의 다른 그림을 이어붙여요. 누르면 그 버전의 프로필·로그·관계로 넘어가요. 이어붙이면 저쪽 글에도 이 글이 같이 걸려요. 없으면 게시글에 아무것도 안 보여요.",
  versCount: (n: number) => (n ? `${n}개` : "없음"),
  verName: "이 카드의 버전 이름 · 다른 카드의 동그라미 옆에 보여요",
  verFace: "이 카드의 동그라미 그림",
  verFaceFrom: "이 버전 전신에서 자르기",
  verFaceHint: "위에 넣은 전신 그림에서 보일 부분만 잘라요. 전신을 바꾸면 여기도 같이 바뀌어요.",
  verRemove: "빼기",
  verAdd: "이어붙이기",
  bgm: "캐릭터 브금",
  bgmTitle: "보일 제목",
  bgmUrl: "유튜브 주소 · 영상이나 플리",
  bgmBad: "유튜브 주소를 써 주세요",
  fx: "화면 효과",
} as const;

export const FIELD_NAME: Record<string, string> = {
  title: "캐릭터 이름",
  vis: "공개 범위",
  password: "글 비밀번호",
  tags: "태그",
  card: "카드 칸",
  bgm: "캐릭터 브금",
  color: "캐릭터 색",
  back: "뒷배경",
  intro: "소개",
  logs: "로그",
  versions: "다른 버전",
  image: "그림",
};
