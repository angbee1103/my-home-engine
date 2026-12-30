/**
 * MPC · 상점 · 호감도 · 선물의 셈(W6-① · 기획서 9장 · D11-W6-1 6장). 서버의 문과 블록 엔진 · 연습실 · 시험이 같은 함수를 써요.
 * 값은 늘 여기서 셈해요 — 화면이 보낸 가격 · 호감도는 안 받아요(Y89).
 */
import { FAVOR, SHOP } from "../limits";
import { faceShot, type MpcDef, type React } from "../mpcs";
import type { MpcSay } from "../types";
import type { Block, Entry } from "./blocks";
import { check, type CondCtx } from "./cond";
import { sumOf } from "./sheet";
import type { Change, ItemDef, Kit, Sheet } from "./types";
import { MT } from "../textMpc";

/* ── 호감도 ── */

/** 이 MPC의 호감도가 돌아가나 — 세계의 "MPC 호감도 쓰기"와 MPC의 "호감도"가 둘 다 켜져야(Y91) */
export const favorOn = (m: Pick<MpcDef, "loveOn">, loveW: boolean | undefined): boolean => loveW !== false && m.loveOn;
/** 그 캐릭터의 호감도(없으면 0) */
export const favorOf = (s: Pick<Sheet, "favor">, mpc: string): number => s.favor?.[mpc] ?? 0;
export const clampFavor = (n: number): number => Math.min(FAVOR.max, Math.max(FAVOR.min, Math.round(n)));
/** 지금 단계 — 기준 수치 이상인 것 가운데 가장 높은 것(번호 · 없으면 -1). 단계는 기준 수치 차례로 봐요(적힌 차례와 상관없이) */
export function stageAt(m: Pick<MpcDef, "stages">, n: number): number {
  let at = -1;
  m.stages.forEach((s, i) => {
    if (s.a <= n && (at < 0 || s.a >= m.stages[at]!.a)) at = i;
  });
  return at;
}
/** 다음 단계까지(막대) — 지금 단계의 기준 · 다음 단계의 기준(없으면 null = 가장 높은 단계) */
export function stageBar(m: Pick<MpcDef, "stages">, n: number): { from: number; to: number | null } {
  const at = stageAt(m, n);
  const from = at < 0 ? 0 : m.stages[at]!.a;
  const up = m.stages.filter((s) => s.a > n).map((s) => s.a);
  return { from, to: up.length ? Math.min(...up) : null };
}

/** 호감도를 바꿔요 — 끈 MPC · 끈 세계면 그대로(null) · 0 ~ 999에서 자름 · 바뀐 것이 없으면 null */
export function moveFavor(s: Sheet, m: MpcDef, by: number, loveW: boolean | undefined): { s: Sheet; ch: Extract<Change, { t: "favor" }> } | null {
  if (!favorOn(m, loveW)) return null;
  const was = favorOf(s, m.id);
  const to = clampFavor(was + by);
  if (to === was) return null;
  const a = stageAt(m, was);
  const b = stageAt(m, to);
  const stage = a !== b && b >= 0 ? { from: a >= 0 ? m.stages[a]!.n : "", to: m.stages[b]!.n, up: b >= 0 && (a < 0 || m.stages[b]!.a > m.stages[a]!.a) } : null;
  return { s: { ...s, favor: { ...(s.favor ?? {}), [m.id]: to } }, ch: { t: "favor", who: s.id, mpc: m.id, by: to - was, to, stage } };
}

/** 호감도가 바뀐 줄(그 캐릭터의 주인 · GM 쪽에게만 — Y86) — 〈상인 할머니 호감도 +10 (34) · 박웅〉 + 단계가 바뀌었으면 〈… "단골" 사이가 됐어요〉 */
export function favorSay(ch: Extract<Change, { t: "favor" }>, mpcName: string, who: string, kind: GiftKind | null = null): string {
  const tag = kind ? MT.line.kind[kind] : "";
  const head = `${tag ? `${tag} · ` : ""}${MT.line.favor(mpcName, ch.by, ch.to, who)}`;
  if (!ch.stage) return head;
  return `${head} — ${ch.stage.up ? MT.line.up(mpcName, ch.stage.to) : MT.line.down(mpcName, ch.stage.to)}`;
}

