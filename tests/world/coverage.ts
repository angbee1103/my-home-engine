import type { BlockKind } from "@/lib/world/engine/blocks";
import type { SysKey } from "@/lib/world/keys";
import type { LabOp } from "@/lib/world/types";

/**
 * 빠짐 검사(28 문서 8-2 · W4-①에서 켬) — 블록 27종 · 시스템 29가지마다 "켜는 묶음".
 * 끝낸 묶음(`W_DONE`)의 블록이 블록 연습실(lib/world/labBlocks.ts) · 장소 연습실(lib/world/labPlaces.ts — W5-①)에 안 쓰였거나, 시스템이 연습실(진입 · 판정의 종류 · 연습 단추)에 없으면
 * tests/unit/world-coverage.test.ts가 떨어져요 — 묶음을 끝낼 때 그 묶음의 것을 연습실에 더해요(SCENES · 정답지 계획과 같은 방식).
 * 묶음은 28 문서 8장(4 블록 엔진 ① 이야기와 판단 ② 일어나는 일 ③ 흐름 · 5 장소 · 6 MPC · 7 시스템 모듈 · 8 회복 · 전투 · 10 기록)의 나눔이에요.
 */
export const BLOCK_BUNDLE: Record<BlockKind, string> = {
  text: "W4-1", choice: "W4-1", rand: "W4-1", roll: "W4-1", prob: "W4-1", cond: "W4-1", end: "W4-1",
  vote: "W4-3", puzzle: "W4-3", timer: "W4-3", time: "W4-3", ending: "W4-3", pause: "W4-3",
  // 교육 열기는 W6-②(확정 2026-12-21 · D11-W6-1 2장 ② — 교육 · 훈련 목록과 같이)
  // 일어나는 일 — W4-②가 도는 것은 효과 · 얻기 · 잃기 · 플래그 · 브금. 나머지는 그 블록이 부르는 시스템이 생기는 묶음에서 돌아요(D11-W4-2 2장 ①)
  effect: "W4-2", gain: "W4-2", lose: "W4-2", flag: "W4-2", bgm: "W4-2",
  battle: "W8-1", move: "W5-1", quest: "W6-2", shop: "W6-1", board: "W6-2", edu: "W6-2", gift: "W6-1", letter: "W7-3", draw: "W7-5",
};

export const SYS_BUNDLE: Record<SysKey, string> = {
  search: "W4-1", explore: "W5-1", battle: "W8-1", spar: "W8-3b", heal: "W8-1", map: "W5-1",
  craft: "W7-1", farm: "W7-1", shop: "W6-1", quest: "W6-2", base: "W7-2", storage: "W7-2", gacha: "W7-5",
  pair: "W8-3", bond: "W7-5", letter: "W7-3", comm: "W7-3", vote: "W4-3", handout: "W10-1",
  dex: "W10-1", journal: "W10-1b", endings: "W10-1",
  pet: "W7-4", growth: "W7-3", madness: "W8-2b", ailment: "W8-1b", timer: "W4-3", gauge: "W7-4", puzzle: "W4-3",
};

/** 시스템 29가지 말고 W3에서 시작한 시스템 연습실의 몫(28 문서 8-2 W3 줄) — 어느 연습 단추가 채우나 */
export const W3_PARTS: readonly { part: string; bundle: string; op: LabOp }[] = [
  { part: "수치(상태 막대 · 스탯)", bundle: "W3-1", op: "give" },
  { part: "가방", bundle: "W3-1", op: "give" },
  { part: "장비", bundle: "W3-1", op: "give" },
  { part: "화폐", bundle: "W3-1", op: "give" },
  { part: "교환(주고받을 물건)", bundle: "W3-2", op: "give" },
  { part: "받을 것", bundle: "W3-2", op: "claim" },
];

/** 블록 자체가 그 시스템인 것(W4-③) — 시스템을 끈 세계에서는 그 블록이 GM에게만 한 줄 남기고 지나가요(lib/world/engine/flow.ts) */
export const BLOCK_SYS: Partial<Record<BlockKind, SysKey>> = { vote: "vote", timer: "timer", puzzle: "puzzle" };

/**
 * W5-③-가(시간대 · 행동 횟수 · 장소 효과 — D11-W5-3 10장)의 연습실 몫 — 장소 연습실(lib/world/labPlaces.ts)에 하나씩 있어야 해요.
 * 새 블록 · 시스템이 아니라 칸이라서 위의 목록 대신 여기에 적어요(빠지면 빠짐 검사가 떨어져요)
 */
