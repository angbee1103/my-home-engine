/** 블록 편집기의 글(W9-④ · 시안 10-1 ~ 10-3). 시스템 글은 명사형으로 끝나요. 조사는 lib/text/josa.ts 하나로만. 노는 화면의 글은 textRun.ts · textFlow.ts */
import { withJosa } from "@/lib/text/josa";
import type { BlockKind } from "./engine/blocks";
import type { EntryKind, FlagScope } from "./keys";

const num = (n: number) => n.toLocaleString("ko-KR");
/** 블록의 이름 · 하는 일 */
export const BLOCK_NAME: Record<BlockKind, readonly [string, string]> = {
  text: ["글", "시스템 계정이나 MPC가 보내는 지문. 그림 · 영상도 함께 가능. 모든 대화방에 공지로도 전송 가능."],
  choice: ["선택지", "플레이어가 고르는 대로 갈라지는 길."],
  rand: ["대사 무작위", "적어 둔 대사 가운데 비율대로 하나."],
  roll: ["판정", "스탯 + 주사위 + 보정이 성공수치 이상이면 성공."],
  prob: ["확률", "확률대로 갈라지는 길. 여러 갈래 가능."],
  cond: ["조건", "플래그 · 아이템 · 시간대 등에 따라 갈라지는 길."],
  vote: ["투표", "투표 결과로 갈라지는 길."],
  puzzle: ["퍼즐 입력", "정답을 직접 입력해 맞히면 열리는 길."],
  battle: ["전투", "적 무리와 전투 시작. \"지면\" 갈래가 비면 세계 설정 › 전투의 규칙 적용."],
  effect: ["효과", "체력 · 오염도 · 스탯 · 상태이상 등의 변화."],
  gain: ["얻기", "아이템 · 화폐 · 레시피 · 펫 등을 지급."],
  lose: ["잃기", "아이템 · 화폐 · 행동 횟수를 잃음."],
  move: ["이동", "다른 장소로 이동."],
  quest: ["퀘스트", "목록의 퀘스트를 주거나 완료 처리."],
  shop: ["상점 열기", "MPC의 상점 창 열기. 물건과 가격은 목록 관리 › MPC."],
  board: ["게시판 열기", "게시판 창 열기. 걸린 퀘스트 표시."],
  edu: ["교육 열기", "MPC의 교육 창 열기."],
  gift: ["선물 받기", "가방에서 물건을 골라 MPC에게 주는 창 열기."],
  flag: ["플래그", "이름 붙인 스위치를 켜거나 끄기. 조건에서 확인."],
  letter: ["편지", "MPC가 보내는 편지. 늦게 도착도 가능."],
  bgm: ["브금 바꾸기", "유튜브 브금으로 바꾸기 · 세계 브금으로 돌아가기 · 끄기. 대화창에는 카드 없음."],
  draw: ["뽑기", "목록의 뽑기 표에서 뽑기."],
  timer: ["제한시간", "대화방에 걸리는 카운트다운. 아래 블록은 바로 이어지고, 시간이 끝나면 \"끝나면\" 갈래가 따로 실행."],
  time: ["시간 넘기기", "일차는 세계 전체, 시간대는 이 대화방만."],
  ending: ["엔딩", "목록의 엔딩 카드 표시. 뒤의 블록은 계속 이어짐."],
  pause: ["잠깐 멈춤", "정한 초만큼 쉬었다가 다음으로."],
  end: ["끝", "흐름 전체의 끝. 갈래 안에 두면 갈림길 아래로 이어지지 않음."],
};
export const CAT_NAME = { story: "이야기", judge: "판단", do: "일어나는 일", flow: "흐름" } as const;
export const SCOPE_NAME: Record<FlagScope, string> = { world: "세계 전체", room: "그 대화방만", char: "그 캐릭터만" };
export const KIND_SAY: Record<EntryKind, string> = { search: "조사", explore: "탐색", mpc: "MPC", act: "행동", shop: "상점", board: "게시판", facility: "시설" };

