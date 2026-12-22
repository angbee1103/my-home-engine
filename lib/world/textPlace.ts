/**
 * 장소 · 지도 · 이동의 글(W5-① — 시안 10-13 World-Map "지도 탭 · 장소 카드 · 이동 확인 창" · 11-5 World-Place 그대로).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W5-1 6장에 적었어요. 조사는 lib/text/josa.ts 하나로만.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { PlaceKind } from "./engine/places";

export const PLACE_KIND_NAME: Record<PlaceKind, string> = { normal: "일반", camp: "베이스캠프", danger: "위험 지역" };
/** 종류의 뜻(시안 KMEAN) */
export const PLACE_KIND_MEAN: Record<PlaceKind, string> = {
  normal: "특별한 것이 없는 장소예요",
  camp: "시설 · 공동 창고를 쓰는 곳 · 추적자가 못 따라와요",
  danger: "추적자가 나타날 수 있어요",
};

export const PLT = {
  /* 왼쪽 칸의 탭 */
  tabs: { rooms: "대화방", map: "지도", sys: "시스템" } as const,
  tabList: "대화목록 · 지도",

  /* 지도 탭 */
  head: "장소 · 대화방",
  none: "이 세계에는 아직 장소가 없어요.",
  noneGm: "장소는 장소 · 지도 편집(9단계)에서 만들어요. 시험용 홈에서는 상태 칸 › 연습 › [장소 연습실 열기]로 연습 장소를 넣을 수 있어요.",
  noRoom: "대화방을 고르면 그 방의 지도가 보여요.",
  loading: "장소를 불러오는 중…",
  loadFail: "장소를 불러오지 못했어요",
  note: "장소를 누르면 장소 설정과 이동 버튼이 펼쳐요. 이동은 그 방을 만든 사람과 GM만 해요.",
  noteLink: "연결된 장소로만 갈 수 있는 세계예요.",
  /** 줄의 작은 글 — 지금 이 방 · 종류 · 대화방 수 */
  sub: (o: { here: boolean; kind: string | null; rooms: number }) =>
    [o.here ? "지금 이 방" : "", o.kind ?? "아직 모르는 장소", o.rooms ? `대화방 ${o.rooms}` : ""].filter(Boolean).join(" · "),
  unknown: "?",
  unknownDesc: "아직 알 수 없는 장소예요. 해금되면 이름과 내용이 보여요.",
  open: "펼치기",
  close: "접기",
  pageOf: (a: number, b: number) => `${a} / ${b}`,
  prev: "앞쪽",
  next: "다음 쪽",

  /* 장소 카드 */
  rows: { kind: "종류", when: "들어갈 때 지문", cost: "이동 비용", link: "연결" },
  whenName: { first: "첫 방문만", every: "매번" } as const,
  whenSeen: (seen: boolean) => (seen ? " · 이 방은 와 봤어요" : " · 이 방은 처음이에요"),
  noCost: "없음",
  costEach: (t: string) => `${t} · 방 캐릭터마다`,
  linkYes: "이 방의 장소와 이어져 있어요",
  linkNo: "이 방의 장소와 이어지지 않았어요",
  hereRooms: "여기 있는 대화방",
  noHereRooms: "지금 여기 있는 대화방이 없어요.",
  moveHere: "이 방이 지금 여기 있어요",
  moveTo: (room: string) => `"${room}" 방을 여기로 이동`,
  moveHint: "누르면 확인 창이 떠요.",
  hereHint: "다른 장소를 고르면 이 방을 그리로 옮길 수 있어요.",
  noMove: "이 방을 만든 사람과 GM만 옮길 수 있어요 — 지도는 볼 수 있어요",
  /* GM 비상구 · 갇힘 검사(GM 쪽만 — D11-W5-1 11장) */
  gmNote: "GM 비상구: GM은 연결 · 조건 · 비용을 보지 않고 어디로든 옮길 수 있어요(턴 · 비용 없음 · 손댄 기록에 남아요). 플레이어가 갇혔을 때 꺼내 주는 길이에요.",
  gmHint: "GM 비상구 — 검사 없이 옮겨요.",
  gmAsk: "GM 비상구로 옮겨요: 연결 · 조건 · 비용을 보지 않고 턴도 안 지나요. 손댄 기록에 남아요.",
  seenTag: { yes: "", q: "플레이어에게는 ?", no: "플레이어에게는 안 보임" } as const,
  stuckHead: "나가는 길 점검",
  stuckNone: (names: string) => `나갈 길이 없는 장소: ${names}`,
  stuckCond: (names: string) => `조건이 걸린 길만 있는 장소: ${names}`,
  stuckArea: (names: string) => `들어가면 나올 길이 없는 지역: ${names}`,
  stuckKick: (names: string) => `들어가자마자 내보내지는 장소(비용의 아이템이 조건에도 있어요): ${names}`,
  stuckHint: "연결 · 진입의 [이동] 블록을 세어 봤어요. 일부러 막다른 곳이면 그대로 두어도 돼요 — 갇히면 GM 비상구로 꺼내 줘요.",
  lack: (l: { name: string; what: string; have: number; need: number }[]) => `${l.map((x) => (x.have < 0 ? `${x.name} ${x.what}` : `${x.name} ${x.what} ${x.have}/${x.need}`)).join(", ")} — 이동 비용이 모자라요`,

  /* 지역(W5-② · D6c 4장 — 시안에 없어 이 묶음이 정한 글은 D11-W5-2에) */
  layerOut: "바깥 지도",
  layerPath: (area: string) => `바깥 지도 › ${area}`,
  toOut: "← 바깥 지도",
  toHere: "지금 방",
  viewOnly: "보기만 해요 — 방은 옮겨지지 않아요.",
  areaTag: "지역",
  areaSub: (inner: number, start: string | null) => `안에 장소 ${inner}곳${start ? ` · 들어가면 ${withJosa(start, "으로/로")}` : ""}`,
  areaRooms: (n: number) => `안에 방 ${n}개`,
  areaOpen: "지역 안 보기",
  exitTag: "바깥으로 나갈 수 있어요",
  exitOnly: (names: string) => `${names}에서만 나갈 수 있어요`,
  nearNote: "연결된 곳만 지도에 보여요 — 지금 장소와 이어진 곳 · 내 방이 있는 곳만 떠요.",
  farTag: "연결된 곳만 지도에 — 플레이어에게는 안 보임",
  kickTag: "내보내기 켬",

  /* 이동 확인 창 */
  askTitle: (room: string, place: string) => `"${room}" 대화방을 ${place}${josa(place, "으로/로")} 옮길까요?`,
  askWith: (names: readonly string[]) => `${names.length}명(${names.join(" · ")})${josa(names[names.length - 1] ?? "", "이/가")} 함께 가요. 다른 대화방은 그대로예요.`,
  askCost: (t: string) => `${t}씩 써요.`,
  askText: (when: string) => `도착하면 들어갈 때 지문이 나와요(${when}).`,
  go: "옮기기",
  cancel: "취소",
  moved: (place: string) => `${withJosa(place, "으로/로")} 옮겼어요`,
  moveFail: "옮기지 못했어요",

  /* 방 머리 아래 위치 줄 · 새 방 창 */
  at: (place: string) => `${place}`,
  makeAt: (place: string) => `지금 있는 장소(${place})에 방이 생겨요.`,
  makePick: "방을 열 장소",
  makeNone: "새 방을 열 수 있는 장소가 없어요 — 내 캐릭터가 있는 장소에만 열어요.",
  makeOther: "다른 장소에 있는 남의 캐릭터는 넣을 수 없어요 — 같은 장소로 와야 같은 방에 넣을 수 있어요.",

  /* 떼어 보낼 사람 정하기 카드 */
  send: {
    head: (place: string) => `${withJosa(place || "다른 장소", "으로/로")} 떼어 보낼 사람`,
    wait: "기다려요",
    hint: "보낼 사람을 고르고 [보내기]를 눌러요 · 방에 든 누구든(GM도) 정해요",
    go: "보내기",
    pick: "한 명 이상 골라 주세요",
    sent: (names: readonly string[]) => `${names.join(" · ")}${josa(names[names.length - 1] ?? "", "이/가")} 떠났어요`,
    voided: "끝난 진행이에요",
    noAct: "방에 든 사람만 정할 수 있어요",
  },

  /* 대화의 줄(W5-② — 내보내기 · 해금 알림 줄은 시안 10-13 unlockB1의 글 그대로) */
  line: {
    unlock: (place: string) => `새 장소가 지도에 나타났어요: ${place}`,
    kickOut: (who: string, place: string) => `${withJosa(who, "이/가")} ${place}에서 내보내졌어요.`,
    kickRoom: (who: string, place: string, to: string) => `${withJosa(who, "이/가")} ${place}에서 내보내졌어요 — 이 방이 ${withJosa(to, "으로/로")} 옮겨졌어요.`,
    kickIn: (who: string, to: string) => `${withJosa(who, "이/가")} ${to}에 왔어요.`,
    kickFull: (who: string) => `${withJosa(who, "을/를")} 내보냈지만 이 세계에 방을 더 열 수 없어서 방 없이 두었어요 — 새 방을 열면 처음 장소부터예요.`,
  },

  /* 세계 설정 › 지도 */
  /** 지도 그림 · 핀 · 크게 보기(W5-③-나 · 시안 World-Map · World-Map-M) */
  mv: {
    thumb: "크게 보기 · 핀 누르기",
    thumbAria: "지도 크게 보기",
    title: "지도 · 크게 보기",
    zoom: (n: number) => `${n}%`,
    out: "지도 작게",
    in: "지도 크게",
    here: "지금 방",
    hereAria: "지금 방이 있는 곳으로",
    reset: "1:1",
    resetAria: "지도 원래 크기",
    close: "닫기",
    helpPc: "끌어서 움직이고, + / − 로 크기를 바꿔요(트랙패드는 두 손가락으로 벌려도 돼요).",
    helpMob: "두 손가락으로 벌리면 커지고, 한 손가락으로 끌면 움직여요.",
    helpAuto: "지도 그림이 없어서 장소 핀과 연결 선으로 그린 자동 지도예요(실선 = 오가기 · 점선 화살표 = 한쪽만 · 회색 = 해금 전 장소로 가는 길).",
    helpTail: "확대해도 핀 크기는 그대로예요. 핀을 누르면 장소 카드와 이동 버튼이 나와요.",
    fewLabels: "핀이 많아서 이름표는 지금 방 · 고른 핀 · 내 방이 있는 곳만 보여요 — 확대하면 다 보여요.",
    noPin: "이 방이 있는 장소는 지도에 핀이 없어요.",
    pinAria: (name: string | null, here: boolean, rooms: number) => `${name ?? "아직 모르는 장소"}${here ? ", 지금 이 방" : ""}${rooms ? `, 대화방 ${rooms}개` : ""}`,
    rooms: (here: boolean, n: number) => (here ? `지금 이 방${n > 1 ? ` 외 ${n - 1}` : ""}` : `대화방 ${n}`),
    mine: "내 방",
    pick: "핀을 누르면 그 장소가 여기 떠요.",
  },
  /** 핀 모양 이름(시안 World-Place PSH) */
  shapeName: { circle: "원", cross: "십자 동그라미", square: "네모", heart: "하트", diamond: "마름모" } as Record<"circle" | "cross" | "square" | "heart" | "diamond", string>,
  set: {
    head: "지도",
    nearTgl: "연결된 곳만 지도에 보이기",
    nearSub: "켜면 바깥 지도에 지금 장소와 이어진 곳 · 내 방이 있는 곳만 떠요(나머지는 이름도 안 보내요). 지역 안 지도는 지역마다 따로 정해요.",
    linkTgl: "지도에서도 연결된 곳만 갈 수 있음",
    linkSub: "끄면 지도에 보이는 장소 어디로든 이동할 수 있어요. 지도를 끈 세계(시스템 › 켜기)는 늘 연결된 곳만이에요.",
    start: "처음 장소",
    startSub: "아직 아무 방에도 없는 캐릭터가 새 방을 여는 곳이에요. 비우면 첫 장소예요.",
    startFirst: "첫 장소",
    startSet: "처음 장소 정함",
    linkOn: "연결된 곳만",
    nearOn: "연결된 곳만 지도에",
    linkOff: "보이는 곳 어디로든",
    none: "이 세계에는 아직 장소가 없어요 — 장소 · 지도 편집은 9단계에서 열려요.",
    later: "장소마다 핀 자리 · 색 · 모양 · 크기는 장소 · 지도 편집(9단계)에서 정해요.",
    picLab: "지도 그림 (세계에 한 장)",
    picHint: "안 올리거나 빼면 장소 핀과 연결 선으로 자동 지도를 그려요. 그림 비율은 그대로이고, 핀 자리는 그림 안의 % 자리예요.",
    picOn: "지도 그림",
    picOff: "자동 지도",
    pinsHead: "종류마다 기본 핀",
    pinsSub: "장소마다 따로 정하지 않으면 이 색 · 모양으로 찍혀요. 색만으로 구분하면 헷갈릴 수 있어서 기본은 모양도 달라요.",
    pinColor: (kind: string) => `${kind} — 핀 색`,
    pinShape: (kind: string) => `${kind} — 핀 모양`,
    pinBack: "처음 색 · 모양으로",
    err: "처음 장소가 이 세계에 없어요 — 다시 골라 주세요.",
  },
} as const;
