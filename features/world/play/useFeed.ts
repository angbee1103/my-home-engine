"use client";
/**
 * 방의 글을 들고 있는 곳(W2-① ~ ③) — 처음 쪽 · 지난 글 · 놓친 글 · 바뀐 글 · 보내기. 방을 옮겨 다녀도 이 화면을 떠날 때까지 들고 있어요.
 *
 * 새 글은 실시간으로 와요(hear · 바뀐 줄은 turn). 실시간이 없거나 끊겼을 때는 ① 글을 보낼 때 ② 이 탭으로 돌아올 때 ③ [새 글 보기]를 누를 때만 받아요 — 몇 초마다 묻지 않아요(무료 한도).
 *
 * "어디까지 빠짐없이 받았나"는 두 겹이에요:
 * - base = 서버에서 차례대로 받아 확인한 데까지(모든 갈래) — 놓친 글은 늘 여기부터 다시 받아요
 * - cur  = 그 뒤로 실시간 **채널마다** 이어서 받은 데까지(방 전체 a · GM g · 내 캐릭터 c:번호). 귓속말은 방 채널의 줄과 따로 와서, 한 줄로 세면 빠진 귓속말을 모르고 지나가요
 * 방금 보낸 내 글로 정하면 그 사이에 올라온 남의 글을 건너뛰어요.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Result } from "@/lib/data/types";
import { ticket, w_dice, w_msg_send, w_msgs } from "@/lib/world/data";
import type { DiceAsk } from "@/lib/world/dice";
import { LIVE, MSG_PAGE } from "@/lib/world/limits";
import { settle } from "@/lib/world/live";
import { mergeLines, putFix, sameSend } from "@/lib/world/play";
import type { LineMedia, LiveLine, MsgLine, MsgPage, SpeakAs } from "@/lib/world/types";

export type Feed = { state: "load" | "ok" | "fail" | "gone"; lines: MsgLine[]; more: boolean };
/** 글에 덧붙이는 것 — 받는 캐릭터 · 올린 사진과 영상 */
export type Extra = { to?: string[]; media?: LineMedia[] };
export type Pending = { key: string; room: string; as: SpeakAs; name: string; text: string } & Extra;
const EMPTY: Feed = { state: "load", lines: [], more: false };
/** 방 하나를 어디까지 받았나 */
type Mark = { base: string; cur: Record<string, string>; touch: string | null; heard: string };
type Held = { s: string; x: LiveLine };

const later = (a: string | undefined, b: string | undefined): string => ((a ?? "") > (b ?? "") ? (a ?? "") : (b ?? ""));
const ask = async (room: string, at: Parameters<typeof w_msgs>[1]): Promise<Result<MsgPage> | null> => w_msgs(room, at).catch(() => null);

