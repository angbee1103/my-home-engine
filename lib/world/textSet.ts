/** 세계 설정의 글 — 디자인 › 배경 · 효과 / 다크 컬러칩 / 알림 · 권한, 플레이 화면의 라이트 · 다크 버튼(W9-① · D11-W9-1). 나머지 설정 글은 text.ts의 WT.set */
import type { WorldAl, WorldSpec } from "./keys";

export const ST = {
  tone: {
    light: "라이트",
    lightHint: "처음 들어온 사람에게 보이는 색이에요. 세계 목록 · 소개 · 캐릭터 화면도 이 색이에요.",
    dark: "다크",
    on: "다크 컬러칩 두기",
    onSub: "켜면 플레이 화면에 라이트 / 다크 버튼이 생겨요. 보는 사람이 자기 기기에서 골라요.",
  },
  back: {
    pic: "배경 그림",
    pc: "PC 화면",
    mob: "폰 화면",
    picHint: "플레이 화면 뒤에 화면 가득 깔려요 — 넘치는 곳은 [맞추기]로 PC와 폰에 따로 정해요. 장소에 배경 그림이 따로 있으면 그 장소에서는 장소 그림이 보여요.",
    dim: "배경 덮는 정도",
    dimHint: "배경 그림 위에 배경색을 이만큼 덮어요. 어두운 색이면 어두워지고 밝은 색이면 하얘져요.",
    tr: "칸 투명도",
    trHint: "대화목록 · 대화 · 상태 칸과 머리줄이 비쳐요. 창과 메뉴는 안 비쳐요.",
    pct: "%",
    fx: "화면 효과",
    fxHint: "플레이 화면에만 나와요. 보는 사람은 홈의 테마 메뉴에서 자기 기기의 화면 효과를 끌 수 있어요.",
    tabs: { e: "효과", s: "양 · 색 · 자리" },
    layers: { back: "칸 뒤", front: "칸 앞" },
    fxOf: (p: string | null, f: string | null) => [p, f].filter(Boolean).join(" · "),
    sample: "플레이 화면",
    sampleRoom: "현관 앞",
    sampleLine: "문틈으로 바람이 들어와요.",
    darkOf: (name: string) => `다크 · ${name}`,
  },
  /* 마우스 커서(W9-③ · 28 문서 8-11) */
  cur: {
    head: "이 세계의 마우스 커서", at: { sys: "기본 커서", own: "이 세계 커서", home: "홈 커서 그대로" },
    say: { sys: "컴퓨터의 원래 커서. 홈의 커서는 이 세계 안에 안 나옴.", own: "플레이 화면에 표시. 캐릭터 · 관리 화면에는 기본 커서.", home: "보는 사람의 홈에 켜 둔 커서 설정을 그대로 따름." },
    off: "보는 사람은 홈의 테마 메뉴에서 자기 기기의 커서 효과를 끌 수 있음.", try: "여기서 움직이고 눌러 보기",
  },
  /* 구역마다의 미리보기와 왼쪽 줄의 작은 글(시안 11-1 `pvTitle` · `nav.sub`) */
  pv: {
    where: { basic: "세계 목록 카드", people: "사람 · 시스템 계정", chr: "캐릭터 만들 때", dice: "판정 한 번", time: "화면 위 시간 표시", sys: "켠 시스템", design: "세계 모양", alert: "알림 예시" }, bgm: "들어올 때 깔리는 브금",
    before: "들어가기 전에", gm: "GM", cogm: "공동 GM", join: "참여", per: "캐릭터", spec: "구경", none: "없음", atMost: (n: number) => `최대 ${n}명`, night: "밤이 되었다. 모두 베이스캠프로 돌아간다.",
    total: (n: number) => `주스탯 · 총점 ${n}점 (고르게 나눈 예시)`, bars: "상태", pf: "프로필 칸", face: "사진 · 이름", fixed: "고정", one: "한 줄", many: "여러 줄", start: "시작할 때", bag: "가방", eq: "장비칸", items: "시작 아이템", money: "화폐",
    roll: (kind: string, die: string) => `${kind} 판정 · ${die}`, sum: (r: number, stat: string, v: number, all: number, goal: number, ok: string) => `주사위 ${r} + ${stat} ${v} = ${all} · 성공수치 ${goal} → ${ok}`, ok: "성공", no: "실패",
    crit: (hi: string, lo: number) => `${hi}이 나오면 대성공 · ${lo} 이하면 대실패`, hi: (n: number) => `${n} 이상`, noCrit: "대성공 · 대실패 없음", coop: (t: string) => `협동: ${t}`, noTime: "일차 · 시간대 표시 없음", sleep: "잠자기를 하면 다음 시간대로, 마지막 다음은 처음 시간대로.",
    on: (n: number) => `${n}개 켬`, alOn: (n: number, all: number) => `${n} / ${all} 켬`, noAl: "기본으로 켠 알림 없음", dayOn: "일차 표시", tzOf: (n: number) => `시간대 ${n}개`, cust: "직접 고른 색", statOf: (n: number) => `주스탯 ${n}`, barOf: (l: string) => `상태 ${l}`, goalOf: (n: number) => `성공수치 ${n}`,
    al: { msg: "하나: 천천히 가자.", call: "@하나 — 두리가 부름", story: "다음 일차 시작", battle: "전투 시작 · 행동 선택", vote: "투표: 어디로 갈까?", hand: "편지 도착", done: "버섯 수확 완료", tracker: "추적자 등장" } satisfies Record<WorldAl, string>,
  },
  al: {
    head: "알림 기본값",
    names: {
      msg: ["내가 있는 방 새 메시지", ""], call: ["내 캐릭터 불림 (@이름)", ""], story: ["스토리 진행", "일차 · 모든 대화방 공지 · 엔딩"], battle: ["전투", "시작 · 새 라운드 · 끝나기 2분 전 · 대련"],
      vote: ["투표", "시작"], hand: ["편지 · 통신", ""], done: ["제작 완성 · 수확", ""], tracker: ["추적자 등장", ""],
    } satisfies Record<WorldAl, [string, string]>,
    sub: "켜면 기본으로 알림이 가요",
    note: "여기서 정하는 것은 처음 값이에요. 참여자는 플레이 화면의 톱니바퀴에서 저마다 켜고 끄고, 한 번이라도 직접 정한 알림은 여기서 바꿔도 그대로예요.",
    allOn: "모두 켬",
    offs: (n: string) => `끔: ${n}`,
  },
  perm: {
    head: "권한표",
    note: "정해져 있는 표라 바꿀 수 없어요. 구경 · 복제 줄은 이 세계의 설정에 따라 달라져요.",
    cols: ["할 일", "GM · 공동 GM", "참여자", "구경꾼"],
    yes: "됨",
    no: "안 됨",
    spec: { no: "안 됨", member: "홈 멤버만 공개 방", guest: "손님도 공개 방" } satisfies Record<WorldSpec, string>,
    copyOn: "됨 (복제 허용 켬)",
    copyOff: "안 됨 (복제 허용 끔)",
    rows: {
      story: "스토리 진행 · 블록 편집 · GM 도구 · 전투 일시정지", room: "대화방 만들기", manage: "대화방 완료 · 참여자 넣고 빼기", mine: "내 메시지 수정 · 지우기", others: "남의 메시지 지우기",
      approve: "캐릭터 승인 (켠 세계)", copy: "세계 복제", file: "세계 파일 내보내기 · 가져오기", book: "책(PDF) 내보내기", read: "대화방 읽기", owner: "GM 넘기기 · 공동 GM 넣고 빼기 · 세계 지우기",
    },
    maker: "그 방을 만든 사람",
    day: "됨 (수정은 24시간 안)",
    readAll: "전부",
    readRoom: "열람 권한이 있는 방",
    gmOnly: "GM만",
  },
  /** 플레이 화면의 버튼 */
  tint: { toDark: "다크로 보기", toLight: "라이트로 보기", pref: "화면 색", prefSub: "이 기기에서만 바뀌어요.", light: "라이트", dark: "다크" },
} as const;