/** 쓰는 아이템처럼 블록 밖에서 호감도가 바뀌었을 때 — 그 캐릭터에게만 갈 줄들(가방 문) */
export function favorLines(changes: readonly Change[], kit: Pick<Kit, "mpc">, nameOf: (id: string) => string): { to: string; text: string }[] {
  return changes.flatMap((c) => (c.t === "favor" ? [{ to: c.who, text: favorSay(c, kit.mpc?.(c.mpc)?.n ?? "", nameOf(c.who)) }] : []));
}

/* ── 선물 ── */

export type GiftKind = "like" | "hate" | "other";
/** 줄에 맞나 — 아이템을 따로 넣은 줄이 분류 전체 줄보다 먼저(D11-W6-1 6장 5번) */
const rowOf = <T extends { i: string }>(rows: readonly T[], it: ItemDef): T | undefined => rows.find((r) => r.i === it.id) ?? rows.find((r) => r.i === `cat:${it.cat}`);
/** 그 물건을 주면 호감도가 얼마나 바뀌나 — 좋아하는 → 싫어하는 → 그 밖 차례(같은 물건이 둘 다에 있으면 좋아하는 쪽) */
export function giftOf(m: MpcDef, it: ItemDef): { by: number; kind: GiftKind } {
  const like = m.likes.find((r) => r.i === it.id);
  const hate = m.hates.find((r) => r.i === it.id);
  if (like) return { by: like.v, kind: "like" };
  if (hate) return { by: -hate.v, kind: "hate" };
  const likeC = rowOf(m.likes, it);
  if (likeC) return { by: likeC.v, kind: "like" };
  const hateC = rowOf(m.hates, it);
  if (hateC) return { by: -hateC.v, kind: "hate" };
  return { by: m.other, kind: "other" };
}

/* ── 상점 ── */

/** 창에 보이는 한 줄 — key = 아이템 번호(같은 아이템은 한 줄) · base = 보정 전 가격 · stock = 재고(무제한이면 null) */
export type ShopLine = { item: string; base: number; k: "inf" | "n" | "day"; n: number };
/** 분류 전체 줄을 펼쳐요 — 아이템 줄이 먼저 · 같은 아이템은 처음 줄만 · "팔 수 없음"은 분류 펼치기에서 빠짐 · 가격이 없으면 빠짐 */
function expand<T extends { i: string; p: number | null }>(rows: readonly T[], items: readonly ItemDef[], priceOf: (it: ItemDef) => number | null, keep: (it: ItemDef, fromCat: boolean) => boolean): { row: T; it: ItemDef; base: number }[] {
  const out: { row: T; it: ItemDef; base: number }[] = [];
  const seen = new Set<string>();
  const add = (row: T, it: ItemDef, fromCat: boolean) => {
    if (seen.has(it.id) || !keep(it, fromCat)) return;
    const base = row.p ?? priceOf(it);
    if (base === null) return;
    seen.add(it.id);
    out.push({ row, it, base });
  };
  for (const r of rows) if (!r.i.startsWith("cat:")) {
    const it = items.find((x) => x.id === r.i);
    if (it) add(r, it, false);
  }
  for (const r of rows) if (r.i.startsWith("cat:")) for (const it of items.filter((x) => `cat:${x.cat}` === r.i)) add(r, it, true);
  return out.slice(0, SHOP.rows);
}
/** 파는 물건(캐릭터가 사는 것) — 가격을 비우면 아이템의 "살 때" 가격 */
export const sellLines = (m: MpcDef, items: readonly ItemDef[]): ShopLine[] =>
  expand(m.sell, items, (it) => it.buy, (it, cat) => !(cat && it.noSell)).map(({ row, it, base }) => ({ item: it.id, base, k: row.k, n: row.n }));
/** 사는 물건(캐릭터가 파는 것) — 가격을 비우면 아이템의 "팔 때" 가격 · "팔 수 없음" · 중요 아이템은 늘 빠짐(Y88) */
export const buyLines = (m: MpcDef, items: readonly ItemDef[], kit: Pick<Kit, "method">): ShopLine[] =>
  expand(m.buy, items, (it) => it.sell, (it) => !it.noSell && kit.method(it.cat) !== "key").map(({ it, base }) => ({ item: it.id, base, k: "inf", n: 0 }));

