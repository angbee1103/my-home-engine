import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { readDice, type DiceCard } from "../dice";
import type { MsgScope, SpeakerKind } from "../keys";
import { readMedia } from "../media";
import { readTrade, type TradeCard } from "../trade";
import { readChoice, readGive, readGmNote, readJudge, readRichCard, shownPart, type ChoiceCard, type GiveCard, type JudgeCard, type RichCard } from "../runCards";
import { readFlow, type FlowCard } from "../flowCards";
import { FLOW_KINDS } from "../keys";
import type { LineMedia, MsgLine } from "../types";
import { iso, type Raw } from "./common";
import { dropLine, sendFix, sendLine } from "./live";

/**
 * 대화의 줄 하나를 읽고 · 넣고 · 바꾸는 안쪽 일(W2-① · ③). 줄을 넣는 곳(addLine)과 바꾸는 곳(changeLine)은 여기 하나씩뿐이라,
 * 실시간으로 보내기 · 보관된 옛 줄 지우기를 빠뜨릴 수 없어요. 부르기 전에 방(또는 그 세계)을 잠가 둬요.
 */

/** 화면에 나가는 글 한 줄의 칸 — 읽는 문(w_msgs)과 실시간 보내기가 **같은 칸 · 같은 함수**를 써요(쓴 계정 · 차례 번호 · 불린 캐릭터는 어느 쪽에도 없어요 — X1-06 · Y38) */
export const lineCols = (tx: Tx) => tx`
  id, kind, speaker_kind, character_id, speaker_name, body, scope, card, media, created_at, edited_at, changed_at, deleted_kind,
  case when scope = 'chars' then (select array_agg(t.character_id order by t.character_id) from app.w_message_targets t where t.message_id = w_messages.id) end as to_chars`;
