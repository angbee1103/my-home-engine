"use client";
/**
 * 편지창(W7-③ · 시안 World-Sys `sxMailV` `sxCmpV` · D11-W7-3 3장) — 탭 [받은] · [보낸] · [쓰기].
 * - 받은 것은 새 편지가 위 · 읽은 편지는 접혀 있어요. 펼치면 읽음 표시가 남고(내 캐릭터 것만), 펼쳐 둔 동안은 새 편지 자리에 그대로 있어요.
 * - 같이 온 물건은 [같이 온 것 받기]로 — 가방이 가득하면 까닭이 뜨고 편지에 그대로 남아요.
 * - 쓰기: 받는 사람 · 제목 · 내용 · 물건 하나(허용한 세계만) · 도착하는 때("보내는 사람이 정함"인 세계만 — 홈의 시각 하나로). 쓰던 편지는 다른 탭에 다녀와도 남아요.
 * 오는 중인 편지는 서버가 받는 사람에게 안 보내요(Y122). 마지막 답은 늘 서버예요.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { dayKey } from "@/lib/text/date";
import { w_letter_read, w_letter_send, w_letter_take, w_letters } from "@/lib/world/data";
import { atClock, isClock } from "@/lib/world/letters";
import { LETTER } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { len } from "@/lib/world/text-clean";
import { BT } from "@/lib/world/textBag";
import { KT } from "@/lib/world/textCraft";
import { LT, timesOf } from "@/lib/world/textLetter";
import type { LetterFace, LettersView } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Facts, PaneWait, Row, WhoPick, useFresh, useWho, type PaneProps } from "./SysParts";
import { useNow } from "./useNow";

const P = LT.pane;
const W = LT.write;
type Tab = "in" | "out" | "new";
/** 편지로 바뀌면 새로 받는 문 — 편지함 · 가방 · 진입 줄(딱지) · 물건을 세는 창들 */
const DOORS: readonly unknown[] = ["w_letters", "w_bag", "w_entries", "w_quests", "w_craft", "w_store", "w_base", "w_radio"];

export function LetterPane({ v, room, tick, onDone }: PaneProps) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_letters", [c?.id ?? "", room?.id ?? null], () => w_letters(c!.id, room?.id ?? null), !!c, true);
  const got: LettersView | null = q.data?.ok ? q.data.data : null;
  // 보낸 편지가 도착하는 때에 한 번 새로(가는 중 → 도착) — 받는 편지는 실시간 신호로 와요
  useFresh(q.refetch, tick, got?.sent.flatMap((l) => (!l.came && l.arrive ? [l.arrive] : [])) ?? []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="letter-pane">
      <h3 data-k="sub">{P.title}</h3>
      <WhoPick {...who} label={P.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={got.char.id} at={room?.id ?? ""} got={got} onDone={onDone} />}
    </div>
  );
}

/** 일 하나 — 됐으면 돌려주고 창들을 새로 · 안 됐으면 까닭 */
function useMail(onDone: () => void) {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const fresh = () => client.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && DOORS.includes(x.queryKey[2]) });
  const run = async <T,>(job: () => Promise<{ ok: true; data: T } | { ok: false; reason?: Parameters<typeof whyText>[0] }>, said: (d: T) => string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const r = await job().catch(() => null);
    toast.show(r?.ok ? said(r.data) : whyText(r && !r.ok ? r.reason : undefined, KT.actFail));
    if (r?.ok) onDone();
    await fresh();
    setBusy(false);
    return r?.ok === true;
  };
  return { busy, run, fresh };
}

