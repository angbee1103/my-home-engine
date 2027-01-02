"use client";
/**
 * 도감창(W10-①-가 · 시안 World-Rec `dxV` · D11-W10-1) — 탭 [세계관] / [정보 N/M] / [엔딩 N/M].
 * - 정보 탭은 보기(모두 · 정보 · 핸드아웃 · 적 · 아이템)와 이름 찾기 · 아이템이면 종류까지.
 * - 못 얻은 것은 서버가 **수만** 줘요 — 여기서 그 수만큼 ???를 그려요(찾는 중 · 종류를 고른 동안에는 안 그려요). 숨김이면 수도 안 와요.
 * - GM 모드면 아무도 못 얻은 것까지 모두와, 누가 얻었는지를 봐요. 구경꾼은 세계관과 공개된 핸드아웃만.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { stampText } from "@/lib/text/date";
import { w_dex, w_hand_open } from "@/lib/world/data";
import { dayLabel } from "@/lib/world/day";
import { DEX } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { DT, type DexViewKey } from "@/lib/world/textDex";
import type { DexRow, DexView, PlayRoom, PlayView } from "@/lib/world/types";
import { FitPic } from "../FitPic";
import { IntroPic } from "../Pics";
import world from "../world.module.css";
import { useGmOn } from "./gmMode";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Facts, PaneWait, Row, WhoPick, useFresh, useWho, type PaneProps } from "./SysParts";

type Tab = "lore" | "info" | "end";
const VIEWS: readonly DexViewKey[] = ["all", "info", "ho", "enemy", "item"];
const viewOf = (r: DexRow): DexViewKey => (r.k === "tracker" ? "enemy" : r.k === "end" ? "all" : r.k);

export function DexPane({ v, room, tick, onDone }: PaneProps) {
  const gm = useGmOn(v.gm);
  const who = useWho({ v, room });
  const c = gm ? undefined : who.c;
  const q = useDoor("w_dex", [v.world.id, c?.id ?? null, gm], () => w_dex(v.world.id, c?.id ?? null, gm), true, true);
  const got: DexView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="dex-pane">
      <h3 data-k="sub">{DT.title}</h3>
      {gm ? <p className={world.small}>{DT.readOnly.gm}</p> : <WhoPick {...who} label={DT.pick} />}
      {!got ? <PaneWait none={false} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={`${got.char?.id ?? ""}${got.gm ? "gm" : ""}`} v={v} room={room} got={got} again={() => void q.refetch()} onDone={onDone} />}
    </div>
  );
}

function Body({ v, room, got, again, onDone }: { v: PlayView; room: PlayRoom | null; got: DexView; again: () => void; onDone: () => void }) {
  const tabs: Tab[] = [...(got.on.dex ? (["lore", "info"] as const) : []), ...(got.on.end ? (["end"] as const) : [])];
  const [tab0, setTab] = useState<Tab>(tabs[0] ?? "lore");
  const tab = tabs.includes(tab0) ? tab0 : (tabs[0] ?? "lore");
  const [view, setView] = useState<DexViewKey>("all");
  const [cat, setCat] = useState("");
  const [find, setFind] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState("");
  const narrow = useNarrow();
  const inside = got.gm || got.char !== null;

  const count = (k: DexViewKey) => got.rows.filter((r) => k === "all" || viewOf(r) === k).length;
  const { info, enemy, item } = got.all;
  /** 전체 수 — 셋 가운데 숨김이 있으면 "모두"의 전체는 안 적어요 */
  const total = (k: DexViewKey): number | null => (k === "info" ? info : k === "enemy" ? enemy : k === "item" ? item : k === "ho" ? null : info !== null && enemy !== null && item !== null ? info + enemy + item + count("ho") : null);
  const turn = (f: () => void) => (f(), setPage(1), setOpen(""));
  const q = find.trim();

  const shown = got.rows.filter((r) => (view === "all" || viewOf(r) === view) && (view !== "item" || !cat || r.cat === cat) && (!q || r.n.includes(q)));
  const hidden = (k: "info" | "enemy" | "item") => (!q && !cat && (view === "all" || view === k) && got.all[k] !== null ? Math.max(0, got.all[k]! - count(k)) : 0);
  const lack: (keyof typeof DT.unkSub)[] = (["info", "enemy", "item"] as const).flatMap((k) => Array.from({ length: hidden(k) }, () => k));
  const ends = got.ends;
  const endLack: (keyof typeof DT.unkSub)[] = !got.gm && got.how.end === "q" ? Array.from({ length: Math.max(0, got.endAll - ends.length) }, () => "end" as const) : [];

  /** 얻은 것 → 못 얻은 것의 차례로 한 쪽씩 */
  const list = (rows: DexRow[], unk: (keyof typeof DT.unkSub)[], per: number, none: string) => {
    const n = rows.length + unk.length;
    const pages = Math.max(1, Math.ceil(n / per));
    const p = Math.min(page, pages);
    if (!n) return <p className={world.small}>{none}</p>;
    const all: (DexRow | keyof typeof DT.unkSub)[] = [...rows, ...unk];
    return (
      <>
        <ul className={styles.list} data-testid="dex-list">
          {all.slice((p - 1) * per, p * per).map((r, i) =>
            typeof r === "string" ? (
              <li key={`x${i}`} className={styles.it} data-k="qit" data-off="1" data-testid="dex-unk">
                <p>
                  <b>{DT.unk}</b>
                </p>
                <small>{DT.unkSub[r]}</small>
              </li>
            ) : (
              <One key={`${r.k}${r.id}`} r={r} v={v} room={room} got={got} open={open === `${r.k}${r.id}`} onOpen={() => setOpen(open === `${r.k}${r.id}` ? "" : `${r.k}${r.id}`)} again={again} onDone={onDone} />
            ),
          )}
        </ul>
        <Pager page={p} pages={pages} onGo={(x) => (setPage(x), setOpen(""))} />
      </>
    );
  };
  const hide = got.gm ? DT.hide.gm : inside ? "" : DT.readOnly.watch;
  const hideOf = (k: "info" | "enemy" | "item" | "end") => hide || DT.hide[got.how[k]];
  const cats = got.cats.filter((x) => got.rows.some((r) => r.k === "item" && r.cat === x));
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={DT.tabList}>
        {tabs.map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => turn(() => setTab(t))} data-testid={`dex-tab-${t}`}>
            {t === "lore" ? DT.tabs.lore : t === "info" ? DT.tabs.info(count("all"), total("all")) : DT.tabs.end(ends.length, got.endAll)}
          </button>
        ))}
      </div>
      {tab === "lore" ? (
        <div className={styles.it} data-k="qit" data-testid="dex-lore">
          <p>
            <b>{got.lore.t}</b>
          </p>
          {got.lore.pic ? <IntroPic name={got.lore.t} img={{ file: got.lore.pic.file }} fit={got.lore.pic.fit} /> : null}
          <p className={styles.txt}>{got.lore.b || DT.loreNone}</p>
        </div>
      ) : tab === "end" ? (
        <>
          {list(ends, endLack, narrow ? DEX.ends - 1 : DEX.ends, DT.none.end)}
          <p className={world.small}>{`${DT.foot.end} ${hideOf("end")}`}</p>
        </>
      ) : (
        <>
          {inside ? (
            <label className={styles.pickRow}>
              <small>{DT.view}</small>
              <select className={world.input} value={view} onChange={(e) => turn(() => (setView(e.target.value as DexViewKey), setCat("")))} data-testid="dex-view">
                {VIEWS.map((k) => (
                  <option key={k} value={k}>
                    {DT.views(k, count(k), total(k))}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <input type="search" className={world.input} value={find} placeholder={DT.find} aria-label={DT.find} onChange={(e) => turn(() => setFind(e.target.value))} data-testid="dex-find" />
          {view === "item" && cats.length > 1 ? (
            <div className={styles.slide} role="group" aria-label={DT.cat} data-testid="dex-cats">
              {["", ...cats].map((x) => (
                <button key={x} type="button" aria-pressed={cat === x} onClick={() => turn(() => setCat(x))}>
                  {x || DT.catAll}
                </button>
              ))}
            </div>
          ) : null}
          {q ? <h4 className={styles.sub}>{DT.found(q, shown.length)}</h4> : null}
          {list(shown, lack, narrow ? DEX.per - 1 : DEX.per, q ? DT.noFound(q) : DT.none[inside ? view : "ho"])}
          <p className={world.small}>{`${DT.foot[inside ? view : "ho"]}${view === "ho" && inside && !got.gm ? "" : ` ${view === "all" || view === "ho" ? hide : hideOf(view)}`}`}</p>
        </>
      )}
    </>
  );
}

function One({ r, v, room, got, open, onOpen, again, onDone }: { r: DexRow; v: PlayView; room: PlayRoom | null; got: DexView; open: boolean; onOpen: () => void; again: () => void; onDone: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const R = DT.rows;
  const when = [r.place, r.day && v.day.rules.dayOn ? dayLabel(v.day.rules, r.day) : r.at ? stampText(r.at) : ""].filter(Boolean).join(" · ");
  const sub = r.k === "info" ? DT.sub.info : r.k === "ho" ? DT.sub.ho(r.sec === true) : r.k === "enemy" ? DT.sub.enemy : r.k === "tracker" ? DT.sub.tracker : r.k === "item" ? DT.sub.item(r.cat ?? "") : "";
  const people = r.who ? (r.who.length ? r.who.join(" · ") : DT.nobody) : null;
  const foe = r.k === "enemy" || r.k === "tracker";
  const rows: [string, string][] = [
    ...(r.k === "item" ? ([...(r.cat ? [[R.cat, r.cat]] : []), ...(r.have === undefined ? [] : [[R.have, DT.have(r.have)]])] as [string, string][]) : []),
    ...(when && r.k !== "item" ? ([[foe ? R.met : r.k === "end" ? R.seen : R.at, when]] as [string, string][]) : []),
    ...(foe ? ([[R.kill, DT.kill(r.kill ?? 0)]] as [string, string][]) : []),
    ...(r.how ? ([[R.how, DT.how(r.how, r.flag ?? "", r.self === true)], [R.now, r.sec ? DT.state.sec : DT.state.open]] as [string, string][]) : []),
    ...(people ? ([[foe ? R.metBy : r.k === "end" ? R.seenBy : r.k === "ho" ? R.to : R.got, people]] as [string, string][]) : []),
  ];
  const reveal = async () => {
    if (!room || busy) return;
    setBusy(true);
    const a = await w_hand_open(room.id, got.gm ? null : got.char!.id, r.id).catch(() => null);
    setBusy(false);
    setAsk(false);
    toast.show(a?.ok ? DT.revealed : whyText(a && !a.ok ? a.reason : undefined, DT.act));
    again();
    if (a?.ok) onDone();
  };
  return (
    <Row name={r.n} sub={[sub, r.k === "item" ? (r.have === undefined ? "" : DT.have(r.have)) : when].filter(Boolean).join(" · ")} mark={r.k === "ho" && r.sec ? DT.mark.sec : ""} open={open} onOpen={onOpen} testId="dex-row">
      {r.pic ? <FitPic file={r.pic} fit={r.fit} frame={foe ? "wide" : "free"} max={220} alt={r.n} /> : null}
      {r.b ? <p className={styles.txt}>{r.b}</p> : null}
      {rows.length ? <Facts rows={rows} /> : null}
      {ask ? (
        <div className={styles.acts} data-full="1">
          <small role="alert">{DT.revealAsk}</small>
          <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void reveal()} data-testid="dex-open-yes">
            {DT.reveal}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => setAsk(false)}>
            {DT.revealNo}
          </Button>
        </div>
      ) : r.can && room ? (
        <div className={styles.acts}>
          <Button data-k="btn" onClick={() => setAsk(true)} data-testid="dex-open">
            {DT.reveal}
          </Button>
        </div>
      ) : null}
    </Row>
  );
}
