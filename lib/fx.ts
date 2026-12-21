/**
 * 글마다의 화면 효과 칸(D4 3-12 · D5 7-2 · 15장 C).
 * `{ mode: theme | off | custom, p, f, amt, speed, col, c1, c2 }`
 * 포스팅 글 설정 · 페어 편집 설정 · 프로필 쓰기 화면이 같은 칸을 써요. 목록은 홈 테마의 화면 효과(8-25)와 같은 한 목록.
 * 직접 고르기는 입자 하나 + 필터 하나까지(FX_STACK) + 양 · 속도 · 색도 이 글만 따로(2026-12-07).
 * 필터의 상세(CRT 색 · 계속 / 가끔 전환과 그 길이 · 간격 · 글리치 2의 정도 · 길이 · 간격 · 트래킹 박스 수 · 따라감 · 색)도
 * 이 글만 따로 정할 수 있어요(2026-12-08 · 홈 화면 효과 설정과 같은 칸 · 같은 범위). 고르지 않은 칸은 그때 보는 테마의 값을 써요.
 * 크기 · 흔들림 · 방향 · 위젯 앞뒤 같은 나머지는 그때 보는 테마의 설정을 따라가요(ThemeEffects `resolvePostFx`).
 */

import { CRT_COLORS, CRT_MODES, FX_COLOR_MODES, FX_FILTERS, FX_MODES, FX_PARTICLES, TRACK_COLORS, type FxColorMode, type FxFilter, type FxMode, type FxParticle } from "@/lib/config/keys";
import { FX_RANGE, SCREEN_FX_0 } from "@/lib/effects/config";

export type PostFx = {
  mode: FxMode;
  p?: FxParticle;
  f?: FxFilter;
  /** 양 · 속도(FX_RANGE — 테마 화면 효과 막대와 같은 범위) */
  amt?: number;
  speed?: number;
  /** 색: 테마 포인트 색 / 두 색 그라데이션(c1 → c2 · #rrggbb만) */
  col?: FxColorMode;
  c1?: string;
  c2?: string;
} & FilterDetail;

/**
 * 필터 상세(2026-12-08) — 칸 이름 · 범위는 테마 화면 효과(lib/effects/config.ts ScreenFxCfg · FX_RANGE)와 같아요.
 * 없으면 테마 값. 옛 글(이 칸이 없던 때)은 그대로 테마 값을 따라가요.
 */
export type FilterDetail = {
  crt?: (typeof CRT_COLORS)[number];
  crt_mode?: (typeof CRT_MODES)[number];
  /** CRT로 바뀌어 있는 시간(0.1초 단위) · 얼마마다(초) */
  crt_len?: number;
  crt_gap?: number;
  /** 글리치 2: 왜곡 정도 · 한 번 끊길 때 길이(0.1초 단위) · 얼마마다(초) */
  sig_amt?: number;
  sig_len?: number;
  sig_gap?: number;
  /** 트래킹 박스 개수 · 하나는 마우스를 따라감 · 박스 색 */
  tb_n?: number;
  tb_mouse?: boolean;
  tb_col?: (typeof TRACK_COLORS)[number];
  tb_c?: string;
};

export const FILTER_DETAIL_KEYS = ["crt", "crt_mode", "crt_len", "crt_gap", "sig_amt", "sig_len", "sig_gap", "tb_n", "tb_mouse", "tb_col", "tb_c"] as const;

export type CustomFx = Required<Omit<PostFx, keyof FilterDetail>> & FilterDetail & { mode: "custom" };

export const DEFAULT_FX: PostFx = { mode: "theme" };
/** 직접 고르기를 처음 눌렀을 때 — 시안 2-5의 처음 값(꽃잎 · 필터 없음) + 테마 화면 효과의 처음 값(양 · 속도 · 색) */
export const CUSTOM_FX_0: CustomFx = {
  mode: "custom",
  p: "petal",
  f: "none",
  amt: SCREEN_FX_0.amt,
  speed: SCREEN_FX_0.speed,
  col: SCREEN_FX_0.col,
  c1: SCREEN_FX_0.c1,
  c2: SCREEN_FX_0.c2,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const pick = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] => ((list as readonly unknown[]).includes(v) ? (v as T[number]) : d);
const int = (r: { min: number; max: number }, v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, Math.round(v))) : d);
const hex = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);

/** 읽을 때 너그럽게 — 모르는 값 · 범위 밖 · 이상한 색은 처음 값으로(글 자료는 쓰는 사람이 보낸 것이라 그대로 믿지 않아요) */
export function normalizeFx(raw: unknown): PostFx {
  if (!raw || typeof raw !== "object") return DEFAULT_FX;
  const o = raw as Record<string, unknown>;
  const mode = (FX_MODES as readonly string[]).includes(o.mode as string) ? (o.mode as FxMode) : "theme";
  if (mode !== "custom") return { mode };
  const d = CUSTOM_FX_0;
  const v: CustomFx = {
    mode: "custom",
    p: pick(FX_PARTICLES, o.p, d.p),
    f: pick(FX_FILTERS, o.f, d.f),
    amt: int(FX_RANGE.amt, o.amt, d.amt),
    speed: int(FX_RANGE.speed, o.speed, d.speed),
    col: pick(FX_COLOR_MODES, o.col, d.col),
    c1: hex(o.c1, d.c1),
    c2: hex(o.c2, d.c2),
  };
  // 필터 상세: 있는 칸만 · 맞는 값만(모르는 값 · 범위 밖은 버려서 테마 값을 따라가게)
  const one = <T extends readonly string[]>(list: T, x: unknown): T[number] | undefined => ((list as readonly unknown[]).includes(x) ? (x as T[number]) : undefined);
  const num = (r: { min: number; max: number }, x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.min(r.max, Math.max(r.min, Math.round(x))) : undefined);
  const det: FilterDetail = {
    crt: one(CRT_COLORS, o.crt),
    crt_mode: one(CRT_MODES, o.crt_mode),
    crt_len: num(FX_RANGE.crt_len, o.crt_len),
    crt_gap: num(FX_RANGE.crt_gap, o.crt_gap),
    sig_amt: num(FX_RANGE.sig_amt, o.sig_amt),
    sig_len: num(FX_RANGE.sig_len, o.sig_len),
    sig_gap: num(FX_RANGE.sig_gap, o.sig_gap),
    tb_n: num(FX_RANGE.tb_n, o.tb_n),
    tb_mouse: typeof o.tb_mouse === "boolean" ? o.tb_mouse : undefined,
    tb_col: one(TRACK_COLORS, o.tb_col),
    tb_c: typeof o.tb_c === "string" && HEX.test(o.tb_c) ? o.tb_c.toLowerCase() : undefined,
  };
  for (const k of FILTER_DETAIL_KEYS) if (det[k] !== undefined) (v as Record<string, unknown>)[k] = det[k];
  return v;
}
