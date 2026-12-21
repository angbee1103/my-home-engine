/**
 * TRPG 세션의 처음 모습(F13) — 시나리오 제목 · 참여자 · 메모는 모두 지어낸 것이에요(23 문서 7장 4번).
 *
 * - "세션" 게시판(b-session)의 같은 묶음 일곱(standardSet — 전체 공개 · 멤버 공개 · 비밀번호 · 비공개 · 주인 비공개 · 나간 멤버 비공개 · 휴지통)을
 *   세션 모양으로 바꿔요(메모 = 옛 본문 — 숨긴 세션의 표식 낱말이 그대로 남아요). 세션카드 그림은 코드로 그린 무늬예요
 *   (이름표 = 시나리오 제목이라, 못 읽는 사람이 그림 주소를 받으면 시험이 잡아요).
 * - 전체 공개 세션 아홉 개를 더해요: 가로 · 세로 · 정사각 그림이 섞이고(카드는 자르지 않음 — 시안 9-1), 룰 · 태그 · 날짜 수가 달라
 *   보기 다섯(그리드 · 플레이리스트 · 로그북 · 카드 상자 · 띠 진열)과 거르기 · 정렬을 눌러 볼 수 있어요.
 * - 백업 로그가 있는 세션(has_log)은 정보창에 [백업 로그 보기]가 떠요(로그 보기 화면은 F14).
 */

import type { FileRow, PostRow } from "../types";
import { readSession, sessionSearchText, type SessionData } from "../trpg";
import { BOARDS, PEOPLE } from "./seed";

export const SEED_SESSION = {
  open: "p-세션-all",
  extras: ["p-session-1", "p-session-2", "p-session-3", "p-session-4", "p-session-5", "p-session-6", "p-session-7", "p-session-8", "p-session-9"],
} as const;

/** 그림 크기(가로 · 세로) — 세로 · 가로 · 정사각 · 아주 넓은 것까지 */
const SIZES: [number, number][] = [
  [720, 960],
  [1280, 720],
  [800, 800],
  [540, 960],
  [1400, 600],
  [800, 1000],
  [1200, 800],
  [600, 900],
  [1000, 1000],
  [960, 600],
  [700, 1050],
  [1280, 800],
  [900, 1200],
  [1600, 900],
  [750, 1000],
  [1000, 640],
];

type Extra = { id: string; author: string; title: string; rule: string; tags: string[]; dates: [number, number][]; who: string[]; spoil?: boolean; memo?: string; log?: boolean; threads?: number };

/** 더하는 세션 — 날짜는 [며칠 전, 분] · 함수로 둬요(seed.ts와 서로 불러서, 읽는 순간에는 PEOPLE이 아직 없을 수 있어요) */
const extrasList = (): Extra[] => [
  { id: SEED_SESSION.extras[0], author: PEOPLE.member1, title: "안개 낀 부두", rule: "CoC 7th", tags: ["타이만", "공포"], dates: [[20, 190], [13, 142]], who: ["PC 밤송이", "KPC 솔방울"], memo: "등대지기의 일지는 끝까지 읽지 않기", log: true, threads: 2 },
  { id: SEED_SESSION.extras[1], author: PEOPLE.member2, title: "푸른 기차역", rule: "인세인", tags: ["2PL", "공포"], dates: [[40, 248]], who: ["PC 은행잎", "PC 밤송이"], spoil: true, log: true, threads: 1 },
  { id: SEED_SESSION.extras[2], author: PEOPLE.member1, title: "열한 번째 서랍", rule: "CoC 7th", tags: ["클로즈드", "추리"], dates: [[55, 175]], who: ["PC 은행잎", "KPC 솔방울"], spoil: true, memo: "서랍 번호를 세어 볼 것", threads: 1 },
  { id: SEED_SESSION.extras[3], author: PEOPLE.co, title: "눈 오는 기숙사", rule: "에모클로아", tags: ["3PL", "힐링"], dates: [[70, 220], [67, 130]], who: ["PC 밤송이", "PC 은행잎", "PC 도토리"], log: true, threads: 2 },
  { id: SEED_SESSION.extras[4], author: PEOPLE.owner, title: "재가 내리는 축제", rule: "더블크로스", tags: ["캠페인", "전투"], dates: [[95, 300], [88, 285], [81, 260]], who: ["PC 밤송이", "PC 은행잎", "PC 도토리", "GM 솔방울"], memo: "캠페인 1화 · 2화는 내년에", log: true, threads: 1 },
  { id: SEED_SESSION.extras[5], author: PEOPLE.member2, title: "유리 온실", rule: "마기카로기아", tags: ["타이만", "힐링"], dates: [[120, 205]], who: ["PC 은행잎", "GM 솔방울"] },
  { id: SEED_SESSION.extras[6], author: PEOPLE.member1, title: "마지막 편지 배달", rule: "시노비가미", tags: ["4PL", "전투"], dates: [[150, 232]], who: ["PC 밤송이", "PC 은행잎", "PC 도토리", "PC 솔방울"], threads: 1 },
  { id: SEED_SESSION.extras[7], author: PEOPLE.co, title: "여름 별장의 수수께끼", rule: "CoC 7th", tags: ["4PL", "추리", "생존"], dates: [[180, 260], [179, 210]], who: ["PC 밤송이", "PC 은행잎", "PC 도토리", "KPC 솔방울"], spoil: true, memo: "범인 이름 쓰지 않기", log: true, threads: 2 },
  { id: SEED_SESSION.extras[8], author: PEOPLE.member2, title: "새벽 세 시 편의점", rule: "CoC 7th", tags: ["단편", "공포"], dates: [[210, 95]], who: ["PC 은행잎", "KPC 밤송이"] },
];

