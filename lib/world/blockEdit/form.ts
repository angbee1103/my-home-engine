/**
 * 블록 편집기가 고치는 모양(W9-④ · D6b 5-2 · 5-3 · 13장) — 화면 · 저장 문이 같이 써요. DB의 칸 묶음은 엔진의 읽기(readEntry)와 쓰기(entryData) 하나로만 드나들어요.
 * 고치는 중의 블록 값(v)은 느슨해요(적다 만 "1d", 비운 칸) — 저장할 때 검사(check.ts)를 지나고 readEntry가 엔진의 모양으로 만들어요.
 */
import { bgmSource } from "@/lib/media/youtube";
import { ytUrl } from "../bgm";
import { BATTLE_BRANCHES, COND_BRANCHES, PROB_REST, PUZZLE_BRANCHES, TIMER_AFTER, VOTE_PICKED, entryData, readEntry, type Block, type BlockKind, type Entry } from "../engine/blocks";
import type { EntryKind, FlagScope, ListKind } from "../keys";
import type { ListBase, Raw } from "../lists/spec";

export type EBranch = { k: string; ch: EBlock[] };
export type EBlock = { id: string; t: BlockKind; v: Raw; br: EBranch[] };
/** 진입 하나 — d = 진입 설정의 칸들(★ 열쇠는 엔진의 것) · place = 장소의 번호(null = 모든 대화방) */
export type EntryOpen = { id: string; n: string; kind: EntryKind; place: string | null; ord: number; rev: number; draft: boolean; d: Raw; blocks: EBlock[]; /** 너무 커서 아직 안 받은 진입 — 열 때 받아요 */ lazy?: true };
export type EntryPut = Omit<EntryOpen, "lazy"> & { del?: true };
export type FlagRow = { id: string; n: string; scope: FlagScope };
/** 고르는 칸 · 검사가 MPC에 대해 아는 것 */
export type MpcInfo = { love: boolean; shop: boolean; edu: boolean; gift: boolean; faces: string[] };
/** 화면이 한 번에 받는 것 — GM 쪽에게만 */
export type BlockBase = {
  base: ListBase; entries: EntryOpen[]; flags: FlagRow[]; mpcs: Record<string, MpcInfo>; /** 대성공 · 대실패를 켠 세계인가 */ crit: boolean;
  /** 게시판에 걸린 퀘스트의 이름 */ boards: Record<string, string[]>;
  /** 목록 · 장소 · 아직 안 받은 진입이 켜는 플래그 · 장소의 해금 플래그(효과 "장소 열기"가 켜요) */ onOut: string[]; placeFlag: Record<string, string>; /** 덜 채운 장소(번호 · 이름) */ drafts: [string, string][];
};
/** 플래그 고침 — 새로(임시 번호) · 이름 바꾸기 · 지우기. 범위는 만들 때 한 번(D6b 5-4) */
export type FlagSave = { add?: FlagRow[]; name?: { id: string; from: string; n: string }[]; del?: string[] };
/** 차례 — 장소("" = 모든 대화방)마다 진입의 번호들. 고친 곳만 */
export type BlockSave = { items: EntryPut[]; order?: Record<string, string[]>; flags?: FlagSave };
export type BlockProblem = { /** 진입의 번호(플래그면 플래그의 번호) */ id: string; /** 블록의 번호(진입 설정이면 빈 글) */ b: string; k: string; why: string };
export type BlockSaved = { saved: true; ids: Record<string, string> } | { saved: false; clash: { id: string; now: EntryOpen | null }[]; problems: BlockProblem[] };
/** 플래그를 쓰는 곳 — on = 켜거나 끄는 곳 · see = 보는 곳 */
export type FlagUse = { at: "list" | "entry" | "place" | "set"; kind?: ListKind; id: string; n: string; on: boolean };
export type FlagUses = { refs: FlagUse[]; /** 도는 흐름 · 제한시간이 쓰는 중 */ run: number; /** 지금 켜져 있는 곳의 수 */ now: number };

