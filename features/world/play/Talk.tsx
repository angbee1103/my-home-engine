"use client";
/** 가운데 칸(시안 10-9/10) — 위치 줄(방 이름 · 방 관리) · 대화 · 보면서 쓰기 · 입력 칸. 방마다 새로 그려요(key = 방 번호) */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { useNarrow } from "@/lib/shell/useNarrow";
import { useNow } from "./useNow";
import { whyText } from "@/lib/world/text";
import { callsIn, canGmSay, closedOf, dayBefore, isMine, lineActs, speakersOf, tradeSide } from "@/lib/world/play";
import { typingText } from "@/lib/world/live";
import { PT } from "@/lib/world/textPlay";
import { PLT } from "@/lib/world/textPlace";
import { DT } from "@/lib/world/textDex";
import scroll from "../scroll.module.css";
import place from "./place.module.css";
import { w_answer, w_ask_answer, w_dice_open, w_entries, w_hand_open, w_msg_delete, w_msg_edit, w_tick, w_trade_answer } from "@/lib/world/data";
import { useDoor } from "@/lib/data/useDoor";
import { useQueryClient } from "@tanstack/react-query";
import { TimerHead } from "./TimerHead";
import { BattleTop, liveBattle } from "./BattleCards";
import { BattleBar } from "./BattleBar";
import { HealBox } from "./HealBox";
import { MutBox, fightable } from "./MutBox";
import { SparBox } from "./SparBox";
import { useGmMode } from "./gmMode";
import { RT } from "@/lib/world/textRun";
import { EntryBar } from "./EntryBar";
import { useStagger } from "./useStagger";
import type { CardWho } from "./RunCards";
import { BT } from "@/lib/world/textBag";
import { ET } from "@/lib/world/textBase";
import type { BaseCard } from "@/lib/world/flowCards";
import { TT } from "@/lib/world/textTrade";
import type { DiceAsk } from "@/lib/world/dice";
import type { FaceNews, MsgLine, PlayRoom, PlayView, SpeakAs } from "@/lib/world/types";
import world from "../world.module.css";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { ActFill } from "./ActFill";
import { Composer, type Voice } from "./Composer";
import { TrackBox } from "./TrackBox";
import { GmSay } from "./GmSay";
import { Line, PendingLine, type Acts } from "./Line";
import { PhotoSay } from "./PhotoSay";
import { GiveBox } from "./GiveBox";
import { RadioBox } from "./RadioBox";
import { TradePick } from "./TradePick";
import { BoardBox } from "./BoardBox";
import { MpcBox } from "./MpcBox";
import type { MpcTab } from "@/lib/world/textMpc";
import styles from "./play.module.css";
import lines2 from "./lines.module.css";
import { RoomManager } from "./RoomManager";
import type { useFeed } from "./useFeed";
import type { useLive } from "./useLive";

/** 줄마다 "무엇을 할 수 있나"를 정해서 넘겨요(그린 것은 값이 바뀔 때만 다시 그려요) */
function OneLine({ l, v, room, now, cardWho, myVotes, ...rest }: { l: MsgLine; v: PlayView; room: PlayRoom; day: string | null; narrow: boolean; acts: Acts; now: number; only: string; called: boolean; cardWho: CardWho; myVotes: { card: string; char: string; pick: number }[] }) {
  const can = lineActs(v, room, l, now);
  const t = tradeSide(v, room, l);
  // 진입 카드(W4-① · 흐름 카드 W4-③)는 진행 중인 세계의 안 닫힌 방에서만 눌러요(마지막 답은 서버)
  const run = l.kind === "choice" || l.kind === "judge" || l.kind === "item" || l.kind === "vote" || l.kind === "puzzle" || l.kind === "send" || l.kind === "battle" || l.kind === "hunt" || l.kind === "mutask" || l.kind === "sparask" || l.kind === "mpc" || l.kind === "quest" || l.kind === "board" || l.kind === "base" || l.kind === "ask" || l.kind === "letter" || l.kind === "gacha" || l.kind === "handout";
  const live = !room.done_at && (v.world.status === "live" || v.world.status === "rest");
  return <Line l={l} char={l.char ? v.chars.find((c) => c.id === l.char) : undefined} mine={isMine(v, l)} canEdit={can.edit} canDel={can.del} canOpen={can.open} side={t.side} canTrade={run ? live : t.can} cardWho={run ? cardWho : undefined} dayRules={v.day.rules} sysFace={v.world.sys_face} myVotes={l.kind === "vote" ? myVotes : undefined} {...rest} />;
}

