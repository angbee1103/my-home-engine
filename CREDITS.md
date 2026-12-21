# 크레딧 · 라이선스

이 엔진이 쓰는 바깥 소스와 그 라이선스예요. 새 라이브러리 · 글꼴 · 소리 · 그림을 넣을 때마다 여기에 한 줄 더하고, 상업적 사용이 되는지 확인해요(CLAUDE.md 10장).
배포하기 전에 설치된 라이브러리 전체의 라이선스를 자동 검사로 한 번 더 봐요.

## 화면에 함께 나가는 것 (배포본에 들어감)

| 이름 | 쓰는 곳 | 라이선스 | 확인한 날 |
|---|---|---|---|
| Next.js | 화면 틀 | MIT | 2026-12-01 |
| React · React DOM | 화면 | MIT | 2026-12-01 |
| TanStack Query | 자료 캐시 | MIT | 2026-12-01 |
| Tiptap 3.35.1(@tiptap/react · core · pm · extension-*) | 서식 글 편집기(F4) — 저장은 편집기 고유 모양이 아니라 blocks | MIT | 2026-12-01 |
| ProseMirror(prosemirror-*) · orderedmap · rope-sequence · w3c-keyname | Tiptap이 안에서 씀 | MIT | 2026-12-01 |
| linkifyjs | Tiptap 링크(주소 저절로 링크로) | MIT | 2026-12-01 |
| html-to-image 1.11.13 | 페어틀 [이미지로 저장](F12) — 누를 때만 불러와요 | MIT | 2026-12-03 |
| @fontsource/noto-sans-kr 5.3.1 — Noto Sans KR | 기본 글꼴 "고딕"(sans · F5) · 홈 화면 아이콘의 첫 글자(서버가 PNG로 그림 — B13) | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-01 |
| @fontsource/gowun-batang 5.3.0 — Gowun Batang(Copyright 2021 The Gowun Batang Project Authors) | 기본 글꼴 "명조"(serif · 제목 · F5) | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-01 |
| @fontsource/gaegu 5.3.0 — Gaegu(Copyright 2018 The Gaegu Project Authors) | 기본 글꼴 "손글씨"(hand · F5) | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-01 |
| galmuri 2.40.3 — Galmuri11(Copyright 2019–2025 Lee Minseo · Reserved Font Name "Galmuri") | 기본 글꼴 "도트"(dot · F5) — woff2 두 개만 내려줌 | OFL-1.1 | 2026-12-01 |
| pdf-lib 1.17.1 · @pdf-lib/standard-fonts 1.0.0 · @pdf-lib/upng 1.0.1 | 리플레이북 PDF 만들기(F15) — 이 기기 안에서만 · [PDF 만들기]를 누를 때만 불러와요 | MIT | 2026-12-04 |
| @pdf-lib/fontkit 1.1.1 | 리플레이북 PDF에 글꼴 넣기(쓴 글자만 담음) · 내 글꼴의 글자 확인(F15) | MIT | 2026-12-04 |
| pako 1.0.11 · tslib 2.9.1 | pdf-lib가 안에서 씀 | MIT AND Zlib · 0BSD | 2026-12-04 |
| @fontsource/noto-serif-kr 5.3.1 — Noto Serif KR | 리플레이북 본문 글꼴 "본명조"(F15) — 책 화면을 열 때만 | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-04 |
| @fontsource/nanum-myeongjo 5.3.0 — Nanum Myeongjo | 리플레이북 본문 글꼴 "나눔명조"(F15) — 책 화면을 열 때만 | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-04 |
| @fontsource/gowun-dodum 5.3.0 — Gowun Dodum | 리플레이북 본문 글꼴 "고운돋움"(F15) · 세계형 글꼴 "고운돋움"(W1-①) — 책 화면 · 세계 화면을 열 때만 | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-04 |
| @fontsource/ibm-plex-sans-kr 5.3.1 — IBM Plex Sans KR(Copyright 2018 IBM Corp.) | 세계형 글꼴 "IBM 플렉스"(W1-①) — 세계 화면을 열 때만 | 글꼴 OFL-1.1 · 묶음 MIT | 2026-12-15 |
| @supabase/realtime-js 2.120.1 · @supabase/phoenix 0.4.5 | 세계형 대화방의 실시간(W2-②) — 실시간 값을 넣은 홈의 플레이 화면과 [실시간 확인]에서만 불러와요 | MIT | 2026-12-17 |

