/**
 * MPC 한 명(목록 "MPC" — W6-① · 기획서 9장 · 시안 11-3 `KD.mp` · D11-W6-1 3장). 서버(블록 엔진 · 문)와 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠는 시안 `KD.mp`의 칸 이름 그대로예요(배포 뒤 못 바꿔요): n · d · pm · pic · faces · place · conds · cTalk · cShop · cGift · cEdu · cQuest ·
 *   lines[{ w, t, face }] · loveOn · stages[{ id, n, a }] · likes · hates[{ i, v }] · other · edu[{ t, s }] · sell[{ i, p, k, n }] · buy[{ i, p }] · adj[{ s, v }].
 * - 대사의 때 `w`: `always` = 평소 · `st:<단계 번호>` = 그 호감도 단계 · `tz:<시간대 번호>` = 그 시간대 ·
 *   반응(확정 2026-12-30) `buy` 샀을 때 · `sell` 팔았을 때 · `like` `hate` `gift` 좋아하는 · 싫어하는 · 그 밖의 선물 · `edu` 교육을 받았을 때. `face` = 그때의 표정(이름 · 비우면 기본 그림).
 * - 물건 칸 `i`: 아이템 번호 또는 `cat:<분류 번호>`(분류 전체). 재고 `k`: `inf` 무제한 · `n` N개 · `day` 하루마다 N개.
 * - 나타나는 조건은 엔진의 조건 모양(engine/cond.ts — D6b 22장 C)이에요. 캐릭터를 보는 종류는 빠져요(시안 `ex: place,item,coin,stat,bar,bond,quest`).
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요(저장 · 붙여넣기 · 세계관 파일 · 백업 어디서 와도 같은 함수).
 */
import { CHAR_CONDS, readConds, type Cond } from "./engine/cond";
import { fitPut, shotFace, type Shot } from "./fit";
import { MPC } from "./limits";
import { lineText } from "./text-clean";

export const MPC_PIC = ["none", "one", "many"] as const;
export const STOCK_KINDS = ["inf", "n", "day"] as const;
/** 사고팔거나 선물한 바로 뒤에 창에 나오는 대사의 때 — ★ 열쇠 이름 */
export const REACTS = ["buy", "sell", "like", "hate", "gift", "edu"] as const;
export type React = (typeof REACTS)[number];
export type StockKind = (typeof STOCK_KINDS)[number];

export type MpcStage = { id: string; n: string; a: number };
export type MpcGift = { i: string; v: number };
export type MpcSell = { i: string; p: number | null; k: StockKind; n: number };
export type MpcBuy = { i: string; p: number | null };
export type MpcDef = {
  id: string; n: string; d: string;
  pm: (typeof MPC_PIC)[number]; /** 기본 그림(그림을 "없음"으로 두면 null) · 표정마다의 그림(비면 기본 그림) */ pic: string | null; fit?: Shot; faces: { n: string; p: string | null; fit?: Shot }[];
  /** 있는 곳(장소 번호 · 빈 글 = 어디서나 — D11-W6-1 6장 2번) · 나타나는 조건(모두 맞아야) */
  place: string; conds: Cond[];
  cTalk: true; cShop: boolean; cGift: boolean; cEdu: boolean; cQuest: boolean;
  lines: { w: string; t: string; face: string }[];
  loveOn: boolean; stages: MpcStage[]; likes: MpcGift[]; hates: MpcGift[]; other: number;
  edu: { t: string; s: string }[];
  sell: MpcSell[]; buy: MpcBuy[]; adj: { s: string; v: number }[];
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ITEM_REF = /^(cat:)?[A-Za-z0-9_-]{1,64}$/;
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const rows = (x: unknown, max: number): Record<string, unknown>[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const int = (x: unknown, lo: number, hi: number, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};
/** 가격 칸 — 비우면 null(아이템의 기본 가격 · 시안 `opt`) */
const price = (x: unknown): number | null => (x === null || x === undefined || x === "" ? null : int(x, MPC.price.min, MPC.price.max, -1) < 0 ? null : int(x, MPC.price.min, MPC.price.max, 0));
const file = (x: unknown): string | null => (typeof x === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(x) ? x : null);
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText(x.slice(0, max), max) ?? "") : "");