const RULES = ["CoC 7th", "인세인", "에모클로아", "더블크로스"];
const WHO = [["PC 밤송이", "KPC 솔방울"], ["PC 은행잎", "PC 밤송이"], ["PC 도토리", "GM 솔방울"]];

/** 2026-11-30에서 며칠 전 — 처음 모습의 다른 글(seed의 day — 11월 1일부터 앞으로 셈)과 겹치지 않게 지난날로 */
function agoAt(n: number, hour = 22): string {
  return new Date(Date.UTC(2026, 10, 30 - n, hour - 9, 0, 0)).toISOString();
}
const dayKeyAgo = (n: number) => agoAt(n, 12).slice(0, 10);

function file(i: number, owner: string | null, postId: string, label: string, at: string): FileRow {
  const [w, h] = SIZES[i % SIZES.length]!;
  // 이름표 = 시나리오 제목(멤버 · 비밀번호 · 비공개 세션의 제목에는 표식 낱말이 있어서, 못 읽는 사람이 받으면 시험이 잡아요)
  return { id: `f-session-${i + 1}`, owner_id: owner, state: "post", post_id: postId, draft_id: null, type: "image/png", bytes: w * h, w, h, name: `세션카드-${i + 1}.png`, pattern: { label, hue: (i * 61 + 20) % 360 }, created_at: at };
}

function threads(n: number, i: number): SessionData["threads"] {
  const names = n === 2 ? ["본편 타래", "후일담"] : ["세션 타래"];
  return names.slice(0, n).map((name, k) => ({ n: name, u: `https://example.com/threads/${i + 1}-${k + 1}` }));
}

function data(i: number, e: { rule: string; dates: [number, number][]; who: string[]; spoil?: boolean; memo?: string; log?: boolean; threads?: number }): SessionData {
  const [w, h] = SIZES[i % SIZES.length]!;
  return readSession({
    v: 1,
    rule: e.rule,
    card: { img: { file: `f-session-${i + 1}` }, ar: w / h },
    spoiler: e.spoil === true,
    dates: e.dates.map(([ago, min]) => ({ d: dayKeyAgo(ago), min })),
    who: e.who,
    room: { name: "티알방", url: `https://example.com/rooms/${i + 1}` },
    threads: threads(e.threads ?? 0, i),
    memo: e.memo ?? "",
    has_log: e.log === true,
  });
}

/**
 * 세션 모양으로 바꾸기 + 더하기. 이미 바꾼 자료(무늬 그림 f-session-1이 있음)면 아무것도 안 해요.
 * posts는 그 자리에서 바꾸고, 더할 글 · 파일을 돌려줘요.
 */
export function seedSessions(posts: PostRow[], files: FileRow[]): { posts: PostRow[]; files: FileRow[] } {
  if (files.some((f) => f.id === "f-session-1")) return { posts: [], files: [] };
  const outFiles: FileRow[] = [];
  const own = posts.filter((p) => p.kind === "session" && p.board_id === BOARDS.session && p.id.startsWith("p-세션-"));
  own.forEach((p, i) => {
    const old = (p.data as { memo?: unknown }).memo;
    p.data = data(i, { rule: RULES[i % RULES.length]!, dates: [[30 + i * 3, 120 + i * 15]], who: WHO[i % WHO.length]!, memo: typeof old === "string" ? old : "", log: i === 0, threads: i % 2 });
    p.search_text = sessionSearchText(p.title, readSession(p.data), p.tags);
    outFiles.push(file(i, p.author_id, p.id, p.title, p.created_at));
  });
  const base = own.length;
  const extras: PostRow[] = extrasList().map((e, k) => {
    const i = base + k;
    const d = data(i, e);
    const at = agoAt(e.dates.at(-1)![0]);
    outFiles.push(file(i, e.author, e.id, e.title, at));
    return {
      id: e.id,
      board_id: BOARDS.session,
      kind: "session",
      author_id: e.author,
      title: e.title,
      vis: "all",
      tags: e.tags,
      pinned: false,
      manual_ord: null,
      search_text: sessionSearchText(e.title, d, e.tags),
      data: d,
      cover: null,
      created_at: at,
      updated_at: at,
      deleted_at: null,
      deleted_by: null,
    };
  });
  return { posts: extras, files: outFiles };
}
