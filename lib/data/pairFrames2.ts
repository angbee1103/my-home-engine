/**
 * 페어틀에만 있는 칸 — F12 ②: 게임 스토어풍 · RPG 정보창 · 메신저 대화형(D5 7-5 · 시안 5-9 ~ 5-14).
 * pairFrames.ts의 normalizeByFrame · byFrameProblem · byFrameRefs가 불러요.
 *
 * - 게임 스토어풍(store): 소개 글 · 긴 설명 · 평가 한 줄 · 사용자 태그 · 사용자 평가(쓴 사람 · 글) · 미디어 그림 · 대표 그림(460:215).
 *   미디어 그림은 이 틀에 넣은 그림만(전신 · 흉상 연동 없음 · 0장부터 자유 — 고침 2026-12-03).
 * - RPG 정보창(rpg): 파티 이름 · 캐릭터마다(CLASS 한 줄 · Lv. · 대사 탭의 대사 · 능력치(이름 · 수치 · 최대치 · 막대 색)) · SD 토큰 ·
 *   그림 탭의 그림(이 틀에 넣은 것만 · 0장이면 빈칸 — 고침 2026-12-03).
 *   Lv.은 쓴 사람이 직접 적어요(확정 2026-12-03 — 날수는 저절로, Lv.만 직접).
 *   대사 탭의 대사는 RPG에만 있고, 비워 두면 같이 쓰는 "대사 한 줄"이 보여요(확정 2026-12-03).
 * - 메신저 대화형(chat): 대화 줄(말한 사람 · 글 · 시각 · 사진) · 고정 공지 · 입력 중(누가 · 끄면 null) ·
 *   캐릭터마다(말풍선 색 · 한 줄 설명) · 대화방 배경(사진 / 단색) · 대화방 바깥 배경(PC — 사진 / 단색) ·
 *   사진 · 동영상 칸(이 틀에 넣은 것만 · 영상도 — 고침 2026-12-03) · 대표 그림.
 *   특징 · 참고는 모든 틀이 같이 쓰는 캐릭터 칸을 그대로 써요(확정 2026-12-03 — D5 7-5의 "메신저에만"과 다름).
 *
 * 캐릭터를 빼면 그 캐릭터의 칸(평가 · 능력치 · 대화 줄 · 말풍선 색 …)도 같이 빠져요(D5 7-5).
 */

import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { isHex } from "@/lib/richtext/blocks";
import type { ImageRef } from "@/lib/media/refs";
import { arr, img, imgs, isKey, KEYS, long, obj, perChar, str, type CharKey, type Img } from "./frameParts";

/* ── 모양 ── */

export type StoreReview = { who: CharKey; t: string };
export type StoreFrame = {
  intro: string;
  about: string;
  rating: string;
  utags: string[];
  reviews: StoreReview[];
  /** 미디어 줄에 더한 그림(넣은 그림 뒤에 이어 보여요 — 확정 2026-12-03) */
  media: Img[];
  /** 대표 그림(시안 5-9 오른쪽 위 460:215) */
  cap: Img | null;
};

/** c = 막대 색(#rrggbb · 비면 줄 차례대로 시안 색 — 고침 2026-12-03 "바마다 색") */
export type RpgStat = { k: string; v: number; max: number; c: string };
export type RpgChar = { cls: string; lv: string; talk: string; stats: RpgStat[] };
export type RpgFrame = { party: string; chars: Partial<Record<CharKey, RpgChar>>; sd: Img | null; arts: Img[] };

