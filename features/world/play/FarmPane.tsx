"use client";
/**
 * 키우기창(W7-① · 시안 World-Sys `sxGrowV` · D11-W7-1 5장) — 작물 / 가축 탭 · 칸 네 개씩.
 * - 빈 칸은 가진 씨앗을 골라 [심기] / [넣기] · 심은 칸은 단계 · 자라는 막대 · 돌보기 · [거두기] · [비우기](한 번 물어요).
 * - 단계 · 다 자랐는지 · 돌볼 때인지는 서버가 셈한 것을 그려요(화면은 남은 시간의 글만 — 기기 시계를 당겨도 안 돼요 · Y109).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import type { FarmKind } from "@/lib/world/crafts";
import { w_farm, w_farm_care, w_farm_clear, w_farm_plant, w_farm_reap } from "@/lib/world/data";
import { FARM } from "@/lib/world/limits";
import { ET } from "@/lib/world/textBase";
import { KT } from "@/lib/world/textCraft";
import type { FarmSide, FarmView, PlotFace } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Bar, Facts, PaneWait, Row, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";
import { useNow } from "./useNow";

const T = KT.farm;
const KINDS = ["crop", "ani"] as const;
const left = (iso: string, now: number) => Math.max(1_000, Date.parse(iso) - now);
const timesOf = (s: FarmSide): string[] => s.plots.flatMap(({ p }) => (p && !p.ripe ? [p.next, p.ends, ...(p.care && !p.care.ok && p.care.from ? [p.care.from] : [])] : []));

export function FarmPane({ v, room, tick, onDone }: PaneProps) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_farm", [c?.id ?? "", room?.id ?? null], () => w_farm(c!.id, room?.id ?? null), !!c, true);
  const got: FarmView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, got ? [got, ...(got.camp ? [got.camp] : [])].flatMap((g) => [...timesOf(g.crop), ...timesOf(g.ani)]) : []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="farm-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={got.char.id} at={room?.id ?? ""} got={got} onDone={onDone} />}
    </div>
  );
}

type Act = ReturnType<typeof useMake>;
function Body({ at, got, onDone }: { at: string; got: FarmView; onDone: () => void }) {
  const [tab, setTab] = useState<FarmKind>("crop");
  const act = useMake(onDone);
  const now = useNow(10_000);
  const count = (s: FarmSide) => s.plots.filter((x) => x.p).length;
  const sum = (k: FarmKind, f: (s: FarmSide) => number) => f(got[k]) + (got.camp ? f(got.camp[k]) : 0);
  const camp = got.camp;
  const group = (camped: boolean, side: FarmSide) => <Plots key={`${tab}${camped}`} at={at} got={got} tab={tab} side={side} camp={camped} act={act} now={now} />;
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={T.tabList}>
        {KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={k === tab} onClick={() => setTab(k)} data-testid={`farm-tab-${k}`}>
            {T.tabs[k](sum(k, count), sum(k, (s) => s.slots))}
          </button>
        ))}
      </div>
      {!got.can ? <p className={world.small}>{KT.away}</p> : null}
      {got.away.length ? (
        <p className={world.small} data-testid="farm-away">
          {ET.farm.away(got.away)}
        </p>
      ) : null}
      {/* 베이스캠프에 있으면 두 묶음(W7-② · 확정 2026-12-22) — 이 베이스캠프의 칸 / 데리고 다니는 칸 */}
      {camp ? (
        <>
          <h4 className={styles.sub} data-testid="farm-camp-head">{ET.farm.camp(camp.n)}</h4>
          {camp[tab].plots.length ? group(true, camp[tab]) : <p className={world.small}>{ET.farm.noCamp[tab]}</p>}
          {camp[tab].plots.length ? <p className={world.small}>{tab === "crop" ? ET.farm.foot.crop(camp.crop.base, camp.crop.slots - camp.crop.base) : ET.farm.foot.ani(camp.ani.base)}</p> : null}
          <h4 className={styles.sub}>{ET.farm.carry}</h4>
        </>
      ) : null}
      {got[tab].plots.length ? group(false, got[tab]) : <p className={world.small}>{T.noSlots[tab]}</p>}
      <p className={world.small}>{T.foot[tab](got[tab].base)}</p>
      {got.act ? <p className={world.small}>{T.actOne}</p> : null}
    </>
  );
}

/** 칸 한 묶음(네 칸씩) — camp = 지금 있는 베이스캠프의 칸인가 */
function Plots({ at, got, tab, side, camp, act, now }: { at: string; got: FarmView; tab: FarmKind; side: FarmSide; camp: boolean; act: Act; now: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Record<string, { win: boolean; text: string }>>({});
  const pages = Math.max(1, Math.ceil(side.plots.length / FARM.per));
  const p = Math.min(page, pages);
  return (
    <>
      <ul className={styles.list} data-testid={camp ? "farm-camp" : "farm-list"}>
        {side.plots.slice((p - 1) * FARM.per, p * FARM.per).map((x) => {
          const flip = () => setOpen(open === x.at ? null : x.at);
          const said = res[x.at];
          const note = said ? (
            <p className={styles.res} data-ok={said.win ? "1" : "0"} role="status" data-testid="farm-res">
              {said.text}
            </p>
          ) : null;
          if (!x.p)
            return (
              <Row key={x.at} testId="plot" name={T.empty(x.at + 1)} sub={T.emptySub[tab]} open={open === x.at} onOpen={flip}>
                {note}
                <Empty at={at} me={got.char.id} slot={x.at} kind={tab} camp={camp} got={got} side={side} act={act} onPlanted={() => setRes((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== String(x.at))))} />
              </Row>
            );
          const t = x.p;
          const sub = t.ripe ? T.ready : t.making ? T.next(left(t.next, now)) : T.grow(t.stages[t.stage] ?? "", left(t.next, now));
          return (
            <Row key={t.id} testId="plot" name={T.slot(x.at + 1, t.n)} sub={sub} mark={t.ripe ? T.reap : ""} ready={t.ripe} open={open === x.at} onOpen={flip}>
              {note}
              <Grown at={at} me={got.char.id} t={t} got={got} act={act} now={now} onRes={(r) => setRes((m) => ({ ...m, [x.at]: r }))} />
            </Row>
          );
        })}
      </ul>
      <Pager page={p} pages={pages} onGo={setPage} />
    </>
  );
}

