"use client";
/** 고치는 칸 — 이름 · 탭마다의 칸 · 쓰는 곳 · 숨기기 / 지우기 / 복제 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { w_list_open, w_list_uses } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { fill } from "@/lib/world/lists/check";
import { noPics } from "@/lib/world/lists/pics";
import { KINDS } from "@/lib/world/lists/kinds";
import { shown, tabShown } from "@/lib/world/lists/spec";
import { titleOf } from "@/lib/world/lists/sum";
import { usesNow } from "@/lib/world/lists/uses";
import type { ListOpen, ListUses } from "@/lib/world/lists/types";
import { DT } from "@/lib/world/textDex";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import { SideTabs, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import world from "../world.module.css";
import { FieldView, type Make } from "./FieldView";
import { HandGive } from "./HandGive";
import { UseList } from "./UseList";
import styles from "./lists.module.css";
import type { ListDraft } from "./useListDraft";

type Props = { worldId: string; kind: ListKind; it: string; dr: ListDraft; tab: string; setTab: (id: string) => void; go: (k: ListKind | null, it: string | null) => void; back: () => void; side: Side; setSide: (s: Side) => void };

export function EditPane(p: Props) {
  const e = p.dr.edits[p.it];
  const q = useDoor("w_list_open", [p.worldId, p.it], () => w_list_open(p.worldId, p.it), !e, true);
  const was = e ? e.was : q.data?.ok ? q.data.data : undefined;
  if (e) return <Form {...p} open={e.now} was={e.was} gone={e.del === true} />;
  if (was === undefined) return null;
  if (!was || was.kind !== p.kind)
    return (
      <>
        <BackBar title={LT.lost} back={p.back} />
        <p className={gm.none}>{LT.lost}</p>
      </>
    );
  return <Form {...p} open={was} was={was} gone={false} />;
}
export function BackBar({ title, back, side, setSide, labels, children }: { title: string; back: () => void; side?: Side; setSide?: (s: Side) => void; labels?: readonly [string, string]; children?: ReactNode }) {
  return (
    <div className={gm.top}>
      <button type="button" className={`${gm.ib} ${gm.bk}`} onClick={back} aria-label={LT.toList}>
        <Icon name="arrowLeft" size={18} />
      </button>
      <h2>{title}</h2>
      {side && setSide ? <SideTabs side={side} set={setSide} labels={labels} /> : null}
      {children}
    </div>
  );
}

function Form({ worldId, kind, dr, tab, setTab, go, back, side, setSide, open, was, gone }: Props & { open: ListOpen; was: ListOpen | null; gone: boolean }) {
  const toast = useToast();
  const spec = KINDS[kind]!;
  const c = dr.ctx;
  const d = fill(kind, open.d, c);
  const faults = dr.faults.get(open.id) ?? [];
  const put = (o: Partial<Pick<ListOpen, "n" | "d" | "draft" | "hidden">>) => dr.put({ ...open, d }, was, o);
  const make: Make = (k, name, o) => {
    if (k === "place") return dr.addPlace(name, o);
    if (k === "flag") return "";
    const id = dr.add(k, { name, d: o, draft: true });
    toast.show(LT.made(name, k));
    return id;
  };
  const tabs = spec.tabs.filter((t) => tabShown(t, d, c));
  const at = tabs.some((t) => t.id === tab) || tab === "uses" ? tab : tabs[0]!.id;
  const cur = tabs.find((t) => t.id === at);
  const top = faults.filter((f) => !f.tab && f.k !== "n" && !spec.tabs.some((t) => t.fields.some((x) => x.t !== "note" && x.k === f.k)));
  const title = titleOf(kind, open.n, d, c);
  const mine = !!dr.edits[open.id];
  /** 지우기 — 누른 자리에서 바로 알려요: 쓰는 곳이 있으면 지움 표시를 하지 않고 〈쓰는 곳〉을 열어요 */
  const [stop, setStop] = useState<string | null>(null);
  /** [캐릭터에게 주기] 창(핸드아웃만 — W10-①-가) */
  const [give, setGive] = useState(false);
  const remove = async () => {
    const u: ListUses = await dr.whoUses(open.id, open.rev > 0);
    if (u.n || u.held || u.run) {
      setStop(u.n ? LT.uses.stop : LT.uses.stopHeld);
      setTab("uses");
      return;
    }
    setStop(null);
    dr.del({ ...open, d }, was);
    if (!was) go(kind, null);
  };
  const copy = () => {
    const n = spec.name ? [...LT.copyName(open.n)].slice(0, spec.name).join("") : "";
    // 그림은 그 항목에만 붙어서 같이 안 가요
    go(kind, dr.add(kind, { name: n, d: noPics(d) }));
  };
  return (
    <>
      <BackBar title={title || KIND_NAME[kind]} back={back} side={side} setSide={setSide}>
        {gone ? null : (
          <>
            <Button onClick={copy} data-testid="list-copy">
              {LT.copy}
            </Button>
            {kind === "handout" ? (
              <Button disabled={!was || mine || open.draft || open.hidden} title={!was || mine ? DT.give.save : undefined} onClick={() => setGive(true)} data-testid="list-give">
                {DT.give.btn}
              </Button>
            ) : null}
            <Button onClick={() => put({ hidden: !open.hidden })} data-testid="list-hide">
              {open.hidden ? LT.show : LT.hide}
            </Button>
            <Button
              tone="danger"
              onClick={() => void remove()}
              data-testid="list-del"
            >
              {LT.del}
            </Button>
          </>
        )}
        {mine && was ? (
          <Button onClick={() => dr.undo(open.id)} data-testid="list-undo">
            {LT.undoOne}
          </Button>
        ) : null}
      </BackBar>
      {give ? <HandGive worldId={dr.worldId} hand={open.id} onClose={() => setGive(false)} /> : null}
      {gone ? (
        <p className={gm.strip} data-bad="1">
          {LT.goneSay}
        </p>
      ) : (
        <>
          {open.hidden ? <p className={gm.strip}>{LT.hideSay}</p> : null}
          {open.draft ? (
            <div className={`${gm.strip} ${styles.draft}`} data-testid="list-draft">
              <p>{LT.draftSay}</p>
              <Button onClick={() => put({ draft: false })}>{LT.draftDone}</Button>
            </div>
          ) : null}
          {stop && at === "uses" ? (
            <p className={gm.strip} data-bad="1" role="alert" data-testid="list-stop">
              {stop}
            </p>
          ) : null}
          {top.map((f) => (
            <p key={f.k + f.why} className={gm.strip} data-bad="1">
              {f.why}
            </p>
          ))}
          <div role="group" aria-label={KIND_NAME[kind]} className={gm.tabs} data-k="tabs">
            {[...tabs, { id: "uses", l: LT.tab.uses }].map((t) => (
              <button key={t.id} type="button" aria-pressed={t.id === at} onClick={() => setTab(t.id)} data-bad={faults.some((f) => f.tab === t.id) ? "1" : undefined} data-testid={`list-tab-${t.id}`}>
                {t.l}
              </button>
            ))}
          </div>
          <div className={`${gm.scroll} ${styles.form}`}>
            {spec.name && (at === tabs[0]!.id || faults.some((f) => f.k === "n")) ? <CountField label={LT.f.name} value={open.n} max={spec.name} placeholder={spec.ph} err={faults.find((f) => f.k === "n")?.why} onChange={(n) => put({ n })} testId="lf-n" /> : null}
            {at === "uses" ? <Uses worldId={worldId} open={open} dr={dr} go={go} /> : null}
            {cur?.fields.map((f, i) => (shown(f, d, c) ? <FieldView key={f.t === "note" ? `n${i}` : f.k} f={f} d={d} c={c} id={open.id} kind={kind} fresh={!was} err={f.t === "note" ? undefined : faults.find((x) => x.k === f.k)?.why} set={(x) => put({ d: x })} make={make} /> : null))}
          </div>
        </>
      )}
    </>
  );
}

/** 쓰는 곳 — 저장된 것에 이 화면의 고침(떼어 낸 것 · 새로 건 것)을 얹어서 */
function Uses({ worldId, open, dr, go }: { worldId: string; open: ListOpen; dr: ListDraft; go: Props["go"] }) {
  const q = useDoor("w_list_uses", [worldId, open.id], () => w_list_uses(worldId, open.id), open.rev > 0, true);
  const U = LT.uses;
  if (open.rev && !q.data?.ok) return null;
  const { refs, n, held, run } = usesNow(open.id, q.data?.ok ? q.data.data : null, Object.values(dr.edits));
  return (
    <div data-testid="list-uses">
      {n || held || run ? <p className={world.small}>{U.say}</p> : <p className={world.small}>{U.none}</p>}
      {held ? <p>{open.kind === "facility" ? U.built(held) : U.held(held)}</p> : null}
      {run ? <p>{U.run(run)}</p> : null}
      {n ? <p className={styles.lab}>{U.count(n)}</p> : null}
      <UseList refs={refs} go={go} />
    </div>
  );
}