export type ChatMsg = { who: CharKey; t: string; at: string; pic: Img | null };
export type ChatChar = { bub: string; desc: string };
export type ChatBg = { mode: "photo" | "color"; color: string; img: Img | null };
/** 사진 · 동영상 칸의 하나(video = 영상 파일 — 맞춤 없이 원래 비율) */
export type ChatPic = Img & { video: boolean };
export type ChatFrame = {
  notice: string;
  msgs: ChatMsg[];
  /** "○○ 입력 중" 표시(누가 · null = 안 보임) */
  typing: CharKey | null;
  chars: Partial<Record<CharKey, ChatChar>>;
  bg: ChatBg;
  /** 대화방 바깥(PC 상자 둘레) 배경 — 고침 2026-12-03 */
  page: ChatBg;
  /** 사진 · 동영상 칸(이 틀에 넣은 것만) */
  pics: ChatPic[];
  icon: Img | null;
};

/** 메신저 말풍선 처음 색(시안 5-13 colorA ~ F) · 대화방 단색 처음 값 · 사진을 아직 안 넣었을 때의 바탕 */
export const CHAT_BUB: Record<CharKey, string> = { A: "#dfe8ff", B: "#ffe1e8", C: "#e6f6df", D: "#fff2c9", E: "#ece2ff", F: "#ffffff" };
export const CHAT_ROOM = { color: "#b9c3d9", photoBase: "#8e97ad", page: "#e9eaf0" } as const;
/** RPG 능력치 막대 색(시안 5-11 — 줄 차례대로 돌아요) */
export const RPG_STAT_COLORS = ["#7fd1ff", "#9be38a", "#ff8fb0", "#c9a7ff", "#ffd37f", "#ff9f7f"] as const;

/** 그림 칸 비율(시안 5-9 미디어 16:9 · 대표 그림 460:215 / 5-11 SD 토큰 1:1 / 5-13 사진 1:1 · 배경 PC 4:5 · 폰 9:16) */
export const FRAME_RATIO2 = { media: 16 / 9, cap: 460 / 215, sd: 1, pic: 1, icon: 1, art: 1, chatBgPc: 4 / 5, chatBgMob: 9 / 16, chatPage: 16 / 9 } as const;

export const FRAME_DEFAULTS2 = {
  store: (): StoreFrame => ({ intro: "", about: "", rating: "", utags: [], reviews: [], media: [], cap: null }),
  rpg: (): RpgFrame => ({ party: "", chars: {}, sd: null, arts: [] }),
  rpgChar: (): RpgChar => ({ cls: "", lv: "", talk: "", stats: [] }),
  chat: (first: CharKey = "A"): ChatFrame => ({
    notice: "",
    msgs: [],
    typing: first,
    chars: {},
    bg: { mode: "photo", color: CHAT_ROOM.color, img: null },
    page: { mode: "color", color: CHAT_ROOM.page, img: null },
    pics: [],
    icon: null,
  }),
} as const;

/* ── 읽기(너그럽게 — 잘라 담고 모르는 값은 처음 값) ── */

export function readStore(x: unknown, chars: readonly string[] = KEYS): StoreFrame {
  const o = obj(x);
  return {
    intro: str(o.intro),
    about: str(o.about, PAIR_LIMITS.memo),
    rating: str(o.rating),
    utags: arr(o.utags)
      .map((t) => str(t).trim())
      .filter(Boolean)
      .slice(0, PAIR_FRAME_LIMITS.utags),
    reviews: arr(o.reviews)
      .map(obj)
      .filter((r) => isKey(r.who, chars))
      .slice(0, PAIR_FRAME_LIMITS.reviews)
      .map((r) => ({ who: r.who as CharKey, t: str(r.t) })),
    media: imgs(o.media, PAIR_FRAME_LIMITS.media),
    cap: img(o.cap),
  };
}

const num = (x: unknown, min: number, d: number) => {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(PAIR_FRAME_LIMITS.statMax, Math.round(n))) : d;
};

export function readRpgChar(x: unknown): RpgChar {
  const o = obj(x);
  return {
    cls: str(o.cls),
    lv: str(o.lv, PAIR_LIMITS.short),
    talk: str(o.talk),
    stats: arr(o.stats)
      .map(obj)
      .slice(0, PAIR_FRAME_LIMITS.stats)
      .map((s) => ({ k: str(s.k), v: num(s.v, 0, 0), max: num(s.max, 1, 100), c: isHex(s.c) ? (s.c as string).toLowerCase() : "" })),
  };
}

