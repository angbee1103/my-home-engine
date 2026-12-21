/**
 * 프로필의 처음 모습(F10) — 이름 · 글은 모두 지어낸 것이에요(23 문서 7장 4번).
 *
 * - "프로필" 게시판(b-card)의 같은 묶음 일곱(standardSet — 전체 공개 · 멤버 공개 · 비밀번호 · 비공개 · 주인 비공개 · 나간 멤버 비공개 · 휴지통)을
 *   카드 모양으로 바꾸고(소개 글 = 옛 본문 — 숨긴 카드의 표식 낱말이 그대로 남아요), 전신 그림(코드로 그린 무늬)을 붙여요.
 * - 카드 네 장을 더해요: 밤송이의 다른 버전(전체 공개) · 은행잎 · 도토리 · 솔방울의 카드(목록에 쪽이 생기게).
 * - 다른 버전: 밤송이의 "누구나 보는 카드" ↔ 다른 버전 카드(전체 공개) · ↔ 멤버 공개 카드 → 손님에게는 동그라미가 하나만 보여요(D7 G7).
 * - 로그: 밤송이의 "누구나 보는 카드" → 일기의 글 셋(멤버 공개 글이 하나 끼어 있어 손님에게는 그 줄이 빠져요).
 */

import type { FileRow, PostLinkRow, PostRow } from "../types";
import { cardDefaults, cardSearchText, readCard, type CardData } from "../card";
import { blocksFromText } from "@/lib/richtext/blocks";
import { BOARDS, PEOPLE, day } from "./seed";

export const SEED_CARD = {
  open: "p-카드-all",
  au: "p-card-au",
  extras: ["p-card-au", "p-card-ginkgo", "p-card-acorn", "p-card-pine"],
  logs: ["p-일기-all", "p-일기-member", "p-diary-extra-1"],
} as const;

const AFF = ["가을 학원", "별빛 상점가", "북쪽 등대", "바람 마을"];
const COLORS = ["#b5523b", "#3d6fb5", "#5b7f5f", "#8a6fd1", "#c9a227", "#a8475a"];

function look(title: string, i: number, body: string): CardData {
  const c = cardDefaults(COLORS[i % COLORS.length]);
  return {
    ...c,
    aff: AFF[i % AFF.length]!,
    date: `2025.0${(i % 8) + 1}.14`,
    line: `${title}의 한 줄 소개`,
    full: { file: `f-card-${i + 1}` },
    bust: { from: true, img: null, pc: { zoom: 160, x: 50, y: 12 }, mob: { zoom: 150, x: 50, y: 14 } },
    basics: [
      { k: "키", v: `${165 + (i % 5) * 4}cm` },
      { k: "나이", v: `${17 + (i % 6)}` },
      { k: "성별", v: i % 2 ? "남" : "여" },
      { k: "생일", v: `${(i % 12) + 1}월 ${(i * 7) % 28 + 1}일` },
    ],
    intro: [
      { t: "text", body: blocksFromText(body) },
      { t: "table", rows: [{ k: "좋아하는 것", v: "따뜻한 차" }, { k: "싫어하는 것", v: "천둥" }, { k: "말버릇", v: "그러니까 말이야" }] },
      { t: "stat", max: 10, rows: [{ k: "근력", n: 3 + (i % 6), c: COLORS[i % COLORS.length]! }, { k: "민첩", n: 7 - (i % 4), c: COLORS[(i + 1) % COLORS.length]! }, { k: "관찰", n: 5 + (i % 5), c: COLORS[(i + 2) % COLORS.length]! }] },
    ],
    rels: [{ name: "이웃집 친구", rel: "소꿉친구", line: "늘 같이 다녀요", face: null }],
    ver: { name: i === 0 ? "기본" : "", face: null },
  };
}

function file(i: number, owner: string | null, postId: string, label: string, at: string): FileRow {
  const tall: [number, number][] = [[600, 1000], [700, 1050], [640, 960], [900, 700]];
  const [w, h] = tall[i % tall.length]!;
  // 이름표 = 카드 이름(멤버 공개 · 비공개 카드의 이름에는 표식 낱말이 있어서, 못 읽는 사람이 받으면 시험이 잡아요)
  return { id: `f-card-${i + 1}`, owner_id: owner, state: "post", post_id: postId, draft_id: null, type: "image/png", bytes: w * h, w, h, name: `전신-${i + 1}.png`, pattern: { label, hue: (i * 53 + 200) % 360 }, created_at: at };
}

function extra(id: string, author: string, title: string, n: number, tags: string[]): PostRow {
  return {
    id,
    board_id: BOARDS.card,
    kind: "card",
    author_id: author,
    title,
    vis: "all",
    tags,
    pinned: false,
    manual_ord: null,
    search_text: title,
    data: {},
    created_at: day(n, 14),
    updated_at: day(n, 14),
    deleted_at: null,
    deleted_by: null,
  };
}

/**
 * 카드 모양으로 바꾸기 + 더하기. 이미 바꾼 자료(전신 그림 f-card-1이 있음)면 아무것도 안 해요.
 * posts는 그 자리에서 바꾸고, 더할 글 · 파일 · 연결을 돌려줘요.
 */
export function seedCards(posts: PostRow[], files: FileRow[], all: PostRow[] = posts): { posts: PostRow[]; files: FileRow[]; links: PostLinkRow[] } {
  if (files.some((f) => f.id === "f-card-1")) return { posts: [], files: [], links: [] };
  const extras = [
    extra(SEED_CARD.au, PEOPLE.member1, "밤송이 판타지 AU", 9, ["판타지"]),
    extra("p-card-ginkgo", PEOPLE.member2, "은행잎 캐릭터", 10, ["모험"]),
    extra("p-card-acorn", PEOPLE.co, "도토리 캐릭터", 11, ["모험"]),
    extra("p-card-pine", PEOPLE.owner, "솔방울 캐릭터", 12, ["판타지", "모험"]),
  ];
  const cards = [...posts.filter((p) => p.kind === "card" && p.board_id === BOARDS.card), ...extras];
  const outFiles: FileRow[] = [];
  cards.forEach((p, i) => {
    const old = readCard(p.data);
    const body = old.intro[0]?.t === "text" ? old.intro[0].body : null;
    const text = body ? body.blocks.flatMap((b) => (b.t === "p" ? b.c.map((s) => s.text) : [])).join("") : "";
    const data = look(p.title, i, text || `${p.title}의 소개 글이에요. 성격과 말투를 자유롭게 적어요.`);
    if (p.id === SEED_CARD.au) data.ver = { name: "판타지 AU", face: null };
    p.data = data;
    p.search_text = cardSearchText(p.title, data);
    outFiles.push(file(i, p.author_id, p.id, p.title, p.created_at));
  });
  const has = (id: string) => all.some((p) => p.id === id);
  const links: PostLinkRow[] = [];
  if (has(SEED_CARD.open)) {
    links.push({ a: SEED_CARD.open, b: SEED_CARD.au, kind: "version", ord: 0 });
    if (has("p-카드-member")) links.push({ a: SEED_CARD.open, b: "p-카드-member", kind: "version", ord: 1 });
    SEED_CARD.logs.filter(has).forEach((b, ord) => links.push({ a: SEED_CARD.open, b, kind: "card_log", ord }));
  }
  return { posts: extras, files: outFiles, links };
}
