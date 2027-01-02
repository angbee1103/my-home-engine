"use client";

/**
 * 세계 설정(시안 11-1 PC · 11-2 폰) — 주소 `/b/<게시판>/<세계>/edit`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - 칸을 고쳐도 [저장] 전에는 세계에 안 걸려요. GM 넘기기 · 공동 GM · 진행 상태 · 지우기는 확인 뒤 바로 돼요.
 * - 구역 여덟: 기본 · 사람 · 캐릭터 규칙 · 판정 · 주사위(W4-①) · 시간 · 시스템(W4-③ ~) · 디자인 · 알림 · 권한(W9-①). 새 기능의 칸은 그 묶음이 SECS에 더해요.
 */
import { useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get } from "@/lib/world/data";
import { WT } from "@/lib/world/text";
import type { WorldDetail, WorldFieldKey } from "@/lib/world/types";
import { GmFrame, SideTabs, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { WorldOff } from "../WorldOff";
import { EntrySub, IntroSub } from "./BasicSec";
import { MakeSub, PfSub, StatSub, TraitSub } from "./CharSec";
import { DeadSub, BagSub, BarSub } from "./CharState";
import { ClashDialog } from "./ClashDialog";
import { DeleteWorld } from "./DeleteWorld";
import { CritSub, DieSub, KindSub } from "./DiceSec";
import { CraftSub, FarmSub } from "./CraftSec";
import { BoxSub } from "./BoxSec";
import { BattleSub, HealSub } from "./BattleSec";
import { DexSub } from "./DexSec";
import { PairSub } from "./PairSec";
import { SparSub } from "./SparSec";
import { CommSub, LetterSub } from "./LetterSec";
import { DaySub, MapSub, ShopSub, SysOnSub } from "./TimeSysSec";
import { ActSub, TzSub } from "./TimeActSec";
import { BgmSub, FontSub, ThemeSub } from "./DesignSec";
import { GmSub, JoinSub } from "./PeopleSec";
import { SetSaveBar } from "./SetSaveBar";
import { AlSub, PermSub } from "./AlertSec";
import { SecPreview, secSay } from "./SecPreview";
import { CurSub } from "./CursorSec";
import { BackSub } from "./SkinSec";
import { PLACE, SECS, SEC_KEYS, designOf, type Sec, type Sub } from "./fields";
import set from "./set.module.css";
import { useLeaveAsk } from "./useLeaveAsk";
import { useWorldDraft } from "./useWorldDraft";

const S = WT.set;

export function WorldSettings({ boardId, worldId }: { boardId: string; worldId: string }) {
  const q = useDoor("w_get", [worldId], () => w_get(worldId), true, true);
  if (!q.data) return null;
  if (!q.data.ok) {
    if (q.data.error === "blocked") return <WorldOff />;
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.edit(boardId, worldId)} />
      </main>
    );
  }
  // GM 쪽이 아닌 사람 · 다른 게시판의 주소는 "없는 것처럼"
  const d = q.data.data;
  if (!d.gm_side || d.board_id !== boardId)
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.edit(boardId, worldId)} />
      </main>
    );
  return <Settings key={d.id} d={d} boardId={boardId} />;
}