export function readRpg(x: unknown, chars: readonly string[] = KEYS): RpgFrame {
  const o = obj(x);
  return { party: str(o.party), chars: perChar(o.chars, chars, readRpgChar), sd: img(o.sd), arts: imgs(o.arts, PAIR_FRAME_LIMITS.arts) };
}

export function readChat(x: unknown, chars: readonly string[] = KEYS): ChatFrame {
  const o = obj(x);
  const first = (chars.find((k) => (KEYS as readonly string[]).includes(k)) ?? "A") as CharKey;
  const bg = obj(o.bg);
  const page = obj(o.page);
  return {
    notice: str(o.notice),
    msgs: arr(o.msgs)
      .map(obj)
      .filter((m) => isKey(m.who, chars))
      .slice(0, PAIR_FRAME_LIMITS.msgs)
      .map((m) => ({ who: m.who as CharKey, t: str(m.t), at: str(m.at, PAIR_LIMITS.since), pic: img(m.pic) })),
    typing: o.typing === null ? null : isKey(o.typing, chars) ? o.typing : first,
    chars: perChar(o.chars, chars, (v) => {
      const c = obj(v);
      return { bub: isHex(c.bub) ? (c.bub as string).toLowerCase() : "", desc: str(c.desc) };
    }),
    bg: { mode: bg.mode === "color" ? "color" : "photo", color: isHex(bg.color) ? (bg.color as string).toLowerCase() : CHAT_ROOM.color, img: img(bg.img) },
    page: { mode: page.mode === "photo" ? "photo" : "color", color: isHex(page.color) ? (page.color as string).toLowerCase() : CHAT_ROOM.page, img: img(page.img) },
    pics: arr(o.pics)
      .map((x) => {
        const m = img(x);
        return m ? { ...m, video: obj(x).video === true } : null;
      })
      .filter((v): v is ChatPic => !!v)
      .slice(0, PAIR_FRAME_LIMITS.pics),
    icon: img(o.icon),
  };
}

/** 캐릭터 하나의 RPG 칸(없으면 처음 값) · 말풍선 색(없으면 처음 색) · 능력치 막대 색(없으면 줄 차례의 시안 색) */
export const rpgCharOf = (r: RpgFrame, k: CharKey) => r.chars[k] ?? FRAME_DEFAULTS2.rpgChar();
export const statColor = (s: RpgStat, i: number) => s.c || RPG_STAT_COLORS[i % RPG_STAT_COLORS.length]!;
export const bubOf = (c: ChatFrame, k: CharKey) => c.chars[k]?.bub || CHAT_BUB[k];

/* ── 검사(올리기 · 고치기 — 끝을 넘거나 모양이 틀리면 틀 이름) ── */

export function storeProblem(x: unknown): boolean {
  if (x === undefined) return false;
  const s = obj(x);
  if (["intro", "rating"].some((k) => long(s[k])) || long(s.about, PAIR_LIMITS.memo)) return true;
  if (arr(s.utags).length > PAIR_FRAME_LIMITS.utags || arr(s.utags).some((t) => long(t))) return true;
  if (arr(s.reviews).length > PAIR_FRAME_LIMITS.reviews || arr(s.reviews).some((r) => long(obj(r).t) || !isKey(obj(r).who))) return true;
  return arr(s.media).length > PAIR_FRAME_LIMITS.media;
}