export const TIME_PARTS: readonly { part: string; bundle: string; key: "tzNext" | "tzSet" | "tod" | "act" | "costAct" | "enter" | "pturn" | "phour" | "always" | "refill" | "plus" | "loseAct" | "backAct" }[] = [
  { part: "시간대 — [시간 넘기기] 다음 시간대", bundle: "W5-3", key: "tzNext" },
  { part: "시간대 — [시간 넘기기] 정한 시간대로", bundle: "W5-3", key: "tzSet" },
  { part: "시간대 — 진입의 시간대 칸", bundle: "W5-3", key: "tod" },
  { part: "행동 횟수 — 진입의 소모", bundle: "W5-3", key: "act" },
  { part: "행동 횟수 — 이동 비용", bundle: "W5-3", key: "costAct" },
  { part: "행동 횟수 — 효과 채우기", bundle: "W5-3", key: "refill" },
  { part: "행동 횟수 — 효과 +N", bundle: "W5-3", key: "plus" },
  { part: "[잃기 · 행동 횟수]", bundle: "W9-5b", key: "loseAct" },
  { part: "[얻기 · 행동 횟수]", bundle: "W9-5b", key: "backAct" },
  { part: "장소 효과 — 들어올 때 한 번", bundle: "W5-3", key: "enter" },
  { part: "장소 효과 — 턴마다", bundle: "W5-3", key: "pturn" },
  { part: "장소 효과 — 실제 N시간마다", bundle: "W5-3", key: "phour" },
  { part: "장소 효과 — 머무는 동안", bundle: "W5-3", key: "always" },
];

/**
 * W6-①(상점 · 호감도 · 선물 — D11-W6-1 7장)의 연습실 몫 — 장소 연습실(lib/world/labPlaces.ts)의 MPC · 진입에 하나씩 있어야 해요.
 * 블록 [상점 열기] · [선물 받기]와 시스템 "상점"은 위의 목록이 봐요. 여기는 칸 · 효과 · 조건이에요
 */
export const MPC_PARTS: readonly { part: string; bundle: string; key: "mpcEntry" | "shopEntry" | "favorFx" | "bondCond" | "stages" | "likes" | "hates" | "stockN" | "stockDay" | "catRow" | "adj" | "tzMpc" | "keyItem" | "sell" }[] = [
  { part: "진입 종류 MPC(이름이 MPC 이름)", bundle: "W6-1", key: "mpcEntry" },
  { part: "진입 종류 상점(열 상점)", bundle: "W6-1", key: "shopEntry" },
  { part: "효과 — 호감도 ±N", bundle: "W6-1", key: "favorFx" },
  { part: "조건 — 호감도(MPC)", bundle: "W6-1", key: "bondCond" },
  { part: "호감도 단계 · 단계 대사", bundle: "W6-1", key: "stages" },
  { part: "좋아하는 선물", bundle: "W6-1", key: "likes" },
  { part: "싫어하는 선물", bundle: "W6-1", key: "hates" },
  { part: "재고 — N개", bundle: "W6-1", key: "stockN" },
  { part: "재고 — 하루마다 N개", bundle: "W6-1", key: "stockDay" },
  { part: "분류 전체 줄", bundle: "W6-1", key: "catRow" },
  { part: "호감도 단계마다 가격", bundle: "W6-1", key: "adj" },
  { part: "나타나는 조건(시간대)", bundle: "W6-1", key: "tzMpc" },
  { part: "중요 아이템(못 팔고 못 줌)", bundle: "W6-1", key: "keyItem" },
  { part: "사는 물건(팔기)", bundle: "W6-1", key: "sell" },
];

/**
 * W6-②(퀘스트 · 게시판 · 교육 — D11-W6-2 7장)의 연습실 몫 — 장소 연습실의 퀘스트 · 교육 · 게시판 · 진입에 하나씩 있어야 해요.
 * 블록 [퀘스트] · [게시판 열기] · [교육 열기]와 시스템 "퀘스트"는 위의 목록이 봐요
 */
