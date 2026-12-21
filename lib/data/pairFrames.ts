/**
 * 페어틀마다 "틀에만 있는 칸"(D5 7-5 · PairData.by_frame) — F12 ①은 기본형 · 풀스크린형 · 스트리밍풍.
 *
 * - 기본형(full): 밝게 / 어둡게 처음 모습(시안 5-3 "밝기 (페어마다 고름)").
 * - 풀스크린형(poster): 배경 그림(PC 가로 · 폰 세로 따로 맞춤) · 소개 두 줄.
 * - 스트리밍풍(stream): 위 작은 글(PAIR ORIGINAL) · 정보 칩(궁합 · 연도 · 등급) · 소개 글 · 회차(그림 · 제목 · 설명) · 명대사(말한 사람 · 글).
 * - 게임 스토어풍 · RPG 정보창 · 메신저 대화형(F12 ②)은 pairFrames2.ts — 여기서 같이 다듬어요. 모르는 틀의 칸은 **받지 않고 버려요**
 *   (아무도 쓰지 않는 칸에 남의 그림 번호 같은 것을 몰래 담아 두지 못하게).
 *
 * 틀을 바꿔도 이 칸들은 지우지 않아요(00 문서 13장 8번). 캐릭터를 빼면 그 캐릭터가 말한 명대사도 같이 빠져요(D5 7-5).
 * 읽기는 너그럽게(잘라 담음 · 모르는 값은 처음 값), 올리기 · 고치기(strict)는 끝을 넘으면 거절해요 — pair.ts의 checkPair가 불러요.
 */

import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { arr, img, KEYS, long, obj, str, type CharKey, type Img } from "./frameParts";
import { chatProblem, frames2Refs, readChat, readRpg, readStore, rpgProblem, storeProblem, type ChatFrame, type RpgFrame, type StoreFrame } from "./pairFrames2";

export type FullFrame = { dark: boolean };
export type PosterFrame = { bg: Img | null; lines: [string, string] };
export type StreamEp = { img: Img | null; t: string; d: string };
export type StreamQuote = { who: CharKey; t: string };
export type StreamFrame = {
  label: string;
  compat: string;
  year: string;
  rate: string;
  intro: string;
  eps: StreamEp[];
  quotes: StreamQuote[];
};

export type ByFrame = { full?: FullFrame; poster?: PosterFrame; stream?: StreamFrame; store?: StoreFrame; rpg?: RpgFrame; chat?: ChatFrame };

/** 처음 값(시안 5-3 · 5-5 · 5-7 — 예시 글은 빈칸으로, 정해진 낱말은 그대로) */
export const FRAME_DEFAULTS = {
  full: (): FullFrame => ({ dark: true }),
  poster: (): PosterFrame => ({ bg: null, lines: ["", ""] }),
  stream: (): StreamFrame => ({ label: "PAIR ORIGINAL", compat: "", year: "", rate: "", intro: "", eps: [], quotes: [] }),
} as const;

/** 그림 칸 비율(시안 5-5 배경 · 5-7 회차 16:9) */
export const FRAME_RATIO = { posterPc: 16 / 9, posterMob: 9 / 16, ep: 16 / 9 } as const;

export function readFull(x: unknown): FullFrame {
  const o = obj(x);
  return { dark: o.dark === false ? false : true };
}

export function readPoster(x: unknown): PosterFrame {
  const o = obj(x);
  const l = arr(o.lines);
  return { bg: img(o.bg), lines: [str(l[0]), str(l[1])] };
}

export function readStream(x: unknown, chars: readonly string[] = KEYS): StreamFrame {
  const o = obj(x);
  const d = FRAME_DEFAULTS.stream();
  return {
    label: typeof o.label === "string" ? str(o.label) : d.label,
    compat: str(o.compat),
    year: str(o.year),
    rate: str(o.rate),
    intro: str(o.intro, PAIR_LIMITS.memo),
    eps: arr(o.eps)
      .slice(0, PAIR_FRAME_LIMITS.eps)
      .map((e) => ({ img: img(obj(e).img), t: str(obj(e).t), d: str(obj(e).d) })),
    quotes: arr(o.quotes)
      .slice(0, PAIR_FRAME_LIMITS.quotes)
      .map((q) => obj(q))
      .filter((q) => typeof q.who === "string" && chars.includes(q.who))
      .map((q) => ({ who: q.who as CharKey, t: str(q.t) })),
  };
}

/**
 * 받은 by_frame을 다듬어요 — 아는 틀(full · poster · stream · store · rpg · chat)은 모양대로, 모르는 틀은 버려요.
 * chars = 지금 캐릭터 열쇠(빠진 캐릭터의 명대사 · 평가 · 능력치 · 대화 줄은 같이 빠져요).
 */
export function normalizeByFrame(x: unknown, chars: readonly string[] = KEYS): ByFrame {
  const o = obj(x);
  const out: ByFrame = {};
  if (o.full !== undefined) out.full = readFull(o.full);
  if (o.poster !== undefined) out.poster = readPoster(o.poster);
  if (o.stream !== undefined) out.stream = readStream(o.stream, chars);
  if (o.store !== undefined) out.store = readStore(o.store, chars);
  if (o.rpg !== undefined) out.rpg = readRpg(o.rpg, chars);
  if (o.chat !== undefined) out.chat = readChat(o.chat, chars);
  return out;
}

/** 이 틀의 칸(없으면 처음 값) */
export const fullOf = (b: ByFrame) => b.full ?? FRAME_DEFAULTS.full();
export const posterOf = (b: ByFrame) => b.poster ?? FRAME_DEFAULTS.poster();
export const streamOf = (b: ByFrame) => b.stream ?? FRAME_DEFAULTS.stream();

/** 올리기 · 고치기 검사 — 끝을 넘거나 모양이 틀리면 칸 이름(문이 invalid로 돌려줘요) */
export function byFrameProblem(x: unknown): string | null {
  if (x === undefined) return null;
  if (!x || typeof x !== "object" || Array.isArray(x)) return "by_frame";
  const o = x as Record<string, unknown>;
  const p = obj(o.poster);
  if (arr(p.lines).length > 2 || arr(p.lines).some((l) => long(l))) return "poster";
  const s = obj(o.stream);
  if (["label", "compat", "year", "rate"].some((k) => long(s[k])) || long(s.intro, PAIR_LIMITS.memo)) return "stream";
  if (arr(s.eps).length > PAIR_FRAME_LIMITS.eps || arr(s.eps).some((e) => long(obj(e).t) || long(obj(e).d))) return "stream";
  if (arr(s.quotes).length > PAIR_FRAME_LIMITS.quotes || arr(s.quotes).some((q) => long(obj(q).t) || !KEYS.includes(obj(q).who as CharKey))) return "stream";
  if (storeProblem(o.store)) return "store";
  if (rpgProblem(o.rpg)) return "rpg";
  if (chatProblem(o.chat)) return "chat";
  return null;
}

/** 틀에만 있는 칸의 그림 전부(붙일 수 있는지 문이 봐요 — X1-15) */
export function byFrameRefs(b: ByFrame): ImageRef[] {
  const out: ImageRef[] = [];
  if (b.poster?.bg) out.push(b.poster.bg.img);
  for (const e of b.stream?.eps ?? []) if (e.img) out.push(e.img.img);
  out.push(...frames2Refs(b));
  return out;
}
