/** 장소 · 지도 편집의 글(W9-③ · 시안 11-5 · 11-6 · 지역은 D6c 3장). 시스템 글은 명사형으로 끝나요. 노는 화면의 지도 글은 textPlace.ts */
import { withJosa } from "@/lib/text/josa";
import type { PlaceKind } from "./engine/places";
import { PLACE_KIND_MEAN, PLACE_KIND_NAME, PLT } from "./textPlace";

const num = (n: number) => n.toLocaleString("ko-KR");
export const PE = {
  title: "장소 · 지도", open: "장소 · 지도 열기", list: "장소", area: "지역", map: "지도", cfg: "지도 · 공통",
  search: "장소 이름으로 찾기", fltOf: "거르기",
  flt: { all: "전체", bad: "고칠 것", draft: "덜 채움", stuck: "나가는 길 점검", area: "지역" },
  add: "+ 새 장소", addArea: "+ 새 지역", fresh: (area: boolean, n: number) => `새 ${area ? "지역" : "장소"} ${num(n)}`,
  countOf: (n: number, max: number) => `${num(n)} / 최대 ${num(max)}`, full: (max: number) => `장소 한도 ${num(max)}곳`, empty: "아직 장소 없음 — [+ 새 장소]로 시작",
  sideEd: "수정", toList: "장소 목록으로", pickOne: "왼쪽에서 장소 선택",
  ph: "예: 폐병원 2층", phArea: "예: 폐건물",
  outer: "바깥 지도", areaOf: (n: number) => `지역 · 안에 ${num(n)}곳`, start: "처음 장소", exit: "나갈 수 있음", noPin: "핀 없음",
  tab: { base: "기본", in: "들어갈 때", open: "열림 · 조건", move: "이동", eff: "장소 효과", pin: "지도 핀", uses: "쓰는 곳" },
  f: {
    area: "어느 지역", kind: "종류", bg: "배경 그림 (이 장소의 대화방 뒤)", bgTz: "시간대마다 배경", text: "들어갈 때 지문", pic: "지문 그림", when: "나오는 때", unlock: "해금", unlockFlag: "해금 플래그", conds: "들어가는 조건 (모두 맞아야 입장)", who: "누구를 보나", lock: "막혔을 때 문구",
    kick: "내보내기", kickTo: "내보낼 곳", links: "연결된 장소", linkP: "장소", linkD: "방향", exit: "여기서 바깥으로 나갈 수 있음", cost: "이동 비용", costRows: "이동 비용 (방 캐릭터마다)", costK: "무엇", costX: "어느 것", costN: "얼마",
    eff: "장소 효과", effList: "장소 효과", pinM: "지도에 핀", pinConds: "핀 등장 조건 (모두 맞아야 표시)", x: "가로 위치", y: "세로 위치", pinC: "핀 색", pinS: "핀 모양", pinZ: "핀 크기", areaStart: "처음 장소", areaMap: "지역 지도 그림", nearOnly: "연결된 곳만 지도에 보이기",
  },
  o: {
    when: [["first", "첫 방문만 (대화방마다)"], ["every", "들어올 때마다"]], unlock: [["open", "처음부터 열림"], ["flag", "플래그가 켜지면"]], who: [["any", "방에 한 명이라도 맞으면"], ["all", "방 전원이 맞아야"]], dir: [["both", "오가기"], ["one", "여기서 가기만"]],
    cost: [["act", "행동 횟수"], ["gauge", "생존 게이지"], ["coin", "화폐"], ["item", "아이템"]], pinM: [["always", "늘 보임"], ["cond", "조건이 맞으면 보임"], ["none", "안 찍음"]],
  },
  noPic: "그림 없음", ownColor: "이 장소만 따로", kickAuto: "저절로 정하기", kindPin: "종류 기본", pct: "%",
  addLink: "+ 연결 더하기", addCost: "+ 비용 더하기",
  phText: "예: 복도 끝까지 깨진 형광등이 깜빡인다.", phLock: "예: 철문이 잠겨 있다. 3층 열쇠가 필요해요.",
  note: {
    area: "지역 안의 장소는 그 지역의 지도에만 표시. 지역을 바꾸면 이 장소의 연결이 빠짐.",
    kind: (k: PlaceKind) => `${PLACE_KIND_NAME[k]} — ${PLACE_KIND_MEAN[k]}.`,
    bg: "없으면 세계의 배경. 진한 정도는 세계 설정 › 디자인의 〈배경 덮는 정도〉 그대로.", bgTz: "비운 시간대는 위의 배경 사용.",
    text: "시스템 계정 이름으로 대화방에 출력. 해금 전에는 아무에게도 안 보임.",
    unlock: "해금 전에는 지도와 목록에 \"?\"로만 표시. 켜지는 순간 모든 대화방에 알림. 켜는 길 — 효과 \"장소 열기\" 또는 플래그 블록.",
    conds: "해금은 \"있는 줄 아는지\", 조건은 \"들어갈 수 있는지\". 조건이 안 맞으면 지도에는 보이지만 이동이 막히고 아래 문구 표시.",
    who: "캐릭터를 보는 조건에만 적용. 일차 · 시간대 · 대화방 인원은 방 전체 기준.",
    kick: "켜면 있는 동안 아이템 · 그 캐릭터의 플래그 조건이 안 맞게 되는 순간 혼자 내보냄.", kickTo: "비우면 이어진 곳 가운데 들어갈 수 있는 곳, 없으면 처음 장소.",
    free: "지금은 지도에서 보이는 장소 어디로든 이동. 연결은 \"연결된 곳만\"이거나 지도를 끈 세계에서 사용.", only: "연결된 곳으로만 이동하는 세계. \"오가기\"는 상대 장소에 따로 안 넣어도 됨.",
    cost: "한 명이라도 모자라면 이동 막힘.", eff: "이 장소에 있는 캐릭터 모두에게 적용. 한 번 바뀌는 효과는 들어올 때 · 턴마다 · 실제 시간마다, 이어지는 효과는 머무는 동안.",
    pinNone: "지도와 장소 목록에 안 나오고 [이동] 블록으로만 이동.", pinCond: "맞기 전에는 지도와 목록에 아예 안 보임. 캐릭터를 보는 조건은 그 방에 한 명이라도 맞으면 표시.",
    pin: "지도에서 핀을 끌거나 [핀 옮기기]로도 변경 가능.", areaMap: "없으면 안쪽 장소의 핀과 연결로 자동 지도.", areaStart: "지역에 들어가면 도착하는 곳. 비우면 안쪽 첫 장소.", areaFirst: "첫 장소", areaKind: "지역 핀의 기본 색 · 모양과 장소 카드의 꼬리표.", areaIn: "안쪽 장소는 [+ 새 장소]로 만든 뒤 〈어느 지역〉에서 이 지역 선택.",
    areaConds: "지역에 들어갈 때만 확인 — 안에서 움직이는 동안은 다시 안 봄.", nearOnly: "지금 장소와 이어진 곳 · 내 방이 있는 곳만 표시.",
  },
  exitSub: "끄면 다른 안쪽 장소를 거쳐야 바깥으로 이동 가능.",
  inn: "다른 장소에서 이어 온 길", inBoth: (n: string) => `${n} (오가기)`, inOne: (n: string) => `${n} (거기서 오기만)`,
  reach: (l: string) => `여기서 갈 수 있는 곳: ${l || "없음"}`,
  areaMoved: "지역이 바뀌어 이 장소의 연결을 뺌",
  copy: "복제", copyName: (n: string) => `${n} 복사`, del: "지우기",
  draftSay: "덜 채운 장소 — 저장돼도 참여자에게는 안 보임.", draftDone: "다 채웠음", draftOn: "덜 채움으로 두기", goneSay: "저장하면 삭제. [되돌리기]로 취소 가능.",
  badge: { bad: "고칠 것", draft: "덜 채움", fresh: "새로", moved: "바뀜", gone: "지움", none: "나갈 길 없음", cond: "조건 걸린 길뿐", area: "나올 길 없음", kick: "바로 내보내짐", empty: "안쪽 장소 없음" },
  stuckSay: {
    none: "나갈 길이 하나도 없는 장소. 일부러 막다른 곳이면 그대로 둬도 됨 — 갇히면 GM 비상구로 이동.", cond: "나가는 길마다 조건이나 비용이 걸린 장소.", area: "들어가면 바깥으로 나올 길이 없는 지역. 안쪽 장소 하나에 〈바깥으로 나갈 수 있음〉 필요.",
    kick: "들어가자마자 내보내지는 장소 — 이동 비용의 아이템이 조건에도 있음.", empty: "안쪽 장소가 없어 아직 들어갈 수 없는 지역.",
  },
  why: {
    same: "같은 장소를 두 번 연결", never: "해금 플래그가 켜져야 보이는데 조건은 꺼져 있어야 해서 영영 못 들어감", noWay: "핀도 연결도 [이동] 블록도 없어 갈 방법 없음", opened: "효과 \"장소 열기\"가 여는 장소인데 처음부터 열림", noLink: "연결된 곳만 가는 세계인데 이어진 곳 없음",
    pinConds: "조건이 하나 이상 필요", rooms: "대화방이 있는 장소는 덜 채움으로 변경 불가", layer: "같은 지도 안의 장소만 연결 가능", over: "장소 한도 초과",
  },
  toBlocks: "이 장소의 진입 · 블록 쓰기",
  uses: {
    none: "쓰는 곳 없음", say: "쓰는 곳이 있는 장소는 삭제 불가 — 그곳에서 먼저 빼기.", stop: "쓰는 곳이 있어 삭제 불가 — 아래에서 먼저 빼기.", rooms: (n: number) => `대화방 ${num(n)}개 (끝난 방 · 지운 방 포함)`, built: (n: number) => `지어 둔 시설 ${num(n)}개`, run: (n: number) => `지금 진행 중인 흐름 ${num(n)}개에서 사용`,
    at: { entry: "진입", move: "진입", list: "목록", set: "세계 설정", link: "연결", area: "안쪽 장소", place: "장소의 조건", start: "지도 · 공통 · 처음 장소" }, back: (n: string) => `"${n}" 삭제 취소 — 쓰는 곳 있음`,
  },
  cfgT: {
    start: "처음 장소", startSub: "아직 아무 방에도 없는 캐릭터가 새 방을 여는 곳. 비우면 첫 장소.", startNone: "첫 장소", link: PLT.set.linkTgl, linkSub: "끄면 지도에 보이는 장소 어디로든 이동. 지도를 끈 세계는 늘 연결된 곳만.", near: "연결된 곳만 지도에 보이기", nearSub: "바깥 지도에 지금 장소와 이어진 곳 · 내 방이 있는 곳만 표시. 지역 안 지도는 지역마다 따로.",
    pic: "지도 그림 (세계에 한 장)", picHint: "없으면 장소 핀과 연결로 자동 지도.", pins: "종류마다 기본 핀", pinsSub: "장소마다 따로 정하지 않으면 이 색과 모양.", onOff: "지도 켜기 · 끄기는 세계 설정 › 시스템", toSys: "세계 설정 › 시스템", moved: "지도 그림 · 처음 장소 · 기본 핀은 장소 · 지도 화면에서 수정.",
  },
  mapT: {
    big: "크게 열기", small: "작게 돌아가기", all: "전체", in: "지도 확대", out: "지도 축소", times: (z: number) => `${Math.round(z * 10) / 10}배`, fit: "멤버 첫 화면", fitSay: (z: number) => (z > 1 ? `이 장소에 있는 방이 처음 보는 범위 (${z}배)` : "이 장소에 있는 방도 처음에 전체 지도"), move: "핀 옮기기", moveStop: "그만두기", placing: (n: string) => `지도에서 "${n}"의 새 자리 누르기`, moved: "핀 이동",
    noSel: "장소를 고르면 핀 이동 가능.", noPinHere: "이 장소는 핀 없음(지도 핀 탭).", drag: "핀을 끌어 놓거나 [핀 옮기기] 뒤 지도 누르기. 고른 지역의 핀을 한 번 더 누르면 안쪽 지도.", tap: "[핀 옮기기] 뒤 지도를 누르거나 화살표로 이동. 고른 지역의 핀을 한 번 더 누르면 안쪽 지도.", at: (x: number, y: number, z: number) => `가로 ${x}% · 세로 ${y}% · 크기 ${z}%`, left: "핀 왼쪽으로", right: "핀 오른쪽으로", up: "핀 위로", down: "핀 아래로", less: "작게", more: "크게", size: "핀 크기",
    noPins: (n: number, l: string) => `핀 없는 장소 ${num(n)}곳: ${l}`, labels: "핀이 많아 이름표는 고른 핀만 표시 — 확대하면 모두 표시.", auto: "지도 그림이 없어 핀과 연결로 그린 자동 지도 — 실선 = 오가기 · 점선 화살표 = 한쪽만 · 회색 = 해금 전.", off: "지도를 끈 세계 — 참여자는 지금 장소와 연결된 곳만 목록으로 표시.", offHead: "장소 → 갈 수 있는 곳", offNone: "갈 곳 없음", cond: " (조건)", find: "장소 찾기", into: "안쪽 지도 보기", path: (n: string) => `바깥 지도 › ${n}`, toOut: "바깥 지도",
  },
  card: {
    head: "참여자에게 보이는 장소 카드", headQ: "참여자에게 보이는 장소 카드 (해금 뒤)", q: "해금 전에는 ?", none: "핀 없음 · 블록으로만", cond: "핀: 조건이 맞으면", noText: "(지문 없음)", when: "들어갈 때 지문", unlock: "해금", open: "처음부터 열림", flag: (n: string) => `플래그 "${n}" 켜지면`, conds: "들어가는 조건", no: "없음", any: "한 명이라도", all: "방 전원", cost: "이동 비용", each: "방 캐릭터마다", eff: "장소 효과", reach: "갈 수 있는 곳", more: (n: number) => ` 외 ${num(n)}곳`, pin: "지도에 보이는 때", lock: (t: string) => `조건이 안 맞으면: ${t || "(문구 없음)"}`, start: "들어가면", inner: "안쪽 장소", act: (n: string) => `행동 횟수(${n})`,
  },
  mkName: { place: "장소", flag: "플래그" }, mkFlag: "세계 전체에 하나인 플래그 생성", mkPlace: "이름만 있는 장소 생성 — 나머지 칸은 장소 · 지도에서 입력",
  mk: (n: string, k: "place" | "flag") => `+ "${n}" ${withJosa(k === "place" ? "새 장소" : "새 플래그", "으로/로")} 만들기`,
  made: (n: string, k: "place" | "flag") => (k === "place" ? `장소 "${n}" 추가 · 덜 채움` : `플래그 "${n}" 추가`), madeFail: "만들기 실패",
  clash: { title: "그사이 바뀐 장소", start: "처음 장소", pic: "지도 그림", has: "있음" },
  what: { new: "새로 만듦", del: "지움", edit: "고침", cfg: "지도 · 공통", flag: "새 플래그" },
} as const;
