/**
 * 페어의 처음 모습(F11) — 이름 · 글은 모두 지어낸 것이에요(23 문서 7장 4번).
 *
 * - "페어" 게시판(b-pair)의 같은 묶음 일곱(standardSet — 전체 공개 · 멤버 공개 · 비밀번호 · 비공개 · 주인 비공개 · 나간 멤버 비공개 · 휴지통)을
 *   페어 모양으로 바꾸고(메모 칸 = 옛 본문 — 숨긴 페어의 표식 낱말이 그대로 남아요), 목록 카드 그림(코드로 그린 무늬)을 붙여요.
 * - 페어 세 개를 더해요: 은행잎(캐릭터 셋 · 풀스크린형) · 도토리(캐릭터 넷 · 스트리밍풍) · 솔방울(띠지 이름 칸에 사진 · 메신저 대화형).
 * - 페어 게시판의 목록 모양은 영수증(시안 5-1의 처음 값).
 */

import { cardDefaults, charDefaults, pairDefaults, pairSearchText, readPair, type CharKey, type PairData, type PairFrame } from "../pair";
import type { FileRow, PostRow } from "../types";
import { BOARDS, PEOPLE, day } from "./seed";

const NAMES: [string, string, ...string[]][] = [
  ["윤솔", "하람"],
  ["서진", "이든"],
  ["도윤", "마루"],
  ["가온", "새벽"],
  ["린", "주원"],
  ["해솔", "온"],
  ["다온", "별하"],
  ["은재", "로하", "시아"],
  ["태오", "유나", "민", "결"],
  ["누리", "하늘"],
];
const COLORS = ["#111111", "#c8a97e", "#a7abb0", "#ece9e2", "#232a6b", "#a8475a"];
const FRAMES: PairFrame[] = ["full", "poster", "stream", "store", "rpg", "chat"];
const COMM = ["가을 학원", "별빛 상점가", "북쪽 등대"];

function look(i: number, frame: PairFrame, names: string[], memo: string): PairData {
  const base = pairDefaults(frame);
  const keys: CharKey[] = ["A", "B", "C", "D", "E", "F"];
  const mo = String((i % 9) + 1).padStart(2, "0");
  return withFrames(lookBase(i, base, names, memo, keys, mo), i);
}

function lookBase(i: number, base: PairData, names: string[], memo: string, keys: CharKey[], mo: string): PairData {
  return {
    ...base,
    no: String(i + 1).padStart(2, "0"),
    since: `2025.${mo}.${String((i * 3) % 27 + 1).padStart(2, "0")}`,
    sub: "TWO OF US",
    intro: "서로의 계절이 되어 주는 두 사람",
    chars: names.map((name, k) => ({ ...charDefaults(keys[k]!), name, sex: k % 2 ? "남" : "여", feats: ["왼손잡이", "웃을 때 눈이 접혀요"], line: "오늘도 같이 가자.", note: "오른쪽 귀에 작은 점" })),
    rel_title: "소꿉친구",
    rels: [
      { a: "A", b: "B", call: "너", t: "" },
      { a: "B", b: "A", call: "야", t: "" },
    ],
    memo,
    card: {
      ...cardDefaults(COLORS[i % COLORS.length]),
      cover_img: { img: { file: `f-pair-${i + 1}` }, crops: {} },
      texts: { comm: COMM[i % COMM.length]! },
    },
  };
}

/**
 * F12: 메인 페어 그림(목록 카드와 같은 무늬 그림) · 틀에만 있는 칸의 예시(지어낸 글).
 * 처음 모습(look)과 11 → 12 바꾸기(store.ts)가 같이 써요 — 이미 그림 · 틀 칸이 있으면 그대로.
 */
export function withFrames(d: PairData, i: number): PairData {
  if (d.main || Object.keys(d.by_frame).length) return d;
  return withFrames2(withFrames1(d, i), i);
}

/**
 * F12 ②: 게임 스토어풍 · RPG 정보창 · 메신저 대화형의 예시 칸(지어낸 글 · 그림은 목록 카드와 같은 무늬).
 * 처음 모습과 12 → 13 바꾸기(store.ts)가 같이 써요 — 세 틀 가운데 하나라도 칸이 있으면 그대로.
 */
export function withFrames2(d: PairData, i: number): PairData {
  if (d.by_frame.store || d.by_frame.rpg || d.by_frame.chat) return d;
  const file = { file: `f-pair-${i + 1}` };
  const [k0, k1] = [d.chars[0]!.key, (d.chars[1] ?? d.chars[0]!).key];
  return {
    ...d,
    by_frame: {
      ...d.by_frame,
      store: {
        intro: "한 정류장에서 시작된 두 사람의 사계절 기록.",
        about: "같은 버스를 놓친 날부터 시작된 이야기예요.\n서로를 기다려 주는 법을 천천히 배워 가요.",
        rating: "매우 긍정적",
        utags: ["소꿉친구", "사계절"],
        reviews: [
          { who: k0, t: "오늘도 같이 가자." },
          { who: k1, t: "늦으면 두고 간다?" },
        ],
        media: [{ img: file, crops: {} }],
        cap: null,
      },
      rpg: {
        party: "",
        chars: {
          [k0]: { cls: "검을 쥔 수습 기사", lv: "12", talk: "", stats: [{ k: "HEIGHT", v: Number(d.chars[0]!.h) || 0, max: 200, c: "" }, { k: "용기", v: 72, max: 100, c: "" }, { k: "호감도", v: 100, max: 100, c: "#e0607e" }] },
          [k1]: { cls: "별을 읽는 견습 마법사", lv: "11", talk: "준비됐으면 출발하자.", stats: [{ k: "지혜", v: 88, max: 100, c: "" }, { k: "호감도", v: 100, max: 100, c: "#e0607e" }] },
        },
        sd: { img: file, crops: {} },
        arts: [{ img: file, crops: {} }],
      },
      chat: {
        notice: "같은 정류장에서 만난 둘의 대화방",
        msgs: [
          { who: k0, t: "오늘도 같이 가자.", at: "오후 9:02", pic: null },
          { who: k0, t: "비 온대. 우산 챙겨.", at: "오후 9:02", pic: null },
          { who: k1, t: "벌써 챙겼지.", at: "오후 9:05", pic: null },
          { who: k1, t: "", at: "오후 9:05", pic: { img: file, crops: {} } },
          { who: k0, t: "역시.", at: "오후 9:11", pic: null },
        ],
        typing: k0,
        chars: {},
        bg: { mode: "photo", color: "#b9c3d9", img: { img: file, crops: {} } },
        page: { mode: "color", color: "#e9eaf0", img: null },
        pics: [{ img: file, crops: {}, video: false }],
        icon: null,
      },
    },
  };
}