/** 저장된 진입 → 고치는 모양 */
export function entryOpenOf(e: Entry): EntryOpen {
  const { blocks, draft: _d, ...d } = entryData(e) as Raw & { blocks: Block[] };
  void _d;
  return { id: e.id, n: e.name, kind: e.kind, place: e.place, ord: e.ord, rev: e.rev, draft: e.draft, d, blocks: opened(blocks as unknown as EBlock[]) };
}
/** 브금은 번호만 저장해요 — 고치는 칸에는 주소로(D5 11장 11번) */
const opened = (l: readonly EBlock[]): EBlock[] => l.map((b) => fork({ ...b, v: b.t === "bgm" ? { ...b.v, url: b.v.yt || b.v.list ? ytUrl(String(b.v.yt ?? ""), String(b.v.list ?? "")) : "" } : b.v, br: b.br.map((x) => ({ k: x.k, ch: opened(x.ch) })) }));
/** 그 블록에 있어야 하는 갈래의 열쇠(★ 엔진의 것) — 대성공 · 대실패는 켠 것만 */
export function forksOf(b: Pick<EBlock, "t" | "v" | "br">): readonly string[] {
  const rows = (x: unknown) => (Array.isArray(x) ? x.map((_, i) => String(i)) : []);
  switch (b.t) {
    case "choice": return rows(b.v.opts);
    case "prob": return [...rows(b.v.rows), PROB_REST];
    case "vote": return b.v.cand === "chars" ? [VOTE_PICKED] : rows(b.v.opts);
    case "roll": return (["great", "ok", "fail", "fumble"] as const).filter((k) => k === "ok" || k === "fail" || (b.v.crit === true && b.br.some((x) => x.k === k)));
    case "cond": return COND_BRANCHES;
    case "puzzle": return PUZZLE_BRANCHES;
    case "battle": return BATTLE_BRANCHES;
    case "timer": return [TIMER_AFTER];
    default: return [];
  }
}
/** 갈래를 열쇠의 차례대로 다 갖춘 블록(없는 갈래는 빈 줄로) */
export const fork = (b: EBlock): EBlock => ({ ...b, br: forksOf(b).map((k) => b.br.find((x) => x.k === k) ?? { k, ch: [] }) });
/** 줄(선택지 · 확률 · 후보)을 하나 빼면 그 갈래도 빠지고 뒤 갈래의 열쇠가 하나씩 당겨져요 */
export const dropFork = (b: EBlock, i: number): EBranch[] => b.br.flatMap((x) => (/^\d+$/.test(x.k) ? (Number(x.k) === i ? [] : [{ k: Number(x.k) > i ? String(Number(x.k) - 1) : x.k, ch: x.ch }]) : [x]));
const closed = (l: readonly EBlock[]): EBlock[] =>
  l.map((b) => {
    let v = b.v;
    if (b.t === "bgm") {
      const { url, ...rest } = v;
      const s = bgmSource(url);
      v = { ...rest, yt: s?.kind === "video" ? s.id : (s?.first ?? ""), list: s?.kind === "playlist" ? s.list : "" };
    }
    return { ...b, v, br: b.br.map((x) => ({ k: x.k, ch: closed(x.ch) })) };
  });
/** 고치는 모양 → 엔진의 진입(저장 · 미리보기) */
export const entryOf = (o: Pick<EntryOpen, "id" | "n" | "kind" | "place" | "ord" | "rev" | "draft" | "d" | "blocks">): Entry =>
  readEntry({ id: o.id, place_id: o.place, name: o.n, kind: o.kind, ord: o.ord, rev: o.rev, data: { ...o.d, draft: o.draft, blocks: closed(o.blocks) } });

/* ── 블록 나무 ── */