/** 저장된 MPC 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readMpc(id: string, name: string, raw: unknown): MpcDef {
  const d = obj(raw);
  const stages = rows(d.stages, MPC.stages)
    .map((s, i) => ({ id: typeof s.id === "string" && ID.test(s.id) ? s.id : `s${i + 1}`, n: text(s.n, MPC.stageName), a: int(s.a, MPC.stageAt.min, MPC.stageAt.max, 0) }))
    .filter((s) => s.n);
  const stageIds = new Set(stages.map((s) => s.id));
  const gifts = (x: unknown): MpcGift[] =>
    rows(x, MPC.gifts).flatMap((g) => (typeof g.i === "string" && ITEM_REF.test(g.i) ? [{ i: g.i, v: int(g.v, MPC.giftV.min, MPC.giftV.max, MPC.giftV.min) }] : []));
  const pm = (MPC_PIC as readonly unknown[]).includes(d.pm) ? (d.pm as MpcDef["pm"]) : "none";
  return {
    id, n: text(name, MPC.name), d: typeof d.d === "string" ? d.d.slice(0, MPC.desc) : "",
    pm, pic: pm === "none" ? null : file(d.pic), ...(pm === "none" ? {} : fitPut(d.pic_fit)), faces: pm === "many" ? rows(d.faces, MPC.faces).map((f) => ({ n: text(f.n, MPC.faceName), p: file(f.p), ...fitPut(f.p_fit) })).filter((f) => f.n) : [],
    place: typeof d.place === "string" && ID.test(d.place) ? d.place : "",
    conds: readConds(d.conds, MPC.conds).filter((c) => !CHAR_CONDS.includes(c.what)),
    cTalk: true, cShop: d.cShop === true, cGift: d.cGift === true, cEdu: d.cEdu === true, cQuest: d.cQuest === true,
    lines: rows(d.lines, MPC.lines).flatMap((l) => {
      const w = typeof l.w === "string" ? l.w : "always";
      const ok = w === "always" || (w.startsWith("st:") && stageIds.has(w.slice(3))) || /^tz:[0-5]$/.test(w) || (REACTS as readonly string[]).includes(w);
      const t = text(l.t, MPC.line);
      return ok && t ? [{ w, t, face: pm === "many" ? text(l.face, MPC.faceName) : "" }] : [];
    }),
    loveOn: d.loveOn === true, stages, likes: gifts(d.likes), hates: gifts(d.hates), other: int(d.other, MPC.other.min, MPC.other.max, 0),
    edu: rows(d.edu, MPC.edu).flatMap((e) => (typeof e.t === "string" && ID.test(e.t) ? [{ t: e.t, s: typeof e.s === "string" && stageIds.has(e.s) ? e.s : "" }] : [])),
    sell: rows(d.sell, MPC.sell).flatMap((r) =>
      typeof r.i === "string" && ITEM_REF.test(r.i)
        ? [{ i: r.i, p: price(r.p), k: (STOCK_KINDS as readonly unknown[]).includes(r.k) ? (r.k as StockKind) : "inf", n: int(r.n, MPC.stock.min, MPC.stock.max, 1) }]
        : [],
    ),
    buy: rows(d.buy, MPC.buy).flatMap((r) => (typeof r.i === "string" && ITEM_REF.test(r.i) ? [{ i: r.i, p: price(r.p) }] : [])),
    adj: rows(d.adj, MPC.stages).flatMap((a) => (typeof a.s === "string" && stageIds.has(a.s) ? [{ s: a.s, v: int(a.v, MPC.adj.min, MPC.adj.max, 0) }] : [])),
  };
}
/** 말할 때의 그림 — 고른 표정(이름으로) · 없거나 비었으면 기본 그림. 맞춤도 그 그림의 것 */
export const faceShot = (m: Pick<MpcDef, "pic" | "fit" | "faces">, face: string): { pic: string | null; fit?: Shot } => shotFace(m, face ? m.faces.find((f) => f.n === face) : undefined);
