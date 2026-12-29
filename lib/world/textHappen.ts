/**
 * 일어나는 일 블록 · 세계 브금의 화면 글(W4-② · 시안 World-Cards "얻기 · 잃기 · 효과" · World-Set 브금 탭 · World-Play 머리줄 소리 창 · 21 문서 3장).
 * 시안에 없어 이 묶음이 정한 글은 D11-W4-2에 적었어요. 조사는 lib/text/josa.ts 하나로만.
 */
import { josa } from "@/lib/text/josa";

/** 〈블록 "이름"이〉 — 이름이 없으면(옛 백업) 〈블록이〉 */
const blk = (by: string) => (by ? `블록 "${by}"${josa(by, "이/가")}` : "블록이");

export const HT = {
  /* 얻기 · 잃기 · 효과 카드 */
  card: {
    wait: "받을 사람 선택",
    waitLose: "잃을 사람 선택",
    waitFx: "적용 대상 선택",
    waitTag: "대기 중",
    pickHint: "방에 있는 누구나 선택 가능",
    picked: (n: string) => `${n} 선정`,
    got: (n: string) => `${n} 획득`,
    none: "받은 사람 없음",
    voided: "종료된 진행",
    noAct: "구경 중 — 선택 불가",
    head: { gain: "얻기", lose: "잃기", fx: "효과", quest: "퀘스트", letter: "편지", draw: "뽑기" } as const,
  },
  /* [얻기 · 탐색 표](W9-②-나) — 표의 이름은 GM에게만 */
  explore: {
    head: "찾은 것", none: "없음", one: (n: string, c: number) => `${n} ${c.toLocaleString("ko-KR")}개`, list: (l: readonly string[], more: number) => (more > 0 ? `${l.join(" · ")} 외 ${more.toLocaleString("ko-KR")}가지` : l.join(" · ")),
    line: (who: string, t: string) => (t === "없음" ? `${who} — 찾은 것 없음` : `${who} — ${t} 획득`), kept: (who: string, n: string, c: number) => `${who} — 가방 가득 참, ${n} ${c.toLocaleString("ko-KR")}개 받을 것에 보관`,
    gone: "목록에 없는 탐색 표 — 건너뜀", empty: (n: string) => `탐색 표 "${n}" — 나올 것이 없어 건너뜀`,
  },
  /* 세계 설정 › 디자인 › 브금(시안 11-1 · 21 문서 3장) */
  set: {
    on: "세계 브금 깔기",
    onHint: "켜면 세계에 들어올 때 홈 브금은 멈추고 이 브금이 깔려요. 세계에서 나가면 홈 브금이 이어져요.",
    url: "유튜브 주소 (영상 또는 플레이리스트)",
    urlPh: "https://youtube.com/…",
    urlErr: "유튜브 주소가 아니에요 (youtube.com · youtu.be)",
    urlNow: (what: string) => `지금: ${what}`,
    urlVideo: "영상 하나 — 끝나면 처음부터 다시",
    urlList: "플레이리스트 — 다음 곡으로 이어져요",
    title: "보일 이름 (비우면 유튜브 제목)",
    titlePh: "예: 형광등 소리",
    vol: "소리 크기",
    volUnit: "%",
    blockHint: "장면마다 바꾸려면 블록 편집기의 [브금 바꾸기] 블록을 써요. 참여자 · 구경꾼은 플레이 화면 위 소리 버튼으로 자기 화면에서만 끌 수 있어요. 폰은 화면을 한 번 누른 뒤부터 소리가 나요.",
    clear: "주소 지우기",
  },
  /* 플레이 화면 머리줄의 소리 버튼 · 소리 창(시안 10-9 ~ 10-20 · 21 문서 5장) */
  sound: {
    btn: "소리",
    title: "소리",
    now: "지금 나오는 브금",
    nothing: "브금 없음",
    loading: "불러오는 중",
    /** 어디서 온 브금인지(시안 World-Play 소리 창) — by = 바꾼 진입의 이름 */
    from: {
      world: () => "세계 브금 · 세계 설정에서 지정",
      room: (by: string) => `${blk(by)} 바꾼 브금 · 이 대화방만`,
      block: (by: string) => `${blk(by)} 바꾼 브금 · 세계 전체`,
      off: (by: string) => `${blk(by)} 브금 끔`,
      none: () => "세계 브금 없음",
    },
    mine: "이 기기에서 브금 꺼짐 · 다른 사람에게는 그대로 재생",
    bgmOff: "브금 끄기",
    bgmOn: "브금 켜기",
    bgmSub: "이 기기에서만 적용 · 다른 사람은 그대로",
    sfxOff: "효과음 끄기",
    sfxOn: "효과음 켜기",
    sfxSub: "누를 때 나는 소리(홈 테마의 효과음) · 이 기기에서만",
    phone: "폰은 화면을 한 번 누른 뒤부터 소리 재생.",
    did: { bgmOff: "이 기기에서 브금 끔", bgmOn: "브금 켬", sfxOff: "이 기기에서 효과음 끔", sfxOn: "효과음 켬" },
    close: "닫기",
    waiting: "화면을 한 번 누르면 재생",
  },
  /* 블록 연습실(W4-② 몫) — 버튼 글에 하는 일이 그대로 */
  lab: {
    song: "연습 브금 주소 (세계 브금과 다른 곡)",
    songPh: "https://youtube.com/…",
    songPut: "연습 브금 넣기",
    songHint: "블록 연습실의 [브금 · 이 방] 진입이 이 곡으로 바꿔요. 블록 연습실을 먼저 열어 주세요.",
    songDid: (n: number) => (n ? "연습 브금을 넣었어요" : "블록 연습실을 먼저 열어 주세요"),
    songBad: "유튜브 주소가 아니에요 (youtube.com · youtu.be)",
  },
} as const;
