/** 표 붙여넣기 · 되돌리기의 글(W9-②-다 · 시안 11-3 "표 붙여넣기") — 화면 글은 명사형 */
import { IMPORT_UNDO, PASTE } from "./limits";
import { UT } from "./textBond";

const num = (n: number) => n.toLocaleString("ko-KR");
export const PA = {
  open: "표 붙여넣기",
  title: (kind: string) => `${kind} 표 붙여넣기`,
  lead: "엑셀 · 구글 시트의 표를 복사해 한 번에 넣기. 한 칸에 값 하나. 넣는 즉시 저장.",
  busy: "저장하지 않은 고침 있음 — [저장] 또는 [되돌리기] 후 붙여넣기 가능",
  table: "무엇을 넣을지",
  /** 표의 이름 */
  tables: { main: (kind: string) => `${kind} 기본 표`, of: (kind: string, l: string) => `${kind} › ${l}`, sub: (a: string, b: string) => `${a} · ${b}`, tz: "시간대별" },
  tableHint: { main: "한 줄에 하나 — 효과와 여러 줄짜리 칸은 따로 된 표로", sub: (kind: string) => `먼저 만들어 둔 ${kind}에 줄을 더하는 표` },
  cols: (n: number) => `칸 순서 (${num(n)}칸)`,
  colHint: "이 순서 그대로, 또는 첫 줄에 칸 이름을 적으면 순서 무관",
  form: "양식 받기 (.xlsx)",
  formSay: "표마다 시트 하나 · 고르는 칸은 펼침 목록",
  copyHead: "칸 이름 복사",
  copied: "칸 이름 복사 완료 — 시트 첫 줄에 붙여넣기",
  copyFail: "복사 실패",
  box: "여기에 붙여넣기",
  boxPh: "표에서 복사한 줄 붙여넣기 (Ctrl + V · 길게 눌러 붙여넣기)",
  clear: "비우기",
  noTab: "칸이 나뉘지 않은 글 — 표에서 칸째로 복사해 붙여넣기 필요",
  more: `한 번에 ${num(PASTE.rows)}줄까지 — 나머지 줄은 빠짐`,
  extra: "정해진 칸보다 많은 칸은 무시됨",
  headOn: "첫 줄은 칸 이름으로 읽음",
  headLost: (l: string) => `모르는 칸 이름: ${l} — 그 칸은 무시됨`,
  looking: "확인 중…",
  lookFail: "확인 실패",
  retry: "다시 확인",
  steps: {
    title: "붙여넣는 순서",
    list: ["양식 파일을 받거나 칸 이름을 복사해 시트에 붙여넣기", "한 줄에 하나씩 채우기 — 모르는 칸은 비워 두기", "채운 줄을 복사해 가운데 칸에 붙여넣기", "빨간 칸 고치기", "[넣기] — 효과와 여러 줄짜리 칸은 표를 바꿔 이어서"],
  },
  /** 요약 */
  sum: { ok: (n: number) => `넣을 줄 ${num(n)}`, bad: (n: number) => `고칠 줄 ${num(n)}`, same: (n: number) => `같은 이름 ${num(n)}`, draft: (n: number) => `덜 채움 ${num(n)}`, full: (n: number) => `한도 초과 ${num(n)}` },
  onlyBad: "고칠 줄만 보기",
  st: { new: "새로", over: "덮어쓰기", skip: "건너뜀", both: "새 이름", bad: "고칠 것", full: "한도 초과", draft: "덜 채움", add: "더하기" },
  row: (n: number) => `${num(n)}번째 줄`,
  fix: (l: string) => `${l} 고치기`,
  draftNote: "덜 채움 = 꼭 필요한 칸이 비어 있는 줄. 넣은 뒤 목록에서 채우면 놀이에 나옴.",
  badNote: "고칠 줄은 넣지 않음 — 빨간 칸을 눌러 여기서 바로 수정 가능.",
  same: "같은 이름이 있으면",
  sames: { skip: "건너뛰기", over: "덮어쓰기", both: "둘 다 두기" },
  sameSay: { skip: "이미 있는 것은 그대로", over: "적은 칸만 바뀜 · 빈 칸은 그대로", both: "새것의 이름 뒤에 (2)" },
  mode: "이미 있는 줄은",
  modes: { add: "뒤에 더하기", replace: "바꾸기" },
  modeSay: { add: "있던 줄은 그대로", replace: "붙여넣은 이름의 있던 줄을 비우고 넣음" },
  go: (n: number) => (n ? `${num(n)}줄 넣기` : "넣을 줄 없음"),
  going: "넣는 중…",
  did: (n: number) => `${num(n)}줄 넣기 완료`,
  fail: "넣기 실패 — 아무것도 바뀌지 않음",
  changed: "그사이 목록이 바뀜 — 다시 확인 필요",
  back: "목록으로",
  /** 방금 넣은 것 되돌리기 */
  undo: {
    strip: (l: string, n: number) => `방금 넣은 것 — ${l} ${num(n)}줄`,
    note: `${num(IMPORT_UNDO / 60_000)}분 안에 되돌리기 가능 · 다른 표를 넣으면 앞의 것은 되돌리기 불가`,
    go: (n: number) => `방금 넣은 ${num(n)}줄 되돌리기`,
    ask: (l: string, n: number) => `${l} ${num(n)}줄 되돌리기 — 새로 넣은 것은 삭제, 덮어쓴 것은 이전 값으로`,
    yes: "되돌리기",
    no: "그만두기",
    did: (n: number) => `${num(n)}개 되돌리기 완료`,
    none: "되돌릴 것 없음 — 시간이 지났거나 이미 되돌림",
    kept: (n: number) => `남겨 둔 것 ${num(n)}개`,
    why: { held: "캐릭터가 가지고 있음", used: "다른 곳에서 쓰는 중", moved: "넣은 뒤 고침", run: "진행 중인 흐름에서 쓰는 중", gone: "이전 값이 가리키던 것이 없어짐" },
    close: "닫기",
  },
  /** 칸 이름 */
  l: { parent: (kind: string) => `${kind} 이름`, owner: "주인 캐릭터", idx: "번호", grade: "등급", kind: "효과 종류", pick: "고를 것", tg: "누구에게", tgN: "몇 명까지", val: "수치", dur: "얼마 동안", durN: "N", pct: "확률 (%)", one: "이름" },
  /** 지속의 이름 — 턴 · 시간 · 번은 다음 칸 "N"에 */
  durs: { ...UT.set.durs, story: "다음 스토리까지" },
  /** 못 읽은 까닭 */
  why: {
    empty: "비어 있음", num: "숫자가 아님", range: (a: number, b: number) => `${num(a)} ~ ${num(b)} 사이`, bool: "켬 · 끔 가운데 하나", none: "목록에 없는 값", two: "같은 이름이 둘 이상 — 화면에서 고르기", noPar: (n: string, kind: string) => `이름이 "${n}"인 ${kind} 없음 — 기본 표를 먼저 넣기`,
    idx: (n: number) => `${num(n)}번까지`, val: "숫자 · 1D6 · 힘×2 꼴", amt: "숫자 · 2D6+1 꼴", here: "이 자리에 넣을 수 없는 효과", noPick: "고를 것이 없는 효과 — 비우기", noVal: "수치가 없는 효과 — 비우기", unused: "이 줄에서는 쓰지 않는 칸 — 무시됨", noTable: (n: string) => `"${n}"에서는 쓰지 않는 표 — 그 항목의 설정에서 먼저 켜기`, twice: "위에 같은 이름의 줄이 있음", rowsFull: (n: number) => `한 항목에 ${num(n)}줄까지`, long: (n: number) => `${num(n)}자까지`, off: "꺼진 시스템의 목록",
  },
  /** 칸 도움말 */
  help: {
    need: "꼭", may: "비워도 됨", txt: (n: number) => `글 ${num(n)}자까지`, num: (a: number, b: number) => `숫자 ${num(a)} ~ ${num(b)}`, bool: "켬 / 끔", par: (kind: string) => `이미 있는 ${kind}의 이름`, amt: "숫자 · 2D6 · 1D6+2", parts: "숫자 · 1D6 · 1D6+2", eff: "효과 이름 하나", pick: "효과에 따라 — 스탯 · 상태이상 · 게이지 …", val: "숫자 · 1D6 · 힘×2 · + − 로 잇기 · 끝에 %", durN: "턴 · 시간 · 번의 수", idx: "번호 또는 이름", ref: "이미 있는 것의 이름", more: (list: readonly string[], n: number) => (n > list.length ? `${list.join(" · ")} 외 ${num(n - list.length)}개` : list.join(" · ")),
  },
  /** 양식 파일 */
  x: { file: (kind: string) => `${kind} 양식.xlsx`, help: "칸 설명", pick: "고르는 값", heads: ["표", "칸", "적는 법", "예시"], tip: ["표마다 시트 하나 — 채운 뒤 줄을 복사해 붙여넣기 칸에 붙여넣기.", "첫 줄(칸 이름)은 같이 복사해도 됨.", "그림 · 조건 · 장소 연결은 붙여넣기 대상 아님 — 화면에서 넣기."] },
  noPaste: "그림 · 조건은 붙여넣기 대상 아님 — 넣은 뒤 화면에서.",
} as const;
