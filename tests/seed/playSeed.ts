import type { Sql } from "postgres";
import { addChar } from "./charSeed";
import { PERSON_ID } from "./people";
import { W } from "./worldSeed";

/**
 * 대화방 시험의 자료(W2-①) — 세계 자료(worldSeed) 위에 얹어요. 세계는 "손님도 읽기만"인 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2).
 * 참여자: 공동 작성자 = 하나(살아 있음) · 둘째 공동 작성자 = 둘(살아 있음) · 세계 전용 멤버 = 셋(사망) / 구경꾼: 손님 · 승인 대기 · 거절됨 · 홈 주인
 *
 * 방(표식 낱말 = 이름 · 그 방의 글):
 *   open 모두(하나가 만듦 · 하나 둘 셋) CANARY-RO · 글 CANARY-MO / secret 참여자만(하나가 만듦 · 하나 셋) CANARY-RS · CANARY-MS
 *   duo 참여자만(하나가 만듦 · 하나뿐) CANARY-RT · CANARY-MT / hide 숨김(GM이 만듦 · 하나) CANARY-RH · CANARY-MH
 *   gm 모두(GM이 만듦 · 둘) / done 완료한 참여자만(하나가 만듦 · 하나) CANARY-RD · CANARY-MD / shut = 구경이 '안 됨'인 세계(W.closed)의 모두 방 CANARY-RC · CANARY-MC
 * open에는 둘에게만 보이는 줄(CANARY-WH)과 GM만 보는 줄(CANARY-GO)이 사이에 있어요(만드는 문은 W2-③ — 읽기 규칙만 먼저 시험해요).
 */
export const R = { open: "r-open", secret: "r-secret", duo: "r-duo", hide: "r-hide", gm: "r-gm", done: "r-done", shut: "r-shut" } as const;
export const P = { one: "p-one", two: "p-two", dead: "p-dead", shut: "p-shut" } as const;
export const at0 = (min: number) => new Date(Date.UTC(2026, 10, 5, 0, min));

type Room = Partial<{ world: string; made_by: string | null; by_gm: boolean; mode: "all" | "members"; hidden: boolean; done: boolean; chars: string[]; min: number }>;
export async function addRoom(sql: Sql, id: string, name: string, o: Room = {}): Promise<void> {
  const at = at0(o.min ?? 0);
  await sql`
    insert into app.w_rooms (id, world_id, name, made_by, by_gm, mode, hidden, done_at, created_at)
    values (${id}, ${o.world ?? W.guest}, ${name}, ${o.made_by ?? null}, ${o.by_gm ?? false}, ${o.mode ?? "all"}, ${o.hidden ?? false}, ${o.done ? at : null}, ${at})`;
  for (const c of o.chars ?? []) await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${id}, ${c}, ${at})`;
}
type Msg = Partial<{ kind: string; by: string | null; char: string | null; name: string; author: string | null; scope: "room" | "chars" | "gm"; to: string[]; min: number }>;
let n = 0;
/** 글 한 줄(문을 거치지 않고) — 차례 번호는 방의 다음 번호 */
export async function addMsg(sql: Sql, room: string, body: string, o: Msg = {}): Promise<string> {
  const id = `m-seed-${++n}`;
  const at = at0(o.min ?? n);
  const [r] = await sql`update app.w_rooms set seq = seq + 1, last_at = greatest(last_at, ${at}) where id = ${room} returning seq`;
  const char = o.char === undefined ? P.one : o.char;
  await sql`
    insert into app.w_messages (id, room_id, seq, kind, speaker_kind, character_id, speaker_name, author_id, body, scope, created_at)
    values (${id}, ${room}, ${r!.seq as string}, ${o.kind ?? "chat"}, ${o.by === undefined ? "char" : o.by}, ${char}, ${o.name ?? "하나"}, ${o.author === undefined ? PERSON_ID.co! : o.author}, ${body}, ${o.scope ?? "room"}, ${at})`;
  for (const c of o.to ?? []) await sql`insert into app.w_message_targets (message_id, character_id, room_id) values (${id}, ${c}, ${room})`;
  return id;
}

export async function seedPlay(sql: Sql): Promise<void> {
  n = 0;
  const [co, co2, wo, gm] = [PERSON_ID.co!, PERSON_ID.co2!, PERSON_ID.world_only!, PERSON_ID.member1!];
  await addChar(sql, { id: P.one, owner: co, name: "하나", world: W.guest });
  await addChar(sql, { id: P.two, owner: co2, name: "두울", world: W.guest });
  await addChar(sql, { id: P.dead, owner: wo, name: "세엣", world: W.guest });
  await sql`update app.w_characters set body = 'dead' where id = ${P.dead}`;
  await addChar(sql, { id: P.shut, owner: co2, name: "닫힌이", world: W.closed });
  await addRoom(sql, R.open, "CANARY-RO", { made_by: co, chars: [P.one, P.two, P.dead] });
  await addRoom(sql, R.secret, "CANARY-RS", { made_by: co, mode: "members", chars: [P.one, P.dead] });
  await addRoom(sql, R.duo, "CANARY-RT", { made_by: co, mode: "members", chars: [P.one] });
  await addRoom(sql, R.hide, "CANARY-RH", { made_by: gm, by_gm: true, mode: "members", hidden: true, chars: [P.one] });
  await addRoom(sql, R.gm, "GM의 방", { made_by: gm, by_gm: true, chars: [P.two] });
  await addRoom(sql, R.done, "CANARY-RD", { made_by: co, mode: "members", done: true, chars: [P.one] });
  await addRoom(sql, R.shut, "CANARY-RC", { world: W.closed, made_by: co2, chars: [P.shut] });
  await addMsg(sql, R.open, "CANARY-MO 첫째");
  await addMsg(sql, R.open, "CANARY-WH 둘에게만", { scope: "chars", to: [P.two], kind: "acct", by: "acct", char: null, name: "시스템", author: gm });
  await addMsg(sql, R.open, "CANARY-GO 지엠만", { scope: "gm", kind: "sys", by: null, char: null, name: "", author: null });
  await addMsg(sql, R.open, "CANARY-MO 둘째", { char: P.two, name: "두울", author: co2 });
  for (const [room, word] of [[R.secret, "MS"], [R.duo, "MT"], [R.hide, "MH"], [R.done, "MD"]] as const) await addMsg(sql, room, `CANARY-${word} 글`);
  await addMsg(sql, R.shut, "CANARY-MC 글", { char: P.shut, name: "닫힌이", author: co2 });
}
