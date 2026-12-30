"use client";
/**
 * 세계 설정 › 시간 · 시스템 › 켜기(W4-③ · 시안 World-Set `sTime` · `sSysOn` · D11-W4-3 2장 ②).
 * - 시간: 일차 표시 · 표기(1일차 / DAY 1 / 직접 — N 자리에 숫자). 시간대(낮 · 밤)는 TimeActSec.tsx(W5-③-가).
 * - 시스템 › 켜기: 29가지를 다섯 묶음으로. 대련은 전투가 켜져야 · 정신력 · 광기는 정신력 상태가 켜져야(서버도 같은 규칙 — Y63).
 *   값만 저장해요. 아직 만들지 않은 시스템은 켜 두어도 버튼이 생기지 않아요. 시스템별로 정할 것은 그 시스템의 묶음에서.
 * 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 */
import { useState } from "react";
import { Toggle } from "@/features/admin/home/parts";
import { DAY_FMTS, dayLabel, dayOwnOk, type DayFmt } from "@/lib/world/day";
import { FLOW, ITEM_LIMITS } from "@/lib/world/limits";
import { MT } from "@/lib/world/textMpc";
import { FT, SYS_GROUPS, SYS_NAME } from "@/lib/world/textFlow";
import type { SysKey } from "@/lib/world/keys";
import type { WorldDetail } from "@/lib/world/types";
import { ButtonLink } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";
import { PE } from "@/lib/world/textPlaceEdit";
import { CountField } from "../Field";
import styles from "../world.module.css";
import { Segs } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

type P = { dr: WorldDraft; d: WorldDetail };
const live = (d: WorldDetail) => d.status === "live" || d.status === "rest";

export function DaySub({ dr, d }: P) {
  const { now: f, set: put } = dr;
  const T = FT.time;
  const own = f.dayFmt === "own";
  const bad = own && !dayOwnOk(f.dayOwn);
  // 미리보기 — 세계 머리줄의 "3일차"(시안 tm.now)
  const sample = f.dayOn && !bad ? dayLabel(f, 3) : T.off;
  return (
    <>
      <Toggle on={f.dayOn} label={T.dayTgl} sub={T.daySub} onChange={(dayOn) => put({ dayOn })} testId="set-day-on" />
      {f.dayOn ? (
        <>
          <p className={set.lab}>{T.fmt}</p>
          <Segs label={T.fmt} items={DAY_FMTS.map((k) => [k, T.fmtName[k]] as const)} value={f.dayFmt} onPick={(dayFmt: DayFmt) => put({ dayFmt })} testId="set-day-fmt" />
          {own ? (
            <CountField label={T.own} value={f.dayOwn} max={FLOW.dayOwn} placeholder={T.ownPh} onChange={(dayOwn) => put({ dayOwn })} err={bad ? T.ownErr : undefined} testId="set-day-own" />
          ) : null}
        </>
      ) : null}
      <p className={set.lab}>{T.now}</p>
      <p className={styles.small} data-testid="set-day-sample">
        {sample}
      </p>
      {live(d) ? <p className={styles.small}>{T.live}</p> : null}
    </>
  );
}

export function SysOnSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const T = FT.sys;
  const [grp, setGrp] = useState(SYS_GROUPS[0]!.k);
  const g = SYS_GROUPS.find((x) => x.k === grp) ?? SYS_GROUPS[0]!;
  const why = (k: SysKey): string => (k === "spar" && !f.sys.battle ? T.sparWhy : k === "madness" && !f.bars.men.on && !f.sys.madness ? T.madWhy : "");
  const flip = (k: SysKey) => {
    const next = { ...f.sys, [k]: !f.sys[k] };
    // 전투를 끄면 대련도 같이 꺼져요(시안 그대로)
    if (k === "battle" && !next.battle) next.spar = false;
    put({ sys: next });
  };
  return (
    <>
      <Segs label={T.groups} items={SYS_GROUPS.map((x) => [x.k, `${x.n} · ${T.count(x.list.filter((k) => f.sys[k]).length, x.list.length)}`] as const)} value={g.k} onPick={setGrp} testId="set-sys-grp" />
      {live(d) ? <p className={styles.small}>{T.live}</p> : null}
      {g.list.map((k) => {
        const w = why(k);
        return <Toggle key={k} on={f.sys[k]} label={SYS_NAME[k][0]} sub={w || SYS_NAME[k][1]} disabled={!!w} onChange={() => flip(k)} testId={`set-sys-${k}`} />;
      })}
      {errors.sys ? <p className={styles.err}>{T.err}</p> : null}
      <p className={styles.small}>{T.later}</p>
    </>
  );
}

/** 세계 설정 › 시스템 › 지도 — 정할 것은 장소 · 지도 화면의 〈지도 · 공통〉으로 옮겼어요(W9-③ · 확정 2026-12-31). 여기서는 여는 버튼만 · 켜고 끄기는 시스템 › 켜기 */
export function MapSub({ boardId, d }: { boardId: string; d: WorldDetail }) {
  return (
    <>
      <p className={styles.small}>{PE.cfgT.moved}</p>
      <ButtonLink href={`${ROUTES.worldPlaces(boardId, d.id)}?it=cfg`}>
        {PE.open}
      </ButtonLink>
    </>
  );
}

/**
 * 세계 설정 › 시스템 › 상점(W6-① · 시안 World-Mgr "MPC 공통" · D11-W6-1 2장 ①) — 화폐 이름 · MPC 호감도 쓰기.
 * MPC 목록 · 파는 물건은 목록 관리(W9-②)에서 정해요. 저장을 눌러야 돼요(다른 칸과 같은 저장 줄)
 */
export function ShopSub({ dr }: P) {
  const { now: f, set: put, errors } = dr;
  const T = MT.set;
  return (
    <>
      {!f.sys.shop ? <p className={styles.small}>{T.shopOff}</p> : null}
      <CountField label={T.coin} value={f.shop.coin} max={ITEM_LIMITS.coin} placeholder={T.coinPh} hint={T.coinSub} onChange={(coin) => put({ shop: { ...f.shop, coin } })} err={errors.shop ? T.coinErr : undefined} testId="set-shop-coin" />
      <Toggle on={f.shop.loveW} label={T.love} sub={T.loveSub} onChange={(loveW) => put({ shop: { ...f.shop, loveW } })} testId="set-shop-love" />
      <p className={styles.small}>{T.later}</p>
    </>
  );
}
