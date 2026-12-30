# features/world — 세계형(V2)의 화면

세계형 게시판의 화면 코드예요(W1 ~ · 프로젝트 문서 28 · D11).

- 홈(코어)의 코드와 섞지 않아요: 세계형의 화면은 여기, 화면과 서버가 같이 쓰는 것은 `lib/world/`, 서버만 쓰는 것은 `lib/world/server/`(파일 첫 줄 `import "server-only";`).
- 세계형의 숫자(글자 수 · 횟수 · 시간)는 `lib/world/limits.ts` 한 곳에만 적어요.
- 홈의 코드는 이 폴더를 "있는 것 목록" 한 줄로만 알아요. 이 폴더를 빼도 홈은 돌아가야 해요.
- 세계형에는 가짜 자료가 없어요. 화면은 진짜 서버로 도는 빌드에서만 그려지고(`lib/world/built.ts`), 화면 시험은 `tests/screens-real/world.spec.ts` · `world2-char.spec.ts` · `world3-play.spec.ts`예요.

| 폴더 · 파일 | 하는 일 |
| --- | --- |
| `WorldBoard.tsx` · `WorldDoor.tsx` | 홈이 부르는 들머리(`features/boards/registry.ts`의 줄) |
| `WorldList.tsx` · `WorldIntro.tsx` · `GmTab.tsx` · `NewWorldDialog.tsx` | 세계 목록과 소개 칸(시안 10-5 · 10-6) |
| `InviteDialog.tsx` | GM 탭의 [초대하기] 창 — 멤버 고르기 · 초대 링크 |
| `InviteScreen.tsx` · `MyWorlds.tsx` · `places.tsx` | 주소 `/invite`(초대 링크를 연 화면) · `/my-worlds`(내 세계) |
| `char/` | 캐릭터 만들기 · 보기(시안 10-7 · 10-8) · 승인과 거절(`useDecide.tsx` — GM 탭과 같이 써요) — 주소 `/b/<게시판>/<세계>/char` |
| `play/` | 플레이 화면(시안 10-9 · 10-10) — 대화목록 · 대화 · 입력 칸 · 새 대화방 · 방 관리 · GM 글 · 상태. 주소 `/b/<게시판>/<세계>/play`. 글을 들고 있는 곳은 `useFeed.ts` 하나 |
| `EnterFoot.tsx` | 소개 칸의 [들어가기] · [구경하기] · [읽기] |
| `MineTab.tsx` · `JoinFoot.tsx` | 소개 칸의 내 캐릭터 탭 · 참여 버튼 · 세계에서 나가기 |
| `NumBox.tsx` | 숫자를 바로 적는 칸(− / + 사이) — 점수 · 세계 설정의 수가 같이 써요 |
| `lists/` | 목록 관리(11-3 · W9-②) — 주소 `/b/<게시판>/<세계>/lists`. 칸은 `lib/world/lists/kinds.ts`(일곱) · `kindsMore.ts`(열셋)의 표에 한 줄씩(화면 · 처음 값 · 검사가 같은 표). 표 붙여넣기(`PastePane` · `PasteUndo` — W9-②-다)의 표 · 읽기는 그 칸 정의에서 저절로(`lib/world/lists/paste.ts` · 셈 `pasteRun.ts` · 양식 `xlsx.ts`) |
| `fx/` | 큰 효과 창(11-4) — 효과 한 줄의 칸 `EffectLine.tsx`(목록 관리와 스킬 효과 붙이기가 같이) · 효과 줄 목록 `EffectList.tsx` |
| `gm/` | GM 화면이 같이 쓰는 틀(시안 11-1 · 11-3 — 확정 2026-12-29) — **새 GM 화면은 처음부터 `GmFrame` 안에** 그려요(세계의 테마 · 색 · 글꼴 · 라이트 / 다크 · 머리줄 · 저장 줄 · 폰 꽉 채우기). `GmMenu` = 화면끼리 오가는 메뉴(새 화면이 생기면 한 줄) · `Pv` = 미리보기 조각 · `gmLook.module.css` = 버튼 · 탭 · 글 칸의 테마 넷 |
| `set/` | 세계 설정(11-1 · 11-2) — 칸은 `set/fields.ts`의 표에 한 줄씩 |
| `admin/` | 제어판 › 멤버 › 세계형(12-5) |