export const QUEST_PARTS: readonly { part: string; bundle: string; key: "give" | "place" | "flag" | "roll" | "fromMpc" | "fromBoard" | "fromBlock" | "daily" | "again" | "conds" | "noRetake" | "noInvite" | "rewItem" | "rewCoin" | "rewLove" | "rewFx" | "rand" | "eduStage" | "eduItem" | "eduRoll" | "done" | "condNone" | "condGot" | "tail" }[] = [
  { part: "완수 조건 — 건네기", bundle: "W6-2", key: "give" },
  { part: "완수 조건 — 장소 가기", bundle: "W6-2", key: "place" },
  { part: "완수 조건 — 플래그(보일 글)", bundle: "W6-2", key: "flag" },
  { part: "완수 조건 — 판정 성공", bundle: "W6-2", key: "roll" },
  { part: "주는 곳 — MPC", bundle: "W6-2", key: "fromMpc" },
  { part: "주는 곳 — 게시판", bundle: "W6-2", key: "fromBoard" },
  { part: "주는 곳 — 블록", bundle: "W6-2", key: "fromBlock" },
  { part: "하루마다", bundle: "W6-2", key: "daily" },
  { part: "여러 번", bundle: "W6-2", key: "again" },
  { part: "받는 조건", bundle: "W6-2", key: "conds" },
  { part: "포기하면 다시 못 받음", bundle: "W6-2", key: "noRetake" },
  { part: "초대 안 됨", bundle: "W6-2", key: "noInvite" },
  { part: "보상 — 아이템", bundle: "W6-2", key: "rewItem" },
  { part: "보상 — 화폐", bundle: "W6-2", key: "rewCoin" },
  { part: "보상 — 호감도", bundle: "W6-2", key: "rewLove" },
  { part: "보상 — 효과", bundle: "W6-2", key: "rewFx" },
  { part: "무작위로 바뀌는 게시판", bundle: "W6-2", key: "rand" },
  { part: "교육 — 호감도 단계부터", bundle: "W6-2", key: "eduStage" },
  { part: "교육 — 물건 값", bundle: "W6-2", key: "eduItem" },
  { part: "교육 — 판정", bundle: "W6-2", key: "eduRoll" },
  { part: "[퀘스트 · 완료 처리]", bundle: "W6-2", key: "done" },
  { part: "조건 퀘스트 상태 — 안 받음", bundle: "W6-2", key: "condNone" },
  { part: "조건 퀘스트 상태 — 받음", bundle: "W6-2", key: "condGot" },
  { part: "MPC 진입의 끝에 퀘스트 창", bundle: "W6-2", key: "tail" },
];

/**
 * W7-①(제작 · 키우기 — D11-W7-1 8장)의 연습실 몫 — 장소 연습실의 레시피 · 키울 것 · 물건 · 진입에 하나씩 있어야 해요(시스템 "제작" · "키우기"도 여기로 채워요)
 */
export const CRAFT_PARTS: readonly { part: string; bundle: string; key: "world" | "own" | "none" | "learn" | "start" | "mins" | "fac" | "fail" | "byGrade" | "book" | "gain" | "crop" | "ani" | "careAmt" | "careChk" | "check" | "one" | "regrow" | "prod" | "gone" | "half" | "fx" | "ripe" }[] = [
  { part: "등급 — 세계 기본", bundle: "W7-1", key: "world" },
  { part: "등급 — 이 레시피만 따로", bundle: "W7-1", key: "own" },
  { part: "등급 — 성공/실패만", bundle: "W7-1", key: "none" },
  { part: "배워야 아는 레시피", bundle: "W7-1", key: "learn" },
  { part: "처음부터 아는 레시피", bundle: "W7-1", key: "start" },
  { part: "시간이 걸리는 제작", bundle: "W7-1", key: "mins" },
  { part: "시설이 있어야 되는 레시피", bundle: "W7-1", key: "fac" },
  { part: "실패하면 나오는 것", bundle: "W7-1", key: "fail" },
  { part: "등급마다 효과가 다른 아이템", bundle: "W7-1", key: "byGrade" },
  { part: "효과 — 레시피 배우기(책)", bundle: "W7-1", key: "book" },
  { part: "[얻기 · 레시피]", bundle: "W7-1", key: "gain" },
  { part: "작물", bundle: "W7-1", key: "crop" },
  { part: "가축", bundle: "W7-1", key: "ani" },
  { part: "돌봄 — 수확량", bundle: "W7-1", key: "careAmt" },
  { part: "돌봄 — 수확 판정", bundle: "W7-1", key: "careChk" },
  { part: "수확 판정", bundle: "W7-1", key: "check" },
  { part: "수확물 하나만", bundle: "W7-1", key: "one" },
  { part: "다시 자람", bundle: "W7-1", key: "regrow" },
  { part: "N시간마다 생산", bundle: "W7-1", key: "prod" },
  { part: "거두면 사라짐", bundle: "W7-1", key: "gone" },
  { part: "판정에 실패하면 절반", bundle: "W7-1", key: "half" },
  { part: "제작 · 키우기의 효과", bundle: "W7-1", key: "fx" },
  { part: "연습 단추 — 시간 당기기", bundle: "W7-1", key: "ripe" },
];

/**
 * W7-②(거점 · 공동 창고 — D11-W7-2 8장)의 연습실 몫 — 장소 연습실의 시설 · 진입 · 물건에 하나씩 있어야 해요(시스템 "거점" · "공동 창고"도 여기로 채워요)
 */
