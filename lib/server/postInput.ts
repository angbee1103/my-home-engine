import "server-only";
import type { Viewer } from "@/lib/auth/types";
import { CARD_LIMITS, RELATED_MAX } from "@/lib/config/limits";
import { checkCover, checkPostingSettings, settingsRefs, type Cover, type PostingSettings } from "@/lib/data/posting";
import type { Fail } from "@/lib/data/types";
import { checkBody, invalidOf } from "@/lib/data/validate";
import { blocksFromText, imageRefs, normalizeBlocks, plainText, videoRefs, type Blocks } from "@/lib/richtext/blocks";
import type { Tx } from "./db";
import { invalid } from "./door";

type Raw = Record<string, unknown>;
import { refsFail, ownRefsFail } from "./files/refs";
import { readableIds } from "./posts";

/**
 * 글 · 쓰던 글이 받는 값의 검사(백엔드 B6) — 가짜 문(lib/data/fake/write.ts의 contentOf · posting.ts의 postingInput ·
 * checkRelated · card.ts의 checkVersions)과 **같은 차례 · 같은 답**이에요. 모양 검사(서식 글 다듬기 · 글 설정 · 대표 그림)는
 * 두 문이 같은 함수를 쓰고(lib/data · lib/richtext), "이 그림 · 이 글을 쓸 수 있나"만 서버가 DB에 물어요.
 * 서식 글의 모르는 조각은 글자만 남기고(normalizeBlocks) · 색 코드가 아닌 색 · 유튜브가 아닌 주소는 거절해요(D7 L5).
 */

export type PostInput = {
  title?: unknown;
  vis?: unknown;
  tags?: unknown;
  body?: unknown;
  blocks?: unknown;
  password?: unknown;
  posting?: unknown;
};

/** 브라우저가 보낸 값을 늘 객체로(다른 모양이면 빈 객체 — 칸 검사에서 걸려요) */
export const objOf = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

export type Content = { blocks: Blocks; plain: string };

/** 본문 꺼내기 + 붙일 수 있는 그림인가(X1-15) — 가짜 문 contentOf와 같은 차례 */
export async function contentOf(tx: Tx, v: Viewer, input: PostInput, postId: string | null, video: boolean): Promise<Content | Fail> {
  let blocks: Blocks;
  if (input.blocks !== undefined) {
    // 영상 파일 줄은 포스팅 본문에서만(확정 2026-12-03) — 다른 게시판에서는 다듬을 때 빠져요
    const b = normalizeBlocks(input.blocks, "full", { video });
    if (!b) return invalid("body");
    blocks = b;
  } else {
    const body = checkBody(input.body);
    if (!body.ok) return invalidOf(body);
    blocks = blocksFromText(body.value);
  }
  const plain = plainText(blocks);
  const len = checkBody(plain);
  if (!len.ok) return invalidOf(len);
  const bad = await refsFail(tx, v, imageRefs(blocks), videoRefs(blocks), postId);
  return bad ?? { blocks, plain };
}

/** 연관 포스트 번호(가짜 문 checkRelated) — 내가 읽을 수 있는 포스팅 글만 · 자기 자신 빼고 · 겹침 없이 · max까지 */
export async function relatedOf(tx: Tx, raw: unknown, self: string | null, strict: boolean, max: number = RELATED_MAX, field = "related"): Promise<string[] | Fail> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return strict ? invalid(field) : [];
  const ok = await readableIds(tx, raw.filter((x): x is string => typeof x === "string"), { kind: "posting" });
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || id === self || out.includes(id)) continue;
    if (!ok.has(id)) {
      if (strict) return invalid(field); // 못 읽는 글 · 없는 글을 섞어 보냄(D7 E15)
      continue;
    }
    out.push(id);
  }
  if (out.length > max) return strict ? invalid(field) : out.slice(0, max);
  return out;
}

export type PostingParsed = { settings: PostingSettings; cover: Cover | null; related: string[] };

/** 포스팅 글 설정 · 대표 이미지 · 연관 포스트(가짜 문 postingInput) — strict = 올리기 · 고치기 / 아니면 쓰던 글(틀린 칸은 처음 값) */
export async function postingOf(tx: Tx, v: Viewer, raw: unknown, postId: string | null, strict: boolean): Promise<PostingParsed | Fail> {
  const o = objOf(raw);
  const s = checkPostingSettings(o.settings, strict);
  if (!s.ok) return invalid(s.field);
  const c = checkCover(o.cover);
  if (!c.ok) return invalid(c.field);
  const bad = await ownRefsFail(tx, v, settingsRefs(s.value, c.value), postId);
  if (bad) return bad;
  // 고칠 때는 지금 묶여 있는 글(양쪽 · 읽을 수 있는 것)이 RELATED_MAX를 넘어도 그대로 저장돼요 — 새로 늘리는 것만 RELATED_MAX까지
  const max = postId ? Math.max(RELATED_MAX, await relatedNow(tx, postId)) : RELATED_MAX;
  const related = await relatedOf(tx, o.related, postId, strict, max);
  if (!Array.isArray(related)) return related;
  return { settings: s.value, cover: c.value, related };
}

/** 지금 이 글과 묶인 글 수(양쪽 · 고치는 사람이 읽을 수 있는 것만 — 가짜 문 relatedNow) */
async function relatedNow(tx: Tx, postId: string): Promise<number> {
  const [r] = (await tx`
    select count(distinct x.o)::int as n from (
      select case when a = ${postId} then b else a end as o from app.post_links
      where kind = 'related' and (a = ${postId} or b = ${postId})
    ) x where app.can_read_post(x.o)`) as unknown as Raw[];
  return Number(r?.n ?? 0);
}

/** 다른 버전 번호(가짜 문 checkVersions) — 내가 쓴(고칠 수 있는) 카드끼리만 · 자기 자신 빼고 · 겹침 없이 · CARD_LIMITS.versions까지 */
export async function versionsOf(tx: Tx, v: Viewer, raw: unknown, self: string | null, strict: boolean): Promise<string[] | Fail> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return strict ? invalid("versions") : [];
  const mine = v.id ? await readableIds(tx, raw.filter((x): x is string => typeof x === "string"), { kind: "card", author: v.id }) : new Set<string>();
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || id === self || out.includes(id)) continue;
    if (!mine.has(id)) {
      if (strict) return invalid("versions"); // 남의 카드 · 못 읽는 카드(D7 E16)
      continue;
    }
    out.push(id);
  }
  if (out.length > CARD_LIMITS.versions) return strict ? invalid("versions") : out.slice(0, CARD_LIMITS.versions);
  return out;
}

/** 프로필 로그(가짜 문 cardInput의 logs) — 읽을 수 있는 포스팅 글 · CARD_LIMITS.logs까지 */
export const cardLogsOf = (tx: Tx, raw: unknown, self: string | null, strict: boolean) => relatedOf(tx, raw, self, strict, CARD_LIMITS.logs, "logs");