function Settings({ d, boardId }: { d: WorldDetail; boardId: string }) {
  const dr = useWorldDraft(d);
  const leave = useLeaveAsk(dr.changed.length);
  useDocTitle(`${d.name} · ${S.title}`);
  const rawSec = useQueryParam("sec");
  const rawSub = useQueryParam("sub");
  const sec: Sec = (SEC_KEYS as string[]).includes(rawSec) ? (rawSec as Sec) : "basic";
  const subs = SECS[sec] as readonly Sub[];
  const sub: Sub = subs.includes(rawSub as Sub) ? (rawSub as Sub) : subs[0]!;
  const go = (s: Sec, x: Sub) => replaceQuery({ sec: s, sub: x });
  const errs = Object.keys(dr.errors) as WorldFieldKey[];
  const [nudge, setNudge] = useState(0);

  const [sideAt, setSideAt] = useState<{ sub: string; s: Side }>({ sub: "", s: "ed" });
  const side: Side = sideAt.sub === sub ? sideAt.s : "ed";
  return (
    <GmFrame boardId={boardId} d={d} here="set" title={S.title} design={designOf(dr.now)} testId="world-settings" view={rawSec ? "set-sec" : "set-nav"} side={side} foot={<SetSaveBar dr={dr} live={d.status !== "prep"} onGo={(k) => go(...PLACE[k])} />}>
      <nav className={gm.nav} aria-label={S.nav}>
        {SEC_KEYS.map((s) => {
          const n = dr.changed.filter((k) => PLACE[k][0] === s).length;
          const bad = errs.some((k) => PLACE[k][0] === s);
          return (
            <button key={s} type="button" className={gm.pick} aria-pressed={s === sec} onClick={() => go(s, SECS[s][0])} data-testid={`set-sec-${s}`}>
              <span>
                <b>{S.secs[s]}</b>
                <small>{secSay(s, dr.now, d)}</small>
              </span>
              {bad ? (
                <em className={gm.mark} data-bad="1">
                  {S.fixBadge}
                </em>
              ) : n ? (
                <em className={gm.mark}>{S.changedBadge(n)}</em>
              ) : null}
            </button>
          );
        })}
        {d.seat === "gm" ? <DeleteWorld d={d} boardId={boardId} /> : null}
      </nav>
      <section className={gm.item} aria-label={S.secs[sec]}>
        <div className={gm.top}>
          <button type="button" className={`${gm.ib} ${gm.bk}`} onClick={() => replaceQuery({ sec: null, sub: null })} aria-label={S.nav}>
            <Icon name="arrowLeft" size={18} />
          </button>
          <h2>{S.secs[sec]}</h2>
          <SideTabs side={side} set={(x) => setSideAt({ sub, s: x })} />
        </div>
        <div role="group" aria-label={S.secs[sec]} className={gm.tabs} data-k="tabs">
          {subs.map((x) => (
            <button key={x} type="button" aria-pressed={x === sub} onClick={() => go(sec, x)} data-testid={`set-sub-${x}`}>
              {S.subs[x]}
            </button>
          ))}
        </div>
        <div className={gm.scroll} data-slim="1">
          <div className={set.form}>
            {sub === "intro" ? <IntroSub dr={dr} /> : null}
            {sub === "entry" ? <EntrySub dr={dr} d={d} /> : null}
            {sub === "gm" ? <GmSub d={d} /> : null}
            {sub === "join" ? <JoinSub dr={dr} d={d} /> : null}
            {sub === "stat" ? <StatSub dr={dr} d={d} /> : null}
            {sub === "trait" ? <TraitSub dr={dr} d={d} /> : null}
            {sub === "bar" ? <BarSub dr={dr} d={d} /> : null}
            {sub === "bag" ? <BagSub dr={dr} d={d} /> : null}
            {sub === "make" ? <MakeSub dr={dr} d={d} /> : null}
            {sub === "pf" ? <PfSub dr={dr} d={d} /> : null}
            {sub === "die" ? <DieSub dr={dr} d={d} /> : null}
            {sub === "kind" ? <KindSub dr={dr} d={d} /> : null}
            {sub === "crit" ? <CritSub dr={dr} d={d} /> : null}
            {sub === "day" ? <DaySub dr={dr} d={d} /> : null}
            {sub === "tz" ? <TzSub dr={dr} d={d} /> : null}
            {sub === "dead" ? <DeadSub dr={dr} /> : null}
            {sub === "act" ? <ActSub dr={dr} d={d} /> : null}
            {sub === "on" ? <SysOnSub dr={dr} d={d} /> : null}
            {sub === "map" ? <MapSub boardId={boardId} d={d} /> : null}
            {sub === "shop" ? <ShopSub dr={dr} d={d} /> : null}
            {sub === "craft" ? <CraftSub dr={dr} /> : null}
            {sub === "farm" ? <FarmSub dr={dr} /> : null}
            {sub === "box" ? <BoxSub dr={dr} /> : null}
            {sub === "battle" ? <BattleSub dr={dr} d={d} /> : null}
            {sub === "heal" ? <HealSub dr={dr} /> : null}
            {sub === "pair" ? <PairSub dr={dr} /> : null}
            {sub === "spar" ? <SparSub dr={dr} /> : null}
            {sub === "dex" ? <DexSub dr={dr} /> : null}
            {sub === "letter" ? <LetterSub dr={dr} /> : null}
            {sub === "comm" ? <CommSub dr={dr} d={d} /> : null}
            {sub === "theme" ? <ThemeSub dr={dr} /> : null}
            {sub === "font" ? <FontSub dr={dr} /> : null}
            {sub === "back" ? <BackSub dr={dr} onNow={() => setNudge((n) => n + 1)} /> : null}
            {sub === "cur" ? <CurSub dr={dr} /> : null}
            {sub === "bgm" ? <BgmSub dr={dr} /> : null}
            {sub === "al" ? <AlSub dr={dr} /> : null}
            {sub === "perm" ? <PermSub dr={dr} /> : null}
          </div>
        </div>
      </section>
      <SecPreview d={d} f={dr.now} sec={sec} sub={sub} nudge={nudge} />
      <ClashDialog dr={dr} />
      {leave}
    </GmFrame>
  );
}
