/** 플레이 화면의 "무엇을 보여 줄까"(시안 10-9/10) — 화면과 따로 떼어 시험해요. 서버가 준 것만으로 정하고, 되고 안 되고의 마지막 답은 늘 서버예요 */
import { dayKey, stampText } from "@/lib/text/date";
import { MSG_EDIT_H, MSG_MAX, UNREAD } from "./limits";
import { len } from "./text-clean";
import { PT } from "./textPlay";
import type { MsgLine, PlayChar, PlayRoom, PlayView, SendMore, SpeakAs } from "./types";

/** 그 방에서 내가 말할 수 있는 캐릭터(살아 있는 내 캐릭터 · 방에 넣은 차례) */
export const speakersOf = (v: PlayView, r: PlayRoom): PlayChar[] => r.chars.flatMap((id) => v.chars.filter((c) => c.id === id && c.mine && c.body !== "dead"));

export type Closed = keyof typeof PT.closed;
/** 왜 못 쓰나(쓸 수 있으면 null). GM 쪽은 캐릭터가 없어도 "GM 글 보내기"가 돼서 따로 물어요(canGmSay) */
export function closedOf(v: PlayView, r: PlayRoom): Closed | null {
  if (v.world.status === "done") return "world";
  if (r.done_at) return "done";
  if (speakersOf(v, r).length) return null;
  if (r.chars.some((id) => v.chars.some((c) => c.id === id && c.mine))) return "dead";
  return v.joined || v.gm ? "out" : "watch";
}
export const canGmSay = (v: PlayView, r: PlayRoom): boolean => v.gm && v.world.status !== "done" && !r.done_at;

/** 머리줄의 내 자리 */
export function badgeOf(v: PlayView): string {
  if (v.world.status === "done") return PT.badge.done;
  if (v.gm) return PT.badge.gm;
  if (!v.joined) return PT.badge.watch;
  return v.chars.some((c) => c.mine && c.body !== "dead") ? PT.badge.in : PT.badge.dead;
}

/** 처음에 열 방: 주소의 방 → 내가 쓸 수 있는 방 → 내 캐릭터가 든 방 → 진행 중인 첫 방 → 아무 방(목록은 최근 글 순) */
export function pickRoom(v: PlayView, want: string): PlayRoom | null {
  const mine = (r: PlayRoom) => r.chars.some((id) => v.chars.some((c) => c.id === id && c.mine));
  return v.rooms.find((r) => r.id === want) ?? v.rooms.find((r) => !closedOf(v, r)) ?? v.rooms.find((r) => !r.done_at && mine(r)) ?? v.rooms.find((r) => !r.done_at) ?? v.rooms[0] ?? null;
}