function Body({ at, got, onDone }: { at: string; got: LettersView; onDone: () => void }) {
  const [tab, setTab] = useState<Tab>("in");
  const [open, setOpen] = useState("");
  /** 방금 펼쳐서 읽은 편지 — 접을 때까지 새 편지 자리에 */
  const [keep, setKeep] = useState("");
  const [old, setOld] = useState(false);
  const [page, setPage] = useState({ fresh: 1, old: 1, out: 1 });
  const mail = useMail(onDone);
  const now = useNow();
  const per = useNarrow() ? LETTER.perMobile : LETTER.per;
  const go = (t: Tab) => (setTab(t), setOpen(""), setKeep(""));
  const pick = (l: LetterFace, box: "in" | "out") => {
    const off = open === l.id;
    setOpen(off ? "" : l.id);
    setKeep(off || box === "out" ? "" : !l.read || keep === l.id ? l.id : "");
    if (!off && box === "in" && got.mine && !l.read) void w_letter_read(l.id).then(() => mail.fresh()).catch(() => undefined);
  };
  const isNew = (l: LetterFace) => !l.read || l.id === keep;
  const nw = got.inbox.filter(isNew);
  const rd = got.inbox.filter((l) => !isNew(l));
  const unread = got.inbox.filter((l) => !l.read && l.came).length;

  const list = (rows: LetterFace[], box: "in" | "out", k: keyof typeof page, none: string) => {
    const pages = Math.max(1, Math.ceil(rows.length / per));
    const p = Math.min(page[k], pages);
    if (!rows.length) return <p className={world.small}>{none}</p>;
    return (
      <>
        <ul className={styles.list} data-testid={`letter-list-${k}`}>
          {rows.slice((p - 1) * per, p * per).map((l) => (
            <Mail key={l.id} l={l} box={box} got={got} now={now} open={open === l.id} onOpen={() => pick(l, box)} mail={mail} />
          ))}
        </ul>
        <Pager page={p} pages={pages} onGo={(n) => setPage({ ...page, [k]: n })} />
      </>
    );
  };
  const foot = <p className={world.small}>{P.foot(got.set, got.tzOn)}</p>;
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={P.tabList}>
        {(got.mine ? (["in", "out", "new"] as const) : (["in", "out"] as const)).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => go(t)} data-testid={`letter-tab-${t}`}>
            {t === "in" ? P.tabs.in(got.inbox.length, unread) : t === "out" ? P.tabs.out(got.sent.length) : P.tabs.new}
          </button>
        ))}
      </div>
      {tab === "in" ? (
        <>
          <h4 className={styles.sub}>{P.fresh(nw.length)}</h4>
          {list(nw, "in", "fresh", P.none.fresh)}
          <button type="button" className={styles.back} aria-expanded={old} onClick={() => setOld((x) => !x)} data-testid="letter-old">
            {P.old(rd.length)} {old ? "▲" : "▼"}
          </button>
          {old ? list(rd, "in", "old", P.none.old) : null}
          {foot}
        </>
      ) : tab === "out" ? (
        <>
          {list(got.sent, "out", "out", P.none.out)}
          {foot}
        </>
      ) : (
        <Write at={at} got={got} mail={mail} onSent={() => go("out")} />
      )}
    </>
  );
}

function Mail({ l, box, got, now, open, onOpen, mail }: { l: LetterFace; box: "in" | "out"; got: LettersView; now: number; open: boolean; onOpen: () => void; mail: ReturnType<typeof useMail> }) {
  const from = l.kind === "mpc" ? P.mpc(l.who) : l.who;
  const att = l.item ? timesOf(l.item.n, l.item.c) : "";
  const rows: [string, string][] = [
    box === "in" ? [P.row.from, from] : [P.row.to, l.who],
    [P.row.came, l.came ? P.came : P.way(l.arrive, now)],
    ...(att ? [[box === "in" ? P.row.att : P.row.attOut, l.taken ? P.taken(att) : att] as [string, string]] : []),
  ];
  const why = !got.mine ? P.why.away : got.dead ? P.why.dead : "";
  return (
    <Row
      name={l.title}
      sub={`${box === "in" ? from : P.to(l.who)}${l.came ? "" : ` · ${P.waySub(l.arrive, now)}`}`}
      mark={!l.came ? P.mark.way : box === "in" && !l.read ? P.mark.fresh : ""}
      ready={box === "in" && l.came && !l.read}
      open={open}
      onOpen={onOpen}
      testId="letter"
    >
      <Facts rows={rows} />
      <p data-testid="letter-body">{l.body}</p>
      {box === "in" && l.item && !l.taken && l.came ? (
        <div className={styles.acts} data-full="1">
          <Button data-k="btn pri" tone="solid" disabled={mail.busy || !!why} onClick={() => void mail.run(() => w_letter_take(l.id), () => P.took)} data-testid="letter-take">
            {P.take}
          </Button>
          {why ? <small className={styles.why}>{why}</small> : null}
        </div>
      ) : null}
    </Row>
  );
}

/* ── 쓰기 ── */

type Draft = { to: string; t: string; b: string; row: string; n: number; when: "now" | "at"; d: string; h: string };
const EMPTY: Draft = { to: "", t: "", b: "", row: "", n: 1, when: "now", d: "", h: "" };
/** 쓰던 편지(캐릭터마다 · 이 화면을 닫을 때까지) — 다른 탭 · 다른 창에 다녀와도 남게 */
const drafts = new Map<string, Draft>();
/** 고른 날짜 · 시각(홈의 시각) → 그때(밀리초) — 다 안 골랐으면 null */
const timeOf = (d: string, h: string): number | null => {
  const day = /^(\d{4})-(\d\d)-(\d\d)$/.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN;
  if (Number.isNaN(day) || !isClock(h)) return null;
  const [hh, mi] = h.split(":").map(Number) as [number, number];
  return atClock(day, 0, hh, mi);
};