export function rpgProblem(x: unknown): boolean {
  if (x === undefined) return false;
  const r = obj(x);
  if (long(r.party)) return true;
  if (arr(r.arts).length > PAIR_FRAME_LIMITS.arts) return true;
  const chars = obj(r.chars);
  if (Object.keys(chars).some((k) => !isKey(k))) return true;
  return Object.values(chars).some((v) => {
    const c = obj(v);
    if (long(c.cls) || long(c.talk) || long(c.lv, PAIR_LIMITS.short)) return true;
    const st = arr(c.stats);
    if (st.length > PAIR_FRAME_LIMITS.stats) return true;
    return st.some((s) => {
      const o = obj(s);
      const bad = (n: unknown, min: number) => n !== undefined && (typeof n !== "number" || !Number.isFinite(n) || n < min || n > PAIR_FRAME_LIMITS.statMax);
      return long(o.k) || bad(o.v, 0) || bad(o.max, 1) || (o.c !== undefined && o.c !== "" && !isHex(o.c));
    });
  });
}

export function chatProblem(x: unknown): boolean {
  if (x === undefined) return false;
  const c = obj(x);
  if (long(c.notice)) return true;
  if (c.typing !== undefined && c.typing !== null && !isKey(c.typing)) return true;
  const ms = arr(c.msgs);
  if (ms.length > PAIR_FRAME_LIMITS.msgs || ms.some((m) => long(obj(m).t) || long(obj(m).at, PAIR_LIMITS.since) || !isKey(obj(m).who))) return true;
  const chars = obj(c.chars);
  if (Object.keys(chars).some((k) => !isKey(k))) return true;
  if (Object.values(chars).some((v) => long(obj(v).desc) || (obj(v).bub !== undefined && obj(v).bub !== "" && !isHex(obj(v).bub)))) return true;
  for (const b of [obj(c.bg), obj(c.page)]) {
    if (b.color !== undefined && !isHex(b.color)) return true;
    if (b.mode !== undefined && b.mode !== "photo" && b.mode !== "color") return true;
  }
  return arr(c.pics).length > PAIR_FRAME_LIMITS.pics;
}

/* ── 그림 전부(붙일 수 있는지 문이 봐요 — X1-15) ── */

export function frames2Refs(b: { store?: StoreFrame; rpg?: RpgFrame; chat?: ChatFrame }): ImageRef[] {
  const out: ImageRef[] = [];
  if (b.store?.cap) out.push(b.store.cap.img);
  for (const m of b.store?.media ?? []) out.push(m.img);
  if (b.rpg?.sd) out.push(b.rpg.sd.img);
  for (const a of b.rpg?.arts ?? []) out.push(a.img);
  if (b.chat?.icon) out.push(b.chat.icon.img);
  if (b.chat?.bg.img) out.push(b.chat.bg.img.img);
  if (b.chat?.page.img) out.push(b.chat.page.img.img);
  for (const p of b.chat?.pics ?? []) if (!p.video) out.push(p.img);
  for (const m of b.chat?.msgs ?? []) if (m.pic) out.push(m.pic.img);
  return out;
}

/** 메신저 사진 · 동영상 칸의 영상 파일(문이 "영상 파일인지"를 따로 봐요 · 붙이기 검사에도 같이) */
export function frames2Videos(b: { chat?: ChatFrame }): ImageRef[] {
  return (b.chat?.pics ?? []).filter((p) => p.video).map((p) => p.img);
}

/** 캐릭터 하나를 뺄 때 그 캐릭터의 칸을 같이 빼요(useFrameEdit.removeChar) */
export function dropCharFrames2(b: { store?: StoreFrame; rpg?: RpgFrame; chat?: ChatFrame }, k: CharKey, rest: readonly CharKey[]) {
  const out = { ...b };
  if (b.store) out.store = { ...b.store, reviews: b.store.reviews.filter((r) => r.who !== k) };
  if (b.rpg) {
    const chars = { ...b.rpg.chars };
    delete chars[k];
    out.rpg = { ...b.rpg, chars };
  }
  if (b.chat) {
    const chars = { ...b.chat.chars };
    delete chars[k];
    out.chat = { ...b.chat, chars, msgs: b.chat.msgs.filter((m) => m.who !== k), typing: b.chat.typing === k ? (rest[0] ?? null) : b.chat.typing };
  }
  return out;
}