## 서버에서만 쓰는 것 (배포본에 들어가지만 브라우저로는 안 내려감)

| 이름 | 쓰는 곳 | 라이선스 | 확인한 날 |
|---|---|---|---|
| postgres 4.2.0 (Postgres.js) | 서버 · 변경 실행기가 DB에 잇는 길(백엔드 B0) — 딸린 라이브러리 0 | Unlicense(공개 영역) | 2026-12-09 |
| server-only 0.0.1 | 서버 코드가 브라우저 묶음에 섞이면 빌드를 멈추는 표시(백엔드 B0) | MIT | 2026-12-09 |
| Supabase 뿌리 인증서 둘(`prod-ca-2021` · `prod-ca-2025` — `db/ca.mjs`) | DB 연결에서 상대가 진짜 DB인지 확인(V1 보안 점검 1차) — 받은 곳: Supabase 공식 CLI 저장소 `supabase/cli`의 `apps/cli/src/command-internal/supabase-ca-templates/`(2021년 것은 Supabase 제어판 › Database › SSL Configuration에서 받는 파일과 같은 인증서) | 공개 인증서(누구나 받는 파일 · 비밀 값 아님 — 저작물이 아니라 서명 확인용 공개 열쇠) | 2026-12-15 |

## 만들고 시험할 때만 쓰는 것 (배포본에 안 들어감)

| 이름 | 쓰는 곳 | 라이선스 | 확인한 날 |
|---|---|---|---|
| ws 8.23.3 | 화면 시험의 흉내 실시간 서버(W2-②) | MIT | 2026-12-17 |
| TypeScript | 형 검사 | Apache-2.0 | 2026-12-01 |
| ESLint · eslint-config-next | 코드 규칙 | MIT | 2026-12-01 |
| Vitest | 단위 시험 | MIT | 2026-12-01 |
| Playwright | 화면 시험 | Apache-2.0 | 2026-12-01 |

## 아이콘 · 글꼴 · 소리 · 그림

