/** 대화의 줄 — 엔진이 낸 줄(Emit)과 저장된 카드 칸을 화면이 읽는 모양으로(W4-①). 서버와 시험 플레이(W9-⑤-나)가 같이 써요 */
import type { Emit } from "../engine/run";
import { readFlow } from "../flowCards";
import { FLOW_KINDS } from "../keys";
import { readChoice, readGive, readGmNote, readJudge, readRichCard, shownPart, type RichCard } from "../runCards";
import type { MsgLine } from "../types";
import type { Raw } from "./raw";

/** 진입의 카드 칸(W4-①) — 그 종류의 줄에만. GM 덧칸은 읽는 문이 "그 사람으로 내려가서" 읽은 gm_note에만 있어요(GM 쪽 말고는 DB가 0줄) */
export function cardsOf(r: Raw, gone: boolean): Partial<MsgLine> {
  const out: Partial<MsgLine> = {};
  if (r.kind === "choice") out.choice = gone ? null : readChoice(r.card);
  if (r.kind === "judge") out.judge = gone ? null : readJudge(r.card);
  if (r.kind === "item") out.give = gone ? null : readGive(r.card);
  // 흐름 블록의 카드(W4-③)
  if ((FLOW_KINDS as readonly unknown[]).includes(r.kind)) out.flow = gone ? null : readFlow(r.kind as string, r.card);
  if (r.kind === "acct" && !gone && r.card) {
    const c = readRichCard(r.card);
    if (c) {
      out.rich = c.rich;
      if (c.notice) out.notice = true;
      if (c.pic) Object.assign(out, { pic: c.pic, ...(c.fit ? { fit: c.fit } : {}) });
      Object.assign(out, shownPart(c));
    }
  }
  if (r.gm_note && !gone) out.gm = readGmNote(r.gm_note);
  return out;
}
/** 시스템 계정 · MPC · 이름 직접 줄에 같이 저장되는 카드(굵게 · 색 · 공지 · 그림) */
export const richOf = (e: Emit): RichCard => ({ v: 1, rich: e.rich ?? (e.text ? [{ t: e.text }] : []), ...shownPart(e), ...(e.notice ? { notice: true as const } : {}), ...(e.pic ? { pic: e.pic, ...(e.fit ? { fit: e.fit } : {}) } : {}) });
/** 엔진의 줄 하나를 DB를 안 지나고 바로 화면의 줄로(시험 플레이) — 카드는 읽는 문과 같은 함수로 다시 읽어요 */
export const lineOfEmit = (e: Emit, at: string): MsgLine => ({
  id: e.id, kind: e.kind, by: e.kind === "acct" ? (e.by ?? "acct") : null, char: null, name: e.kind === "acct" ? e.name : "", text: e.text, scope: e.scope, at, edited: false, gone: null, rev: null, to: [...e.to], dice: null, trade: null, media: [],
  ...cardsOf({ kind: e.kind, card: e.kind === "sys" ? null : e.kind === "acct" ? richOf(e) : e.card, gm_note: e.gm ?? null }, false),
});