export const BASE_PARTS: readonly { part: string; bundle: string; key: "levels" | "coin" | "items" | "conds" | "gm" | "inv" | "box" | "both" | "camps" | "fx" | "slots" | "recipe" | "recipe2" | "farm" | "lockEntry" | "hideEntry" | "condHere" | "condAt" | "nogive" | "two" }[] = [
  { part: "레벨이 여럿인 시설", bundle: "W7-2", key: "levels" },
  { part: "비용 — 화폐", bundle: "W7-2", key: "coin" },
  { part: "비용 — 아이템", bundle: "W7-2", key: "items" },
  { part: "짓는 조건(다른 시설의 레벨)", bundle: "W7-2", key: "conds" },
  { part: "GM 승인", bundle: "W7-2", key: "gm" },
  { part: "비용 내는 곳 — 내 가방", bundle: "W7-2", key: "inv" },
  { part: "비용 내는 곳 — 공동 창고", bundle: "W7-2", key: "box" },
  { part: "비용 내는 곳 — 둘 다", bundle: "W7-2", key: "both" },
  { part: "지을 수 있는 베이스캠프를 고른 시설", bundle: "W7-2", key: "camps" },
  { part: "시설 효과", bundle: "W7-2", key: "fx" },
  { part: "효과 — 키우기 칸", bundle: "W7-2", key: "slots" },
  { part: "시설이 있어야 되는 레시피", bundle: "W7-2", key: "recipe" },
  { part: "시설 2레벨이 있어야 되는 레시피", bundle: "W7-2", key: "recipe2" },
  { part: "시설에서만 키우는 것", bundle: "W7-2", key: "farm" },
  { part: "시설 진입 — 잠김", bundle: "W7-2", key: "lockEntry" },
  { part: "시설 진입 — 숨김", bundle: "W7-2", key: "hideEntry" },
  { part: "조건 시설 레벨 — 지금 장소", bundle: "W7-2", key: "condHere" },
  { part: "조건 시설 레벨 — 고른 베이스캠프", bundle: "W7-2", key: "condAt" },
  { part: "창고에 못 넣는 물건", bundle: "W7-2", key: "nogive" },
  { part: "베이스캠프가 둘 이상", bundle: "W7-2", key: "two" },
];

/**
 * W7-③(편지 · 통신 · 성장 — D11-W7-3 7장)의 연습실 몫 — 장소 연습실의 진입 · 퀘스트 · 물건에 하나씩 있어야 해요(시스템 "편지" · "통신" · "성장"도 여기로 채워요)
 */
export const LETTER_PARTS: readonly { part: string; bundle: string; key: "now" | "wait" | "at" | "item" | "dice" | "all" | "quest" | "lfrom" | "handy" | "cell" | "train" | "aim" | "two" | "edu" }[] = [
  { part: "[편지] — 바로", bundle: "W7-3", key: "now" },
  { part: "[편지] — N시간 뒤", bundle: "W7-3", key: "wait" },
  { part: "[편지] — 정한 시각에", bundle: "W7-3", key: "at" },
  { part: "[편지] — 같이 온 물건", bundle: "W7-3", key: "item" },
  { part: "[편지] — 물건 개수 굴림", bundle: "W7-3", key: "dice" },
  { part: "[편지] — 방 모두에게", bundle: "W7-3", key: "all" },
  { part: "퀘스트 보상 — 나중에 편지", bundle: "W7-3", key: "quest" },
  { part: "퀘스트 보상 — 보낸 MPC", bundle: "W7-3", key: "lfrom" },
  { part: "통신에 쓸 아이템(무전기)", bundle: "W7-3", key: "handy" },
  { part: "보낼 때마다 쓰는 아이템(배터리)", bundle: "W7-3", key: "cell" },
  { part: "훈련 진입 — 그냥 오름", bundle: "W7-3", key: "train" },
  { part: "훈련 진입 — 판정(못 오를 수도)", bundle: "W7-3", key: "aim" },
  { part: "훈련하는 곳이 둘 이상", bundle: "W7-3", key: "two" },
  { part: "성장 기록 — 교육", bundle: "W7-3", key: "edu" },
];

/**
 * W7-④(펫 · 생존 게이지 — D11-W7-4 10장)의 연습실 몫 — 장소 연습실의 목록 · 진입 · 물건에 하나씩 있어야 해요(시스템 "펫" · "생존 게이지"도 여기로 채워요)
 */