type Props = {
  v: PlayView; room: PlayRoom; feed: ReturnType<typeof useFeed>; live: ReturnType<typeof useLive>; rev: number; onList: () => void; onFresh: () => Promise<void>; /** 프로필 사진을 눌렀어요 */ onFace: (id: string) => void; onChanged: () => Promise<void>;
  /** 주기 · 교환으로 바뀐 캐릭터의 겉(W3-②) */
  onNews: (n: FaceNews[]) => void;
  /** 퀘스트창 열기(시스템 탭 — W6-②) */
  onQuest: () => void;
  /** 시설 카드의 창(제작 · 키우기 · 거점 — W7-②) */
  onBase: (c: BaseCard) => void;
  /** 편지창 열기(시스템 탭 — W7-③) */
  onLetter: () => void;
  /** 정보 · 핸드아웃 카드의 [도감에서 보기](W10-①-가) */
  onDex: () => void;
};
/** 맨 아래에 붙어 있다고 볼 거리(px) */
const STICK = 24;
/** 승인 부탁에 답하면 새로 받는 문(W7-②) */
const ASK_DOORS: readonly unknown[] = ["w_base", "w_store", "w_bag", "w_entries", "w_craft", "w_farm"];

export function Talk({ v, room, feed, live, rev, onList, onFresh, onFace, onChanged, onNews, onQuest, onBase, onLetter, onDex }: Props) {
  const f = feed.feeds[room.id];
  const got = useMemo(() => f?.lines ?? [], [f?.lines]);
  // 한 흐름이 한꺼번에 낸 줄은 1초씩 차례로 보여요(진입 버튼 줄이 새로 받는 표시는 받은 줄 그대로 — got)
  const lines = useStagger(room.id, got);
  const waiting = feed.pending.filter((p) => p.room === room.id);
  const closed = closedOf(v, room);
  const gmSay = canGmSay(v, room);
  // 이어져 있는 동안에는 새 글이 저절로 와서 [새 글 보기]를 숨겨요. 안 쓰는 홈 · 완료한 방 · 끊긴 동안에는 보여요
  const manual = live.state === "off" || live.state === "lost";
  // 쓰는 중 — 이 방에 든 남의 캐릭터만(이름은 채널에 안 실려 와요 · 화면이 가진 명단에서)
  const typing = typingText(live.chars.flatMap((c) => (room.chars.includes(c) ? v.chars.filter((x) => x.id === c && !x.mine).map((x) => x.name) : [])));
  const narrow = useNarrow();
  const now = useNow();
  const [hold, setHold] = useState<MsgLine | null>(null);
  const [menu, setMenu] = useState(false);
  const [mgr, setMgr] = useState(false);
  const [gm, setGm] = useState(false);
  const [fill, setFill] = useState(false);
  const [track, setTrack] = useState(false);
  const [up, setUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<Voice | null>(null);
  const [give, setGive] = useState<Voice | null>(null);
  const [radio, setRadio] = useState<Voice | null>(null);
  const [heal, setHeal] = useState<Voice | null>(null);
  // 변이 전투 창(W8-②-나) — 말하는 이가 변이한 내 캐릭터 · GM 모드면 null인 채로 열어요
  const [mut, setMut] = useState<{ me: string | null } | null>(null);
  // 대련 신청 창(W8-③-나)
  const [spar, setSpar] = useState<Voice | null>(null);
  // 전투(W8-①) — 고른 공격 대상(카드와 행동 줄이 같이 봐요) · 내 캐릭터가 여럿일 때 행동을 고르는 캐릭터
  const [aimAt, setAimAt] = useState<{ of: string; id: string | null }>({ of: "", id: null });
  const [fighter, setFighter] = useState<string | null>(null);
  const [accept, setAccept] = useState<MsgLine | null>(null);
  const [speaker, setSpeaker] = useState<string | null>(null);
  // MPC 창(W6-①) — 카드의 [상점 열기] · 내가 누른 블록이 연 카드가 새로 오면 바로
  const [mpc, setMpc] = useState<{ id: string; tab: MpcTab } | null>(null);
  // 게시판 창(W6-②)
  const [board, setBoard] = useState<{ id: string; name: string } | null>(null);
  const [fac, setFac] = useState<BaseCard | null>(null);
  const toast = useToast();
  const router = useRouter();

  // 말할 이 — 이 방에 든 살아 있는 내 캐릭터 · GM이면 시스템 계정도(모두에게 한 줄 쓸 때 — 시안의 "관측자")
  const voices: Voice[] = [
    ...(closed ? [] : speakersOf(v, room).map((c): Voice => ({ key: c.id, as: { t: "char", id: c.id }, name: c.name, pic: c.pic }))),
    ...(gmSay ? [{ key: "acct", as: { t: "acct" } as const, name: v.world.sys_name, pic: v.world.sys_face }] : []),
  ];

  // GM 모드 — 지금 말하는 이가 시스템 계정일 때만 GM 도구(gmMode.tsx). 캐릭터 모드면 이 대화창 아래는 참여자 화면처럼(v.gm을 끈 모습)
  const mode = useGmMode();
  // 고른 말할 이가 목록에 없으면(방을 나감 · 방이 닫힘) 첫 말할 이 · 말할 이가 아무도 없으면(닫힌 방) GM 모드
  const nowKey = voices.find((x) => x.key === speaker)?.key ?? voices[0]?.key ?? "acct";
  const gmOn = v.gm && nowKey === "acct";
  useEffect(() => {
    if (!v.gm) return;
    mode.set(gmOn);
    // 대화창을 닫으면(방을 안 봄) 다시 GM 모드 — 지도 · 상태 칸만 볼 때는 GM 화면
    return () => mode.set(true);
  }, [v.gm, gmOn, mode]);
  const vv = useMemo<PlayView>(() => (v.gm && !gmOn ? { ...v, gm: false } : v), [v, gmOn]);

  // 줄에 하는 일 — 됐으면 바로 보여 주고, 진짜 모습은 실시간이나 다시 받기로 와요
  const { patch, fresh } = feed;
  // 답한 뒤 진입 버튼 줄의 물음도 새로(익명 투표의 내 표는 그 문으로만 와요 — W4-③)
  const qc = useQueryClient();
  const acts = useMemo<Acts>(() => {
    const id = room.id;
    const no = (r: { ok: boolean; reason?: string } | null, fail: string) => {
      const why = r && !r.ok ? r.reason : undefined;
      toast.show(why ? `${whyText(why, fail)} · ${fail}` : fail);
      void fresh(id); // 그사이 지워졌거나 방이 닫힌 거예요
      return false;
    };
    return {
      hold: setHold,
      face: onFace,
      edit: async (l, text) => {
        const r = await w_msg_edit(l.id, text).catch(() => null);
        if (!r?.ok) return no(r, PT.editFail);
        patch(id, l.id, (x) => (x.gone ? x : { ...x, text, edited: true }));
        return true;
      },
      del: async (l) => {
        const r = await w_msg_delete(l.id).catch(() => null);
        if (!r?.ok) return no(r, PT.delFail);
        patch(id, l.id, (x) => ({ ...x, text: "", dice: null, media: [], edited: false, gone: x.gone ?? (isMine(v, x) && x.kind === "chat" ? "self" : "gm") }));
        return true;
      },
      open: async (l) => {
        const r = await w_dice_open(l.id).catch(() => null);
        if (!r?.ok) return void no(r, PT.diceOpenFail);
        patch(id, l.id, (x) => (x.dice ? { ...x, scope: "room", to: [], dice: { ...x.dice, opened: true } } : x));
      },
      // 교환 카드(W3-②) — 수락은 줄 물건을 고르는 창부터 · 거절 · 취소는 바로
      trade: async (l, act) => {
        if (act === "ok") return void setAccept(l);
        const r = await w_trade_answer(l.id, act, null).catch(() => null);
        if (!r?.ok) return void no(r, BT.fail);
        toast.show(act === "no" ? TT.declined : TT.canceled);
        patch(id, l.id, (x) => (x.trade ? { ...x, trade: { ...x.trade, st: act } } : x));
      },
      // 진입 카드(W4-①) — 답한 뒤 그 방을 새로 받아요(고친 카드 · 새 줄 · GM 덧칸)
      answer: async (block, act, char) => {
        const r = await w_answer(id, block, act, char).catch(() => null);
        if (!r?.ok) return void no(r, RT.fail);
        await fresh(id);
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && q.queryKey[2] === "w_entries" && q.queryKey[3] === id });
      },
      tick: () => void w_tick(id).then(() => fresh(id)).catch(() => undefined),
      nums: () => void fresh(id),
      mpc: (c) => setMpc({ id: c.mpc, tab: c.tab }),
      board: (c) => setBoard({ id: c.board, name: c.name }),
      quest: onQuest,
      base: onBase,
      letter: onLetter,
      ...(v.panes.dex ? { dex: onDex } : {}),
      handOpen: async (hand, char) => {
        const r = await w_hand_open(room.id, char, hand).catch(() => null);
        toast.show(r?.ok ? DT.revealed : whyText(r && !r.ok ? r.reason : undefined, DT.act));
        await fresh(room.id);
      },
      // 승인 부탁(W7-②) — 답한 뒤 그 방과 시스템 창 · 가방을 새로(비용이 모자라면 까닭이 뜨고 부탁은 그대로예요)
      ask: async (l, act) => {
        const r = await w_ask_answer(l.id, act).catch(() => null);
        if (!r?.ok) return void no(r, ET.ask.fail);
        toast.show(r.data.st === null ? ET.ask.fail : r.data.st === "void" ? ET.ask.st.void : ET.ask.did[r.data.st]);
        await fresh(id);
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && ASK_DOORS.includes(q.queryKey[2]) });
      },
    };
  }, [room.id, patch, fresh, toast, v, setHold, onFace, setAccept, qc, setMpc, setBoard, onQuest, onBase, onLetter, onDex]);
  const roll = async (as: SpeakAs, ask: DiceAsk, secret: boolean): Promise<boolean> => {
    live.sent();
    const r = await feed.roll(room.id, as, ask, secret);
    if (r?.ok) return true;
    const why = r && !r.ok ? r.reason : undefined;
    toast.show(why ? `${whyText(why, PT.diceFail)} · ${PT.diceFail}` : PT.diceFail);
    return false;
  };
  const mineHere = v.chars.filter((c) => c.mine && room.chars.includes(c.id));
  // 진입 버튼 줄과 같은 물음(같은 열쇠라 한 번만 불러요) — 익명 투표의 내 표(W4-③ · 그 사람에게만)
  const bar = (!closed && mineHere.some((c) => c.body !== "dead")) || v.gm;
  const ev = useDoor("w_entries", [room.id], () => w_entries(room.id), bar && !room.done_at, true);
  const myVotes = useMemo(() => (ev.data?.ok ? ev.data.data.votes : []), [ev.data]);
  // GM 덧칸(퍼즐 정답 · 멈추는 플래그 — W4-③)은 읽는 문으로만 와요. 실시간으로 막 온 퍼즐 · 제한시간 카드면 GM 쪽만 그 방을 한 번 새로 받아요(카드마다 한 번)
  const gmAsked = useRef(new Set<string>());
  const needGm = v.gm ? got.filter((l) => (l.kind === "puzzle" || l.kind === "timer" || (l.kind === "ask" && l.flow?.t === "ask" && l.flow.what === "build" && l.flow.st === "wait") || (l.flow?.t === "radio" && l.flow.fx)) && l.flow && !l.gm).map((l) => l.id).join(",") : "";
  useEffect(() => {
    const fresh1 = needGm.split(",").filter((x) => x && !gmAsked.current.has(x));
    if (!fresh1.length) return;
    for (const x of fresh1) gmAsked.current.add(x);
    void fresh(room.id);
  }, [needGm, fresh, room.id]);
  // 잠깐 멈춤(W4-③): 차례로 띄우는 중에 맨 아래가 "잠깐 멈춤" 줄이면 그동안 "…"
  const lastShown = lines.at(-1);
  const pausing = lastShown?.kind === "pause" && lastShown.flow?.t === "pause" && lastShown.flow.dots && got.length > lines.length;
  // 내 캐릭터가 누른 블록이 연 MPC 카드가 **새로** 오면 창을 바로 열어요(처음 받은 줄 · 지난 줄은 안 열어요 — 시안 "블록이 끝나면 그 창이 열려요")
  const [mpcSeen, setMpcSeen] = useState<{ of: MsgLine[]; ids: ReadonlySet<string> } | null>(null);
  if (f?.state === "ok" && mpcSeen?.of !== got) {
    const cards = got.filter((l) => l.flow?.t === "mpc" || l.flow?.t === "board" || l.flow?.t === "base");
    const news = mpcSeen ? cards.filter((l) => !mpcSeen.ids.has(l.id)) : [];
    setMpcSeen({ of: got, ids: new Set([...(mpcSeen?.ids ?? []), ...cards.map((l) => l.id)]) });
    const mine = news.map((l) => (l.flow?.t === "mpc" || l.flow?.t === "board" || l.flow?.t === "base" ? l.flow : null)).filter((c) => c?.by && v.chars.some((x) => x.id === c.by && x.mine)).at(-1);
    if (mine) {
      setMpc(mine.t === "mpc" ? { id: mine.mpc, tab: mine.tab } : null);
      setBoard(mine.t === "board" ? { id: mine.board, name: mine.name } : null);
      if (mine.t === "base") setFac(mine);
    }
  }
  // 시설 카드의 창은 대화 칸 밖(시스템 탭)이라 그린 뒤에 바깥에 알려요(W7-②)
  useEffect(() => {
    if (fac) onBase(fac);
  }, [fac, onBase]);
  // 뽑기 카드(W7-⑤) — 같은 뽑기(표 · 횟수)의 열린 카드가 여럿이면 가장 새 것에서만 눌러요
  const draws = useMemo(() => {
    const by = new Map<string, string>();
    for (const l of got) if (!l.gone && l.flow?.t === "gacha" && l.flow.st === "open") by.set(`${l.flow.table}:${l.flow.n}:${l.flow.place}`, l.id);
    return [...by.values()].join(",");
  }, [got]);
  // 전투(W8-①) — 내 행동 줄은 진입 버튼 줄의 문이 나에게만 줘요(P4). 라운드가 바뀌면 새로 받아요(stamp)
  const battle = useMemo(() => liveBattle(got), [got]);
  // 전투마다 새로 골라요(적의 번호가 전투마다 같은 모양이라)
  const of = battle ? `${battle.run}:${battle.block}` : "";
  const aim = aimAt.of === of ? aimAt.id : null;
  const setAim = useCallback((id: string | null) => setAimAt({ of, id }), [of]);
  const bv = ev.data?.ok ? ev.data.data.battle : null;
  const bt = useMemo(() => (bv && battle && bv.round === battle.round && bv.block === battle.block && !closed ? { view: bv, block: bv.block, round: bv.round, aim, onAim: setAim } : null), [bv, battle, closed, aim, setAim]);
  const fighters = bt?.view.mine.filter((m) => !m.out) ?? [];
  // 말하는 이가 싸우는 중이면 그 캐릭터 · 아니면 고른 캐릭터 · 아직 안 낸 캐릭터
  const me = fighters.find((m) => m.id === fighter) ?? fighters.find((m) => m.id === nowKey && !m.act) ?? fighters.find((m) => !m.act) ?? fighters[0];
  // 밀린 사망이 있으면(게이지 · 장소 효과로 체력이 0) 볼 때 계산을 한 번 불러요
  const late = ev.data?.ok === true && ev.data.data.late;
  const { tick } = acts;
  useEffect(() => {
    if (late) tick();
  }, [late, tick]);
  // 이미 공개한 핸드아웃(W10-①-가) — 앞에 나온 비밀 카드의 [공개하기]를 거둬요
  const shown = useMemo(() => got.flatMap((l) => (l.flow?.t === "handout" && l.flow.shown ? [l.flow.id] : [])).join(" "), [got]);
  const cardWho = useMemo<CardWho>(() => {
    const here = v.chars.filter((c) => room.chars.includes(c.id) && c.body !== "dead" && !c.gone);
    return { dare: v.spar?.dare === true, mine: here.filter((c) => c.mine), gm: vv.gm, room: here, at: room.id, place: room.place?.id ?? "", draws, shown, bt };
  }, [shown, v, vv.gm, room.chars, room.id, room.place?.id, draws, bt]);
  // 진입 버튼 줄이 새로 받을 때 — 대화(캐릭터 글 · 주사위 · 사진)가 아닌 마지막 줄 · 카드의 상태가 바뀌면.
  // 대화가 오갈 때마다 서버를 부르지 않아요(무료 한도 · "보는 쪽은 서버를 안 불러요" — world4-live 시험)
  const stamp = useMemo(() => {
    const run = got.filter((l) => l.kind !== "chat" && l.kind !== "dice" && l.kind !== "trade" && l.kind !== "radio");
    return `${run.at(-1)?.id ?? ""}|${run.filter((l) => l.choice || l.judge || l.give || (l.flow && "st" in l.flow)).slice(-5).map((l) => `${l.id}:${l.choice?.st ?? l.judge?.st ?? l.give?.st ?? (l.flow && "st" in l.flow ? l.flow.st : "")}`).join(",")}`;
  }, [got]);
  // 처음 받는 것은 useDoor가 해요 — 그 뒤 줄 모양이 바뀔 때만 다시(진입 버튼 줄 · 전투의 행동 줄이 같이 써요)
  const stamped = useRef(stamp);
  const { refetch: again } = ev;
  const entries = bar && !room.done_at;
  useEffect(() => {
    if (stamped.current === stamp) return;
    stamped.current = stamp;
    if (entries) void again();
  }, [stamp, again, entries]);
  // 협동 스킬을 쓸 수 있는 전투면(W8-③-가) 라운드 카드가 바뀔 때마다도 — 누가 냈는지는 카드에 "냈어요"뿐이라, 나와 같이 쓰려고 낸 것인지는 내 행동 줄을 새로 받아야 알아요(Y180)
  const coopOn = fighters.some((m) => m.coops.some((k) => !k.why));
  const turned = coopOn ? (got.find((l) => l.flow === battle)?.rev ?? "") : "";
  useEffect(() => {
    if (turned && entries) void again();
  }, [turned, again, entries]);
  // 뽑기 카드의 "가진 것 · 천장"은 돈과 물건이 바뀌었을 수 있을 때(진입 버튼 줄과 같은 때) 새로
  useEffect(() => {
    if (draws) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && q.queryKey[2] === "w_draw_look" });
  }, [stamp, draws, qc]);
  /** 받는 사람 꼬리표 — GM 쪽에는 이름 모두, 받은 사람에게는 자기 캐릭터 */
  const onlyOf = (l: MsgLine) => (l.gone || l.scope !== "chars" || l.kind === "dice" ? "" : PT.onlyTo(l.to.map((c) => v.chars.find((x) => x.id === c)?.name ?? PT.left).join(" · ")));

  // 대화 칸은 아래부터 쌓이는 칸(column-reverse)이라 맨 아래 = 0, 올려 보면 음수예요.
  // 지난 글을 앞에 붙일 때는 저절로 그대로고, 올려 보는 중에 새 글이 아래에 붙으면 보던 자리를 지켜요
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef({ h: 0, last: "" });
  const last = waiting.at(-1)?.key ?? lines.at(-1)?.id ?? "";
  const mine = waiting.length > 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const before = seen.current;
    seen.current = { h: el.scrollHeight, last };
    if (before.last === last || !before.last) return;
    if (mine) el.scrollTop = 0;
    else if (el.scrollTop < -STICK) el.scrollTop -= el.scrollHeight - before.h;
  }, [last, mine, lines.length]);

  const more = async () => {
    if (busy || !lines[0]) return;
    setBusy(true);
    await feed.older(room.id, lines[0].at);
    setBusy(false);
  };
  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    setUp(el.scrollTop < -200);
    if (f?.more && el.scrollHeight + el.scrollTop - el.clientHeight < 80) void more();
  };

  return (
    <section className={styles.talk} aria-label={room.name} data-testid="talk">
      <div className={`${styles.fr} ${styles.loc}`} data-k="fr loc" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
        <button type="button" className={`${styles.ib} ${styles.phone}`} aria-label={PT.openRooms} onClick={onList} data-testid="rooms-open">
          <Icon name="menu" size={20} />
        </button>
        <div className={styles.lt} data-k="lt">
          <h2 data-testid="room-name">{room.name}</h2>
          <span>
            {/* 위치 줄(W5-① — 방이 있는 장소) */}
            {room.place ? (
              <>
                <b className={place.at} data-testid="room-place">
                  <Icon name="pin" size={12} />
                  {PLT.at(room.place.name)}
                </b>
                {" · "}
              </>
            ) : null}
            {/* 시간대(W5-③-가 — 시간대를 끈 세계는 빈 글이라 안 보여요) */}
            {room.tz ? (
              <>
                <b data-testid="room-tz">{room.tz}</b>
                {" · "}
              </>
            ) : null}
            {room.done_at ? PT.state.done : PT.people(room.chars.length)} · {PT.mode[room.mode]}
          </span>
        </div>
        {narrow ? (
          <button type="button" className={styles.ib} aria-label={PT.menu} aria-expanded={menu} onClick={() => setMenu((x) => !x)} data-testid="room-menu">
            <Icon name="more" size={20} />
          </button>
        ) : (
          <>
            {manual ? (
              <Button onClick={() => void onFresh()} title={PT.freshSub} data-k="btn" data-testid="room-fresh">
                {PT.fresh}
              </Button>
            ) : null}
            <Button onClick={() => setMgr(true)} title={PT.manageSub} data-k="btn" data-testid="room-manage">
              {PT.manage}
            </Button>
          </>
        )}
        {narrow && menu ? (
          <>
            <div className={styles.away} onClick={() => setMenu(false)} aria-hidden="true" />
            <div className={styles.menu} data-k="pop" role="group" aria-label={PT.menu}>
              <button type="button" onClick={() => (setMenu(false), setMgr(true))} data-testid="room-manage">
                <b>{PT.manage}</b>
                <small>{PT.manageSub}</small>
              </button>
              {manual ? (
                <button type="button" onClick={() => (setMenu(false), void onFresh())} data-testid="room-fresh">
                  <b>{PT.fresh}</b>
                  <small>{PT.freshSub}</small>
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      <TimerHead room={room} lines={got} gm={vv.gm} onTick={acts.tick} onDone={() => void fresh(room.id)} />
      <BattleTop room={room} c={battle} gm={vv.gm} onTick={acts.tick} onAnswer={acts.answer} />
      <div className={`${styles.fr} ${styles.logBox}`} data-k="fr">
        <div ref={box} className={styles.log} onScroll={onScroll} tabIndex={0} role="log" aria-label={PT.log} data-testid="log">
          <div className={styles.lines}>
            {f?.state === "fail" ? (
              <div className={styles.mid}>
                <p>{PT.loadFail}</p>
                <Button onClick={() => void feed.fresh(room.id)}>{PT.retry}</Button>
              </div>
            ) : null}
            {f?.state === "gone" ? <p className={styles.mid}>{PT.gone}</p> : null}
            {f?.more ? (
              <button type="button" className={styles.older} disabled={busy} onClick={() => void more()} data-testid="older">
                {PT.older}
              </button>
            ) : null}
            {f?.state === "ok" && !lines.length && !waiting.length ? <p className={`${styles.mid} ${world.small}`}>{PT.empty}</p> : null}
            {lines.map((l, i) => (
              <OneLine key={l.id} l={l} v={vv} room={room} cardWho={cardWho} myVotes={myVotes} day={dayBefore(lines, i)} narrow={narrow} acts={acts} now={now} only={onlyOf(l)} called={!isMine(v, l) && mineHere.length > 0 && l.text.includes("@") && callsIn(l.text, v.chars.filter((c) => room.chars.includes(c.id))).some((c) => mineHere.some((x) => x.id === c))} />
            ))}
            {pausing ? (
              <div className={lines2.pdots} aria-label={PT.waitMore} data-testid="pause-dots">
                <i />
                <i />
                <i />
              </div>
            ) : null}
            {waiting.map((p) => (
              <PendingLine key={p.key} p={p} sysFace={v.world.sys_face} char={p.as.t === "char" ? v.chars.find((c) => p.as.t === "char" && c.id === p.as.id) : undefined} />
            ))}
            {/* 쓰는 중 줄 — 자리를 미리 비워 둬서 나타났다 사라져도 대화가 안 흔들려요 */}
            {live.state !== "off" ? (
              <div className={styles.typ} aria-live="polite" data-testid="typing">
                {typing ? (
                  <>
                    <span className={styles.dots} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>{typing}</span>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {up ? (
          <button type="button" className={styles.down} onClick={() => box.current?.scrollTo({ top: 0 })} aria-label={PT.toBottom}>
            <Icon name="arrowDown" size={18} />
          </button>
        ) : null}
      </div>
      {hold ? (
        <div className={`${styles.fr} ${styles.hold}`} data-k="fr" data-testid="hold">
          <div className={styles.ph} data-k="ph">
            <span>
              {PT.holdTitle(hold.name || PT.log)} <small>{PT.holdSub}</small>
            </span>
            <button type="button" className={styles.ib} aria-label={PT.unhold} onClick={() => setHold(null)}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <p className={scroll.thinIn} tabIndex={0}>{hold.text}</p>
        </div>
      ) : null}
      {/* 진입 버튼 줄은 이 방에 든 살아 있는 내 캐릭터가 있거나 GM 쪽일 때만(구경꾼은 서버를 안 불러요) */}
      {/* 싸우는 중이면 그 자리에 전투의 행동 줄(W8-① · GM 모드에서는 진입 버튼 줄 그대로) */}
      {bt && me && !vv.gm ? <BattleBar bt={bt.view} me={me} mine={fighters} onMe={setFighter} aim={aim} onAim={setAim} onAnswer={acts.answer} /> : bar ? <EntryBar room={room} speaker={nowKey} onDone={async () => void (await fresh(room.id))} /> : null}
      {voices.length ? (
        <Composer
          key={rev}
          room={room.id}
          speakers={voices}
          onTyping={live.write}
          onSend={(as, name, text) => (live.sent(), void feed.send(room.id, as, name, text))}
          onRoll={roll}
          onPhoto={setPhoto}
          onGive={setGive}
          onHeal={v.heals.length ? setHeal : null}
          onMut={v.fights && v.world.status !== "done" && !room.done_at && (gmOn || !closed) && fightable(v, room).some((c) => c.body === "mutated" && (gmOn || c.id === nowKey)) ? () => setMut({ me: gmOn ? null : nowKey }) : null}
          onSpar={v.spar && !closed ? setSpar : null}
          onRadio={v.panes.comm ? setRadio : null}
          onGm={gmSay && gmOn ? () => setGm(true) : null}
          onFill={gmOn && v.world.status !== "done" ? () => setFill(true) : null}
          onTool={gmOn && v.world.status === "live" ? () => router.push(ROUTES.worldTool(v.world.board, v.world.id, { s: "chr", r: room.id })) : null}
          onTrack={gmOn && v.world.status !== "done" ? () => setTrack(true) : null}
          onWho={setSpeaker}
        />
      ) : (
        <div className={`${styles.fr} ${styles.closed}`} data-k="fr" data-testid="closed">
          <p>{PT.closed[closed ?? "out"]}</p>
        </div>
      )}
      <GmSay open={gm} sysName={v.world.sys_name} chars={room.chars.flatMap((id) => v.chars.filter((c) => c.id === id && !c.gone))} onClose={() => setGm(false)} onSend={(as, name, text, to) => feed.send(room.id, as, name, text, to ? { to } : {})} />
      {fill ? <ActFill worldId={v.world.id} room={room.id} onClose={() => setFill(false)} /> : null}
      {track ? <TrackBox worldId={v.world.id} room={room.id} onClose={() => setTrack(false)} /> : null}
      {photo ? <PhotoSay who={photo.name} onClose={() => setPhoto(null)} onSend={(media, text) => feed.send(room.id, photo.as, photo.name, text, { media })} /> : null}
      {mgr ? <RoomManager v={v} room={room} onFace={onFace} onClose={() => setMgr(false)} onChanged={onChanged} /> : null}
      {give && give.as.t === "char" ? (() => {
        const ch = v.chars.find((c) => give.as.t === "char" && c.id === give.as.id);
        return ch ? <GiveBox v={v} room={room} char={ch} init={null} onClose={() => setGive(null)} onNews={onNews} /> : null;
      })() : null}
      {heal && heal.as.t === "char" && v.heals.length ? (() => {
        const ch = v.chars.find((c) => heal.as.t === "char" && c.id === heal.as.id);
        return ch ? <HealBox v={v} room={room} char={ch} fighting={fighters.some((m) => m.id === ch.id)} onClose={() => setHeal(null)} onDone={() => (void fresh(room.id), void onChanged())} /> : null;
      })() : null}
      {mut ? <MutBox v={v} room={room} me={mut.me ? (v.chars.find((c) => c.id === mut.me) ?? null) : null} onClose={() => setMut(null)} onDone={() => void fresh(room.id)} /> : null}
      {spar && spar.as.t === "char" && v.spar ? (() => {
        const ch = v.chars.find((c) => spar.as.t === "char" && c.id === spar.as.id);
        return ch ? <SparBox v={v} room={room} me={ch} onClose={() => setSpar(null)} onDone={() => void fresh(room.id)} /> : null;
      })() : null}
      {radio && radio.as.t === "char" ? <RadioBox room={room} char={{ id: radio.as.id, name: radio.name }} onClose={() => setRadio(null)} onDone={() => void fresh(room.id)} /> : null}
      {mpc ? <MpcBox v={v} room={room} mpc={mpc.id} tab={mpc.tab} char={voices.find((x) => x.key === nowKey && x.as.t === "char")?.key ?? null} onClose={() => setMpc(null)} onDone={() => void fresh(room.id)} /> : null}
      {board ? <BoardBox room={room} board={board.id} name={board.name} char={voices.find((x) => x.key === nowKey && x.as.t === "char")?.key ?? null} onClose={() => setBoard(null)} onDone={() => void fresh(room.id)} /> : null}
      {accept?.trade ? (
        <TradePick
          l={accept}
          t={accept.trade}
          onClose={() => setAccept(null)}
          onNews={onNews}
          onDone={(got) => {
            const l = accept;
            setAccept(null);
            patch(room.id, l.id, (x) => (x.trade ? { ...x, trade: { ...x.trade, st: "ok", got } } : x));
          }}
        />
      ) : null}
    </section>
  );
}
