import { PEOPLE as FAKE, REJECTED } from "@/lib/data/fake/seed";
import type { Person } from "../access/types";

/**
 * 정답지에 나오는 사람(D7 3장 · 13장 B) ↔ 시험 자료의 번호.
 * 가짜 자료의 처음 모습(lib/data/fake/seed.ts)에 있는 사람은 그 번호 그대로 써요 — 가짜 문과 서버 문에 같은 줄을 돌리려고요.
 * 처음 모습에 없는 사람(둘째 공동 작성자)은 시험 자료가 더해요. 이름은 모두 지어낸 것이에요.
 */
export const CO2 = "t-co2";
/** 나간 멤버 — 멤버 표에 줄이 없어요(글만 남음). 옛 로그인에 남은 번호로 물어보는 시험에 써요(D7 A12) */
export const LEFT = "t-left";

export const PERSON_ID: Record<Person, string | null> = {
  guest: null,
  pending: FAKE.pending,
  rejected: REJECTED,
  world_only: FAKE.world,
  member1: FAKE.member1,
  member2: FAKE.member2,
  co: FAKE.co,
  co2: CO2,
  owner: FAKE.owner,
  left: LEFT,
};

/** 시험 자료에만 심는 표식 낱말(서버만 읽는 자리 · 사람 쪽 표) — 번호는 900번대(가짜 자료의 표식과 안 겹치게) */
export const CANARY_B1 = {
  secret: "CANARY-901",
  reset: "CANARY-902",
  rate: "CANARY-903",
  audit: "CANARY-904",
  answer: "CANARY-905",
  home_id: "CANARY-906",
  /** 멤버 1의 쓰던 글 · 고치던 내용(B6 — 본인만 · 주인도 못 봄 · D7 E8) */
  draft: "CANARY-907",
  /** 멤버 1의 기억한 로그 글 모양 · 리플레이북 설정 묶음(B9 — 본인만 · 주인도 못 봄 · D7 G20 · G11) */
  style: "CANARY-908",
  book: "CANARY-909",
  /** 위젯 쪽(B10 — 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만): 넣어 둔 위젯 · 지난 배치 · 컬러 세트 · GUEST_CFG 표에 없는 칸 · 가리키는 칸 */
  widget: "CANARY-910",
  layout: "CANARY-911",
  colorSet: "CANARY-912",
  guestCfg: "CANARY-913",
  pointer: "CANARY-914",
} as const;