/** 같은 줄의 두 모습 가운데 새것 — 바뀐 때(rev)가 뒤인 쪽(늦게 온 옛 모습이 고친 글을 덮지 않게). 같은 모습이면 받는 이를 합쳐요(내 캐릭터 둘이 같이 받은 귓속말은 채널 둘로 와요) */
export function newer(a: MsgLine, b: MsgLine): MsgLine {
  if ((a.rev ?? "") !== (b.rev ?? "")) return (a.rev ?? "") > (b.rev ?? "") ? a : b;
  const to = [...new Set([...a.to, ...b.to])].sort();
  return to.length === b.to.length ? b : { ...b, to };
}
/** 받은 줄을 합쳐요 — 같은 줄은 새 모습으로 · 차례는 때(같은 방에서 때는 서로 달라요) */
export function mergeLines(old: readonly MsgLine[], got: readonly MsgLine[]): MsgLine[] {
  const by = new Map(old.map((l) => [l.id, l]));
  for (const l of got) {
    const had = by.get(l.id);
    by.set(l.id, had ? newer(had, l) : l);
  }
  return [...by.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}

export const clockOf = (at: string): string => stampText(at).slice(-5);
/** 날짜가 바뀌는 줄 앞에 "11월 5일"(방의 첫 줄에도) */
export function dayBefore(lines: readonly MsgLine[], i: number): string | null {
  const day = dayKey(lines[i]!.at);
  if (i > 0 && dayKey(lines[i - 1]!.at) === day) return null;
  const [, m, d] = day.split("-").map(Number);
  return PT.day(m ?? 0, d ?? 0);
}

/** 내 줄인가(오른쪽에 그려요) — 내 캐릭터로 쓴 줄 */
export const isMine = (v: PlayView, l: MsgLine): boolean => l.by === "char" && l.char !== null && v.chars.some((c) => c.id === l.char && c.mine);

export const tooLong = (text: string): boolean => len(text) > MSG_MAX;
/** 글자 수를 보여 줄 때가 됐나(끝에 가까울 때만) */
export const nearMax = (text: string): boolean => text.length > MSG_MAX * 0.8 && len(text) > MSG_MAX * 0.8;

/** 같은 글을 다시 보내는 것인지 알아보는 열쇠(못 보낸 글을 그대로 다시 보내면 같은 번호표를 써요 — 실은 닿았던 글이 두 번 남지 않게) */
export const sameSend = (room: string, as: SpeakAs, text: string, more: SendMore = {}): string => JSON.stringify([room, as, text, more.to ?? null, more.media ?? []]);

/**
 * 글 속에서 불린 캐릭터(@이름) — 긴 이름부터 맞춰 봐요("@박웅"이 "박"을 부르지 않게). 뒤에 조사가 붙어도 돼요("@박웅아").
 * 알림(서버)과 화면의 표시가 같은 함수를 써요.
 */
export function callsIn<C extends { id: string; name: string }>(text: string, chars: readonly C[]): string[] {
  const byLen = [...chars].sort((a, b) => b.name.length - a.name.length);
  const out = new Set<string>();
  for (let i = text.indexOf("@"); i >= 0; i = text.indexOf("@", i + 1)) {
    const c = byLen.find((x) => x.name && text.startsWith(x.name, i + 1));
    if (c) out.add(c.id);
  }
  return [...out];
}

/** 바뀐 줄 하나를 넣어요 — 갖고 있는 줄이면 새 모습으로 · 없던 줄(공개된 비밀 주사위)은 **받아 둔 구간 안일 때만** 그 자리에(더 앞의 글은 [지난 글 더 보기]로 받을 때 새 모습으로 와요) */
export function putFix(lines: readonly MsgLine[], more: boolean, l: MsgLine): MsgLine[] {
  const here = lines.some((x) => x.id === l.id) || !more || (lines[0] !== undefined && l.at >= lines[0].at);
  return here ? mergeLines(lines, [l]) : [...lines];
}

/** 고치기 · 지우기 · 공개 버튼을 그릴까(마지막 답은 늘 서버예요) — 그 줄을 말한 캐릭터가 내 것 · 살아 있고 이 방에 있음 · 열린 방 */
export function lineActs(v: PlayView, r: PlayRoom, l: MsgLine, now: number): { edit: boolean; del: "self" | "gm" | null; open: boolean } {
  const no = { edit: false, del: null, open: false };
  if (l.gone || !l.by || v.world.status === "done" || r.done_at) return no;
  const c = l.by === "char" ? v.chars.find((x) => x.id === l.char) : undefined;
  const mine = !!c?.mine && c.body !== "dead" && r.chars.includes(c.id);
  const own = mine && l.kind === "chat";
  return {
    edit: own && (v.gm || now - Date.parse(l.at) <= MSG_EDIT_H * 3600_000),
    // 교환 카드는 GM도 못 지워요(걸려 있는 교환이 카드 없이 남지 않게 — W3-②)
    del: own ? "self" : v.gm && l.kind !== "trade" ? "gm" : null,
    // GM이 시스템 계정으로 굴린 비밀 주사위는 굴린 GM만 열 수 있는데, 누가 굴렸는지는 안 실려 와서 GM 쪽 모두에게 버튼이 보여요(아니면 서버가 거절)
    open: l.kind === "dice" && l.scope !== "room" && (l.by === "char" ? mine : v.gm),
  };
}

/** 교환 카드에서 내가 어느 쪽인가(받는 쪽이 먼저 — 내 캐릭터끼리는 교환이 안 돼서 둘 다일 일은 없어요) · 누를 수 있는 방인가 */
export function tradeSide(v: PlayView, r: PlayRoom, l: MsgLine): { side: "to" | "from" | null; can: boolean } {
  const t = l.trade;
  if (!t || l.gone) return { side: null, can: false };
  const mine = (id: string) => v.chars.some((c) => c.id === id && c.mine);
  const side = mine(t.to.id) ? "to" : mine(t.from.id) ? "from" : null;
  return { side, can: side !== null && !r.done_at && v.world.status !== "done" };
}

/** 대화목록의 차례 — 고정한 방이 고정한 차례로 맨 위, 나머지는 온 그대로(최근 글 순) */
export function pinned<R extends { id: string }>(rooms: readonly R[], pins: readonly string[]): R[] {
  const top = pins.flatMap((id) => rooms.filter((r) => r.id === id));
  return [...top, ...rooms.filter((r) => !pins.includes(r.id))];
}
/** 안 읽은 수의 글 — 많으면 "99+" */
export const unreadText = (n: number): string => (n >= UNREAD.max ? `${UNREAD.max - 1}+` : String(n));
