"use client";

/**
 * 브금 플레이어 — 홈 전체에 **하나만** 있어요(D4 6장 · 11장 15번 · 23 문서 2장 8번).
 *
 * - 맨 바깥 틀(app/providers.tsx)에 있어서 화면을 옮겨도 플레이어를 새로 만들지 않아요 → 브금이 안 끊겨요.
 * - 한 번에 한 곡: 글 브금 > 홈 브금. 글 브금이 있는 글에 들어가면 홈 브금은 그 자리(곡 · 초)를 기억해 두고 멈췄다가,
 *   글에서 나오면 이어서 나와요(글 쪽은 `useBgm().requestPost(주소)` — F7에서 씀).
 * - 메뉴줄 ♪ · 소리 메뉴 · 브금 플레이어 위젯(F18)은 모두 이 플레이어 하나의 손잡이예요.
 * - 처음 들어왔을 때는 멈춘 모습이에요. 브라우저가 무엇을 누르기 전에는 소리를 막아서, **처음 누른 뒤부터** 나와요.
 * - "브금 끄기"(이 기기에서만 — lib/shell/device.ts)를 켜면 멈추고, 유튜브 스크립트도 처음부터 안 불러요.
 * - 유튜브 플레이어 틀은 평소에는 화면 밖에 있고, 소리 메뉴(또는 브금 위젯)가 "자리"를 내주면 그 자리에 보여요(BgmStage).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BGM_READY_WAIT_SEC } from "@/lib/config/limits";
import { useDevicePref } from "@/lib/shell/device";
import type { ThemeRow } from "@/lib/data/types";
import { loadYouTubeApi, YT_HOST, YT_STATE, type YTPlayer } from "./youtubeApi";
import { configure, loadInto, toTrack, type BgmApi, type BgmRep, type BgmStatus, type Pos, type Track, type WorldReq } from "./bgmTrack";
import { BgmStage } from "./BgmStage";

/** 플레이어의 형 · 곡 다루기는 bgmTrack.ts에, 유튜브 틀이 사는 곳은 BgmStage.tsx에(한 파일 500줄 안팎 — F23 가-10) */
export type { BgmApi, BgmPeek, BgmRep, BgmStatus } from "./bgmTrack";

const Ctx = createContext<BgmApi | null>(null);

/** 브금 플레이어가 없는 곳(시험 화면 · 잘린 틀)에서도 부를 수 있게 — 없으면 null */
export function useBgmOrNull(): BgmApi | null {
  return useContext(Ctx);
}

export function useBgm(): BgmApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBgm은 BgmProvider 안에서만 써요");
  return v;
}

