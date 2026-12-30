"use client";
/** 세계 설정의 오른쪽 미리보기(시안 11-1 `zspv`) — 구역마다 다른 모습을 고치는 중 값으로. 왼쪽 구역 줄의 작은 글(secSay)도 여기에 */
import { useState } from "react";
import { toViewer, useViewer } from "@/lib/data/useDoor";
import { dayLabel } from "@/lib/world/day";
import { BARS, SYSTEMS, W_AL } from "@/lib/world/keys";
import { RULE_LIMITS } from "@/lib/world/limits";
import { dieText } from "@/lib/world/rollRules";
import { JOIN_NAME, PALETTE_NAME, SPEC_NAME, STYLE_NAME, WT } from "@/lib/world/text";
import { CT } from "@/lib/world/textChar";
import { SYS_NAME } from "@/lib/world/textFlow";
import { ROLL_KIND_NAME, RT } from "@/lib/world/textRun";
import { ST } from "@/lib/world/textSet";
import type { WorldDetail, WorldFields } from "@/lib/world/types";
import { Kv, Meter, Pv, SayBox } from "../gm/Pv";
import gm from "../gm/gm.module.css";
import { HeroPic, IntroPic } from "../Pics";
import { WorldCardButton } from "../WorldCardButton";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { SkinPreview } from "./SkinSec";
import { CursorPreview } from "./CursorSec";
import { designOf, say, sysFaceOf, type Sec, type Sub } from "./fields";
import set from "./set.module.css";

const S = WT.set;
const P = ST.pv;
const L = RULE_LIMITS.stat;

/** 왼쪽 구역 줄의 작은 글 — 지금 값 */
export function secSay(sec: Sec, f: WorldFields, d: WorldDetail): string {
  switch (sec) {
    case "basic": return f.name || S.empty;
    case "people": return [`${P.gm} ${d.gm ?? P.none}`, ...(d.gm_side?.cogms.length ? [`${P.cogm} ${d.gm_side.cogms.map((x) => x.nickname).join(", ")}`] : [])].join(" · ");
    case "chr": return `${P.statOf(f.stats.length)} · ${P.barOf(BARS.filter((k) => f.bars[k].on).map((k) => f.bars[k].n).join(", ") || P.none)}`;
    case "dice": return `${dieText({ n: f.dieN, m: f.dieM })} · ${P.goalOf(f.succ)}`;
    case "time": return [f.dayOn ? P.dayOn : "", f.tzOn ? P.tzOf(f.tzN.length) : ""].filter(Boolean).join(" · ") || S.off;
    case "sys": return P.on(SYSTEMS.filter((k) => f.sys[k]).length);
    case "design": return `${STYLE_NAME[f.style]} · ${f.cust ? P.cust : PALETTE_NAME[f.pal]}`;
    case "alert": return P.alOn(W_AL.filter((k) => f.al[k]).length, W_AL.length);
  }
}

export function SecPreview({ d, f, sec, sub, nudge }: { d: WorldDetail; f: WorldFields; sec: Sec; sub: Sub; nudge: number }) {
  const sysFace = sysFaceOf(f);
  return (
    <Pv where={sec === "design" && sub === "bgm" ? P.bgm : P.where[sec]} testId="set-pv" wide>
      {sec === "basic" ? <Basic d={d} f={f} sub={sub} /> : null}
      {sec === "people" ? (
        <>
          <Kv rows={[[P.gm, d.gm ?? P.none], [P.cogm, d.gm_side?.cogms.map((x) => x.nickname).join(", ") || P.none], [P.join, `${JOIN_NAME[f.join]} · ${P.atMost(f.max)}`], [P.per, WT.perLine(f.per_char)], [P.spec, SPEC_NAME[f.spec]]]} />
          <SayBox who={f.sys_name || S.empty} text={P.night} pic={sysFace?.file} fit={sysFace?.crop ? { shape: "sq", crop: sysFace.crop } : undefined} />
        </>
      ) : null}
      {sec === "chr" ? <Chr f={f} /> : null}
      {sec === "dice" ? <Dice f={f} /> : null}
      {sec === "time" ? (
        <>
          <div className={gm.chips}>
            <span className={gm.chip} data-on="1">
              {[f.dayOn ? dayLabel(f, 3) : "", f.tzOn ? (f.tzN.at(-1) ?? "") : ""].filter(Boolean).join(" · ") || P.noTime}
            </span>
          </div>
          {f.tzOn ? (
            <div className={gm.chips}>
              {f.tzN.map((n, i) => (
                <span key={i} className={gm.chip}>
                  {n || S.empty}
                </span>
              ))}
            </div>
          ) : null}
          {f.tzOn ? <p className={world.small}>{P.sleep}</p> : null}
        </>
      ) : null}
      {sec === "sys" ? (
        <>
          <p className={world.small}>{secSay("sys", f, d)}</p>
          <div className={gm.chips}>
            {SYSTEMS.filter((k) => f.sys[k]).map((k) => (
              <span key={k} className={gm.chip}>
                {SYS_NAME[k][0]}
              </span>
            ))}
          </div>
        </>
      ) : null}
      {sec === "design" ? <Design f={f} sub={sub} nudge={nudge} /> : null}
      {sec === "alert" ? (
        W_AL.some((k) => f.al[k]) ? (
          <Kv rows={W_AL.filter((k) => f.al[k]).map((k) => [ST.al.names[k][0], P.al[k]])} />
        ) : (
          <p className={world.small}>{P.noAl}</p>
        )
      ) : null}
    </Pv>
  );
}

