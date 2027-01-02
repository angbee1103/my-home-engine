"use client";

/**
 * 플레이 화면(시안 10-9 PC 세 칸 · 10-10 폰) — 왼쪽 대화목록 · 가운데 대화 · 오른쪽 상태.
 * 폰: 가운데만 보이고, 대화목록은 왼쪽에서 열려요 · 상태는 아래 탭. 고르는 방은 주소의 ?r=에 남아요(새로 열어도 · 주소를 보내도 그 방).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "@/components/common/Link";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { nextEnd, withFaces } from "@/lib/world/bagView";
import { LIVE, MSG_PAGE } from "@/lib/world/limits";
import { badgeOf, pickRoom } from "@/lib/world/play";
import { dayLabel } from "@/lib/world/day";
import { whyText } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import { KT } from "@/lib/world/textCraft";
import { w_pref_set } from "@/lib/world/data";
import type { FaceNews, PlayPrefs, PlayRoom, PlayView, PrefPatch } from "@/lib/world/types";
import { BellButton } from "@/features/notify/BellButton";
import { useNarrow } from "@/lib/shell/useNarrow";
import { CursorFx } from "@/components/effects/CursorFx";
import { ScreenFx } from "@/components/effects/ScreenFx";
import { useCursorAt } from "@/lib/shell/cursorRest";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import { backdropOf, colorsOf, toneOf } from "@/lib/world/design";
import { ST } from "@/lib/world/textSet";
import { Backdrop } from "../Backdrop";
import { introHref } from "../ToList";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { CharPop } from "./CharPop";
import { readDraft, saveDraft } from "./draft";
import lineCss from "./lines.module.css";
import { lookOf } from "./look";
import { MakeRoom } from "./MakeRoom";
import { MapPane } from "./MapPane";
import styles from "./play.module.css";
import { PrefsDialog } from "./PrefsDialog";
import { SysPane, anySys, type SysAt, type SysFac } from "./SysPane";
import type { BaseCard } from "@/lib/world/flowCards";
import { useDue } from "./useDue";
import { RoomList, type ListTab } from "./RoomList";
import { StatusPane } from "./StatusPane";
import { pairMeOf } from "./PairBar";
import { Talk } from "./Talk";
import { useFeed } from "./useFeed";
import { useSysBadge } from "./useSysBadge";
import { useLive } from "./useLive";
import { useSeen } from "./useSeen";
import { usePhoneBox } from "./usePhoneBox";
import { SoundButton } from "./SoundButton";
import { useWorldBgm } from "./useWorldBgm";
import { GmModeContext } from "./gmMode";

export function PlayScreen({ v: got, reload: load }: { v: PlayView; reload: () => Promise<void> }) {
  // 실시간 · 내 행동으로 바뀐 캐릭터의 겉(막대 · 장착)을 받은 자료 위에 얹어요 — 자료를 새로 받으면 그것이 새것이에요
  const [faces, setFaces] = useState<{ of: PlayView; m: ReadonlyMap<string, FaceNews> }>({ of: got, m: new Map() });
  const [turns, setTurns] = useState<Record<string, number>>({});
  /** 화면의 자료를 새로 — 보고 있는 가방 속도 같이(다른 방에 있거나 끊긴 동안에는 겉의 소식이 안 왔을 수 있어서) */
  const [round, setRound] = useState(0);
  // GM 모드(시스템 계정으로 말할 때만 GM 도구 — gmMode.tsx). 대화창이 정하고 상태 칸 · 지도 탭이 읽어요
  const [gmOn, setGmOn] = useState(true);
  const gmMode = useMemo(() => ({ on: gmOn, set: setGmOn }), [gmOn]);
  const reload = useCallback(async () => {
    setRound((n) => n + 1);
    await load();
  }, [load]);
  // 페어를 맺는 내 캐릭터 — 상태 칸에서 마지막에 보던 내 캐릭터(멤버 목록과 프로필 창이 같이 써요)
  const [mineAt, setMineAt] = useState("");
  const gotAt = useRef(0);
  useEffect(() => {
    gotAt.current = Date.now();
  }, [got]);
  const v = useMemo(() => (faces.of === got && faces.m.size ? { ...got, chars: withFaces(got.chars, faces.m) } : got), [got, faces]);
  const pairMe = pairMeOf(v, v.gm && gmOn, mineAt);
  const putFaces = useCallback((news: FaceNews[]) => setFaces((f) => ({ of: got, m: new Map([...(f.of === got ? f.m : []), ...news.map((n): [string, FaceNews] => [n.id, n])]) })), [got]);
  const hearFaces = useCallback(
    (news: FaceNews[]) => {
      putFaces(news);
      setTurns((t) => ({ ...t, ...Object.fromEntries(news.map((n) => [n.id, (t[n.id] ?? 0) + 1])) }));
    },
    [putFaces],
  );
  // 시간으로 끝나는 버프 · 장비가 있으면 그때 한 번 새로(올라간 스탯이 누구에게나 보여서 화면 전체를)
  const end = nextEnd(v.chars);
  useEffect(() => {
    const wait = end === null ? Infinity : Math.max(1000, end - Date.now() + 500);
    if (wait > 86_400_000) return;
    const t = setTimeout(() => void reload(), wait);
    return () => clearTimeout(t);
  }, [end, reload]);
  const [who, setWho] = useState("");
  const toast = useToast();
  const qc = useQueryClient();
  const box = useRef<HTMLElement>(null);
  usePhoneBox(box);
  const want = useQueryParam("r");
  const room = pickRoom(v, want);
  const id = room?.id ?? "";
  const badge = useSysBadge(got, room);
  useDue(v.prefs !== null && (v.panes.craft || v.panes.farm || v.panes.letter || v.panes.pet || v.chars.some((c) => !!c.face.gauges?.length)), v.world.id);
  // 시스템 탭에서 지금 연 시스템(빈 글 = 목록 — W7-①). PC의 왼쪽 칸과 폰의 아래 탭이 같이 써요
  const [sysAt, setSysAt] = useState<SysAt>("");
  const [sysFac, setSysFac] = useState<SysFac>(null);
  const [tab, setTab] = useState<"talk" | "status" | "map" | "sys">("talk");
  // 왼쪽 칸(PC)의 탭 — 퀘스트 카드의 [퀘스트창에서 보기]가 PC는 여기를, 폰은 아래 탭을 바꿔요(W6-②)
  const [ltab, setLtab] = useState<ListTab>("rooms");
  const [list, setList] = useState(false);
  const [making, setMaking] = useState(false);
  // 못 보낸 글을 입력 칸에 돌려놓을 때 입력 칸을 새로 그려요
  const [rev, setRev] = useState(0);
  const [bumps, setBumps] = useState<{ of: PlayView | null; zero: string[]; n: Record<string, number> }>({ of: null, zero: [], n: {} });
  // 방금 바꾼 내 설정(목록을 새로 받기 전까지)
  const [mine, setMine] = useState<{ of: PlayView; p: PlayPrefs } | null>(null);
  const prefs = mine?.of === got ? mine.p : v.prefs;
  const [gear, setGear] = useState(false);
  const narrow = useNarrow();
  // 세계 브금 — 지금 보는 방의 값이 먼저(D6b 14장 들리는 차례)
  const sound = useWorldBgm(v, room?.id ?? null);

  const feed = useFeed((p, r) => {
    // 사진이나 받는 사람을 고른 글은 그 창이 열린 채로 쓴 것을 들고 있어요
    if (!p.to && !p.media && p.as.t !== "name") {
      const now = readDraft(p.room);
      saveDraft(p.room, { t: now.t ? `${p.text}\n${now.t}` : p.text, c: p.as.t === "char" ? p.as.id : "acct" });
      setRev((n) => n + 1);
    }
    const why = r && !r.ok ? r.reason : undefined;
    toast.show(why ? `${whyText(why, PT.sendFail)} · ${PT.sendFail}` : PT.sendFail);
    if (r) void reload(); // 서버가 거절했으면 그사이 방이 바뀐 거예요(완료 · 빠짐 · 완결)
  });
  const { fresh } = feed;
  // 지금 일차 — 연 때의 값과 받은 일차 줄 가운데 큰 것(실시간으로 일차 줄이 오면 머리줄도 바뀌어요)
  const dayNow = useMemo(() => {
    let n = v.day.n;
    for (const f of Object.values(feed.feeds)) for (const l of f?.lines ?? []) if (l.kind === "day" && l.flow?.t === "day" && l.flow.day > n) n = l.flow.day;
    return n;
  }, [v.day.n, feed.feeds]);

  // 방을 열 때 · 다른 방으로 옮길 때
  // 주소의 방이 **새로 받은 목록**에 없을 때만(빠짐 · 지워짐 · 안 적음) 지금 여는 방으로 고쳐 적어요.
  // 방금 만든 방은 목록보다 주소가 먼저 바뀔 수 있어서, 주소만 바뀐 때에는 손대지 않아요
  const wanted = useRef(want);
  useEffect(() => {
    wanted.current = want;
  }, [want]);
  useEffect(() => {
    if (!got.rooms.some((r) => r.id === wanted.current) && id) replaceQuery({ r: id });
  }, [got, id]);
  useEffect(() => {
    if (id) void fresh(id);
  }, [id, fresh]);

  // 이 탭으로 돌아올 때 — 놓친 글과 방 목록을 한 번(연달아 묻지 않게 틈을 둬요)
  const last = useRef(0);
  const again = useCallback(async () => {
    last.current = Date.now();
    const [n] = await Promise.all([id ? fresh(id) : Promise.resolve(0), reload()]);
    return n;
  }, [id, fresh, reload]);
  useEffect(() => {
    last.current = Date.now();
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current > MSG_PAGE.focusSec * 1000) void again();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [again]);

  // 실시간 — 지금 연 방 하나만(완료한 방 · 완결한 세계는 새 글이 없어서 안 이어요)
  const live = useLive(room && !room.done_at && v.world.status !== "done" ? id : "", {
    state: feed.setLinked,
    joined: (r) => {
      void fresh(r);
      if (Date.now() - gotAt.current > LIVE.oldSec * 1000) void reload();
    },
    last: feed.upTo,
    line: feed.hear,
    fix: feed.turn,
    bump: (r) => setBumps((b) => ({ ...b, n: { ...b.n, [r]: (b.n[r] ?? 0) + 1 } })),
    faces: hearFaces,
    // 방의 소식(자리 · 사람 · 시설 · 창고) — 진입 줄도 새로(다른 방에서 시설을 지어 새 진입이 열렸을 수 있어요 — W7-②)
    room: () => {
      void reload();
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && q.queryKey[2] === "w_entries" && q.queryKey[3] === id }, { cancelRefetch: false });
    },
    gone: (r) => {
      void fresh(r);
      void reload();
    },
  });

  // 읽은 곳 — 지금 연 방에서 화면에 있는 마지막 글까지
  const lines = feed.feeds[id]?.state === "ok" ? feed.feeds[id].lines : null;
  useSeen(v.prefs !== null, id, lines ? (lines.at(-1)?.at ?? room?.last_at ?? null) : null);
  // 지도가 새로 받을 때(W5-① 확인 12-19) — 방이 옮겨지거나 방이 새로 생기거나(방 목록의 장소) · 이 방에 대화 아닌 줄(진입 · [이동] · 해금 · 지문)이 오면.
  // 대화 · 주사위 줄로는 안 불러요(한 줄마다 서버를 부르지 않게). 카드 줄이 바뀐 때(rev — 투표 · 판정이 닫힘 같은 것)도 새로 받아요(고침 2026-12-22 · D11-W6-1 11장)
  const mapTick = useMemo(() => {
    const flow = lines ? lines.filter((l) => l.kind !== "chat" && l.kind !== "dice" && l.kind !== "radio") : [];
    const last = flow.at(-1);
    const turned = flow.reduce((a, l) => (l.rev && l.rev > a ? l.rev : a), "");
    return `${id}|${v.rooms.map((r) => `${r.id}:${r.place?.id ?? ""}`).join(",")}|${last?.id ?? ""}|${turned}`;
  }, [id, v.rooms, lines]);
  // 시스템 창은 방의 소식(round — 같은 베이스캠프의 다른 방에서 지음 · 창고에 넣고 뺌)에도 새로 받아요(W7-②)
  const sysTick = `${mapTick}|${round}`;
  // 안 읽은 수 = 서버가 센 것(목록을 받을 때) + 그 뒤로 온 신호. 이번에 연 방은 0부터 다시 세요
  if (bumps.of !== got || !bumps.zero.includes(id) || bumps.n[id]) {
    const keep: { zero: string[]; n: Record<string, number> } = bumps.of === got ? bumps : { zero: [], n: {} };
    setBumps({ of: got, zero: keep.zero.includes(id) ? keep.zero : [...keep.zero, id], n: { ...keep.n, [id]: 0 } });
  }
  const unread = (r: PlayRoom) => (bumps.zero.includes(r.id) ? 0 : r.unread) + (bumps.n[r.id] ?? 0);

  const set = async (patch: PrefPatch, done?: string) => {
    const r = await w_pref_set(v.world.id, patch).catch(() => null);
    if (!r?.ok) return toast.show(PT.saveFail);
    setMine({ of: got, p: r.data });
    if (done) toast.show(done);
    if ("mute" in patch) void reload(); // 음소거를 풀면 안 읽은 수를 다시 세요
  };

  const go = (r: string) => {
    replaceQuery({ r });
    setList(false);
    setTab("talk");
  };
  const openQuest = useCallback(() => {
    setSysAt("quest");
    setSysFac(null);
    if (narrow) setTab("sys");
    else setLtab("sys");
  }, [narrow]);
  // 편지 카드의 [편지함 열기](W7-③)
  const openLetter = useCallback(() => {
    setSysAt("letter");
    setSysFac(null);
    if (narrow) setTab("sys");
    else setLtab("sys");
  }, [narrow]);
  // 정보 · 핸드아웃 카드의 [도감에서 보기](W10-①-가)
  const openDex = useCallback(() => {
    setSysAt("dex");
    setSysFac(null);
    if (narrow) setTab("sys");
    else setLtab("sys");
  }, [narrow]);
  // 시설 카드(W7-②) — 그 시설의 창(제작 · 키우기 · 거점)을 시스템 탭에. fac = 그 시설 것만 볼 때(목록에서 직접 고르면 비워요)
  const openBase = useCallback((c: BaseCard) => {
    setSysAt(c.what);
    setSysFac({ id: c.fac, n: c.name });
    if (narrow) setTab("sys");
    else setLtab("sys");
  }, [narrow]);
  const goSys = (k: SysAt) => {
    setSysAt(k);
    setSysFac(null);
  };
  const freshRoom = () => void (id && fresh(id));
  const peek = async () => {
    const n = await again();
    if (n === null) toast.show(PT.loadFail);
    else if (n === 0) toast.show(PT.freshNone);
  };

  // 라이트 / 다크 · 배경 · 화면 효과(W9-①) — 고른 색은 이 기기에만. 폰은 머리줄이 좁아서 톱니바퀴 창에(톱니바퀴가 없는 손님은 머리줄에)
  const dark = useDevicePref("worldDark");
  const fxOff = useDevicePref("fxOff");
  const design = useMemo(() => toneOf(got.world.design, dark), [got.world.design, dark]);
  const colors = useMemo(() => colorsOf(design), [design]);
  const cols = useRef<HTMLDivElement>(null);
  const back = backdropOf(design, room?.place?.back);
  const fx = fxOff ? null : design.fx;
  // 마우스 커서(W9-③) — 이 세계 커서는 여기서만 그려요. 홈 커서는 "홈 커서 그대로"인 세계에서만(lib/shell/cursorRest)
  const cursorOff = useDevicePref("cursorOff");
  useCursorAt(design.cur.at === "home" ? "home" : "rest");
  const tint = design.dark ? { dark, set: (on: boolean) => setDevicePref("worldDark", on) } : null;

  return (
    <main ref={box} className={[styles.place, world.themed, lookOf(design.style)].filter(Boolean).join(" ")} style={themedStyle(design)} data-style={design.style} data-tone={dark && design.dark ? "dark" : "light"} data-skin={back || fx ? "1" : undefined} data-blur={back && design.bgTr ? "1" : undefined} data-tab={tab} data-testid="play">
      {back || fx ? <Backdrop img={back} dim={design.bgDim} narrow={narrow} /> : null}
      <ScreenFx cfg={fx} colors={colors} where="page" host={cols} />
      <CursorFx cfg={cursorOff ? null : design.cur.cfg} colors={colors} />
      <header className={styles.head} data-k="head">
        <Link href={introHref(v.world.board, v.world.id)} className={styles.ib} aria-label={PT.back}>
          <Icon name="arrowLeft" size={20} />
        </Link>
        <h1>{v.world.name}</h1>
        {/* 일차(W4-③ — 세계 설정 › 시간의 표시 · 표기) — 받은 일차 줄이 더 새것이면 그 일차 */}
        {v.day.rules.dayOn ? (
          <span className={styles.chip} data-testid="play-day">
            {dayLabel(v.day.rules, dayNow)}
          </span>
        ) : null}
        {v.world.status === "rest" ? <span className={styles.chip}>{PT.badge.rest}</span> : null}
        <span className={styles.chip} data-on="1" data-testid="play-badge">
          {badgeOf(v)}
        </span>
        <SoundButton pick={sound} />
        {tint && (!narrow || !prefs) ? (
          <button type="button" className={styles.ib} aria-label={dark ? ST.tint.toLight : ST.tint.toDark} title={dark ? ST.tint.toLight : ST.tint.toDark} onClick={() => tint.set(!dark)} data-testid="world-tint">
            <Icon name={dark ? "sun" : "moon"} size={20} />
          </button>
        ) : null}
        {prefs ? (
          <>
            {narrow ? <BellButton className={`${styles.ib} ${lineCss.bell}`} iconOnly /> : null}
            <button type="button" className={styles.ib} aria-label={PT.prefs} title={PT.prefs} onClick={() => setGear(true)} data-testid="world-gear">
              <Icon name="gear" size={20} />
            </button>
          </>
        ) : null}
      </header>
      <GmModeContext.Provider value={gmMode}>
      <div className={styles.cols} data-k="cols" ref={cols}>
        <RoomList v={v} now={id} open={list} onClose={() => setList(false)} onPick={go} onMake={() => setMaking(true)} prefs={prefs} unread={unread} onPin={(r, on) => void set({ pin: { room: r.id, on } }, on ? PT.pinDone(r.name) : PT.unpinDone(r.name))} onMoved={reload} mapTick={mapTick} sysTick={sysTick} tab={ltab} onTab={setLtab} badge={badge} sysAt={sysAt} onSysAt={goSys} sysFac={sysFac} onQuestDone={freshRoom} />
        {room ? (
          <Talk
            key={room.id}
            rev={rev}
            v={v}
            room={room}
            feed={feed}
            live={live}
            onList={() => setList(true)}
            onFresh={peek}
            onFace={setWho}
            onNews={putFaces}
            onQuest={openQuest}
            onBase={openBase}
            onLetter={openLetter}
            onDex={openDex}
            onChanged={async () => {
              await again();
            }}
          />
        ) : (
          <section className={`${styles.fr} ${styles.talk} ${styles.none}`} data-k="fr">
            <button type="button" className={`${styles.ib} ${styles.phone}`} aria-label={PT.openRooms} onClick={() => setList(true)}>
              <Icon name="menu" size={20} />
            </button>
            <p>{PT.noRooms}</p>
            <p className={world.small}>{v.create ? PT.noRoomsMake : PT.noRoomsWait}</p>
          </section>
        )}
        <StatusPane key={`s-${id}`} v={v} room={room} turns={turns} round={round} onNews={putFaces} reload={reload} onFace={setWho} pairMe={pairMe} onMine={setMineAt} />
        {/* 폰의 지도 탭(W5-①) — PC는 왼쪽 칸의 지도 탭이에요 */}
        {narrow && tab === "map" ? (
          <section className={`${styles.fr} ${styles.mapfr}`} data-k="fr" aria-label={PT.tabs.map} data-testid="map-tab">
            <MapPane v={v} room={room} onPick={go} onMoved={reload} tick={mapTick} />
          </section>
        ) : null}
        {/* 폰의 시스템 탭(W6-②) — PC는 왼쪽 칸의 시스템 탭이에요 */}
        {narrow && tab === "sys" && anySys(v) ? (
          <section className={`${styles.fr} ${styles.mapfr}`} data-k="fr" aria-label={PT.tabs.sys} data-testid="sys-tab">
            <SysPane v={v} room={room} tick={sysTick} onDone={freshRoom} at={sysAt} onAt={goSys} fac={sysFac} badge={badge} />
          </section>
        ) : null}
      </div>
      </GmModeContext.Provider>
      <nav className={styles.tabbar} data-k="tabbar" aria-label={PT.tabList}>
        {(["talk", "status", "map", ...(anySys(v) ? (["sys"] as const) : [])] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} data-testid={`play-tab-${t}`}>
            {PT.tabs[t]}
            {t === "sys" && badge.all ? <i className={lineCss.badge} aria-label={KT.sys.all(badge.all)} data-testid="sys-tab-badge">{badge.all}</i> : null}
          </button>
        ))}
      </nav>
      {gear && prefs ? <PrefsDialog v={v} prefs={prefs} tint={narrow ? tint : null} onClose={() => setGear(false)} onSet={(p) => void set(p)} /> : null}
      <CharPop v={v} me={pairMe} reload={reload} c={who ? v.chars.find((c) => c.id === who) : undefined} onClose={() => setWho("")} />
      {making ? (
        <MakeRoom
          v={v}
          onClose={() => setMaking(false)}
          onMade={(r) => {
            setMaking(false);
            go(r);
          }}
        />
      ) : null}
    </main>
  );
}