/** 빈 칸 — 가진 씨앗(새끼) 가운데 하나를 골라 심어요 */
function Empty({ at, me, slot, kind, camp, got, side, act, onPlanted }: { at: string; me: string; slot: number; kind: FarmKind; camp: boolean; got: FarmView; side: FarmSide; act: Act; onPlanted: () => void }) {
  const [want, setWant] = useState("");
  const f = side.seeds.find((s) => s.id === want) ?? side.seeds[0];
  const why = !f ? T.noSeed[kind] : f.fac ? T.facSeed(f.fac) : !got.left ? T.noAct : "";
  return (
    <>
      {f ? (
        <label className={styles.pickRow}>
          <small>{T.what[kind]}</small>
          <select className={world.input} value={f.id} onChange={(e) => setWant(e.target.value)} data-testid="farm-seed">
            {side.seeds.map((s) => (
              <option key={s.id} value={s.id}>
                {T.seed(s.n, s.seed, s.have)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className={styles.acts} data-full="1">
        <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can || !!why} onClick={() => void act.run(() => w_farm_plant(at, me, f!.id, slot, camp), () => T.planted[kind]).then((d) => d && onPlanted())} data-testid="farm-plant">
          {T.plant[kind]}
        </Button>
      </div>
      {why ? <p className={styles.why}>{why}</p> : null}
    </>
  );
}

/** 심은 칸 — 자라는 막대 · 돌보기 · 거두기 · 비우기 */
function Grown({ at, me, t, got, act, now, onRes }: { at: string; me: string; t: PlotFace; got: FarmView; act: Act; now: number; onRes: (r: { win: boolean; text: string }) => void }) {
  const [ask, setAsk] = useState(false);
  const K = T.row;
  const from = Date.parse(t.from);
  const span = Math.max(1, Date.parse(t.ends) - from);
  const pct = t.ripe ? 100 : Math.min(99, Math.max(0, Math.floor(((now - from) / span) * 100)));
  const after = t.after === "gone" ? T.after.gone : t.after === "prod" ? T.after.prod(t.prodH) : T.after.regrow(t.again);
  const outs = t.out.map((o) => T.out(o.n, o.a, o.b)).join(" · ");
  const stage = t.ripe || t.making ? t.stages.length : t.stage;
  const c = t.care;
  const off = act.busy || !got.can;
  return (
    <>
      {t.pic ? <CroppedImage img={{ file: t.pic }} ratio={null} alt="" className={styles.art} /> : null}
      {t.say && !t.making ? <p>{t.say}</p> : null}
      {!t.ripe ? (
        <>
          <Bar pct={pct} label={T.bar} />
          <small>{t.making ? T.next(left(t.ends, now)) : T.left(left(t.ends, now))}</small>
        </>
      ) : null}
      <Facts
        rows={[
          [K.stage, [...t.stages.map((s, i) => (i === stage ? `[${s}]` : s)), stage >= t.stages.length ? `[${T.grown}]` : T.grown].join(" → ")],
          [K.at, t.fac ? T.at.fac(t.fac) : T.at.any],
          ...(c ? ([[K.care, T.care(c.n, c.h, c.b, c.v, c.done)]] as const) : []),
          [K.roll, t.roll ? T.roll(t.roll.stat, got.die, t.roll.dc, t.roll.half) : T.rollNone],
          [K.out, `${outs}${t.one && t.out.length > 1 ? ` (${T.outOne})` : ""} · ${after}`],
        ]}
      />
      {ask ? (
        <>
          <p className={styles.why}>{T.clearAsk}</p>
          <div className={styles.acts}>
            <Button data-k="btn" tone="danger" disabled={off} onClick={() => void act.run(() => w_farm_clear(at, me, t.id), () => T.cleared).then(() => setAsk(false))} data-testid="farm-clear-go">
              {T.clearGo}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(false)}>
              {T.clearStop}
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.acts}>
          {c && !t.ripe ? (
            <Button data-k="btn" disabled={off || !c.ok || !got.left} onClick={() => void act.run(() => w_farm_care(at, me, t.id), () => T.cared(c.n))} data-testid="farm-care">
              {T.careGo(c.n, c.ok || !c.from ? 0 : left(c.from, now))}
            </Button>
          ) : null}
          <Button
            data-k="btn pri"
            tone="solid"
            disabled={off || !t.ripe}
            onClick={() => void act.run(() => w_farm_reap(at, me, t.id), () => T.reaped).then((d) => d?.res && onRes(d.res))}
            data-testid="farm-reap"
          >
            {T.reap}
          </Button>
          <Button data-k="btn" tone="danger" disabled={off} onClick={() => setAsk(true)} data-testid="farm-clear">
            {T.clear}
          </Button>
        </div>
      )}
      {c?.ok && !got.left ? <p className={styles.why}>{T.noAct}</p> : null}
    </>
  );
}
