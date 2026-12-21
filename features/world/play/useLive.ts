"use client";
/** 지금 연 방 하나와 실시간으로 이어요(W2-②) — 탭이 뒤로 가면 조금 뒤 끊고, 돌아오면 다시 이어요. 방을 옮기면 앞 방은 끊어요 */
import { useCallback, useEffect, useRef, useState } from "react";
import { w_rt_token } from "@/lib/world/data";
import { LIVE } from "@/lib/world/limits";
import { typingIn, typingOut } from "@/lib/world/live";
import type { FaceNews, LiveLine, MsgLine } from "@/lib/world/types";
import { startLink, type LinkState } from "./liveLink";
import { openWire } from "./wire";

type On = {
  state: (room: string, on: boolean) => void;
  joined: (room: string) => void;
  last: (room: string, marks: Record<string, string | null>, touch: string | null) => void;
  line: (room: string, stream: string, l: LiveLine) => void;
  fix: (room: string, l: MsgLine) => void;
  /** 다른 방에 새 글이 왔어요(방 번호) */
  bump: (other: string) => void;
  /** 캐릭터의 겉(막대 · 장착)이 바뀌었어요 */
  faces: (news: FaceNews[]) => void;
  room: () => void;
  gone: (room: string) => void;
};

/** room = 빈 글자면 안 이어요(완료한 방 · 완결 세계 · 방 없음) */
export function useLive(room: string, on: On) {
  const [now, setNow] = useState<{ room: string; state: LinkState; chars: string[] }>({ room: "", state: "off", chars: [] });
  const cb = useRef(on);
  useEffect(() => {
    cb.current = on;
  }, [on]);
  const out = useRef<ReturnType<typeof typingOut> | null>(null);

  useEffect(() => {
    if (!room) return;
    const typed = typingIn((chars) => setNow((n) => (n.room === room ? { ...n, chars } : n)));
    const link = startLink({
      pass: () => w_rt_token(room),
      open: openWire,
      state: (state) => {
        cb.current.state(room, state === "on");
        if (state !== "on") typed.clear();
        setNow((n) => ({ room, state, chars: n.room === room ? n.chars : [] }));
      },
      joined: () => cb.current.joined(room),
      last: (marks, touch) => cb.current.last(room, marks, touch),
      line: (stream, l) => {
        if (l.l.char && l.l.kind === "chat") typed.off(l.l.char);
        cb.current.line(room, stream, l);
      },
      fix: (l) => cb.current.fix(room, l),
      bump: (other) => cb.current.bump(other),
      typing: typed.got,
      faces: (n) => cb.current.faces(n),
      room: () => cb.current.room(),
      gone: () => cb.current.gone(room),
    });
    const mine = typingOut(link.say);
    out.current = mine;

    let hid = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seen = () => {
      if (document.visibilityState === "hidden") {
        mine.stop();
        hid = Date.now();
        timer = setTimeout(link.sleep, LIVE.hideSec * 1000);
        return;
      }
      clearTimeout(timer);
      // 기기가 잠든 동안에는 시계도 멈춰요 — 오래 자리를 비웠으면 이어진 것처럼 보여도 새로 이어요
      link.wake(hid > 0 && Date.now() - hid > LIVE.hideSec * 1000);
    };
    const online = () => link.wake(true);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", online);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", online);
      clearTimeout(timer);
      mine.stop();
      out.current = null;
      typed.clear();
      link.stop();
      cb.current.state(room, false);
    };
  }, [room]);

  const write = useCallback((c: string, text: string) => out.current?.write(c, text), []);
  const sent = useCallback(() => out.current?.sent(), []);
  const mine = now.room === room;
  return { state: mine ? now.state : room ? ("wait" as const) : ("off" as const), chars: mine ? now.chars : [], write, sent };
}