function withFrames1(d: PairData, i: number): PairData {
  const file = { file: `f-pair-${i + 1}` };
  const keys = d.chars.map((c) => c.key);
  return {
    ...d,
    main: { img: file, crops: {} },
    by_frame: {
      full: { dark: i % 2 === 0 },
      poster: { bg: { img: file, crops: {} }, lines: ["같은 계절을 두 번 지나도", "처음처럼 웃는 사람들"] },
      stream: {
        label: "PAIR ORIGINAL",
        compat: "궁합 98%",
        year: "",
        rate: "15+",
        intro: "어디로 갈지 몰라도 둘이면 괜찮은 이야기.",
        eps: [
          { img: { img: file, crops: {} }, t: "첫 만남", d: "비 오는 정류장에서" },
          { img: null, t: "약속", d: "다음 계절에도 같이" },
        ],
        quotes: [
          { who: keys[0]!, t: "오늘도 같이 가자." },
          { who: keys[1] ?? keys[0]!, t: "늦으면 두고 간다?" },
        ],
      },
    },
  };
}

function file(i: number, owner: string | null, postId: string, label: string, at: string): FileRow {
  // 이름표 = 페어 이름(멤버 공개 · 비공개 페어의 이름에는 표식 낱말이 있어서, 못 읽는 사람이 받으면 시험이 잡아요)
  return { id: `f-pair-${i + 1}`, owner_id: owner, state: "post", post_id: postId, draft_id: null, type: "image/png", bytes: 800 * 1000, w: 800, h: 1000, name: `페어-${i + 1}.png`, pattern: { label, hue: (i * 61 + 20) % 360 }, created_at: at };
}

function extra(id: string, author: string, title: string, n: number, tags: string[]): PostRow {
  return {
    id,
    board_id: BOARDS.pair,
    kind: "pair",
    author_id: author,
    title,
    vis: "all",
    tags,
    pinned: false,
    manual_ord: null,
    search_text: title,
    data: {},
    created_at: day(n, 16),
    updated_at: day(n, 16),
    deleted_at: null,
    deleted_by: null,
  };
}

export const SEED_PAIR = { open: "p-페어-all", extras: ["p-pair-ginkgo", "p-pair-acorn", "p-pair-pine"] } as const;

/**
 * 페어 모양으로 바꾸기 + 더하기. 이미 바꾼 자료(무늬 그림 f-pair-1이 있음)면 아무것도 안 해요.
 * posts는 그 자리에서 바꾸고, 더할 글 · 파일을 돌려줘요.
 */
export function seedPairs(posts: PostRow[], files: FileRow[]): { posts: PostRow[]; files: FileRow[] } {
  if (files.some((f) => f.id === "f-pair-1")) return { posts: [], files: [] };
  const extras = [
    extra(SEED_PAIR.extras[0], PEOPLE.member2, "은행잎 셋의 여름", 13, ["여름"]),
    extra(SEED_PAIR.extras[1], PEOPLE.co, "도토리 넷의 모험", 14, ["모험", "여름"]),
    extra(SEED_PAIR.extras[2], PEOPLE.owner, "솔방울 둘의 편지", 15, ["편지"]),
  ];
  const pairs = [...posts.filter((p) => p.kind === "pair" && p.board_id === BOARDS.pair), ...extras];
  const outFiles: FileRow[] = [];
  pairs.forEach((p, i) => {
    const old = (p.data as { memo?: unknown }).memo;
    const extraIdx = SEED_PAIR.extras.indexOf(p.id as (typeof SEED_PAIR.extras)[number]);
    const names = extraIdx === 0 ? NAMES[7]! : extraIdx === 1 ? NAMES[8]! : NAMES[i % 7]!;
    const frame = extraIdx === 0 ? "poster" : extraIdx === 1 ? "stream" : extraIdx === 2 ? "chat" : FRAMES[i % FRAMES.length]!;
    const data = look(i, frame, names, typeof old === "string" ? old : "함께 걸은 길을 적어 두는 칸이에요.");
    if (extraIdx === 2) data.card = { ...data.card, name_mode: "photo", name_img: { img: { file: `f-pair-${i + 1}` }, crops: {} } };
    p.data = readPair(data);
    p.search_text = pairSearchText(p.title, readPair(data), p.tags);
    outFiles.push(file(i, p.author_id, p.id, p.title, p.created_at));
  });
  return { posts: extras, files: outFiles };
}
