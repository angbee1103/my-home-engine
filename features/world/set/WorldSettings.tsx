"use client";

/**
 * 세계 설정(시안 11-1 PC · 11-2 폰) — 주소 `/b/<게시판>/<세계>/edit`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - 칸을 고쳐도 [저장] 전에는 세계에 안 걸려요. GM 넘기기 · 공동 GM · 진행 상태 · 지우기는 확인 뒤 바로 돼요.
 * - 구역 여덟: 기본 · 사람 · 캐릭터 규칙 · 판정 · 주사위(W4-①) · 시간 · 시스템(W4-③ ~) · 디자인 · 알림 · 권한(W9-①). 새 기능의 칸은 그 묶음이 SECS에 더해요.
 */
import { useState } from "react";
import Link from "@/components/common/Link";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { toViewer, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get } from "@/lib/world/data";
import { STATUS_NAME, WT } from "@/lib/world/text";
import type { WorldDetail, WorldFieldKey } from "@/lib/world/types";
import { GmMenu } from "../GmMenu";
import { HeroPic, IntroPic } from "../Pics";
import { WorldCardButton } from "../WorldCardButton";
import { WorldOff } from "../WorldOff";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { EntrySub, IntroSub } from "./BasicSec";
import { MakeSub, PfSub, StatSub, TraitSub } from "./CharSec";
import { DeadSub, BagSub, BarSub } from "./CharState";
import { ClashDialog } from "./ClashDialog";
import { DeleteWorld } from "./DeleteWorld";
import { CritSub, DieSub, KindSub } from "./DiceSec";
import { CraftSub, FarmSub } from "./CraftSec";
import { BoxSub } from "./BoxSec";
import { BattleSub, HealSub } from "./BattleSec";
import { PairSub } from "./PairSec";
import { SparSub } from "./SparSec";
import { CommSub, LetterSub } from "./LetterSec";
import { DaySub, MapSub, ShopSub, SysOnSub } from "./TimeSysSec";
import { ActSub, TzSub } from "./TimeActSec";
import { BgmSub, FontSub, ThemeSub } from "./DesignSec";
import { GmSub, JoinSub } from "./PeopleSec";
import { SetSaveBar } from "./SetSaveBar";
import { AlSub, PermSub } from "./AlertSec";
import { BackSub, SkinPreview } from "./SkinSec";
import { PLACE, SECS, SEC_KEYS, designOf, type Sec, type Sub } from "./fields";
import set from "./set.module.css";
import { useLeaveAsk } from "./useLeaveAsk";
import { useWorldDraft, type WorldDraft } from "./useWorldDraft";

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

  return (
    <main className={set.place} data-testid="world-settings">
      <header className={set.head}>
        <Link href={`${ROUTES.board(boardId)}?w=${encodeURIComponent(d.id)}&it=gm`} className={set.back} aria-label={WT.back}>
          <Icon name="arrowLeft" size={18} />
        </Link>
        <h1>{S.title}</h1>
        <span className={set.chip}>{d.name}</span>
        <span className={set.chip}>{STATUS_NAME[d.status]}</span>
        <GmMenu boardId={boardId} worldId={d.id} here="set" />
      </header>
      <div className={set.cols}>
        <nav className={set.nav} aria-label={S.nav}>
          {SEC_KEYS.map((s) => {
            const n = dr.changed.filter((k) => PLACE[k][0] === s).length;
            const bad = errs.some((k) => PLACE[k][0] === s);
            return (
              <button key={s} type="button" aria-pressed={s === sec} onClick={() => go(s, SECS[s][0])} data-testid={`set-sec-${s}`}>
                <b>{S.secs[s]}</b>
                <small>{S.secSub[s]}</small>
                {bad ? <em data-bad="1">{S.fixBadge}</em> : n ? <em>{S.changedBadge(n)}</em> : null}
              </button>
            );
          })}
        </nav>
        <section className={set.mid} aria-label={S.secs[sec]}>
          <div className={world.tabs} role="group" aria-label={S.secs[sec]}>
            {subs.map((x) => (
              <button key={x} type="button" aria-pressed={x === sub} onClick={() => go(sec, x)} data-testid={`set-sub-${x}`}>
                {S.subs[x]}
              </button>
            ))}
          </div>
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
            {sub === "map" ? <MapSub dr={dr} d={d} /> : null}
            {sub === "shop" ? <ShopSub dr={dr} d={d} /> : null}
            {sub === "craft" ? <CraftSub dr={dr} /> : null}
            {sub === "farm" ? <FarmSub dr={dr} /> : null}
            {sub === "box" ? <BoxSub dr={dr} /> : null}
            {sub === "battle" ? <BattleSub dr={dr} d={d} /> : null}
            {sub === "heal" ? <HealSub dr={dr} /> : null}
            {sub === "pair" ? <PairSub dr={dr} /> : null}
            {sub === "spar" ? <SparSub dr={dr} /> : null}
            {sub === "letter" ? <LetterSub dr={dr} /> : null}
            {sub === "comm" ? <CommSub dr={dr} d={d} /> : null}
            {sub === "theme" ? <ThemeSub dr={dr} /> : null}
            {sub === "font" ? <FontSub dr={dr} /> : null}
            {sub === "back" ? <BackSub dr={dr} onNow={() => setNudge((n) => n + 1)} /> : null}
            {sub === "bgm" ? <BgmSub dr={dr} /> : null}
            {sub === "al" ? <AlSub dr={dr} /> : null}
            {sub === "perm" ? <PermSub dr={dr} /> : null}
          </div>
          {sub === "entry" && d.seat === "gm" ? (
            <div className={set.del}>
              <p className={world.small}>{S.delHint}</p>
              <DeleteWorld d={d} boardId={boardId} />
            </div>
          ) : null}
        </section>
        <Preview d={d} dr={dr} pics={sub === "intro"} play={sub === "theme" || sub === "back"} nudge={nudge} />
      </div>
      <SetSaveBar dr={dr} onGo={(k) => go(...PLACE[k])} />
      <ClashDialog dr={dr} />
      {leave}
    </main>
  );
}

/** 오른쪽 미리보기(11-1 zspv) — 목록 카드와 이 세계의 글 모양. 고치는 중 값으로 그려요 */
function Preview({ d, dr, pics, play, nudge }: { d: WorldDetail; dr: WorldDraft; pics: boolean; /** 플레이 화면의 배경 · 효과 · 다크 미리보기 */ play: boolean; nudge: number }) {
  const f = dr.now;
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const design = designOf(f);
  const card = { ...d, name: f.name || S.field.name, one: f.one, pic: f.pic, pic_fit: f.pic_fit, bright: f.bright, join: f.join, spec: f.spec, max: f.max, design };
  const [on, setOn] = useState(false);
  return (
    <aside className={set.preview} aria-label={S.preview}>
      <h2>{S.preview}</h2>
      {play ? <SkinPreview design={design} nudge={nudge} /> : null}
      <WorldCardButton card={card} viewer={me} view="all" on={on} onPick={() => setOn(!on)} />
      {pics && (f.pic || f.intro_pic) ? (
        <div className={`${set.sample} ${world.themed}`} style={themedStyle(design)} data-testid="preview-intro">
          <h3>{card.name}</h3>
          <HeroPic w={card} />
          <IntroPic name={card.name} img={f.intro_pic} fit={f.intro_fit} />
        </div>
      ) : null}
      <div className={`${set.sample} ${world.themed}`} style={themedStyle(design)}>
        <h3>{S.titleSample}</h3>
        <p>{S.fontSample}</p>
        <span>{WT.tag.open}</span>
      </div>
    </aside>
  );
}
