/**
 * 기능 테스트 세계의 장면 — 계획표(10 문서 3장 G "기능 테스트 세계" · 28 문서 6-2).
 *
 * - `SCENES` = 장면 전부의 계획: 무엇을 보나 · **어느 묶음이 켜나** · 진짜 엔진 · 진짜 문 위의 대본이 어디 있나(`real`).
 *   묶음을 끝낼 때 그 묶음의 장면이 대본으로 있어야 해요(tests/unit/world-feature.test.ts가 봐요 — 정답지의 worldPlan과 같은 방식).
 * - 대본은 진짜 문 위의 DB 시험에 있어요(시험 이름이 "장면 N:"으로 시작해요). 재료는 장소 연습실과 같은 것(lib/world/labPlaces.ts — "입김 검문").
 * - 실험 엔진(tests/world/lab)과 메모리 운전대는 장면 1 · 4가 진짜 엔진으로 옮겨 온 W5-①에서 지웠어요(D11-W0-4 6장 · 28 문서 W4-① 줄).
 *   메모리 쪽의 같은 규칙은 tests/unit/world-place.test.ts(판만으로) · 블록 무작위 조합 시험(방 여럿)이 봐요.
 */
export type SceneDef = { n: number; title: string; bundle: string; /** 진짜 엔진 · 진짜 문 위의 대본이 있는 곳(W4-①부터) */ real?: string; src: string };

export const SCENES: readonly SceneDef[] = [
  { n: 1, title: "둘 다 감염 기준 이하 + 한 명만 거주증 → 통행 허가 켜짐 → 둘 다 도장 → 벙커 내부로 이동됨", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "10 문서 3장 G 장면 1" },
  { n: 2, title: "거주증 없음 + 통행료 냄 / 돈이 모자람(허가 안 켜짐 · 이동 막힘)", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 2" },
  { n: 3, title: "한 명이 감염인데 입김 버튼을 안 누르고 이동 → 막힘 문구 · 서버에서 거절", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 3" },
  { n: 4, title: "감염된 사람이 입김 → 따른다 → 그 사람만 격리실 새 방으로 · 남은 사람은 혼자 벙커 내부로", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 4 · R26" },
  { n: 5, title: "달아남 성공(수배 중 · 뒷골목) / 달아남 실패(체력 − · 격리실)", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 5" },
  { n: 6, title: "둘이 거의 동시에 버튼을 누름 → 흐름 하나만 · 다른 하나는 진행 중으로 막힘", bundle: "W4-1", real: "tests/db/world-run.test.ts", src: "장면 6 · R9" },
  { n: 7, title: "나갔다가 다시 들어옴 → 도장 회수 · 허가 꺼짐 · 처음부터 다시 검문", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 7" },
  { n: 8, title: "프롤로그(1인 진입) · 튜토리얼(끝 → 핀 등장) · 늦게 온 사람이 프롤로그를 건너뛸 수 없음", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 8 · Y2" },
  { n: 9, title: "구출: 숨어든다 판정 성공 → 격리실 방에 합류 → 함께 빠져나간다 / 판정 없이 방에 바로 들어가면 막힘", bundle: "W5-1", real: "tests/db/world-place.test.ts", src: "장면 9 · Y1" },
  { n: 10, title: "벙커를 떠나는 방식(호감도 높음 · 보통 · 낮음 = 추방) · 추방된 캐릭터는 벙커 안 다른 방에서도 내보내짐", bundle: "W6-1", real: "tests/db/world-shop.test.ts", src: "장면 10 · Y6" },
  { n: 11, title: "연결된 곳만 지도에: 층을 옮기면 다른 층 핀이 사라짐 · 끈 지역은 다 보임", bundle: "W5-2", real: "tests/db/world-area.test.ts", src: "장면 11 · Y7" },
  { n: 12, title: "[플래그] 대상: 그 캐릭터만 + 같은 방 전원 — 그 순간 방에 있던 캐릭터만 · 새 방에서도 남음 · 끄기도 같음", bundle: "W4-2", real: "tests/db/world-happen.test.ts", src: "장면 12 · R28" },
  { n: 13, title: "추적자: 이동만 해도 나타남 · 여럿이면 하나만 · 흐름 중에는 안 끼어듦 · 쫓아오기", bundle: "W8-2", real: "tests/db/world-hunt.test.ts", src: "장면 13 · R24" },
  { n: 14, title: "펫: 이미 있으면 못 받음 · 체력 0이면 사라짐 · 배고픔 · 주인 사망이면 멈춤 · 놓아주기", bundle: "W7-4", real: "tests/db/world-pet.test.ts", src: "10 문서 3장 G 펫 시험 · Y11" },
  { n: 15, title: "베이스캠프마다 시설 레벨이 따로 · 시스템 탭은 지금 보는 방의 것만 · 공동 창고는 어디서나", bundle: "W7-2", real: "tests/db/world-base.test.ts", src: "10 문서 3장 G 베이스캠프 시험" },
  { n: 16, title: "말하는 캐릭터를 바꿔 눌러도 진행 중인 방은 잠김 · 누른 캐릭터 이름이 맞음 · 다른 방에서는 그 캐릭터만 막힘", bundle: "W4-1", real: "tests/db/world-run.test.ts", src: "V2-mockup-bugs 1장 · R10" },
];