export const LIVE_PARTS: readonly { part: string; bundle: string; key: "hour" | "turn" | "day" | "sleep" | "nap" | "zeroNow" | "zeroStay" | "fill" | "fxMinus" | "fxBlock" | "cost" | "gain" | "summon" | "egg" | "cond" | "byS" | "grow" | "hungryHour" | "hungryTurn" | "full" | "feedCat" | "feedBoth" | "roleAtk" }[] = [
  { part: "생존 게이지 — 실제 N시간마다", bundle: "W7-4", key: "hour" },
  { part: "생존 게이지 — 턴마다", bundle: "W7-4", key: "turn" },
  { part: "생존 게이지 — 세계 일차마다", bundle: "W7-4", key: "day" },
  { part: "생존 게이지 — 잠자기마다", bundle: "W7-4", key: "sleep" },
  { part: "[시간 넘기기] — 잠자기로 치기", bundle: "W7-4", key: "nap" },
  { part: "0이 되면 효과 — 한 번 바뀌는 것", bundle: "W7-4", key: "zeroNow" },
  { part: "0이 되면 효과 — 이어지는 것", bundle: "W7-4", key: "zeroStay" },
  { part: "채우는 아이템", bundle: "W7-4", key: "fill" },
  { part: "아이템 효과 — 생존 게이지 −", bundle: "W7-4", key: "fxMinus" },
  { part: "[효과] — 생존 게이지 ±", bundle: "W7-4", key: "fxBlock" },
  { part: "이동 비용 — 생존 게이지", bundle: "W7-4", key: "cost" },
  { part: "[얻기 · 펫]", bundle: "W7-4", key: "gain" },
  { part: "펫 — 소환 판정", bundle: "W7-4", key: "summon" },
  { part: "아이템 효과 — 펫 얻기(알)", bundle: "W7-4", key: "egg" },
  { part: "조건 — 펫", bundle: "W7-4", key: "cond" },
  { part: "펫 — 단계마다 효과 따로", bundle: "W7-4", key: "byS" },
  { part: "펫 — 함께 조사하면 성장", bundle: "W7-4", key: "grow" },
  { part: "펫 — 실제 N시간마다 배고픔", bundle: "W7-4", key: "hungryHour" },
  { part: "펫 — 턴마다 배고픔", bundle: "W7-4", key: "hungryTurn" },
  { part: "펫 — 안 배고픔", bundle: "W7-4", key: "full" },
  { part: "펫 — 먹이 분류 전체", bundle: "W7-4", key: "feedCat" },
  { part: "펫 — 먹이가 체력과 성장 둘 다", bundle: "W7-4", key: "feedBoth" },
  { part: "펫 — 직접 공격", bundle: "W7-4", key: "roleAtk" },
];

/**
 * W7-⑤(유대 · 스킬 · 뽑기 — D11-W7-5 8장)의 연습실 몫 — 장소 연습실의 목록 · 진입 · 물건에 하나씩 있어야 해요(시스템 "유대 · 스킬" · "뽑기"도 여기로 채워요)
 */
export const BOND_PARTS: readonly { part: string; bundle: string; key: "each" | "fxUp" | "fxDown" | "fxOne" | "reward" | "cond" | "stages" | "coop" | "coop3" | "coopSum" | "coopCost" | "skill" | "skillCost" | "skillDay" | "free" | "coin" | "item" | "many" | "ceil" | "cat" | "auto" | "luck" | "egg" }[] = [
  { part: "유대 — 같이 판정하면", bundle: "W7-5", key: "each" },
  { part: "[효과 · 유대] — 오르기 · 방 모두", bundle: "W7-5", key: "fxUp" },
  { part: "[효과 · 유대] — 내려가기", bundle: "W7-5", key: "fxDown" },
  { part: "[효과 · 유대] — 한 사람과 같은 방 사람들", bundle: "W7-5", key: "fxOne" },
  { part: "퀘스트 보상 — 유대", bundle: "W7-5", key: "reward" },
  { part: "조건 — 유대(같은 방 누구와든)", bundle: "W7-5", key: "cond" },
  { part: "유대 단계 셋", bundle: "W7-5", key: "stages" },
  { part: "협동 스킬", bundle: "W7-5", key: "coop" },
  { part: "협동 스킬 — 세 명 이상", bundle: "W8-3", key: "coop3" },
  { part: "협동 스킬 — 참여한 사람의 스탯 합", bundle: "W8-3", key: "coopSum" },
  { part: "협동 스킬 — 저마다 내는 비용", bundle: "W8-3", key: "coopCost" },
  { part: "스킬 — 고른 한 명에게", bundle: "W7-5", key: "skill" },
  { part: "스킬 — 비용", bundle: "W7-5", key: "skillCost" },
  { part: "스킬 — 하루 횟수", bundle: "W7-5", key: "skillDay" },
  { part: "[뽑기] — 보상으로 바로", bundle: "W7-5", key: "free" },
  { part: "[뽑기] — 화폐", bundle: "W7-5", key: "coin" },
  { part: "[뽑기] — 아이템", bundle: "W7-5", key: "item" },
  { part: "[뽑기] — 여러 번", bundle: "W7-5", key: "many" },
  { part: "뽑기 표 — 천장", bundle: "W7-5", key: "ceil" },
  { part: "뽑기 표 — 분류 전체", bundle: "W7-5", key: "cat" },
  { part: "뽑기 표 — 희귀도로 가중치 자동", bundle: "W7-5", key: "auto" },
  { part: "효과 — 뽑기 좋은 결과", bundle: "W7-5", key: "luck" },
  { part: "뽑기 표 — 알 아이템(펫)", bundle: "W7-5", key: "egg" },
];