export function useFeed(onFail: (p: Pending, r: Result<unknown> | null) => void) {
  const [feeds, setFeeds] = useState<Record<string, Feed>>({});
  const [pending, setPending] = useState<Pending[]>([]);
  const marks = useRef(new Map<string, Mark>());
  const busy = useRef(new Map<string, "run" | "again">());
  const keys = useRef(new Map<string, string>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** 지금 실시간으로 이어진 방 */
  const linked = useRef("");
  /** 앞 글이 비어서 기다리는 줄(방마다) */
  const held = useRef(new Map<string, Held[]>());
  const waits = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const w = waits.current;
    return () => w.forEach((t) => clearTimeout(t));
  }, []);
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);

  const put = useCallback((room: string, fn: (f: Feed) => Feed) => setFeeds((a) => ({ ...a, [room]: fn(a[room] ?? EMPTY) })), []);

  /** 받은 답 하나를 넣어요. 답 = 이어서 더 있나(실패면 null) */
  const take = useCallback(
    (room: string, r: Result<MsgPage> | null, whole: boolean): boolean | null => {
      if (!r?.ok) {
        // 못 보는 방이 됐으면(빠짐 · 지워짐) 들고 있던 글도 치워요 · 잠깐의 실패면 보던 글은 그대로
        const gone = r !== null && !r.ok && (r.error === "notfound" || r.error === "forbidden" || r.error === "blocked");
        if (gone) marks.current.delete(room);
        put(room, (f) => (gone ? { ...EMPTY, state: "gone" } : { ...f, state: f.state === "ok" ? "ok" : "fail" }));
        return null;
      }
      const { lines, more, changed, touch } = r.data;
      const m = marks.current.get(room);
      const last = lines[lines.length - 1]?.at ?? m?.base;
      if (last) marks.current.set(room, { base: last, cur: whole ? {} : (m?.cur ?? {}), touch, heard: m?.heard ?? "" });
      put(room, (f) => {
        if (whole) return { state: "ok", lines, more };
        const merged = mergeLines(f.lines, lines);
        return { ...f, state: "ok", lines: changed.reduce((a, l) => putFix(a, f.more, l), merged) };
      });
      return more;
    },
    [put],
  );

  /** 놓친 글 받기(처음이면 마지막 쪽). 답 = 새로 받은 줄 수(실패면 null) */
  const fresh = useCallback(
    async (room: string): Promise<number | null> => {
      if (busy.current.has(room)) {
        busy.current.set(room, "again");
        return 0;
      }
      let n: number | null = 0;
      do {
        busy.current.set(room, "run");
        const m = marks.current.get(room);
        if (!m) {
          const r = await ask(room, null);
          if (take(room, r, true) === null) n = null;
          else n = r!.ok ? r!.data.lines.length : 0;
          continue;
        }
        const had = Object.values(m.cur).reduce(later, m.base); // 이미 실시간으로 본 글은 "새로 받은 수"에 안 세요
        let more: boolean | null = true;
        let stale = false;
        for (let i = 0; more && !stale && i < MSG_PAGE.rounds; i++) {
          const at: Mark = marks.current.get(room)!;
          const r = await ask(room, { after: at.base, touch: at.touch });
          stale = r?.ok === true && r.data.stale;
          more = take(room, r, false);
          if (more === null) n = null;
          else if (n !== null && r!.ok) n += r!.data.lines.filter((l) => l.at > had).length;
        }
        // 놓친 글(바뀐 글)이 너무 많으면 마지막 쪽부터 다시(그 앞은 "지난 글 더 보기"로)
        if (more || stale) take(room, await ask(room, null), true);
      } while (busy.current.get(room) === "again" && n !== null);
      busy.current.delete(room);
      return n;
    },
    [take],
  );

  /** 기다리는 줄 가운데 이제 이어진 것만큼 채널마다 "받은 데까지"를 옮기고, 아직 앞이 빈 것을 돌려줘요 */
  const settleAll = useCallback((m: Mark, list: readonly Held[]): Held[] =>
    [...new Set(list.map((h) => h.s))].flatMap((s) => {
      const r = settle(later(m.base, m.cur[s]), list.filter((h) => h.s === s).map((h) => h.x));
      if (r.cursor) m.cur[s] = r.cursor;
      return r.held.map((x) => ({ s, x }));
    }), []);

  /** 실시간으로 온 줄 하나(s = 온 채널) — 붙이고, 그 채널의 앞 줄이 비었으면 잠깐(LIVE.gapMs) 기다렸다 그래도 비어 있을 때만 놓친 글을 받아요 */
  const hear = useCallback(
    (room: string, s: string, got: LiveLine) => {
      const l = got.l;
      // 보내는 중이던 내 말풍선은 진짜 줄이 오면 자리를 내줘요(답보다 먼저 올 수 있어요)
      setPending((a) => {
        const i = a.findIndex((p) => p.room === room && p.text === l.text && (p.media?.length ?? 0) === l.media.length && p.as.t === l.by && (p.as.t === "char" ? p.as.id === l.char : p.name === l.name));
        return i < 0 ? a : a.filter((_, j) => j !== i);
      });
      // 처음 쪽을 아직 못 받았거나 받는 중이면 붙이지 않고, 받은 뒤에 한 번 더 물어요
      const m = marks.current.get(room);
      if (!m || busy.current.has(room)) return void fresh(room);
      put(room, (f) => (f.state === "ok" ? { ...f, lines: mergeLines(f.lines, [l]) } : f));
      const left = settleAll(m, [...(held.current.get(room) ?? []), { s, x: got }]);
      held.current.set(room, left);
      if (!left.length || waits.current.has(room)) return;
      const look = () => {
        waits.current.delete(room);
        const now = marks.current.get(room);
        const still = now ? settleAll(now, held.current.get(room) ?? []) : [];
        held.current.delete(room);
        if (still.length) void fresh(room);
      };
      waits.current.set(room, setTimeout(look, LIVE.gapMs));
    },
    [put, fresh, settleAll],
  );
  /** 실시간으로 온 "바뀐 줄"(고침 · 지움 · 공개) */
  const turn = useCallback(
    (room: string, l: MsgLine) => {
      const m = marks.current.get(room);
      if (!m || busy.current.has(room)) return void fresh(room);
      m.heard = later(m.heard, l.rev ?? undefined);
      put(room, (f) => (f.state === "ok" ? { ...f, lines: putFix(f.lines, f.more, l) } : f));
    },
    [put, fresh],
  );
  /** 서버가 말한 채널마다의 마지막 줄 · 마지막으로 바뀐 때(출입증을 새로 받을 때) — 다 갖고 있으면 거기까지 확인한 것으로, 하나라도 빠졌으면 놓친 글을 받아요 */
  const upTo = useCallback(
    (room: string, last: Record<string, string | null>, touch: string | null) => {
      const m = marks.current.get(room);
      if (!m) return void fresh(room);
      const lost = Object.entries(last).some(([s, at]) => at !== null && at > later(m.base, m.cur[s]));
      if (lost || (touch !== null && touch > later(m.touch ?? "", m.heard))) return void fresh(room);
      m.base = Object.values(last).reduce<string>((a, b) => later(a, b ?? undefined), m.base);
      m.touch = touch;
    },
    [fresh],
  );
  /** 내가 방금 바꾼 줄을 바로 보여 줘요(진짜 모습은 실시간이나 다시 받기로) */
  const patch = useCallback((room: string, id: string, fn: (l: MsgLine) => MsgLine) => {
    put(room, (f) => ({ ...f, lines: f.lines.map((l) => (l.id === id ? fn(l) : l)) }));
    if (linked.current !== room) void fresh(room);
  }, [put, fresh]);
  const setLinked = useCallback((room: string, on: boolean) => {
    if (on) linked.current = room;
    else if (linked.current === room) linked.current = "";
  }, []);

  const older = useCallback(
    async (room: string, before: string): Promise<boolean> => {
      const r = await ask(room, { before });
      if (!r?.ok) return false;
      put(room, (f) => ({ ...f, lines: mergeLines(f.lines, r.data.lines), more: r.data.more }));
      return true;
    },
    [put],
  );

  /** 보내기 — 말풍선은 바로 흐리게 보이고, 누른 차례대로 하나씩 보내요 */
  const send = useCallback(
    (room: string, as: SpeakAs, name: string, text: string, x: Extra = {}): Promise<boolean> => {
      const more = { ...(x.to ? { to: x.to } : {}), ...(x.media?.length ? { media: x.media.map((m) => m.file) } : {}) };
      const same = sameSend(room, as, text, more);
      const key = keys.current.get(same) ?? ticket();
      keys.current.set(same, key);
      const p: Pending = { key, room, as, name, text, ...x };
      setPending((a) => [...a, p]);
      const job = queue.current.then(async () => {
        const r = await w_msg_send(key, room, as, text, more).catch(() => null);
        if (r === null) {
          // 답을 못 받음 — 닿았을 수도 있어서 번호표를 남겨 둬요(그대로 다시 보내면 한 번만 남아요)
          setPending((a) => a.filter((y) => y !== p));
          fail.current(p, null);
          return false;
        }
        keys.current.delete(same);
        if (!r.ok) {
          setPending((a) => a.filter((y) => y !== p));
          fail.current(p, r);
          return false;
        }
        const line: MsgLine = {
          id: r.data.id, kind: as.t === "char" ? "chat" : "acct", by: as.t, char: as.t === "char" ? as.id : null, name, text, scope: x.to ? "chars" : "room",
          at: r.data.at, edited: false, gone: null, rev: null, to: x.to ?? [], dice: null, trade: null, media: x.media ?? [],
        };
        put(room, (f) => (f.state === "ok" ? { ...f, lines: mergeLines([line], f.lines) } : f));
        setPending((a) => a.filter((y) => y !== p));
        // 이어져 있으면 내 글도 실시간으로 와요 — 따로 묻지 않아요(서버 호출 하나가 줄어요)
        if (linked.current !== room) void fresh(room);
        return true;
      });
      queue.current = job;
      return job;
    },
    [put, fresh],
  );

  /** 주사위 — 값은 서버가 굴려서, 굴린 줄은 실시간이나 다시 받기로 와요. 답 = 서버의 답(못 받았으면 null) */
  const roll = useCallback(
    (room: string, as: SpeakAs, what: DiceAsk, secret: boolean) => {
      const job = queue.current.then(async () => {
        const r = await w_dice(room, as, what, secret).catch(() => null);
        if (r?.ok && linked.current !== room) await fresh(room);
        return r;
      });
      queue.current = job;
      return job;
    },
    [fresh],
  );

  return { feeds, pending, fresh, older, send, roll, hear, turn, upTo, patch, setLinked };
}
