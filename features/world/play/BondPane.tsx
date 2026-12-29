"use client";
/**
 * 유대 · 스킬창(W7-⑤ · 시안 World-Sys `sxBondV` · D11-W7-5) — 탭 셋: 내 스킬(그림 · 효과 · 횟수 · 비용 · [쓰기]) / 협동 스킬(열린 사람만) / 유대(고정 · 이름 골라 보기).
 * - 유대는 모두가 보는 값이라 구경꾼도 봐요(모든 캐릭터에서 골라요). 내 스킬 탭은 그 캐릭터의 주인 · GM 쪽에게만, 스킬을 쓰는 세계에서만 있어요.
 * - 화면은 어느 스킬을 누구에게만 보내요. 막힌 까닭 · 남은 횟수는 서버의 답을 그대로 그려요(Y139). 고정은 내 계정에만 남아요(Y142).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { bondStageAt } from "@/lib/world/bonds";
import { w_bond, w_bond_pin, w_skill_use } from "@/lib/world/data";
import { SKILL } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { BDT } from "@/lib/world/textBody";
import { UT as T, whySkill } from "@/lib/world/textBond";
import { PRT } from "@/lib/world/textPair";
import { KT } from "@/lib/world/textCraft";
import type { BondView } from "@/lib/world/types";
import { SkillPicButtons, SkillPicView } from "../char/SkillPic";
import { SkillTextButton } from "../char/SkillText";
import world from "../world.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Bar, Facts, PaneWait, Row, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";

type Tab = keyof typeof T.tabs;
type Skill = NonNullable<BondView["skill"]>["list"][number];

export function BondPane({ v, room, tick, onDone }: PaneProps) {
  const who = useWho({ v, room, all: true });
  const { c } = who;
  const q = useDoor("w_bond", [c?.id ?? "", room?.id ?? null], () => w_bond(c!.id, room?.id ?? null), !!c, true);
  const got: BondView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="bond-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? (
        <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} />
      ) : (
        <Body key={got.char.id} at={room?.id ?? ""} got={got} onDone={onDone} refetch={() => void q.refetch()} />
      )}
    </div>
  );
}

function Body({ at, got, onDone, refetch }: { at: string; got: BondView; onDone: () => void; refetch: () => void }) {
  const tabs = (["skill", "coop", "bond"] as const).filter((t) => t !== "skill" || got.skill?.on);
  const [want, setWant] = useState<Tab | "">("");
  const tab: Tab = want && tabs.includes(want) ? want : tabs[0]!;
  return (
    <>
      <div className={play.seg} data-k="seg" role="group" aria-label={T.title}>
        {tabs.map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => setWant(t)} data-testid={`bond-tab-${t}`}>
            {t === "bond" ? got.set.name : T.tabs[t]}
          </button>
        ))}
      </div>
      {tab === "skill" ? <Skills at={at} got={got} s={got.skill!} onDone={onDone} refetch={refetch} /> : tab === "coop" ? <Coops got={got} /> : <Bonds got={got} refetch={refetch} />}
    </>
  );
}

/* ── 내 스킬 ── */
function Skills({ at, got, s, onDone, refetch }: { at: string; got: BondView; s: NonNullable<BondView["skill"]>; onDone: () => void; refetch: () => void }) {
  return (
    <>
      {got.own && !got.can && s.list.some((k) => k.kind === "use") ? <p className={world.small}>{KT.away}</p> : null}
      {!s.list.length ? (
        <p className={world.small} data-testid="skill-none">
          {s.wait ? T.why.wait : T.noSkill}
        </p>
      ) : (
        <SkillList at={at} got={got} s={s} onDone={onDone} refetch={refetch} />
      )}
    </>
  );
}
type SkillsProps = { at: string; got: BondView; s: NonNullable<BondView["skill"]>; onDone: () => void; refetch: () => void };
/** 하나면 펼친 채 · 여럿이면 이름 줄을 눌러 펼쳐요(많으면 쪽으로) */
function SkillList(p: SkillsProps) {
  const { list } = p.s;
  const [open, setOpen] = useState<string | null>(list[0]?.id ?? null);
  const [page, setPage] = useState(1);
  const one = list[0]!;
  if (list.length === 1)
    return (
      <section className={styles.it} data-k="qit" aria-label={one.n} data-testid="skill-card">
        <div className={styles.petHead}>
          <span>
            <b data-testid="skill-name">{one.n}</b>
          </span>
        </div>
        <SkillBody key={one.id} {...p} k={one} />
      </section>
    );
  const pages = Math.ceil(list.length / SKILL.page);
  const at = Math.min(page, pages);
  return (
    <>
      <ul className={styles.list} data-testid="skill-list">
        {list.slice((at - 1) * SKILL.page, at * SKILL.page).map((k) => (
          <Row key={k.id} testId="skill-row" name={k.n} sub={k.eff} mark={k.cnt} open={open === k.id} onOpen={() => setOpen(open === k.id ? null : k.id)}>
            <SkillBody {...p} k={k} />
          </Row>
        ))}
      </ul>
      {pages > 1 ? <Pager page={at} pages={pages} onGo={setPage} /> : null}
    </>
  );
}
function SkillBody({ at, got, s, k, onDone, refetch }: SkillsProps & { k: Skill }) {
  const me = got.char.id;
  const [to, setTo] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const act = useMake(onDone);
  // 부활 스킬이면 사망한 사람만 골라요(W8-①-나). 처음에는 나 — 고른 사람이 방을 나가면 다시 나로
  const list = k.back ? s.downs.map((m) => ({ ...m, hp: null })) : k.mut ? s.mates.filter((m) => s.muts.some((x) => x.id === m.id)) : s.mates;
  const pick = list.some((m) => m.id === to) ? to : (list.find((m) => m.id === me)?.id ?? list[0]?.id ?? "");
  // 고른 여러 명 — 그사이 방을 나간 사람 · GM이 줄인 수만큼은 빠져요
  const many = k.aims > 1;
  const picks = sel.filter((x) => list.some((m) => m.id === x)).slice(0, k.aims);
  const why = k.kind === "later" ? T.why.later : k.kind === "always" ? T.why.always : k.why ? whySkill(k.why, k.day) : k.back && !s.downs.length ? T.why.down : k.mut && !s.muts.length ? BDT.noMut : "";
  return (
    <>
      <SkillPicView name={k.n} file={k.pic} fit={k.fit} />
      <Facts rows={[...(k.say ? ([[T.textRows.say, k.say]] as const) : []), ...(k.desc ? ([[T.textRows.desc, k.desc]] as const) : []), [T.rows.eff, k.eff], [T.rows.when, k.when], ...(k.cnt ? ([[T.rows.cnt, k.cnt]] as const) : []), ...(k.cost ? ([[T.rows.cost, k.cost]] as const) : []), [T.rows.pic, k.pic ? T.picHas : T.picNone]]} />
      {k.kind === "use" && got.own ? (
        <>
          {many ? (
            <div className={styles.pickRow}>
              <small id={`to-${k.id}`} data-testid="skill-to-n">
                {T.toN(k.aims, picks.length)}
              </small>
              <div className={styles.many} data-k="seg" role="group" aria-labelledby={`to-${k.id}`} data-testid="skill-to-many">
                {list.map((m) => {
                  const on = picks.includes(m.id);
                  return (
                    <button key={m.id} type="button" aria-pressed={on} disabled={!got.can || (!on && picks.length >= k.aims)} onClick={() => setSel(on ? picks.filter((x) => x !== m.id) : [...picks, m.id])} data-testid="skill-to-one">
                      {s.hpName && m.hp !== null ? T.toHp(m.n, s.hpName, m.hp) : m.n}
                    </button>
                  );
                })}
              </div>
              <small>{T.toHint}</small>
            </div>
          ) : k.aims ? (
            <label className={styles.pickRow}>
              <small>{T.to}</small>
              <select className={world.input} value={pick} disabled={!got.can} onChange={(e) => setTo(e.target.value)} data-testid="skill-to">
                {list.map((m) => (
                  <option key={m.id} value={m.id}>
                    {s.hpName && m.hp !== null ? T.toHp(m.n, s.hpName, m.hp) : m.n}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className={styles.acts} data-full="1">
            <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can || !!k.why || (many ? !picks.length : k.aims > 0 && !pick)} onClick={() => void act.run(() => w_skill_use(at, me, k.id, many ? picks : k.aims ? pick : null), (r) => r.res?.text ?? T.used(k.n))} data-testid="skill-use">
              {T.use}
            </Button>
          </div>
        </>
      ) : null}
      {why ? (
        <p className={styles.why} data-testid="skill-why">
          {why}
        </p>
      ) : null}
      {got.own ? (
        <div className={styles.acts}>
          <SkillTextButton id={me} k={k} onDone={refetch} />
          <SkillPicButtons id={me} skill={k.id} name={k.n} file={k.pic} fit={k.fit} onDone={refetch} />
        </div>
      ) : null}
    </>
  );
}

/* ── 협동 스킬 ── 열린 사람만 이름이 나와요 */
function Coops({ got }: { got: BondView }) {
  const open = got.others.filter((o) => o.open.length);
  const [want, setWant] = useState("");
  const now = open.find((o) => o.id === want) ?? open[0];
  if (!now)
    return (
      <p className={world.small} data-testid="coop-none">
        {T.coopNone(got.set.name, got.coopFrom)}
        {got.coopPair ? ` ${PRT.bondPair}.` : ""}
      </p>
    );
  return (
    <>
      {open.length > 1 ? (
        <label className={styles.pickRow}>
          <small>{T.coopWho}</small>
          <select className={world.input} value={now.id} onChange={(e) => setWant(e.target.value)} data-testid="coop-who">
            {open.map((o) => (
              <option key={o.id} value={o.id}>
                {o.n}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {now.open.map((i) => {
        const k = got.coops[i];
        return k ? (
          <section key={k.n} className={styles.it} data-k="qit" aria-label={k.n} data-testid="coop-card">
            <div className={styles.petHead}>
              <span>
                <b>{T.coopName(k.n, now.n)}</b>
              </span>
              <span className={styles.mark}>{T.coopOpen}</span>
            </div>
            {k.d ? <p>{k.d}</p> : null}
            <Facts rows={[[T.rows.eff, k.eff], [T.rows.ppl, T.coopPpl(k.ppl, k.bond, got.set.name)], [T.rows.whenCnt, [T.coopBat, k.cnt].filter(Boolean).join(" · ")], [T.rows.cost, k.cost]]} />
          </section>
        ) : null;
      })}
      <p className={world.small}>
        {T.coopFoot}
        {got.coopPair ? ` ${PRT.bondPair}.` : ""}
      </p>
    </>
  );
}

/* ── 유대 ── */
function Bonds({ got, refetch }: { got: BondView; refetch: () => void }) {
  const toast = useToast();
  const [want, setWant] = useState("");
  const [busy, setBusy] = useState(false);
  const pins = got.pins.flatMap((id) => got.others.filter((o) => o.id === id));
  const sel = got.others.find((o) => o.id === want) ?? got.others[0];
  const pin = async (id: string, on: boolean) => {
    setBusy(true);
    const r = await w_bond_pin(got.char.id, id, on).catch(() => null);
    if (!r?.ok) toast.show(r && r.reason === "pins_full" ? T.pinFull : whyText(r ? r.reason : undefined, KT.actFail));
    refetch();
    setBusy(false);
  };
  const card = (o: BondView["others"][number], full: boolean) => {
    const is = got.pins.includes(o.id);
    return (
      <section className={styles.it} data-k="qit" aria-label={o.n} data-testid={full ? "bond-one" : "bond-pinned"}>
        <div className={styles.petHead}>
          <span>
            <b>{T.bondTo(o.n, o.stage)}</b>
            {o.pair ? <small data-testid="bond-pair">{PRT.mine}</small> : null}
          </span>
          <span className={styles.mark} data-testid="bond-v">
            {T.bar(o.v, got.set.max)}
          </span>
        </div>
        <Bar pct={Math.round((100 * o.v) / Math.max(1, got.set.max))} label={T.barLabel(o.n, got.set.name)} />
        {full ? <Facts rows={[[T.rows.stage, T.stages(got.stages, bondStageAt(got.stages, o.v))], [T.rows.up, T.ups(got.set)]]} /> : null}
        {full && got.stages[bondStageAt(got.stages, o.v)]?.d ? <p>{got.stages[bondStageAt(got.stages, o.v)]!.d}</p> : null}
        {got.own ? (
          <div className={styles.acts}>
            <Button data-k="btn" disabled={busy} aria-label={`${o.n} ${is ? T.unpin : T.pin}`} onClick={() => void pin(o.id, !is)} data-testid="bond-pin">
              {is ? T.unpin : T.pin}
            </Button>
          </div>
        ) : null}
      </section>
    );
  };
  if (!sel) return <p className={world.small}>{T.nobody}</p>;
  return (
    <>
      {got.own ? (
        <>
          <h4 className={styles.sub}>{T.pins(pins.length)}</h4>
          {pins.length ? pins.map((o) => <div key={o.id}>{card(o, false)}</div>) : <p className={world.small}>{T.pinNone}</p>}
        </>
      ) : null}
      <h4 className={styles.sub}>{T.byName}</h4>
      <label className={styles.pickRow}>
        <small>{T.name}</small>
        <select className={world.input} value={sel.id} onChange={(e) => setWant(e.target.value)} data-testid="bond-name">
          {got.others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.n}
            </option>
          ))}
        </select>
      </label>
      {card(sel, true)}
      <p className={world.small}>{T.bondFoot(got.set.name)}</p>
    </>
  );
}