function Write({ at, got, mail, onSent }: { at: string; got: LettersView; mail: ReturnType<typeof useMail>; onSent: () => void }) {
  const me = got.char.id;
  const [x, setX] = useState<Draft>(() => drafts.get(me) ?? EMPTY);
  const up = (o: Partial<Draft>) => {
    const next = { ...x, ...o };
    drafts.set(me, next);
    setX(next);
  };
  const now = useNow();
  const to = got.to.find((p) => p.id === x.to);
  const att = got.bag.find((b) => b.row === x.row);
  const n = Math.max(1, Math.min(x.n, att?.c ?? 1));
  const pick = got.set.when === "pick";
  const timed = pick && x.when === "at" ? timeOf(x.d, x.h) : null;
  const end = now + LETTER.pickDays * 86_400_000;
  const away = !got.can ? W.why.away : "";
  const why =
    away ||
    (att && got.busy ? W.why.busy : att && to?.dead ? W.why.dead : !to ? W.why.to : !x.t.trim() ? W.why.title : !x.b.trim() ? W.why.body : pick && x.when === "at" ? (timed === null ? W.why.at : timed <= now ? W.why.past : timed > end ? W.why.far : "") : "");
  const send = async () => {
    if (!to || why) return;
    const ok = await mail.run(
      () => w_letter_send(at, me, { to: to.id, title: x.t.trim(), body: x.b, row: att?.row ?? null, n, at: timed === null ? null : new Date(timed).toISOString() }),
      (r) => W.sent(to.n, W.whenSay(r.arrive, Date.now()), !!att),
    );
    if (!ok) return;
    drafts.delete(me);
    onSent();
  };
  if (!got.to.length) return <p className={world.small}>{W.none}</p>;
  const day = (t: number) => dayKey(new Date(t).toISOString());
  return (
    <form
      className={styles.write}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      data-testid="letter-write"
    >
      <label>
        <span>{W.to}</span>
        <select className={world.input} value={to?.id ?? ""} onChange={(e) => up({ to: e.target.value })} data-testid="letter-to">
          <option value="">{W.toPick}</option>
          {got.to.map((p) => (
            <option key={p.id} value={p.id}>
              {p.dead ? W.dead(p.n) : p.n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{W.title}</span>
        <input className={world.input} value={x.t} maxLength={LETTER.title} onChange={(e) => up({ t: e.target.value })} data-testid="letter-title" />
      </label>
      <label>
        <span>
          {W.body} <small data-testid="letter-count">{W.count(len(x.b))}</small>
        </span>
        <textarea className={world.input} rows={6} value={x.b} maxLength={LETTER.body} onChange={(e) => up({ b: e.target.value })} data-testid="letter-text" />
      </label>
      {got.set.att ? (
        <label>
          <span>{W.att}</span>
          <select className={world.input} value={att?.row ?? ""} onChange={(e) => up({ row: e.target.value, n: 1 })} data-testid="letter-att">
            <option value="">{W.attNone}</option>
            {got.bag.map((b) => (
              <option key={b.row} value={b.row}>
                {W.attOf(b.n, b.c)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {att && att.c > 1 ? (
        <div className={bagCss.step} role="group" aria-label={W.n}>
          <Button type="button" data-k="btn" aria-label={BT.less} disabled={n <= 1} onClick={() => up({ n: n - 1 })}>
            −
          </Button>
          <b data-testid="letter-n">{BT.count(n)}</b>
          <Button type="button" data-k="btn" aria-label={BT.more} disabled={n >= att.c} onClick={() => up({ n: n + 1 })} data-testid="letter-more">
            +
          </Button>
        </div>
      ) : null}
      {pick ? (
        <>
          <span>{W.when}</span>
          <div className={play.seg} data-k="seg" role="group" aria-label={W.when}>
            {(["now", "at"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={x.when === k} onClick={() => up({ when: k })} data-testid={`letter-when-${k}`}>
                {W[k]}
              </button>
            ))}
          </div>
          {x.when === "at" ? (
            <>
              <div className={styles.when}>
                <label>
                  <span>{W.date}</span>
                  <input type="date" className={world.input} value={x.d} min={day(now)} max={day(end)} onChange={(e) => up({ d: e.target.value })} data-testid="letter-date" />
                </label>
                <label>
                  <span>{W.time}</span>
                  <input type="time" className={world.input} value={x.h} onChange={(e) => up({ h: e.target.value.slice(0, 5) })} data-testid="letter-time" />
                </label>
              </div>
              <p className={world.small}>{W.atNote}</p>
            </>
          ) : null}
        </>
      ) : null}
      <Button type="submit" data-k="btn pri" className={bagCss.main} tone="solid" disabled={mail.busy || !!why} data-testid="letter-send">
        {W.send}
      </Button>
      {why ? (
        <p className={world.small} data-testid="letter-why">
          {why}
        </p>
      ) : null}
      <p className={world.small}>{P.foot(got.set, got.tzOn)}</p>
    </form>
  );
}
