# tests/world — 세계형(V2)의 기능 테스트 세계 · 무작위 조합 시험 · 빠짐 검사

배포본에 들어가지 않는 **시험 쪽 코드**예요(프로젝트 문서 `design/D11-W0-4` · 28 문서 6-2).

| 폴더 · 파일 | 무엇 | 언제까지 |
|---|---|---|
| `feature/` | **기능 테스트 세계**의 장면 계획(`scenes` — 무엇을 보나 · 어느 묶음이 켜나 · 진짜 문 위의 대본이 어디 있나). 재료는 장소 연습실과 같은 것(`lib/world/labPlaces.ts` — "입김 검문") | 계속. 묶음마다 장면을 더하고, 대본은 진짜 문 위의 DB 시험에 "장면 N:"으로 적어요 |
| `fuzz/` | **블록 무작위 조합 시험**(28 문서 8-3 · `design/D11-review-4`) — 씨앗으로 흐름을 만드는 쪽(`gen`) · 메모리 판을 진짜 문과 같은 차례로 굴리고 늘 지켜야 하는 것을 보는 쪽(`sim` — W5-①부터 방 여럿) | 계속. 블록이 `BLOCKS_ON`에 들어오면 `gen`의 `MAKERS`에 만드는 법을 더해요(전투는 W8-①에서 들어왔어요) |
| `coverage.ts` | **빠짐 검사**의 목록 — 블록 · 시스템마다 켜는 묶음 | 계속 |

- 실험 엔진(`lab/`)은 장면 1 · 4가 진짜 엔진으로 옮겨 온 W5-①에서 지웠어요(같이 돌던 `tests/unit/world-lab-engine.test.ts` · `tests/db/exp-w0-4.test.ts`도).
- 장면이 도는 곳: `tests/db/world-place.test.ts`(장면 1 ~ 5 · 7 ~ 9) · `tests/db/world-run.test.ts`(6 · 16) · `tests/db/world-happen.test.ts`(12) — `npm run test:db`. 계획의 틀은 `tests/unit/world-feature.test.ts`(`npm run check`)가 봐요.
- 엔진은 시계(`Date.now`) · 주사위(`Math.random`)를 직접 부르지 않고 바깥에서 받아요. 그래서 같은 흐름이 메모리와 DB에서 같은 답을 내는지 견줄 수 있어요.
- 무작위 조합 시험이 도는 곳: `tests/unit/world-fuzz.test.ts`(메모리 · 씨앗 300 — `npm run check`) · `tests/db/world-fuzz.test.ts`(같은 씨앗을 진짜 DB의 문과 견줌 · 씨앗 12 — `npm run test:db` · 이 쪽은 [이동]이 없는 장소를 가리켜 방을 안 갈라요) · 긴 판은 `npm run test:fuzz`.
  떨어지면 씨앗과 가장 짧게 줄인 흐름이 찍혀요 → 그 흐름을 고정 시험(`tests/unit/world-review4.test.ts`처럼)으로 옮겨요.
- 진짜 DB와 견주는 시험이 더 하는 것(8단계 뒤 검토 · `design/D11-review-8` 2장): **짝수 씨앗**은 방의 사람도 바꿔요(GM이 진짜 방 문으로 한 명을 뺌 · 진짜 부활 버튼 — 메모리 판의 흉내 `Sim.leave` · `reviveBtn`과 서버의 길이 같은 답인지) ·
  **3의 배수 씨앗**은 요청을 가끔 번호표만 달리 두 번 같은 순간에 보내요(두 기기에서 동시에 — 메모리 판에 두 번 이어 보낸 것과 답 둘 · 판이 같아야 해요). 긴 판을 돌리면 얼마나 밟았는지 한 줄로 찍혀요(`--reporter=verbose`).