/** W7-⑥(효과 규칙) · W7-⑦(효과 창과 조합) — D11-W7-5 12-9의 연습실 몫 — 연습 물건 · 블록 연습실 · 연습 스킬에 하나씩 있어야 해요 */
export const FX_PARTS: readonly { part: string; bundle: string; key: "one" | "nextN" | "nextCraft" | "story" | "trap" | "layer" | "gear" | "many" }[] = [
  { part: "1턴 판정 보너스 물건", bundle: "W7-6", key: "one" },
  { part: "\"다음 2번\" 스탯 판정 물건", bundle: "W7-6", key: "nextN" },
  { part: "\"다음 2번\" 제작 물건", bundle: "W7-6", key: "nextCraft" },
  { part: "\"다음 스토리까지\" 물건", bundle: "W7-6", key: "story" },
  { part: "1턴 기절 함정 진입", bundle: "W7-6", key: "trap" },
  { part: "겹 스킬(숫자 + 주사위 두 줄)", bundle: "W7-6", key: "layer" },
  { part: "턴으로 닳는 장비", bundle: "W7-6", key: "gear" },
  { part: "고른 여러 명 스킬", bundle: "W7-7", key: "many" },
];

/**
 * W9-②-나([얻기 · 탐색 표] — D11-W9-2 14장)의 연습실 몫 — 장소 연습실의 진입 둘(lib/world/labBond.ts의 labExploreEntries)
 */
export const EXPLORE_PARTS: readonly { part: string; bundle: string; key: "item" | "cat" | "range" | "tz" | "many" | "dice" | "rare" | "byRoll" }[] = [
  { part: "탐색 표 — 아이템 줄", bundle: "W9-2b", key: "item" },
  { part: "탐색 표 — 분류 전체 줄", bundle: "W9-2b", key: "cat" },
  { part: "탐색 표 — 최소 ~ 최대", bundle: "W9-2b", key: "range" },
  { part: "탐색 표 — 시간대별 표", bundle: "W9-2b", key: "tz" },
  { part: "[얻기] — 여러 번 뽑기", bundle: "W9-2b", key: "many" },
  { part: "[얻기] — 뽑는 횟수를 주사위로", bundle: "W9-2b", key: "dice" },
  { part: "[얻기] — 희귀한 것이 더 잘 나오게", bundle: "W9-2b", key: "rare" },
  { part: "[얻기] — 판정의 갈래마다 다르게", bundle: "W9-2b", key: "byRoll" },
];

/**
 * W8-①-가(회복 · 전투 뼈대 · 총과 탄환 — D11-W8-1)의 연습실 몫 — 블록 연습실(lib/world/labBattle.ts)에 하나씩 있어야 해요
 */