export const lineOf = (r: Raw): MsgLine => {
  const gone = (r.deleted_kind as "self" | "gm" | null) ?? null;
  return {
    id: r.id as string, kind: r.kind as string, by: (r.speaker_kind as SpeakerKind | null) ?? null, char: (r.character_id as string | null) ?? null,
    name: r.speaker_name as string, text: gone ? "" : (r.body as string), scope: r.scope as MsgScope, at: iso(r.created_at), edited: r.edited_at !== null && !gone, gone,
    rev: r.changed_at ? iso(r.changed_at) : null, to: (r.to_chars as string[] | null) ?? [],
    dice: gone || r.kind !== "dice" ? null : readDice(r.card), trade: gone || r.kind !== "trade" ? null : readTrade(r.card), media: gone ? [] : readMedia(r.media),
    ...cardsOf(r, gone !== null),
  };
};
/** 진입의 카드 칸(W4-①) — 그 종류의 줄에만. GM 덧칸은 읽는 문이 "그 사람으로 내려가서" 읽은 gm_note에만 있어요(GM 쪽 말고는 DB가 0줄) */
function cardsOf(r: Raw, gone: boolean): Partial<MsgLine> {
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

export type NewLine = {
  kind: string; by: SpeakerKind | null; char?: string | null; name?: string; author?: string | null; text: string; scope?: MsgScope;
  /** 사진을 먼저 붙여야 할 때 미리 정한 번호 */
  id?: string;
  to?: readonly string[]; dice?: DiceCard | null; trade?: TradeCard | null; media?: readonly LineMedia[]; calls?: readonly string[];
  /** 진입의 카드(선택지 · 판정 · 이야기 블록의 글 조각) */
  card?: ChoiceCard | JudgeCard | GiveCard | RichCard | FlowCard | null;
};
/**
 * 줄 하나 넣기 — 차례 번호와 때를 방 줄에서 받아요:
 * 번호는 빈틈없이 하나씩 · 때는 같은 방에서 늘 앞 줄보다 1ms라도 뒤(화면의 차례 · "이 뒤의 글"이 때 하나로 정해지게).
 * 넣은 줄은 같은 거래에서 볼 수 있는 사람의 채널로도 가요(실시간 — live.ts).
 */
export async function addLine(tx: Tx, room: string, now: Date, l: NewLine): Promise<{ id: string; at: Date }> {
  const [n] = (await tx`
    update app.w_rooms set seq = seq + 1, last_at = greatest(date_trunc('milliseconds', ${now}::timestamptz), coalesce(last_at, '-infinity'::timestamptz) + interval '1 millisecond')
     where id = ${room} returning seq, last_at, rt_key`) as unknown as Raw[];
  const id = l.id ?? newId();
  const at = n!.last_at as Date;
  await tx`
    insert into app.w_messages (id, room_id, seq, kind, speaker_kind, character_id, speaker_name, author_id, body, scope, card, media, calls, created_at)
    values (${id}, ${room}, ${n!.seq as string}, ${l.kind}, ${l.by}, ${l.char ?? null}, ${l.name ?? ""}, ${l.author ?? null}, ${l.text}, ${l.scope ?? "room"},
            ${l.dice ? tx.json(l.dice as never) : l.trade ? tx.json(l.trade as never) : l.card ? tx.json(l.card as never) : null}, ${l.media?.length ? tx.json(l.media as never) : null}, ${l.calls?.length ? [...l.calls] : null}, ${at}::timestamptz)`;
  if (l.to?.length) await tx`insert into app.w_message_targets (message_id, character_id, room_id) select ${id}, x, ${room} from unnest(${[...l.to]}::text[]) x`;
  await sendLine(tx, room, n!.rt_key as string, await lineAt(tx, id));
  return { id, at };
}
const lineAt = async (tx: Tx, id: string): Promise<MsgLine> => lineOf(((await tx`select ${lineCols(tx)} from app.w_messages where id = ${id}`) as unknown as Raw[])[0]!);
/** 시스템 줄(방 출입 · 완료 …) */
export const sysLine = (tx: Tx, room: string, now: Date, text: string) => addLine(tx, room, now, { kind: "sys", by: null, text });

export type Change = { t: "edit"; text: string } | { t: "delete"; by: "self" | "gm" } | { t: "open"; dice: DiceCard } | { t: "card"; trade: TradeCard } | { t: "run"; card: ChoiceCard | JudgeCard | GiveCard | FlowCard; text: string };
/**
 * 있는 줄 바꾸기(고침 · 지움 · 비밀 공개 · 교환 카드의 상태) — 줄의 자리(때)는 그대로고 "바뀐 때"만 새로 적어요.
 * 옛 내용은 어디에도 안 남겨요: 글 · 카드 · 사진 칸을 그 자리에서 덮고, 실시간 표에 보관된 그 줄도 지운 뒤 새 모습을 보내요(N9 · Y25).
 */
export async function changeLine(tx: Tx, room: string, id: string, now: Date, c: Change): Promise<void> {
  const [n] = (await tx`
    update app.w_rooms set turn_at = greatest(date_trunc('milliseconds', ${now}::timestamptz), coalesce(turn_at, '-infinity'::timestamptz) + interval '1 millisecond')
     where id = ${room} returning turn_at, rt_key`) as unknown as Raw[];
  const at = n!.turn_at as Date;
  if (c.t === "edit") await tx`update app.w_messages set body = ${c.text}, edited_at = ${now}::timestamptz, changed_at = ${at}::timestamptz where id = ${id}`;
  else if (c.t === "delete")
    await tx`
      update app.w_messages set body = '', card = null, media = null, calls = null, deleted_at = ${now}::timestamptz, deleted_kind = ${c.by}, changed_at = ${at}::timestamptz where id = ${id}`;
  else if (c.t === "card") await tx`update app.w_messages set card = ${tx.json(c.trade as never)}, changed_at = ${at}::timestamptz where id = ${id}`;
  else if (c.t === "run") await tx`update app.w_messages set card = ${tx.json(c.card as never)}, body = ${c.text}, changed_at = ${at}::timestamptz where id = ${id}`;
  else {
    await tx`update app.w_messages set scope = 'room', card = ${tx.json(c.dice as never)}, changed_at = ${at}::timestamptz where id = ${id}`;
    await tx`delete from app.w_message_targets where message_id = ${id}`;
  }
  await dropLine(tx, n!.rt_key as string, id);
  await sendFix(tx, n!.rt_key as string, await lineAt(tx, id));
}