export type Slot = { /** 갈래가 든 블록(없으면 맨 바깥) */ in: string; k: string };
export const ROOT: Slot = { in: "", k: "" };
type At = { list: readonly EBlock[]; i: number; b: EBlock; slot: Slot };
export function locate(list: readonly EBlock[], id: string, slot: Slot = ROOT): At | null {
  for (let i = 0; i < list.length; i++) {
    const b = list[i]!;
    if (b.id === id) return { list, i, b, slot };
    for (const br of b.br) {
      const r = locate(br.ch, id, { in: b.id, k: br.k });
      if (r) return r;
    }
  }
  return null;
}
export const has = (b: EBlock, id: string): boolean => b.id === id || b.br.some((x) => x.ch.some((c) => has(c, id)));
export const count = (l: readonly EBlock[]): number => l.reduce((n, b) => n + 1 + inner(b), 0);
/** 그 블록의 갈래 안에 든 블록 수 */
export const inner = (b: EBlock): number => b.br.reduce((n, x) => n + count(x.ch), 0);
export const depthOf = (l: readonly EBlock[]): number => l.reduce((n, b) => Math.max(n, ...b.br.map((x) => 1 + depthOf(x.ch))), 0);
export function each(l: readonly EBlock[], fn: (b: EBlock) => void): void {
  for (const b of l) {
    fn(b);
    for (const x of b.br) each(x.ch, fn);
  }
}
/** 그 자리의 줄만 바꾼 새 나무 */
export function mapSlot(l: readonly EBlock[], s: Slot, fn: (ch: readonly EBlock[]) => readonly EBlock[]): EBlock[] {
  if (!s.in) return [...fn(l)];
  return l.map((b) => (b.id === s.in ? { ...b, br: b.br.some((x) => x.k === s.k) ? b.br.map((x) => (x.k === s.k ? { k: x.k, ch: [...fn(x.ch)] } : x)) : [...b.br, { k: s.k, ch: [...fn([])] }] } : has(b, s.in) ? { ...b, br: b.br.map((x) => ({ k: x.k, ch: mapSlot(x.ch, s, fn) })) } : b));
}
export function mapBlock(l: readonly EBlock[], id: string, fn: (b: EBlock) => EBlock): EBlock[] {
  return l.map((b) => (b.id === id ? fn(b) : b.br.length && has(b, id) ? { ...b, br: b.br.map((x) => ({ k: x.k, ch: mapBlock(x.ch, id, fn) })) } : b));
}
export function cut(l: readonly EBlock[], id: string): EBlock[] {
  const at = locate(l, id);
  return at ? mapSlot(l, at.slot, (ch) => ch.filter((b) => b.id !== id)) : [...l];
}
/** 그 자리의 i번째에 넣기 — [끝] 뒤로는 안 넣어요(끝 앞으로) */
export function insert(l: readonly EBlock[], s: Slot, i: number, b: EBlock): EBlock[] {
  return mapSlot(l, s, (ch) => {
    let at = Math.min(i, ch.length);
    while (at > 0 && ch[at - 1]!.t === "end") at--;
    return [...ch.slice(0, at), b, ...ch.slice(at)];
  });
}
/** 그 자리의 줄 */
export const slotOf = (l: readonly EBlock[], s: Slot): readonly EBlock[] => (s.in ? (locate(l, s.in)?.b.br.find((x) => x.k === s.k)?.ch ?? []) : l);
/** 옮겨 놓을 자리(빼기 전의 차례로) — [끝] 뒤는 끝 앞으로 · 자기 안이나 제자리면 null */
export function landAt(l: readonly EBlock[], id: string, s: Slot, i: number): number | null {
  const was = locate(l, id);
  if (!was || (s.in && has(was.b, s.in))) return null;
  const ch = slotOf(l, s);
  let at = Math.min(i, ch.length);
  while (at > 0 && ch[at - 1]!.t === "end" && ch[at - 1]!.id !== id) at--;
  return was.slot.in === s.in && was.slot.k === s.k && (at === was.i || at === was.i + 1) ? null : at;
}
/** 같은 진입 안에서 옮기기 — 옮길 것이 없으면 null */
export function moveTo(l: readonly EBlock[], id: string, s: Slot, i: number): EBlock[] | null {
  const was = locate(l, id);
  const at = landAt(l, id, s, i);
  if (!was || at === null) return null;
  // 같은 줄에서 앞의 것을 빼면 자리가 하나 당겨져요
  const to = was.slot.in === s.in && was.slot.k === s.k && was.i < at ? at - 1 : at;
  return mapSlot(cut(l, id), s, (ch) => [...ch.slice(0, to), was.b, ...ch.slice(to)]);
}
/** 번호를 새로 — 복사 · 진입 복제("한 번만 실행"과 도는 자리가 번호를 가리켜서 겹치면 안 돼요) */
export const renew = (b: EBlock, fresh: () => string): EBlock => ({ ...b, id: fresh(), br: b.br.map((x) => ({ k: x.k, ch: x.ch.map((c) => renew(c, fresh)) })) });
/** 이 줄로 온 흐름이 여기서 끝나나 — [끝]이 있거나, 갈림길의 모든 갈래가 끝남(엔진의 합류 규칙과 같아요) */
export const ends = (l: readonly EBlock[]): boolean => l.some((b) => b.t === "end" || shut(b));
/** 갈림길의 모든 갈래가 끝나나 — 제한시간의 "끝나면"은 따로 도는 갈래라 안 세요 */
export const shut = (b: EBlock): boolean => b.t !== "timer" && b.br.length > 0 && b.br.every((x) => ends(x.ch));

/** 블록들이 쓰는 그림 · 영상 */
export function blockFiles(l: readonly EBlock[]): { b: string; k: "pic" | "clip"; file: string }[] {
  const out: { b: string; k: "pic" | "clip"; file: string }[] = [];
  each(l, (b) => {
    const clip = (b.v.clip as { file?: unknown } | null | undefined)?.file;
    if (typeof clip === "string") out.push({ b: b.id, k: "clip", file: clip });
    else if (typeof b.v.pic === "string" && b.v.pic) out.push({ b: b.id, k: "pic", file: b.v.pic });
  });
  return out;
}