export const BATTLE_PARTS: readonly { part: string; bundle: string; key: "gun" | "ammo2" | "wrong" | "dice" | "flat" | "weapon" | "item" | "win" | "lose" | "flee" | "noLose" | "many" | "roll" | "intro" | "weak" | "twice" | "hitE" | "meetE" | "spE" | "say" }[] = [
  { part: "총 — 맞는 탄환 두 가지", bundle: "W8-1", key: "gun" },
  { part: "탄환 — 맞는 것 두 종류", bundle: "W8-1", key: "ammo2" },
  { part: "탄환 — 안 맞는 것", bundle: "W8-1", key: "wrong" },
  { part: "피해값 — 숫자 + 주사위", bundle: "W8-1", key: "dice" },
  { part: "피해값 — 숫자만", bundle: "W8-1", key: "flat" },
  { part: "무기 — 공격값 보너스", bundle: "W8-1", key: "weapon" },
  { part: "전투 중 쓰는 아이템(고른 사람에게)", bundle: "W8-1", key: "item" },
  { part: "[전투] — 이기면", bundle: "W8-1", key: "win" },
  { part: "[전투] — 지면", bundle: "W8-1", key: "lose" },
  { part: "[전투] — 도주하면", bundle: "W8-1", key: "flee" },
  { part: "[전투] — \"지면\"이 빈 것(전멸하면 규칙)", bundle: "W8-1", key: "noLose" },
  { part: "[전투] — 적 여럿", bundle: "W8-1", key: "many" },
  { part: "[전투] — 적의 수를 주사위로", bundle: "W8-1", key: "roll" },
  { part: "[전투] — 시작 지문", bundle: "W8-1", key: "intro" },
  { part: "적 — 약점", bundle: "W8-1", key: "weak" },
  { part: "적 — 한 라운드에 두 번", bundle: "W8-1", key: "twice" },
  { part: "적 — 맞을 때 추가 효과", bundle: "W8-1", key: "hitE" },
  { part: "적 — 마주칠 때", bundle: "W8-1", key: "meetE" },
  { part: "적 — 특수 행동", bundle: "W8-1", key: "spE" },
  { part: "적 — 나타날 때 · 공격할 때 · 쓰러질 때 지문", bundle: "W8-1", key: "say" },
];

/**
 * W8-①-나(부활 · 상태이상 · 전투 스킬 — D11-W8-1b)의 연습실 몫 — 블록 연습실(lib/world/labAil.ts)에 하나씩 있어야 해요. 싸우는 펫은 장소 연습실의 펫(labLive.ts "crow")
 */
export const AIL_PARTS: readonly { part: string; bundle: string; key: "turn" | "hour" | "cure" | "up" | "time" | "no" | "min" | "auto" | "now" | "stay" | "stun" | "mark" | "cureI" | "cureA" | "revive" | "pill" | "foeN" | "foes" | "taunt" | "cover" | "multi" | "counter" | "foeAil" | "skRevive" | "pet" | "sleep" | "die" }[] = [
  { part: "상태이상 — N턴", bundle: "W8-1b", key: "turn" }, { part: "상태이상 — 실제 N시간", bundle: "W8-1b", key: "hour" }, { part: "상태이상 — 풀 때까지", bundle: "W8-1b", key: "cure" },
  { part: "또 걸리면 — 세짐", bundle: "W8-1b", key: "up" }, { part: "또 걸리면 — 시간만", bundle: "W8-1b", key: "time" }, { part: "또 걸리면 — 안 겹침", bundle: "W8-1b", key: "no" },
  { part: "효과 나는 때 — 실제 N분마다", bundle: "W8-1b", key: "min" }, { part: "저절로 풀릴 확률", bundle: "W8-1b", key: "auto" }, { part: "한 번 바뀌는 효과", bundle: "W8-1b", key: "now" }, { part: "걸려 있는 동안", bundle: "W8-1b", key: "stay" },
  { part: "행동 못 함", bundle: "W8-1b", key: "stun" }, { part: "표시 글자", bundle: "W8-1b", key: "mark" }, { part: "푸는 아이템", bundle: "W8-1b", key: "cureI" }, { part: "푸는 행동", bundle: "W8-1b", key: "cureA" },
  { part: "부활 아이템", bundle: "W8-1b", key: "revive" }, { part: "상태이상 풀기 아이템", bundle: "W8-1b", key: "pill" }, { part: "고른 적 여러 마리 아이템", bundle: "W8-1b", key: "foeN" }, { part: "적 전체 아이템", bundle: "W8-1b", key: "foes" },
  { part: "도발 스킬", bundle: "W8-1b", key: "taunt" }, { part: "대신 맞기 스킬", bundle: "W8-1b", key: "cover" }, { part: "연속 공격 스킬", bundle: "W8-1b", key: "multi" }, { part: "반격 스킬", bundle: "W8-1b", key: "counter" },
  { part: "적에게 상태이상 스킬", bundle: "W8-1b", key: "foeAil" }, { part: "부활 스킬", bundle: "W8-1b", key: "skRevive" }, { part: "싸우는 펫", bundle: "W8-1b", key: "pet" }, { part: "잠자기", bundle: "W8-1b", key: "sleep" }, { part: "쓰러지기", bundle: "W8-1b", key: "die" },
];

/**
 * W8-②-가(드롭 · 추적자 — D11-W8-2)의 연습실 몫 — 블록 연습실(lib/world/labHunt.ts)에 하나씩 있어야 해요
 */
