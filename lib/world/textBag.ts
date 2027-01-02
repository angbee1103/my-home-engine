/**
 * 상태 · 가방 · 장비의 글(W3-①) — 시안 10-9 오른쪽 칸 · 11-1 캐릭터 규칙의 글 그대로. 시안에 없어 이 묶음이 정한 글은 D11-W3-1에 적었어요.
 * 조사는 lib/text/josa.ts 하나로만. 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { EqKind, ItemUnit } from "./keys";
import { BAG, BAR } from "./limits";

const num = (n: number) => n.toLocaleString("ko-KR");
const left = (unit: ItemUnit, n: number): string => {
  if (unit === "turn") return `${n}턴`;
  const min = Math.max(1, Math.ceil(n / 60));
  return min >= 60 ? `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ""}` : `${min}분`;
};

export const BT = {
  /* 대화방의 줄(모두가 봐요) */
  line: {
    /** got = 사람마다 받은 것 한 덩어리(engine/happen.ts gotTexts) — 둘 이상이면 한 사람에 한 줄씩 */
    use: (who: string, item: string, say: string, got: string[], n = 1) => `${who} — ${item}${n > 1 ? ` ${num(n)}개` : ""} 사용${say ? ` · ${say}` : ""}${got.length > 1 ? `\n${got.join("\n")}` : got.length ? ` · ${got[0]}` : ""}`,
    equip: (who: string, item: string, slot: string, off: string | null) => `${who} — ${item} 장착 (${slot}${off ? ` · ${withJosa(off, "은/는")} 가방으로` : ""})`,
    unequip: (who: string, item: string) => `${who} — ${item} 장착 해제`,
  },

  /* 상태 칸 */
  barOf: (n: string, v: number) => `${n} ${v} / ${BAR.max}`,
  fx: "버프 · 너프",
  fxOff: "조건이 맞을 때만",
  fxSay: (t: string, from: string, end: string) => [t, from, end].filter(Boolean).join(" · "),
  /** 겹친 스킬 — "기합 ×3" */
  fxFrom: (from: string, n: number) => (n > 1 ? `${from} ×${num(n)}` : from),
  /** "다음 N번"의 남은 번 */
  nextN: (n: number) => (n > 1 ? `다음 ${num(n)}번` : "다음 한 번"),
  end: { bat: "이번 전투", move: "장소 옮기기 전까지", story: "다음 일차까지", perm: "계속", worn: "장착한 동안" } as const,
  left,
  gear: "장비칸",
  empty: "비어 있음",
  leftOf: (t: string) => `${t} 남음`,
  off: "해제",
  offOf: (n: string) => `${n} 해제`,
  bag: (used: number, max: number) => `인벤토리 ${num(used)}${max ? ` / ${num(max)}` : ""}`,
  money: (n: number, coin: string) => `돈 ${num(n)} ${coin}`,
  noBag: "가방 비어 있음",
  slotOf: (n: string, c: number) => `${n}, ${c}개`,
  slotEmpty: "빈칸",
  page: (i: number, n: number) => `${i} / ${n}쪽`,
  prev: "앞쪽",
  next: "다음 쪽",
  gaugePrev: "게이지 앞쪽",
  gaugeNext: "게이지 다음 쪽",
  loadFail: "가방 불러오기 실패",
  retry: "다시 불러오기",

  /* 고른 물건 */
  picked: "고른 아이템",
  close: "아이템 닫기",
  count: (n: number) => `${num(n)}개`,
  use: "사용",
  spendN: (n: number) => `${num(n)}개 사용`,
  /** 고른 수보다 덜 써진 까닭까지(W9-②-다) */
  usedN: (item: string, n: number, want: number) => (n < want ? `${item} ${num(n)}개만 사용 — 더 바뀔 것 없음 · 나머지는 가방에 그대로` : `${item} ${num(n)}개 사용`),
  howMany: "사용할 개수",
  all: "전부",
  wear: "장착",
  swap: (old: string) => `장착 · ${withJosa(old, "와/과")} 바꾸기`,
  drop: "버리기",
  dropAsk: (n: string) => `${n} 버리기 — 버린 물건은 되돌릴 수 없음.`,
  /* 여러 개 골라 버리기(W9-②-다) */
  many: {
    open: "골라 버리기",
    close: "고르기 끝",
    note: "버릴 물건 선택 — 고른 칸의 물건 전부",
    go: (n: number) => (n ? `${num(n)}칸 버리기` : "버리기"),
    ask: (list: readonly { n: string; c: number }[]) => `${list.map((x) => (x.c > 1 ? `${x.n} ×${num(x.c)}` : x.n)).join(" · ")} — ${num(list.length)}칸 버리기. 버린 물건은 되돌릴 수 없음.`,
    did: (n: number) => `${num(n)}칸 버림`,
    pick: (n: string) => `${n} 고르기`,
    /** 못 고르는 까닭 — 칸 아래 작은 글 */
    why: { key: "중요", held: "교환 중", quest: "퀘스트" },
    /** 공동 창고에서 */
    boxNote: "중요 아이템은 선택 불가. 버린 사람은 기록에 남음.",
    whyNote: "중요 아이템 · 교환 대기 · 퀘스트에 건넬 물건은 선택 불가. 장착한 것은 해제 후 가능.",
  },
  /* 찾기 · 분류 탭(W9-②-다) */
  find: { label: "아이템 이름 찾기", ph: "이름 찾기", kinds: (n: number) => `${num(n)}칸`, none: "찾는 아이템 없음", cats: "분류", all: "전체", got: (n: number) => `${num(n)}개 찾음` },
  whoN: (max: number, n: number) => `사용 대상 — ${num(max)}명까지 · 지금 ${num(n)}명`,
  dropped: (n: string, c: number) => `${n} ${num(c)}개 버림`,
  less: "하나 줄이기",
  more: "하나 늘리기",
  cancel: "취소",
  who: "사용 대상 선택",
  whoMe: (n: string) => `${n} (나)`,
  hint: {
    other: "내 캐릭터의 가방만 사용 가능.",
    away: "이 방에 없는 캐릭터 — 보기만 가능.",
    closed: "읽기 전용 — 사용 불가.",
    dead: "사망한 캐릭터 — 사용 불가.",
    mat: "재료. 제작하거나 건넬 때 사용.",
    key: "중요 아이템. 보유만으로 효력 · 버리기 불가.",
    bat: "전투 중에만 사용 가능.",
    out: "전투 밖에서만 사용 가능.",
  },
  stuck: "행동 불가 · 한 턴 경과",
  fail: "실패 · 다시 시도",

  /* 시스템 연습실(시험용 홈의 GM에게만) */
  lab: {
    head: "연습 (시험용 홈에서만 보여요)",
    /** 단추 몇은 지금 상태 칸에 떠 있는 캐릭터 한 명에게만이에요 */
    who: (n: string) => `[한 턴 보내기] · [한 시간 보내기] · [처음 상태로] · [가방 채우고 보상 주기]는 지금 보고 있는 ${n}에게만이에요. 다른 캐릭터는 위의 멤버 목록에서 먼저 골라 주세요.`,
    toOne: (n: string, did: string) => `${n} — ${did}`,
    give: "이 방 모두에게 연습 물건 주기",
    turn: "한 턴 보내기",
    hour: "한 시간 보내기",
    reset: "처음 상태로",
    claim: "가방 채우고 보상 주기",
    resetAsk: (n: string) => `${n}의 막대 · 가방 · 장비 · 돈 · 호감도 · 퀘스트 · 배운 레시피 · 심은 것을 처음 상태로 되돌릴까요? 시작 아이템도 다시 받아요.`,
    did: { give: "연습 물건을 줬어요", turn: "한 턴이 지났어요", hour: "한 시간이 지났어요", reset: "처음 상태로 되돌렸어요", claim: "가방을 채우고 보상을 줬어요 · 못 들어간 것은 받을 것으로", blocks: "블록 연습실을 열었어요 · 입력창 위에 연습 진입이 떠요", flag: "연습 플래그를 바꿨어요", places: "장소 연습실을 열었어요 · 지도 탭에 연습 장소가 떠요", bigworld: "큰 세계를 놓았어요", ripe: "만드는 중인 것과 키우는 것이 다 됐어요", mad: "광기 증상을 골랐어요" },
    blocks: "블록 연습실 열기",
    places: "장소 연습실 열기",
    ripe: "제작 · 키우기 · 게이지 시간 당기기",
    mad: {
      head: "광기 증상 고르기 — 누르면 이 방 모두의 증상이 비워지고 정신력이 맞춰져요. 그다음 진입 〈광기 · 정신력 40 깎기〉를 한 번 누르면 고른 증상이 나와요.",
      pick: { any: "무작위", echo: "환청 · 2시간", haze: "기억 흐림 · 1시간", fear: "공포 · 3턴", wake: "불면 · 풀 때까지" },
      did: (n: string) => `이제 〈${n}〉만 나와요 · 〈광기 · 정신력 40 깎기〉를 한 번 눌러 보세요`,
      any: "다시 넷 가운데 무작위로 나와요 · 〈광기 · 정신력 40 깎기〉를 한 번 눌러 보세요",
      none: "먼저 [블록 연습실 열기]를 눌러 주세요",
    },
    flag: "연습 플래그 켜기 / 끄기",
    /** 큰 세계 재기(W5-②) — 문 이름은 표에 그대로(붙여 넣을 표) */
    big: {
      run: "큰 세계 재기 · 100곳",
      run300: "큰 세계 재기 · 300곳",
      hint: "새 빈 세계에서 눌러 주세요 · 장소 100곳(또는 300곳) · 방 30개를 놓고 문마다 10번 불러 걸린 시간을 재요 · 다시 누르면(어느 단추든) 지워요",
      step: (door: string, i: number) => `재는 중 · ${door} ${i}번째`,
      did: (n: number) => `장소 ${n}곳을 놓고 쟀어요 · 표를 복사해 붙여 주세요`,
      gone: "큰 세계를 지웠어요",
      copy: "표 복사",
      copied: "표를 복사했어요",
      copyFail: "복사하지 못했어요 · 표를 길게 눌러 골라 주세요",
      cols: ["문", "가운데(ms)", "가장 빠름", "가장 느림", "실패"],
      doors: { play: "w_play 세계 열기", map: "w_places 바깥 지도", area: "w_places 지역 지도", entries: "w_entries 진입 줄", press: "w_press 해금 누르기" },
    },
  },

  /* 세계 설정 › 캐릭터 규칙 */
  set: {
    bar: {
      pick: "고칠 상태",
      on: "켬",
      off: "끔",
      toggle: (n: string) => `${n} 켜기`,
      sub: "상태창에 막대로 보여요",
      last: "켠 상태가 하나는 있어야 해요",
      /** 정신력을 끄면 시스템 〈정신력 · 광기〉도 같이 꺼져요(9단계 뒤 검토 — 전투를 끄면 대련이 같이 꺼지는 것과 같은 약속) */
      madOff: "끄면 시스템 › 켜기의 〈정신력 · 광기〉도 같이 꺼져요",
      name: "표시 이름",
      start: "시작값",
      startNote: "새로 참여하는 캐릭터부터예요.",
      lock: "캐릭터가 있어서 상태를 켜고 끌 수 없어요. 이름 · 시작값은 바꿀 수 있어요.",
      err: "켠 상태의 표시 이름을 써 주세요 · 이름은 서로 달라야 해요",
    },
    trait: {
      effect: "효과",
      none: "효과 없음",
      per: "1점당 값",
      unit: "단위",
      n: "숫자",
      p: "%",
      ex: (t: string) => `예: 특성 3점이면 ${t}`,
      err: "1점당 값을 0보다 큰 숫자로 써 주세요",
      pct: "판정 보너스는 숫자로만 더해요 — 단위가 %인 특성을 숫자로 바꿔 주세요",
    },
    start: {
      items: "시작 아이템",
      note: `참여하는 순간 한 번만 받아요. ${BAG.items.max}가지까지.`,
      none: "시작 아이템이 없어요.",
      noItems: "이 세계에 아직 아이템이 없어요.",
      add: "+ 아이템 더하기",
      item: (i: number) => `${i}번 시작 아이템`,
      count: "개수",
      drop: (n: string) => `${n} 빼기`,
      gone: "지워진 아이템",
      money: "시작 화폐",
      err: "시작 아이템을 다시 골라 주세요",
    },
    bag: {
      free: "가방 칸 제한 없음",
      freeSub: "켜면 아이템을 얼마든지 들어요",
      slots: "가방 칸",
      unit: "칸",
      held: (n: number) => `지금 가장 많이 든 캐릭터가 ${n}칸을 써서 그보다 적게는 못 줄여요.`,
      gear: "장비칸",
      gearNone: "장비칸이 없어요.",
      name: "이름",
      count: "칸 수",
      kind: "모양",
      add: "+ 장비칸 더하기",
      lock: "캐릭터가 있어서 장비칸을 더하거나 지우거나 칸 수를 바꿀 수 없어요. 이름과 모양은 고칠 수 있어요.",
      err: "이름이 비었거나 겹친 장비칸이 있어요",
    },
  },
};
export const EQ_KIND_NAME: Record<EqKind, string> = { txt: "글형", img: "그림형" };
/** "쇠파이프" + 조사 — 화면이 이름을 굵게 따로 그릴 때 */
export const tail = (n: string, pair: Parameters<typeof josa>[1]): string => josa(n, pair);