/** 목록 카드 · 소개 칸의 그림 · 들어가기 전에 */
function Basic({ d, f, sub }: { d: WorldDetail; f: WorldFields; sub: Sub }) {
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const [on, setOn] = useState(false);
  const design = designOf(f);
  const card = { ...d, name: f.name || S.field.name, one: f.one, pic: f.pic, pic_fit: f.pic_fit, bright: f.bright, join: f.join, spec: f.spec, max: f.max, design };
  return (
    <>
      <WorldCardButton card={card} viewer={me} view="all" on={on} onPick={() => setOn(!on)} />
      {sub === "intro" && (f.pic || f.intro_pic) ? (
        <div className={`${set.sample} ${world.themed}`} style={themedStyle(design)} data-testid="preview-intro">
          <h3>{card.name}</h3>
          <HeroPic w={card} />
          <IntroPic name={card.name} img={f.intro_pic} fit={f.intro_fit} />
        </div>
      ) : null}
      {f.notice_on && f.notice.trim() ? (
        <div className={gm.note}>
          <b>{P.before}</b>
          <p>{f.notice}</p>
        </div>
      ) : null}
    </>
  );
}

function Chr({ f }: { f: WorldFields }) {
  const n = f.stats.length;
  const per = n ? Math.floor(f.total / n) : 0;
  const more = n ? f.total - per * n : 0;
  return (
    <>
      <div>
        <h3>{P.total(f.total)}</h3>
        {f.stats.map((x, i) => {
          const v = Math.min(L.max, Math.max(L.min, per + (i < more ? 1 : 0)));
          return <Meter key={x.id} n={x.n || S.empty} v={String(v)} pct={(v / L.max) * 100} />;
        })}
        <h3>{P.bars}</h3>
        {BARS.filter((k) => f.bars[k].on).map((k) => (
          <Meter key={k} n={f.bars[k].n || S.empty} v={String(f.bars[k].start)} pct={f.bars[k].start} />
        ))}
      </div>
      <div>
        <h3>{P.pf}</h3>
        <Kv rows={[[P.face, P.fixed], ...f.pf.map((x) => [x.n || S.empty, x.ml ? P.many : P.one] as const)]} />
        <h3>{P.start}</h3>
        <Kv rows={[[P.bag, say("bag", f.bag)], [P.eq, f.eq.length ? say("eq", f.eq) : P.none], [P.items, say("items", f.items)], [P.money, `${f.money} ${f.shop.coin}`], [P.join, CT.set.make.approveName[f.approve]]]} />
      </div>
    </>
  );
}

/** 판정 한 번 — 굴린 값은 정해 둔 예시(누를 때마다 안 바뀌게) */
function Dice({ f }: { f: WorldFields }) {
  const die = f.perKind.search ?? { n: f.dieN, m: f.dieM };
  const most = die.n * die.m;
  const roll = Math.min(most, Math.max(die.n, Math.round(most * 0.7)));
  const stat = f.stats[0]?.n || S.empty;
  const v = 7;
  const res = roll + v >= f.succ ? P.ok : P.no;
  return (
    <div className={gm.note}>
      <b>{P.roll(ROLL_KIND_NAME.search, dieText(die))}</b>
      <p>{f.show === "calc" ? P.sum(roll, stat, v, roll + v, f.succ, res) : res}</p>
      <p className={world.small}>{f.critOn ? P.crit(f.critHi >= f.dieN * f.dieM ? String(f.dieN * f.dieM) : P.hi(f.critHi), f.fumLo) : P.noCrit}</p>
      <p className={world.small}>{P.coop(RT.set.coopName[f.coop])}</p>
    </div>
  );
}

function Design({ f, sub, nudge }: { f: WorldFields; sub: Sub; nudge: number }) {
  const design = designOf(f);
  if (sub === "bgm") return <Kv rows={[[S.field.bgmOn, say("bgmOn", f.bgmOn)], [S.field.bgmT, f.bgmT || P.none], [S.field.bgmVol, say("bgmVol", f.bgmVol)]]} />;
  if (sub === "cur") return <CursorPreview design={design} />;
  if (sub !== "font") return <SkinPreview design={design} nudge={nudge} />;
  return (
    <div className={`${set.sample} ${world.themed}`} style={themedStyle(design)}>
      <h3>{S.titleSample}</h3>
      <p>{S.fontSample}</p>
      <span>{WT.tag.open}</span>
    </div>
  );
}