const WHO5 = [["presser", "누른 사람"], ["room", "같은 방 전원"], ["picked", "방에서 정한 사람"], ["branch", "이 갈래로 나온 사람"], ["cond", "조건에 맞는 사람"]] as const;
const WHO5_SAY = "이 갈래로 나온 사람 = \"전원 각자\" 판정의 갈래 안에서만.";
export const BE = {
  title: "블록 편집기", open: "블록 편집기 열기", list: "장소 · 진입", all: "모든 대화방", allSay: "장소와 상관없이 늘 나오는 진입",
  search: "진입 · 장소 이름으로 찾기", addE: "+ 새 진입", addP: "+ 새 장소", toPlace: "장소 편집", fresh: (n: number) => `새 진입 ${num(n)}`,
  countOf: (n: number, max: number) => `${num(n)} / 최대 ${num(max)}`, full: (max: number) => `진입 한도 ${num(max)}개`, noEntry: "진입 없음", pickOne: "왼쪽에서 진입 선택", pickBlock: "블록을 누르면 여기에서 수정",
  fold: "목록 접기", unfold: "목록 펴기", foldP: (n: string) => `${n} 접기`, unfoldP: (n: string) => `${n} 펴기`,
  up: "위로", down: "아래로", copyE: "복제", copyName: (n: string) => `${n} 복사`, delE: "지우기", moveTo: "있는 곳", set: "진입 설정", setOpen: "설정 펴기", setClose: "설정 접기",
  goneSay: "저장하면 삭제. [되돌리기]로 취소 가능.", draftOn: "덜 채움으로 두기", draftDone: "다 채웠음", draftSay: "덜 채운 진입 — 저장돼도 참여자에게는 버튼이 안 보임.",
  badge: { bad: "고칠 것", ask: "확인", draft: "덜 채움", fresh: "새로", moved: "바뀜", gone: "지움", wait: "기다림", rest: "쉼" },
  lazy: "불러오는 중", lazyFail: "불러오기 실패 — 다시 누르기",
  /* 진입 설정 */
  f: {
    n: "버튼 글", kind: "종류", openShop: "열 상점", openFac: "열 시설", tod: "시간대", act: "행동 횟수 쓰기", actN: "쓰는 횟수", conds: "보이는 조건 (모두 맞아야)", hide: "조건이 안 맞을 때", lock: "잠긴 버튼에 보일 문구", cnt: "횟수", cntN: "몇 번", cntBy: "누구 기준", dayBase: "하루의 기준",
  },
  o: {
    hide: [["hide", "숨김"], ["lock", "잠김"]], cnt: [["none", "무제한"], ["n", "N번"], ["daily", "하루 N번"]], cntBy: [["char", "캐릭터마다"], ["room", "대화방마다"], ["world", "세계 전체"]], dayBase: [["real", "실제 하루"], ["day", "세계 일차"]],
    speak: [["acct", "시스템 계정"], ["mpc", "MPC"], ["name", "이름 직접 쓰기"]], sees: [["all", "모두"], ["presser", "누른 사람"], ["roller", "판정한 사람"], ["branch", "이 갈래로 나온 사람"], ["cond", "조건에 맞는 사람"]],
    tw: [["flag", "플래그가 켜진 사람"], ["item", "아이템을 가진 사람"], ["trait", "특성이 있는 사람"]], who5: WHO5, dest: [["room", "이 대화방"], ["all", "모든 대화방 (공지)"]],
    once: [["no", "아니요"], ["char", "캐릭터마다"], ["room", "대화방마다"], ["world", "세계 전체"]], chWho: [["presser", "누른 사람"], ["major", "다수결"]], unit: [["s", "초"], ["m", "분"]],
    rollWho: [["presser", "누른 사람"], ["picked", "방에서 정한 사람"], ["each", "전원 각자"], ["coop", "협동"]], rule: [["any", "한 명이라도 성공"], ["half", "절반 넘게 성공"], ["all", "모두 성공"]],
    cand: [["list", "직접 쓴 항목"], ["chars", "이 방의 캐릭터"]], tie: [["rand", "무작위로 하나"], ["again", "다시 투표"], ["gm", "GM이 정함"]], closeBy: [["time", "시간"], ["all", "모두 투표하면"], ["first", "둘 중 먼저"]], hintWhen: [["start", "처음부터"], ["after", "틀린 뒤"]],
    gain: [["item", "아이템"], ["explore", "탐색 표"], ["coin", "화폐"], ["info", "정보"], ["recipe", "레시피"], ["handout", "핸드아웃"], ["pet", "펫"], ["act", "행동 횟수"]], lose: [["item", "아이템"], ["coin", "화폐"], ["act", "행동 횟수"]],
    move: [["room", "같은 방 전원"], ["split", "방에서 정한 사람들만 떼어 보내기"], ["presser", "누른 사람만"], ["branch", "이 갈래로 나온 사람만"]], quest: [["give", "주기"], ["done", "완료 처리"]], tab: [["buy", "사기"], ["sell", "팔기"]],
    flagTo: [["presser", "누른 사람"], ["room", "같은 방 전원"], ["branch", "이 갈래로 나온 사람"], ["cond", "조건에 맞는 사람"]], by: [["wait", "몇 시간 뒤"], ["at", "정한 시각"]],
    bgm: [["set", "다른 브금으로"], ["world", "세계 브금으로 돌아가기"], ["off", "브금 끄기"]], bgmAt: [["room", "이 대화방"], ["world", "세계 전체"]], fade: [["now", "바로"], ["slow", "천천히 (2초)"]],
    stop: [["run", "끝까지 감"], ["flag", "플래그가 켜지면"]], time: [["day", "일차 +1"], ["next", "다음 시간대"], ["set", "정한 시간대로"]], endTo: [["room", "이 방 전원"], ["presser", "누른 사람"], ["world", "세계 전체"]],
  },
  anyTod: "늘", noAct: "안 씀", noOpen: "고르기",
  h: {
    kind: { search: "조사 판정과 함께 쓰는 버튼", explore: "탐색 판정과 함께 쓰는 버튼", mpc: "이름이 MPC 이름과 같으면 그 MPC의 진입", act: "그 밖의 행동", shop: "블록이 끝나면 그 상점 창 열림", board: "게시판 열기 블록과 함께 사용", facility: "블록이 끝나면 그 시설 창 열림. 시설을 안 지었으면 저절로 닫힘" } satisfies Record<EntryKind, string>,
    tod: "이 대화방의 시간대 기준. 안 맞으면 버튼 숨김.", hide: "숨김 = 버튼이 안 보임 · 잠김 = 흐리게 보이고 문구 표시.", dayBase: "실제 하루 = 새벽에 다시 채움 · 세계 일차 = 일차가 넘어갈 때.", act: "세계 설정에서 횟수를 정한 종류만 표시.",
    lockFac: (n: string) => `비우면 "${withJosa(n, "을/를")} 아직 안 지었어요"`,
  },
  gift: "호감도를 쓰는 MPC인데 [선물 받기] 블록 없음 — 대화방 카드에 선물 버튼이 안 나옴.", giftOff: "선물 버튼 없이 두기",
  openSay: (n: string) => `블록이 끝나면 "${n}" 창 열림.`,
  sum: { always: "늘 보임", conds: (n: number, lock: boolean) => `조건 ${num(n)}개, 안 맞으면 ${lock ? "잠김" : "숨김"}`, fac: "시설을 지어야 열림", inf: "무제한", n: (by: string, n: number) => `${by} ${num(n)}번`, daily: (by: string, n: number) => `${by} 하루 ${num(n)}번` },
  /* 가운데 */
  view: { list: "순서 목록", flow: "흐름도" }, blocks: (n: number) => `블록 ${num(n)}개`, asks: (n: number) => `확인할 것 ${num(n)}`, fixes: (n: number) => `고칠 것 · 확인할 것 ${num(n)}`, undo: "되돌리기", undone: "되돌림", add: "+ 블록 넣기", addHere: "+ 여기에 블록 넣기", pasteHere: "여기에 붙여넣기",
  clip: { copy: (n: string, c: number) => `복사한 것: ${n}${c > 1 ? ` 외 ${num(c - 1)}개` : ""}`, move: (n: string, c: number) => `옮길 것: ${n}${c > 1 ? ` 외 ${num(c - 1)}개` : ""}`, stop: "그만두기", copied: "복사함 — 넣을 자리의 [여기에 붙여넣기] 누르기", picked: "옮길 블록을 집음 — 넣을 자리의 [여기에 붙여넣기] 누르기", inSelf: "자기 안으로는 옮기기 불가", lost: "옮기려던 블록이 이미 없음" },
  tail: { end: "■ 여기서 흐름이 끝남", join: "↩ 갈림길 아래로 이어짐", after: "↩ 시간이 끝났을 때만 실행" }, deadBelow: "모든 갈래가 끝나서 아래는 안 옴",
  folded: (br: number, n: number) => `갈래 ${num(br)}개 접힘 · 안에 블록 ${num(n)}개 — 펴기`, foldBr: "갈래 접기", unfoldBr: "갈래 펴기", empty: "아직 블록 없음 — [+ 블록 넣기]로 시작",
  zoomIn: "크게", zoomOut: "작게",
  /* 블록 고르기 창 */
  pick: { title: "블록 넣기", end: "맨 끝에 넣기 (끝 블록이 있으면 그 앞)", top: "맨 앞에 넣기", after: (n: string) => `"${n}" 바로 아래에 넣기`, in: (n: string) => `갈래 "${n}" 안에 넣기`, br: "갈림길", off: (s: string) => `꺼진 시스템 — ${s}` },
  /* 오른쪽 */
  panel: "고른 블록", copy: "복사", move: "옮기기", del: "지우기", after: "아래에 넣기", close: "닫기", issues: "확인할 것",
  wait: { choice: "고를 때까지 멈춤", vote: "마감될 때까지 멈춤", puzzle: "맞히거나 횟수를 다 쓸 때까지 멈춤", battle: "전투가 끝날 때까지 멈춤", pause: "정한 초만큼 쉬었다가 이어짐", roll: "굴릴 사람이 다 모일 때까지 멈춤", move: "갈 사람을 고를 때까지 멈춤", picked: "받을 사람을 고를 때까지 멈춤" },
  b: {
    memo: "관리용 메모", memoPh: "GM만 보는 메모", once: "한 번만 실행", onceH: "이 블록 하나만의 횟수. 버튼을 몇 번 누를 수 있는지는 진입 설정의 횟수.",
    body: "내용", bodyPh: "예: 복도 끝까지 형광등이 깜빡인다.", speak: "말하는 이", mpc: "어느 MPC", face: "표정", faceNone: "기본 그림", wname: "보일 이름", wnamePh: "예: 수상한 목소리", dest: "보낼 곳", destH: "모든 대화방 = 세계의 모든 대화방에 공지로 전송.",
    sees: "보이는 대상", seesH: "모두가 아니면 그 사람과 GM에게만 표시. 판정한 사람 = 바로 앞 판정을 굴린 사람.", tw: "어떤 사람", twn: { flag: "플래그", item: "아이템", trait: "특성" }, shown: "그림 · 영상", pic: "그림 넣기", clip: "영상 넣기", clipUp: "영상 올리는 중", clipOn: "영상 넣음", drop: "빼기",
    q: "질문", qPh: "예: 어떻게 할까?", opts: "선택지", opt: (n: number) => `선택지 ${num(n)}`, optAdd: "+ 선택지 더하기", optC: "보이는 조건", optAlways: "늘 보임", chWho: "누가 고르나", chTie: "다수결이 동점이면 다시 고르기.", hideMode: "조건이 안 맞는 선택지", lockMsg: "잠긴 선택지에 보일 문구", lockPh: "예: 열쇠가 있어야 해요", lim: "제한시간", limH: "0 = 제한 없음", limU: "제한시간 단위", tdef: "시간이 끝나면 고를 것",
    lines: "대사", line: "대사", w: "비율", lineAdd: "+ 대사 더하기", lineH: "비율이 클수록 자주 등장 (3이면 1의 세 배).",
    kind: "판정 종류", kindH: "종류마다 주사위와 더해지는 보너스가 다름.", stat: "스탯", statH: "주사위에 더할 능력치.", statNone: "스탯 없이 주사위만", dc: "성공수치", die: "주사위 바꾸기", diePh: "비우면 세계 설정의 주사위", who: "누가", whoH: "방에서 정한 사람 = 방의 참여자들이 굴릴 사람을 선택.", coop: "협동 인원", people: "명", rule: "갈림길 기준", ruleH: "방은 한 길로만 이동. 효과 · 얻기는 각자 자기 결과대로 가능.", hide: "결과 숨김", hideH: "판정한 사람에게는 아래 문구만, 다른 사람에게는 판정했다는 줄만 표시.", hmsg: "판정한 사람에게 보일 문구", hmsgPh: "예: 무언가 스쳐 지나간 느낌이 든다…", crit: "대성공 · 대실패 갈래", critH: "끄면 대성공은 성공 쪽, 대실패는 실패 쪽.", critOff: "세계 설정에서 대성공 · 대실패를 끈 세계", great: "대성공 갈래", fumble: "대실패 갈래",
    rule1: (s: string) => `성공 기준: ${s}`, dieWorld: (k: string) => `"${k}" 주사위`, bonus: "보정",
    probs: "갈래마다 확률 (%)", prob: (n: number) => `갈래 ${num(n)}`, probAdd: "+ 갈래 더하기", rest: (n: number) => `나머지 ${num(n)}%`, cond: "무엇을 보나",
    vote: "후보", cand: (n: number) => `후보 ${num(n)}`, votes: "후보 목록", voteAdd: "+ 후보 더하기", tie: "동점이면", tieH: "GM이 정함 = GM이 고를 때까지 기다림.", charsSay: "\"뽑힌 캐릭터에게\" 갈래의 누른 사람 = 뽑힌 캐릭터. 동점이면 모두.", openV: "공개", openVs: "누가 무엇을 골랐는지 표시. 끄면 개수만(GM도).", abst: "기권 허용", closeBy: "마감", close: "마감 시간", min: "분",
    pq: "질문", pqPh: "예: 금고의 비밀번호는?", ans: "정답 (여러 개 가능)", ans1: (n: number) => `정답 ${num(n)}`, ansAdd: "+ 정답 더하기", ansH: "띄어쓰기 · 대소문자 무시. 방에 있는 누구나 입력 가능.", tries: "틀릴 수 있는 횟수", triesH: "0 = 무제한. 방 전체가 함께 사용.", hint: "힌트", hintPh: "비우면 힌트 없음", hintWhen: "힌트가 나오는 때", hintN: "몇 번 틀린 뒤", time1: "번",
    foes: "적 · 추적자", foe: "적", foeN: "수", foeAdd: "+ 적 더하기", foeH: "수는 숫자나 주사위 (2 · 1d3).", fstat: "도주 판정 스탯", fstatW: "세계 설정대로", fdc: "도주 성공수치", intro: "등장 지문 바꾸기", introPh: "비우면 적마다의 지문", chase: "추적자는 이길 수 없는 적 — 도주 판정 카드로 진행. 도주 스탯과 성공수치는 목록 관리 › 추적자의 값.",
    eff: "효과", target: "대상", targetH: WHO5_SAY, give: "무엇을", item: "아이템", hand: "핸드아웃", handH: "내용과 공개 방법은 목록 관리 › 핸드아웃에서. 비밀이면 받은 사람과 GM에게만 카드가 보이고 다른 사람에게는 줄도 없음.", infoT: "제목", infoTPh: "예: 3층 열쇠의 위치", infoB: "내용", infoN: "받으면 대화방에 카드가 보이고, 받은 캐릭터의 도감에 기록. 제목이 같으면 같은 정보로 보고 한 번만 기록.", table: "탐색 표", tableH: "무엇이 얼마나 나오는지는 표에서. 판정 · 전투는 앞뒤 블록으로.", recipe: "레시피", pet: "펫", cnt: "개수", cntH: "숫자나 주사위 (1 · 1d3 · 2d6+1). 여러 명이면 사람마다 따로.", coinN: "얼마", drawN: "뽑는 횟수", actK: "어느 행동 횟수", actN: "몇 번", actLose: "남은 횟수만 줄어듦 (3 / 3 → 2 / 3). 하루 최대를 줄이려면 [효과]의 \"행동 횟수 최대\".", actGain: "쓴 횟수를 돌려줌 (2 / 3 → 3 / 3). 하루 최대는 못 넘음.", rare: "희귀한 것이 더 잘 나옴", to: "받는 사람", from: "누구에게서", fromH: "가진 것보다 많으면 가진 만큼만.",
    place: "장소", placeH: "지도에 핀이 없는 장소도 가능.", mvWho: "누가", mvH: "떼어 보내면 고른 사람들이 새 대화방 하나로. 남은 사람은 원래 방.", qMode: "방식", quest: "퀘스트", qTo: "누구에게", shop: "열 상점", shopH: "목록 관리에서 상점을 켠 MPC만 표시.", tab: "처음 보일 탭", board: "게시판", boardQ: (l: string) => (l ? `걸린 퀘스트: ${l}` : "아직 걸린 퀘스트 없음"), eduH: "교육을 켠 MPC만 표시.", giftH: "선물을 켠 MPC만 표시.",
    flag: "플래그", onoff: "켜기 (끔 = 끄기)", scope: (s: string) => `범위: ${s}`, flTo: "누구 것을", sender: "보내는 MPC", letBody: "내용", letItem: "첨부 아이템", letNone: "첨부 없음", letN: "첨부 개수", by: "도착", wait: "몇 시간 뒤", waitH: "0 = 바로", hour: "시간", at: "도착 시각 (실제 시간)",
    bgm: "무엇을", url: "유튜브 주소 (영상 · 플레이리스트)", urlPh: "https://youtu.be/…", bt: "보일 이름", btPh: "비우면 유튜브 제목", bAt: "들리는 곳", fade: "바뀌는 모양", draw: "뽑기 표", drawTimes: "뽑는 횟수",
    label: "보일 이름", labelPh: "예: 탈출문이 닫히기 전에", dur: "시간", durU: "시간 단위", bar: "남은 시간 막대", barS: "대화창 맨 위에 표시", lock: "장소 이동 막기", lockS: "시간이 도는 동안 지도 · 이동 버튼 막음. [이동] 블록은 그대로 실행.", stop: "멈추는 방법", stopH: "플래그로 멈추면 \"끝나면\" 갈래는 실행 안 됨.", stopFlag: "멈추게 하는 플래그",
    tMode: "방식", tModeH: "일차 +1은 모든 대화방이 함께.", tod: "시간대", sleep: "잠자기로 치기", sleepS: "세계 설정의 잠자기 회복 적용", msg: "알림 문구", msgPh: "비우면 기본 문구. {일차} {시간대} 사용 가능", ending: "엔딩", endBody: "덧붙일 글", endTo: "받는 사람", endToH: "본 엔딩에 기록되는 사람.", sec: "쉬는 시간", secU: "초", dots: "\"…\" 점 표시",
    bold: "굵게", colors: { point: "포인트 색", ink: "글씨 색", face: "면 색", bg: "바탕 색" }, plain: "서식 지우기", edit: "글 쓰기", see: "보이는 모양",
  },
  fork: { ok: "성공", fail: "실패", great: "대성공", fumble: "대실패", yes: "맞으면", no: "아니면", win: "이기면", lose: "지면", flee: "도주하면", picked: "뽑힌 캐릭터에게", pOk: "맞히면", pFail: "틀리면", after: "끝나면 (나중에)", prob: (n: number, p: number) => `갈래 ${num(n)} · ${num(p)}%`, rest: (p: number) => `나머지 ${num(p)}%`, noName: "(글 없음)" },
  turn: { on: "켜기", off: "끄기", st: "상태", isOn: "켜져 있으면", isOff: "꺼져 있으면" },
  /* 묻는 창 */
  ask: { title: "확인", del: (n: string, c: number) => `"${n}" 블록과 안에 든 블록 ${num(c)}개를 지울까요?`, delE: (n: string, c: number) => `"${n}" 진입과 블록 ${num(c)}개를 지울까요?`, row: (c: number) => `이 줄을 빼면 그 갈래의 블록 ${num(c)}개도 지워져요. 뺄까요?`, cand: (c: number) => `후보 방식을 바꾸면 갈래 안의 블록 ${num(c)}개가 지워져요. 바꿀까요?`, crit: (c: number) => `이 갈래를 끄면 안의 블록 ${num(c)}개가 지워져요. 끌까요?`, no: "그만두기", yes: "지우기", out: "빼기", change: "바꾸기", off: "끄기" },
  drag: "끌어서 옮기기", drop: { top: "맨 앞으로", end: "맨 끝으로", after: (n: string) => `"${n}" 아래로`, in: (f: string) => `갈래 "${f}" 안으로`, none: "놓을 자리로 끌기" },
  deleted: "지움 — [되돌리기]로 취소 가능", pasted: "붙여 넣음", moved: "옮김",
  /* 플래그 */
  flags: {
    btn: "플래그", title: "플래그", search: "플래그 이름으로 찾기", none: "아직 플래그 없음", newT: "새 플래그", name: "이름", scope: "범위", scopeH: "범위는 만들 때 한 번만 결정.", make: "만들기", add: "+ 새 플래그", on: "켜고 끄는 곳", see: "보는 곳", nobody: "없음", del: "지우기", rename: "이름",
    stop: "쓰는 곳이 있어 삭제 불가 — 아래에서 먼저 빼기.", run: (n: number) => `지금 진행 중인 흐름 ${num(n)}개가 사용 중`, now: (n: number) => `지금 켜져 있는 곳 ${num(n)}`, lonely: "켜는 곳 없음", unused: "쓰는 곳 없음", made: (n: string) => `플래그 "${n}" 추가`, countOf: (n: number, max: number) => `${num(n)} / 최대 ${num(max)}`, at: { list: "목록", entry: "진입", place: "장소", set: "세계 설정" }, back: (n: string) => `플래그 "${n}" 삭제 취소 — 쓰는 곳 있음`,
  },
  made: (n: string) => `"${n}" 추가 · 덜 채움`, madeFail: "만들기 실패",
  what: { new: "새로 만듦", del: "지움", edit: "고침", order: "진입 차례", flagNew: "새 플래그", flagName: "플래그 이름", flagDel: "플래그 지움" },
  clash: { title: "그사이 바뀐 진입", copy: "내 것을 복제로 남기기", say: (n: string, c: number) => `${n} · 블록 ${num(c)}개`, copyName: (n: string) => `${n} (내 것)` },
  saved: (n: number) => (n ? `저장됨 · 확인할 것 ${num(n)}개` : "저장됨"),
  /* 고칠 것(저장 막힘) */
  why: {
    name: "버튼 글 필요", prob: (n: number) => `확률 합이 100%를 넘음 (지금 ${num(n)}%)`, amt: "숫자나 주사위로 입력 (2 · 1d3 · 2d6+1)", die: "주사위는 1D10처럼 입력", url: "유튜브 주소가 아님 (youtube.com · youtu.be)", clock: "시각 확인 필요 (00:00 ~ 23:59)", blocks: (n: number) => `한 진입의 블록은 ${num(n)}개까지`, depth: (n: number) => `갈림길은 ${num(n)}겹까지`, cond: "조건의 대상 선택 필요",
    size: "내용이 너무 큼 — 진입을 나누기", place: "없어진 장소 — 다시 선택 필요", over: "진입 한도 초과", flagTaken: "같은 이름의 플래그 있음", dup: "같은 블록이 두 번 들어감 — 다시 저장", rows: (a: number, b: number) => `${num(a)} ~ ${num(b)}개`, eff: "넣을 수 없는 효과 있음", off: "지금 고를 수 없는 종류",
  },
  /* 확인할 것(저장은 됨) */
  chk: {
    body: "내용 비어 있음", mpc: "말하는 MPC 미선택", wname: "보일 이름 비어 있음", q: "질문 비어 있음", opt: "빈 선택지 있음", lock: "잠긴 선택지에 보일 문구 비어 있음", line: "빈 대사 있음", cand: "빈 후보 있음", ans: "정답 비어 있음", zero: "0%인 갈래 있음 — 일어나지 않음", cond: "무엇을 볼지 미선택", foe: "적 없음", foe1: "고르지 않은 적 줄 있음",
    mix: "추적자를 다른 적과 섞음", chaseWin: "추적자는 이길 수 없어 \"이기면\" 갈래는 실행 안 됨", eff: "효과 없음", what: "무엇인지 미선택", place: "장소 미선택", quest: "퀘스트 미선택", shop: "상점 미선택", board: "게시판 미선택", boardQ: "이 게시판에 걸린 퀘스트 없음", mpc2: "MPC 미선택", flag: "플래그 미선택", letter: "보내는 MPC나 내용 비어 있음", url: "유튜브 주소 비어 있음", table: "뽑기 표 미선택", ending: "엔딩 미선택", stop: "멈추게 하는 플래그 미선택",
    hint: "힌트가 나오기 전에 기회가 끝남", branch: "\"이 갈래로 나온 사람\"은 \"전원 각자\" 판정의 갈래 안에서만 가능", twn: "조건에 맞는 사람의 대상 미선택", noFlag: (n: string) => `플래그 "${n}" — 켜는 곳 없음`, dead: "[끝] 뒤라 실행 안 됨", deadAll: "위 갈림길의 모든 갈래가 끝나서 실행 안 됨", day: "일차 +1이 여러 번 실행될 수 있음 — 진입 횟수를 \"세계 전체 1번\"으로 하거나 \"한 번만 실행\"을 \"세계 전체\"로",
    off: (s: string) => `꺼진 시스템(${s}) — 실행 안 됨`, draft: (n: string) => `"${n}" — 아직 덜 채움`, noStat: "이 세계에 스탯이 없어 주사위만으로 판정", later: "아직 지원하지 않는 종류 — 실행 안 됨", actFree: (n: string) => `"${n}"의 하루 횟수를 정하지 않은 세계(무제한) — 실행 안 됨`, open: "열 창 미선택", mpcOff: "이 창을 끈 MPC — 실행 안 됨", facZero: "시설을 지어야 열리는 진입이라 레벨 0 조건이면 열릴 때 없음", tzOff: "시간대를 끈 세계 — 실행 안 됨", critOff: "대성공 · 대실패를 끈 세계 — 그 갈래는 실행 안 됨",
  },
} as const;