export function BgmProvider({ home, children }: { home: ThemeRow["bgm"] | null; children: ReactNode }) {
  const off = useDevicePref("bgmOff");
  const [armed, setArmed] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [postUrl, setPostUrl] = useState<string | null>(null);
  /** 세계 안(플레이 화면)에 있는 동안의 세계 브금 — null = 세계 밖 */
  const [worldReq, setWorldReq] = useState<WorldReq | null>(null);
  /** 플레이어가 알려 준 상태(콜백에서만 바꿔요) */
  const [yt, setYt] = useState<"idle" | "playing" | "paused">("idle");
  /**
   * 못 불러온 곡(그 곡의 key에 붙여 둬요 — 주소가 바뀌면 저절로 풀려요) · code = 유튜브 오류 번호
   * (2 주소 값이 틀림 · 5 이 브라우저에서 못 틂 · 100 없거나 비공개 · 101 · 150 다른 사이트에서 틀 수 없게 막음 · -1 유튜브 스크립트를 못 받음)
   */
  const [err, setErr] = useState<{ key: string; code: number } | null>(null);
  const [ready, setReady] = useState(false);
  /** 곡 이름은 그 곡(track key)에 붙여 둬요 — 곡이 바뀌면 옛 이름이 안 보이게 */
  const [titled, setTitled] = useState<{ key: string; title: string } | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  /** 플레이어 만들기를 다시 해 보는 번호 — 유튜브 스크립트를 못 불러왔을 때 재생을 다시 누르면 올라가요(F18 ① 확인) */
  const [attempt, setAttempt] = useState(0);
  const attemptRef = useRef(0);
  useEffect(() => {
    attemptRef.current = attempt;
  }, [attempt]);
  /** 반복 없이 다 듣고 끝난 곡(누르기로 다시 틀지 않으려고) */
  const endedRef = useRef(false);
  /** 플리에서 잇달아 못 튼 곡 수(못 트는 곡은 건너뛰되, 다 못 틀면 멈춤) */
  const errRun = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  /** 이 화면에서만 바꾼 반복 · 섞기(위젯 단추) — null이면 테마 값 */
  const [repOver, setRepOver] = useState<BgmRep | null>(null);
  const [shufOver, setShufOver] = useState<boolean | null>(null);
  const knownRef = useRef<Record<string, { title: string; author: string }>>({});

  const homeBase = useMemo(() => toTrack("home", home?.url, home ?? undefined), [home]);
  const homeTrack = useMemo(
    () => (homeBase ? { ...homeBase, rep: repOver ?? homeBase.rep, start: shufOver === null ? homeBase.start : shufOver ? "rand" : "first" } : null),
    [homeBase, repOver, shufOver],
  );
  const postTrack = useMemo(() => toTrack("post", postUrl), [postUrl]);
  const worldUrl = worldReq?.url ?? null;
  const worldVol = worldReq?.vol ?? 60;
  // 영상 하나면 끝나면 처음부터(유튜브의 setLoop는 플리에만 먹어요 — 시험용 홈에서 찾음 2026-12-19) · 플리는 한 바퀴 돌면 처음으로
  const worldTrack = useMemo(() => {
    const t = worldUrl ? toTrack("world", worldUrl, { vol: worldVol }) : null;
    return t && t.src.kind === "video" ? { ...t, rep: "one" as const } : t;
  }, [worldUrl, worldVol]);
  // 세계 안이면 홈 브금 대신 세계 브금(조용함이어도 홈 브금은 안 틀어요) · 글 브금이 있으면 그것이 먼저
  const active = postTrack ?? (worldReq ? worldTrack : homeTrack);
  const source: BgmApi["source"] = postTrack ? "post" : worldReq ? (worldTrack ? "world" : null) : homeTrack ? "home" : null;
  const want = !!active && armed && !off && !userPaused;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const creatingRef = useRef(false);
  const readyRef = useRef(false);
  /** 플리를 그 곡부터(주소에 영상 번호도 있을 때) — 플리가 들어온 뒤 한 번 그 곡으로 옮겨요 */
  const firstRef = useRef<string | null>(null);
  /**
   * "처음 들어왔을 때: 아무 곡이나"(start = rand) — 플리를 새로 넣으면 처음 틀 때 한 번 아무 곡으로 건너뛰어요.
   * 유튜브의 setShuffle은 "다음 곡부터" 섞어서, 첫 곡은 늘 1번이었어요(2026-12-07 "매번 첫 곡부터 차례대로").
   */
  const randRef = useRef(false);
  /** 섞기를 플리가 들어온 뒤 한 번 더 걸어요(넣기 전에 건 섞기는 유튜브가 잊어요) */
  const shufRef = useRef(false);
  /** 방금 튼 곡(같은 곡이 바로 다음 칸에 또 있으면 한 번 더 틀지 않으려고 — 2026-12-07 "첫 곡을 두 번") */
  const lastRef = useRef<{ vid: string; index: number } | null>(null);
  /** 새로 만든 플레이어가 준비되면 이어서 들 자리(글에서 나와 홈 브금으로 돌아갈 때) */
  const pendingPosRef = useRef<Pos | null>(null);
  const loadedKeyRef = useRef<string | null>(null);
  /** 홈 브금을 떠날 때의 자리 — 그 곡(key)으로 돌아올 때만 이어 들어요(테마를 바꿔 다른 플리가 되면 처음부터) */
  const homePosRef = useRef<{ key: string; pos: Pos } | null>(null);
  const activeRef = useRef(active);
  const wantRef = useRef(want);

  /**
   * 세계 브금 바꾸기 — "천천히"면 지금 곡의 소리를 fadeMs 동안 줄인 뒤 바꿔요(새 곡은 정한 소리 크기로 시작).
   * 같은 곡이면(소리 크기 · 이름만 바뀜) 바로. 움직임 줄이기와는 상관없어요(소리라서)
   */
  const fadeTimer = useRef<number | null>(null);
  const fadeTo = useCallback((w: WorldReq, put: (w: WorldReq) => void) => {
    if (fadeTimer.current !== null) {
      window.clearInterval(fadeTimer.current);
      fadeTimer.current = null;
    }
    const p = playerRef.current;
    const t = activeRef.current;
    const sameSong = !!t && !!w.url && t.key === `world:${w.url}`;
    if (w.fade === "now" || sameSong || !p || !readyRef.current || !t || !wantRef.current) return put(w);
    const steps = 10;
    let i = 0;
    fadeTimer.current = window.setInterval(() => {
      i += 1;
      try {
        p.setVolume(Math.round(t.vol * (1 - i / steps)));
      } catch {
        /* 플레이어가 바뀌었으면 그대로 */
      }
      if (i >= steps) {
        window.clearInterval(fadeTimer.current!);
        fadeTimer.current = null;
        put(w);
      }
    }, Math.max(20, w.fadeMs / steps));
  }, []);
  useEffect(
    () => () => {
      if (fadeTimer.current !== null) window.clearInterval(fadeTimer.current);
    },
    [],
  );

  // 콜백(유튜브 이벤트)이 늘 지금 값을 보게 — 다른 효과보다 먼저 돌아요
  useEffect(() => {
    activeRef.current = active;
    wantRef.current = want;
  });

  /** 플레이어를 버려요(준비가 안 되는 플레이어 · 다시 만들기 전) */
  const dropPlayer = useCallback(() => {
    const p = playerRef.current;
    playerRef.current = null;
    readyRef.current = false;
    loadedKeyRef.current = null;
    try {
      p?.destroy();
    } catch {
      /* 이미 사라짐 */
    }
    hostRef.current?.replaceChildren();
    setReady(false);
  }, []);

  /** 곡 · 플리 넣기 — 주소에 플리와 영상 번호가 같이 있으면 플리가 들어온 뒤 그 곡으로 옮겨요(firstRef) */
  const load = useCallback((p: YTPlayer, t: Track, play: boolean, pos?: Pos) => {
    loadInto(p, t, play, pos);
    endedRef.current = false;
    firstRef.current = !pos && t.src.kind === "playlist" ? t.src.first : null;
    randRef.current = !pos && t.src.kind === "playlist" && !t.src.first && t.start === "rand";
    shufRef.current = t.src.kind === "playlist" && t.start === "rand";
    lastRef.current = null;
  }, []);

  // 처음 누른 때 — 그 뒤부터 소리가 나요(브라우저의 자동 재생 막기). 페이지를 새로 열면 다시 기다려요
  useEffect(() => {
    const on = () => setArmed(true);
    window.addEventListener("pointerdown", on, { capture: true, once: true });
    window.addEventListener("keydown", on, { capture: true, once: true });
    return () => {
      window.removeEventListener("pointerdown", on, { capture: true });
      window.removeEventListener("keydown", on, { capture: true });
    };
  }, []);

  const onState = useCallback((code: number) => {
    const p = playerRef.current;
    const t = activeRef.current;
    if (!p) return;
    const first = firstRef.current;
    if (first && (code === YT_STATE.playing || code === YT_STATE.cued)) {
      try {
        const list = p.getPlaylist?.() ?? [];
        const at = list.indexOf(first);
        if (list.length) firstRef.current = null;
        if (at > 0 && p.getPlaylistIndex?.() !== at && wantRef.current) {
          p.playVideoAt(at);
          return;
        }
      } catch {
        firstRef.current = null;
      }
    }
    // 아무 곡이나 · 아직 틀기 전(올려만 둔 때): 아무 칸으로 다시 올려 둬요 — 첫 곡이 잠깐 나오지 않게
    if (randRef.current && code === YT_STATE.cued && t?.src.kind === "playlist") {
      try {
        const n = p.getPlaylist?.()?.length ?? 0;
        if (n > 1) {
          randRef.current = false;
          p.cuePlaylist({ listType: "playlist", list: t.src.list, index: Math.floor(Math.random() * n), startSeconds: 0 });
          return;
        }
      } catch {
        /* 틀 때 다시 해 봐요 */
      }
    }
    if (code === YT_STATE.playing) {
      const data = p.getVideoData?.() ?? {};
      if (shufRef.current) {
        shufRef.current = false;
        try {
          p.setShuffle(true);
        } catch {
          /* 그대로 */
        }
      }
      // 아무 곡이나: 처음 틀 때 한 번 — 섞기를 다시 걸고(플리가 들어온 뒤라야 먹어요) 아무 칸으로
      if (randRef.current) {
        randRef.current = false;
        try {
          const n = p.getPlaylist?.()?.length ?? 0;
          if (n > 1) {
            const at = Math.floor(Math.random() * n);
            if (at !== (p.getPlaylistIndex?.() ?? 0)) {
              p.playVideoAt(at);
              return;
            }
          }
        } catch {
          /* 플리를 못 읽으면 그대로 */
        }
      }
      // 같은 곡이 바로 다음 칸에 또 있으면(유튜브가 첫 곡을 한 번 더 넣는 일) 한 번 더 틀지 않고 다음 곡으로
      try {
        const idx = p.getPlaylistIndex?.() ?? -1;
        const last = lastRef.current;
        if (data.video_id && last && idx === last.index + 1 && data.video_id === last.vid && t?.rep !== "one") {
          lastRef.current = { vid: data.video_id, index: idx };
          p.nextVideo();
          return;
        }
        if (data.video_id) lastRef.current = { vid: data.video_id, index: idx };
      } catch {
        /* 그대로 */
      }
      if (t && data.video_id && t.skip.includes(data.video_id)) {
        p.nextVideo(); // 빼 둔 곡은 건너뛰어요(8-9)
        return;
      }
      errRun.current = 0;
      setErr(null);
      if (loadedKeyRef.current && data.title) setTitled({ key: loadedKeyRef.current, title: data.title });
      if (data.video_id && data.title) knownRef.current[data.video_id] = { title: data.title, author: data.author ?? "" };
      endedRef.current = false;
      setYt("playing");
      if (!wantRef.current) p.pauseVideo();
    } else if (code === YT_STATE.ended) {
      // 한 곡 반복 · 곡이 하나뿐인데 "전체 반복"이면 처음부터 다시(유튜브의 setLoop는 플리에만 먹어요 — 시험용 홈에서 찾음 2026-12-19)
      if (t?.rep === "one" || (t?.rep === "all" && t.src.kind === "video")) {
        p.seekTo(0, true);
        p.playVideo();
      } else {
        endedRef.current = true;
        setYt("paused");
      }
    } else if (code === YT_STATE.paused || code === YT_STATE.cued) {
      setYt("paused");
    }
  }, []);

  // 못 트는 곡(지운 영상 · 퍼가기를 막은 영상 등): 플리면 다음 곡으로 넘어가고, 플리를 한 바퀴 돌아도 못 틀면 멈춰요
  const onErr = useCallback((p: YTPlayer, code: number) => {
    const t = activeRef.current;
    let len = 1;
    try {
      len = Math.max(1, p.getPlaylist?.()?.length ?? 1);
    } catch {
      len = 1;
    }
    if (t?.src.kind === "playlist" && errRun.current < len) {
      errRun.current += 1;
      try {
        p.nextVideo();
        return;
      } catch {
        /* 아래로 */
      }
    }
    const key = loadedKeyRef.current ?? activeRef.current?.key;
    if (key) setErr({ key, code });
  }, []);

  // 플레이어 만들기 — 처음으로 소리를 낼 때 한 번
  // (주소가 바뀌거나 재생을 다시 누르면(attempt) 아직 플레이어가 없을 때 다시 해 봐요 — 스크립트를 한 번 못 불러오면
  //  테마를 바꿨다 돌아와야만 다시 불러오던 것을 고침 · 확인 23-F18 6장)
  useEffect(() => {
    if (!want || playerRef.current || creatingRef.current) return;
    if (!hostRef.current || !activeRef.current) return;
    creatingRef.current = true;
    const mine = attemptRef.current;
    // 불러오는 동안 값이 바뀌어도(멈춤 · 주소) 버리지 않고, 다 불러온 때의 곡으로 만들어요
    // (예전에는 그사이 효과가 다시 돌면 만들기를 버렸고, 이미 "만드는 중"이라 다시 만들지도 않아 멈춰 있었어요)
    loadYouTubeApi()
      .then((YT) => {
        const host = hostRef.current;
        if (!mountedRef.current || playerRef.current || !host || !activeRef.current) return;
        const mount = document.createElement("div");
        host.replaceChildren(mount);
        // 플리 · 곡은 만들 때 넣지 않고, 빈 플레이어가 준비된 뒤에 넣어요(loadInto).
        // 만들 때 플리 번호를 넘기면(playerVars list) 플리를 못 알아듣고 실패하다가, 곡 하나로 플레이어를 만든 뒤 플리를 넣으면
        // 그제야 되던 것을 고침(확인 23-F18 8장 — "이미 있는 플레이어에 플리 넣기"가 되는 길이라 늘 그 길로).
        const vars: Record<string, string | number> = { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, fs: 0, iv_load_policy: 3 };
        readyRef.current = false;
        const made: YTPlayer = new YT.Player(mount, {
          host: YT_HOST,
          width: "100%",
          height: "100%",
          playerVars: vars,
          events: {
            onReady: (e) => {
              if (playerRef.current !== made) return;
              readyRef.current = true;
              const now = activeRef.current;
              if (now) {
                load(e.target, now, wantRef.current, pendingPosRef.current ?? undefined);
                pendingPosRef.current = null;
                configure(e.target, now);
                loadedKeyRef.current = now.key;
              } else loadedKeyRef.current = null;
              setReady(true);
              if (!wantRef.current) setYt("paused");
            },
            onStateChange: (e) => onState(e.data),
            onError: (e) => onErr(e.target, e.data),
          },
        });
        playerRef.current = made;
        // 유튜브가 준비됐다고 끝내 알려 주지 않으면 이 플레이어를 버리고 "못 불러왔어요"로(다시 불러오기를 누르면 새로 만들어요)
        window.setTimeout(() => {
          if (playerRef.current !== made || readyRef.current) return;
          dropPlayer();
          const key = activeRef.current?.key;
          if (mountedRef.current && key) setErr({ key, code: -2 });
        }, BGM_READY_WAIT_SEC * 1000);
      })
      .catch(() => {
        if (!mountedRef.current) return;
        // 받는 사이에 다시 불러오기를 눌렀으면 한 번 더 해 봐요
        if (attemptRef.current !== mine) return setAttempt((n) => n + 1);
        const key = activeRef.current?.key;
        if (key) setErr({ key, code: -1 });
      })
      .finally(() => {
        creatingRef.current = false;
      });
  }, [want, onState, onErr, attempt, active?.key, dropPlayer, load]);

  // 곡 바꾸기(홈 ↔ 글 · 테마를 바꿔 다른 플리)
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ready) return;
    if (!active) {
      // 조용한 세계에 들어가도 홈 브금의 자리를 기억해요(나오면 그 자리부터 — D6b 14장)
      if (loadedKeyRef.current?.startsWith("home:")) {
        try {
          homePosRef.current = { key: loadedKeyRef.current, pos: { index: Math.max(0, p.getPlaylistIndex?.() ?? 0), time: p.getCurrentTime?.() ?? 0 } };
        } catch {
          homePosRef.current = null;
        }
      }
      p.pauseVideo();
      loadedKeyRef.current = null;
      return;
    }
    if (loadedKeyRef.current === active.key) return;
    const wasHome = loadedKeyRef.current?.startsWith("home:") ?? false;
    if (wasHome && source !== "home") {
      try {
        homePosRef.current = { key: loadedKeyRef.current!, pos: { index: Math.max(0, p.getPlaylistIndex?.() ?? 0), time: p.getCurrentTime?.() ?? 0 } };
      } catch {
        homePosRef.current = null;
      }
    }
    const resume = source === "home" && homeTrack && active.key === homeTrack.key && homePosRef.current?.key === active.key ? homePosRef.current.pos : undefined;
    if (source === "home") homePosRef.current = null;
    // 다른 곡 · 플리로 바꿀 때는 플레이어를 새로 만들어 넣어요(확인 23-F18 9장).
    // 이미 플리가 든 플레이어에 다른 플리를 넣으면 진짜 유튜브에서 앞 플리가 그대로 남는 일이 있어서(테마마다 브금이 같게 들림),
    // 늘 "빈 플레이어를 만든 뒤 넣기"(8장에서 되는 것을 확인한 길) 하나로만 해요. 자리(곡 · 초)는 새 플레이어에 그대로 넘겨요.
    pendingPosRef.current = resume ?? null;
    dropPlayer();
    setAttempt((n) => n + 1);
  }, [active, source, homeTrack, ready, dropPlayer]);

  // 반복 · 섞기를 이 화면에서 바꾸면 플레이어에도(곡은 그대로)
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ready || !active) return;
    configure(p, active);
  }, [active, ready]);

  // 틀고 · 멈추기
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ready || !active) return;
    if (want) p.playVideo();
    else p.pauseVideo();
  }, [want, active, ready]);

  // 틀어야 하는데 안 나올 때 — 화면 어디든 다음에 누르는 순간 바로 틀어요(시험용 홈에서 찾음 2026-12-19 · 아이폰 · 아이패드 사파리).
  // 사파리는 "누른 그 순간"에 부른 재생만 소리를 내줘요. 플레이어는 누른 뒤에 만들어져서(누르기 전에는 유튜브에 아무것도 안 보내려고 — F5)
  // 처음 재생이 막히고, 곡을 바꾸며 새로 만든 플레이어(홈 ↔ 글 · 세계)도 막혀요. 그래서 막힌 동안에는 누르는 순간마다 재생을 다시 불러요.
  // 다 듣고 끝난 곡(반복 안 함) · 사람이 멈춘 곡은 다시 틀지 않아요.
  const ytRef = useRef(yt);
  useEffect(() => {
    ytRef.current = yt;
  });
  const stuck = want && ready && yt !== "playing";
  useEffect(() => {
    if (!stuck) return;
    const go = () => {
      const p = playerRef.current;
      if (!p || !readyRef.current || !wantRef.current || ytRef.current === "playing" || endedRef.current) return;
      try {
        p.playVideo();
      } catch {
        /* 상태 변화 때 다시 */
      }
    };
    const kinds = ["touchend", "click", "keydown"] as const;
    for (const k of kinds) window.addEventListener(k, go, { capture: true });
    return () => {
      for (const k of kinds) window.removeEventListener(k, go, { capture: true });
    };
  }, [stuck]);

  // 다 끝날 때 플레이어 정리
  useEffect(
    () => () => {
      try {
        playerRef.current?.destroy();
      } catch {
        /* 이미 사라짐 */
      }
      playerRef.current = null;
    },
    [],
  );

  const failed = !!active && err?.key === active.key;
  const status: BgmStatus = !active ? "none" : failed ? "error" : !ready ? (want ? "loading" : "waiting") : yt === "playing" ? "playing" : "paused";
  const title = source === "world" && worldReq?.title ? worldReq.title : active && titled?.key === active.key ? titled.title : null;

  /**
   * 다시 불러오기(F18 ① 확인 7장) — [불러오기](같은 주소여도) · 못 불러온 뒤 재생을 누를 때.
   * 플레이어가 없으면 만들기를 다시 해 보고, 있으면 지금 곡(플리)을 처음부터 다시 넣어 틀어요. 누른 것이니 바로 소리가 나요.
   */
  const reload = useCallback(() => {
    setArmed(true);
    setUserPaused(false);
    setErr(null);
    errRun.current = 0;
    const p = playerRef.current;
    const t = activeRef.current;
    if (!p || !readyRef.current) {
      // 플레이어가 없거나 준비가 안 된 채 멈춰 있으면 새로 만들어요
      if (p && !creatingRef.current) dropPlayer();
      setAttempt((n) => n + 1);
      return;
    }
    if (!t) return;
    try {
      load(p, t, true);
      configure(p, t);
      loadedKeyRef.current = t.key;
    } catch {
      /* 상태 변화 때 다시 */
    }
  }, [dropPlayer, load]);

  const api = useMemo<BgmApi>(
    () => ({
      status,
      title,
      source,
      off,
      play: () => {
        if (failed) return reload();
        setArmed(true);
        setUserPaused(false);
        const p = playerRef.current;
        try {
          if (p && ready) p.playVideo();
        } catch {
          /* 상태 변화 때 다시 */
        }
      },
      reload,
      errCode: failed ? err!.code : null,
      pause: () => setUserPaused(true),
      next: () => playerRef.current?.nextVideo(),
      prev: () => playerRef.current?.previousVideo(),
      requestPost: (url: string) => {
        setPostUrl(url);
        return () => setPostUrl((cur) => (cur === url ? null : cur));
      },
      requestWorld: (w: WorldReq) => {
        fadeTo(w, setWorldReq);
        return () => setWorldReq(null);
      },
      registerSlot: setSlot,
      slot,
      peek: () => {
        const p = playerRef.current;
        if (!p || !ready) return null;
        try {
          const data = p.getVideoData?.() ?? {};
          return {
            time: Math.max(0, p.getCurrentTime?.() ?? 0),
            duration: Math.max(0, p.getDuration?.() ?? 0),
            index: Math.max(0, p.getPlaylistIndex?.() ?? 0),
            list: [...(p.getPlaylist?.() ?? (data.video_id ? [data.video_id] : []))],
            videoId: data.video_id ?? null,
            author: data.author ?? null,
            known: { ...knownRef.current },
          };
        } catch {
          return null;
        }
      },
      playAt: (index: number) => {
        setArmed(true);
        setUserPaused(false);
        const p = playerRef.current;
        if (p && ready) p.playVideoAt(index);
      },
      seek: (sec: number) => playerRef.current?.seekTo(Math.max(0, sec), true),
      rep: active?.rep ?? "all",
      setRep: (r: BgmRep) => setRepOver(r),
      shuffle: (active?.start ?? "first") === "rand",
      setShuffle: (on: boolean) => setShufOver(on),
    }),
    [status, title, source, off, slot, ready, active, failed, err, reload, fadeTo],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <BgmStage hostRef={hostRef} slot={slot} />
    </Ctx.Provider>
  );
}