/** 살 때 가격 보정 %(단계 % + 효과 · 특성 "상점 가격") — −90 ~ +900에서 자름 · 팔 때는 안 걸어요(D11-W6-1 2장 ④) */
export function pctOf(m: MpcDef, s: Sheet, kit: Kit): number {
  const on = favorOn(m, kit.loveW);
  const st = on ? stageAt(m, favorOf(s, m.id)) : -1;
  const adj = st >= 0 ? (m.adj.find((a) => a.s === m.stages[st]!.id)?.v ?? 0) : 0;
  const fx = sumOf(s, kit, "shop_price");
  return Math.min(SHOP.pct.max, Math.max(SHOP.pct.min, adj + fx.p + fx.n));
}
/** 한 개 값 — 0 밑으로 안 감 */
export const unitPrice = (base: number, pct: number): number => Math.max(0, Math.round((base * (100 + pct)) / 100));

/* ── 나타나 있나 · 대사 ── */

/** 그 MPC가 이 방(장소 · 시간대 · 조건)에 나타나 있나 — 있는 곳을 비우면 어디서나 · 조건은 캐릭터를 안 보는 종류만(D11-W6-1 6장 2번) */
export function mpcHere(m: Pick<MpcDef, "place" | "conds">, c: CondCtx): boolean {
  if (m.place && m.place !== c.place && m.place !== c.area) return false;
  return check(m.conds, { ...c, char: null });
}
/**
 * 지금 말할 수 있는 대사 — 그 캐릭터의 지금 단계 대사 + 이 방의 시간대 대사 + 평소(확정 2026-12-31 · D11-W9-2 17-5 — 친해질수록 들을 말이 줄지 않게 셋을 섞어요).
 * 창은 첫 줄로 시작해서, 단계 · 시간대 대사를 앞에 두고 평소를 뒤에 둬요(단골이 늘 평소 대사로 시작하지 않게)
 */
export function linesNow(m: MpcDef, favor: number, tz: number | null, loveW: boolean | undefined): MpcSay[] {
  const st = favorOn(m, loveW) ? stageAt(m, favor) : -1;
  const keys = new Set<string>([...(st >= 0 ? [`st:${m.stages[st]!.id}`] : []), ...(tz !== null ? [`tz:${tz}`] : [])]);
  const now = m.lines.filter((l) => keys.has(l.w));
  return [...now, ...m.lines.filter((l) => l.w === "always")].map((l) => sayFace(m, l));
}
const sayFace = (m: MpcDef, l: MpcDef["lines"][number]): MpcSay => {
  const f = l.face ? faceShot(m, l.face) : { pic: null };
  return { t: l.t, ...(f.pic ? f : {}) } as MpcSay;
};
/** 방금 한 일에 대한 대사 하나(같은 때가 여러 줄이면 무작위 · 적어 둔 것이 없으면 null — 말하던 대사 그대로). 어떤 때의 대사가 있는지는 참여자에게 안 가요(좋아하는 · 싫어하는 선물이 드러나지 않게 — Y90) */
export function reactOf(m: MpcDef, w: React, rnd: () => number = Math.random): MpcSay | null {
  const l = m.lines.filter((x) => x.w === w);
  return l.length ? sayFace(m, l[Math.floor(rnd() * l.length)]!) : null;
}

/* ── 진입과 MPC 잇기 ── */

/** 블록에 처음 나오는 MPC(말하는 이 · [상점 열기] · [선물 받기] · [교육 열기]) — 갈래 안까지 차례로 */
function firstMpc(blocks: readonly Block[]): string {
  for (const b of blocks) {
    const v = b.v as Record<string, unknown>;
    if (b.t === "shop" && typeof v.shop === "string" && v.shop) return v.shop;
    if ((b.t === "gift" || b.t === "edu") && typeof v.mpc === "string" && v.mpc) return v.mpc;
    if (v.who === "mpc" && typeof v.mpc === "string" && v.mpc) return v.mpc;
    for (const br of b.br) {
      const got = firstMpc(br.ch);
      if (got) return got;
    }
  }
  return "";
}
/**
 * 진입과 이어진 MPC(D11-W6-1 6장 1번): 상점 진입 = 열 상점 · MPC 진입 = 이름이 같은 MPC, 아니면 블록에 처음 나오는 MPC.
 * 다른 종류 · 잇는 MPC가 없으면 빈 글(그 진입은 MPC와 상관없이 보여요)
 */
export function entryMpc(e: Pick<Entry, "kind" | "name" | "open" | "blocks">, mpcs: readonly Pick<MpcDef, "id" | "n">[]): string {
  if (e.kind === "shop") return e.open;
  if (e.kind !== "mpc") return "";
  return mpcs.find((m) => m.n === e.name)?.id ?? firstMpc(e.blocks);
}