export const HUNT_PARTS: readonly { part: string; bundle: string; key: "enter" | "pturn" | "places" | "all" | "conds" | "run" | "fight" | "dmg" | "ail" | "drag" | "chaseT" | "chaseM" | "noChase" | "call" | "win" | "lose" | "flee" | "dItem" | "dCat" | "dCoin" | "dPct" | "dMany" | "rewB" | "flag" }[] = [
  { part: "나타나는 때 — 장소에 들어올 때", bundle: "W8-2", key: "enter" }, { part: "나타나는 때 — 머무는 동안 턴마다", bundle: "W8-2", key: "pturn" }, { part: "나타나는 장소 — 고른 곳", bundle: "W8-2", key: "places" }, { part: "나타나는 장소 — 모든 위험 지역", bundle: "W8-2", key: "all" },
  { part: "나타나는 조건", bundle: "W8-2", key: "conds" }, { part: "도주만", bundle: "W8-2", key: "run" }, { part: "싸울 수도", bundle: "W8-2", key: "fight" }, { part: "도주 실패 — 피해", bundle: "W8-2", key: "dmg" }, { part: "도주 실패 — 상태이상", bundle: "W8-2", key: "ail" }, { part: "도주 실패 — 끌려감", bundle: "W8-2", key: "drag" },
  { part: "쫓아오기 — N턴", bundle: "W8-2", key: "chaseT" }, { part: "쫓아오기 — 장소 N번", bundle: "W8-2", key: "chaseM" }, { part: "쫓아오지 않음", bundle: "W8-2", key: "noChase" }, { part: "[전투]로 추적자 부르기", bundle: "W8-2", key: "call" },
  { part: "추적자 — 이기면", bundle: "W8-2", key: "win" }, { part: "추적자 — 지면", bundle: "W8-2", key: "lose" }, { part: "추적자 — 도주하면", bundle: "W8-2", key: "flee" },
  { part: "드롭 — 아이템", bundle: "W8-2", key: "dItem" }, { part: "드롭 — 분류에서 하나", bundle: "W8-2", key: "dCat" }, { part: "드롭 — 화폐", bundle: "W8-2", key: "dCoin" }, { part: "드롭 — 확률", bundle: "W8-2", key: "dPct" }, { part: "드롭 — 개수 범위", bundle: "W8-2", key: "dMany" }, { part: "보상 유대", bundle: "W8-2", key: "rewB" },
  { part: "저절로 나타나게 켜고 끄기", bundle: "W8-2", key: "flag" },
];

/**
 * W8-②-나(변이 · 광기 · 수치 도달 문구 — D11-W8-2)의 연습실 몫 — 블록 연습실(lib/world/labMut.ts)에 하나씩 있어야 해요. "멤버끼리 전투"는 대화창의 + 메뉴라 재료가 없어요
 */
export const MUT_PARTS: readonly { part: string; bundle: string; key: "end" | "mutE" | "cure" | "delay" | "mHour" | "mCure" | "mTurn" | "mText" | "mNow" | "mStay" | "both" | "up" | "down" | "rNow" | "rStay" | "rText" | "goMut" | "goMad" | "goReach" | "back" }[] = [
  { part: "끝에 닿으면 변이", bundle: "W8-2b", key: "end" }, { part: "변이한 동안 효과", bundle: "W8-2b", key: "mutE" }, { part: "변이 풀기 아이템", bundle: "W8-2b", key: "cure" }, { part: "유예 늘리기 아이템", bundle: "W8-2b", key: "delay" },
  { part: "광기 — 실제 N시간", bundle: "W8-2b", key: "mHour" }, { part: "광기 — 풀 때까지", bundle: "W8-2b", key: "mCure" }, { part: "광기 — N턴", bundle: "W8-2b", key: "mTurn" }, { part: "광기 — 효과 없는 글", bundle: "W8-2b", key: "mText" }, { part: "광기 — 한 번 바뀌는 효과", bundle: "W8-2b", key: "mNow" }, { part: "광기 — 이어지는 효과", bundle: "W8-2b", key: "mStay" },
  { part: "뽑는 때 — 둘 다", bundle: "W8-2b", key: "both" }, { part: "도달 — 올라가서", bundle: "W8-2b", key: "up" }, { part: "도달 — 내려가서", bundle: "W8-2b", key: "down" }, { part: "도달 — 한 번 바뀌는 효과", bundle: "W8-2b", key: "rNow" }, { part: "도달 — 이어지는 효과", bundle: "W8-2b", key: "rStay" }, { part: "도달 — 글만", bundle: "W8-2b", key: "rText" },
  { part: "변이하게 하는 진입", bundle: "W8-2b", key: "goMut" }, { part: "광기를 부르는 진입", bundle: "W8-2b", key: "goMad" }, { part: "문구를 부르는 진입", bundle: "W8-2b", key: "goReach" }, { part: "되돌리는 진입", bundle: "W8-2b", key: "back" },
];