- 아이콘: 이 저장소에서 직접 그린 선 그림(`components/icons/paths.ts`). 바깥 아이콘 묶음을 쓰지 않아요.
- 글꼴: 기본 글꼴 넷은 위 표(F5 · 모두 OFL-1.1 — 상업적 사용 · 함께 배포 됨, 글꼴만 따로 팔 수는 없음 · 이름을 바꿔 고친 판을 낼 때는 Reserved Font Name을 쓰지 않음). 이 홈이 직접 내려줘서 구글 서버에 아무것도 묻지 않아요(`app/fonts.ts` · `app/layout.tsx`). 구글 폰트 이름 · 올린 글꼴 파일은 제어판(F20)에서.
- 리플레이북 글꼴(F15): 고운바탕 · 본명조 · 나눔명조 · 고운돋움 · 본고딕(Noto Sans KR)을 이 홈이 직접 내려주고, PDF에는 쓴 글자만 골라 담아요(OFL-1.1은 문서에 글꼴을 넣는 것을 허락해요). 구글 서버에 묻지 않아요. 쓰는 사람이 고른 "내 글꼴" 파일은 그 기기 안에서만 쓰고 어디에도 올리지 않아요 — 그 글꼴을 책에 넣어도 되는지는 고른 사람의 몫이에요(화면에도 적어 둠).
- 페어 글꼴 창(F11 · 시안 5-16)의 구글 폰트 다섯 — Hahmlet · Black Han Sans · Do Hyeon · Jua · Nanum Myeongjo(모두 OFL-1.1, 2026-12-02 확인) — 과 사용자가 이름을 써서 더한 구글 폰트는 저장소에 안 들어가요. 그 글꼴을 고른 페어를 열 때만 브라우저가 `fonts.googleapis.com` · `fonts.gstatic.com`에서 받아요(그때 보는 사람의 주소가 구글에 닿아요 — 기본 글꼴 넷만 쓰면 구글에 아무것도 안 물어요). 사용자가 올린 글꼴 파일의 라이선스는 올린 사람의 몫이에요.
- 유튜브: 브금 플레이어는 유튜브 IFrame Player API를 써요(F5 — 코드는 유튜브에서 받아 오고 저장소에는 안 들어감). 유튜브 API 이용 약관을 따라야 해요(23 문서 10장 N의 "확인할 것").
- 소리: 기본 소리 10개 가운데 "코드로 만든 소리" 다섯(톡 · 딸깍 · 뿅 · 퐁 · 타자)은 파일 없이 코드로 만들어요(`lib/shell/sfx.ts` · F5).
  "녹음 소리" 다섯은 픽사베이(Pixabay)에서 받은 효과음을 짧은 mp3로 바꿔 `public/sfx/`에 넣었어요(F20 · 21 문서 6-2 · 2026-12-07 이용 조건 확인).
  | 화면 이름 | 파일 | 픽사베이 원본 파일 이름 |
  | --- | --- | --- |
  | 마우스 클릭 | `public/sfx/mouse.mp3` | audley_fergine-ui-mouse-click-366460 |
  | 가벼운 클릭 | `public/sfx/light.mp3` | u_8g40a9z0la-click-234708 |
  | 조용한 클릭 | `public/sfx/quiet.mp3` | universfield-computer-mouse-click-352734 |
  | 또각 | `public/sfx/ttogak.mp3` | photos-click-409642 |
  | 버블 팝 | `public/sfx/bubble.mp3` | u_xio2tir4to-bubble-pop-389501 |
  - 이용 조건: Pixabay Content License — 무료 · 상업적 사용 됨 · 출처 표시는 안 해도 되지만 여기에 적어 둬요. **소리 파일만 따로(엔진 없이) 팔거나 나눠 주는 것은 안 돼요**("Standalone" 금지). 엔진 안에서 클릭 소리로 쓰는 것은 돼요.
  - "내 음원"은 올린 사람이 넣는 파일이라 저장소에 안 들어가요 — 그 소리를 써도 되는지는 올린 사람의 몫이에요(화면에도 적어 둠).
- 그림: 저장소에는 그림을 넣지 않아요. 가짜 자료의 앨범 사진은 코드로 그린 무늬(`lib/data/fake/pattern.ts`)이고, 시험의 사진도 시험 안에서 만들어요(`tests/screens/png.ts`).

## 서버에서 사진을 다루는 묶음(B5)

| 묶음 | 판 | 라이선스 | 쓰는 곳 |
| --- | --- | --- | --- |
| sharp | 0.35.6 | Apache-2.0 | 올린 사진의 보기용 사본 · 작은 그림 만들기(`lib/server/files/process.ts` — 서버에서만 · 브라우저로 안 내려가요) |
| libvips(sharp가 함께 받는 `@img/sharp-libvips-*`) | sharp가 고정 | LGPL-3.0-or-later | sharp 안에서 그림을 풀고 다시 만드는 프로그램. 따로 묶어 고치지 않고 받은 그대로 써요(따로 내려받는 동적 라이브러리 — LGPL의 조건 안) |

- 위치 정보 떼기 · 저장소 서명(SigV4)은 바깥 묶음 없이 이 저장소에서 직접 썼어요(`lib/server/files/strip.ts` · `lib/server/storage/sigv4.ts`).
