"use client";
/** 장소 하나를 고치는 칸(시안 11-5 `KD.pl` 탭 일곱 · 지역은 다섯) — 칸은 목록 관리의 부품(lists/FieldView.tsx) 그대로 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { w_place_uses } from "@/lib/world/data";
import { PLACE } from "@/lib/world/limits";
import { fillAll } from "@/lib/world/lists/check";
import { shown, tabShown, type Raw } from "@/lib/world/lists/spec";
import { comeTo, placeCtx, reachOf } from "@/lib/world/placeEdit/check";
import { noPlacePics, placeLinksOf, placeUsesIn, type PlaceOpen, type PlaceUse } from "@/lib/world/placeEdit/form";
import { MOVE_TAB, placeFields, placeTabs } from "@/lib/world/placeEdit/spec";
import { freeSpot } from "@/lib/world/placeEdit/face";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import { CountField } from "../Field";
import type { Side } from "../gm/GmFrame";
import { PlaceBlocks, UseLink } from "../gm/GmWhere";
import gm from "../gm/gm.module.css";
import { FieldView, type Make } from "../lists/FieldView";
import styles from "../lists/lists.module.css";
import { BackBar } from "../lists/EditPane";
import world from "../world.module.css";
import css from "./placeEdit.module.css";
import { usedNow, type PlaceDraft } from "./usePlaceDraft";

type Props = { worldId: string; dr: PlaceDraft; open: PlaceOpen; tab: string; setTab: (id: string) => void; go: (id: string | null) => void; /** 다른 장소로 — 보던 탭 그대로 */ jump: (id: string) => void; back: () => void; side: Side; setSide: (s: Side) => void };

export function PlaceForm({ worldId, dr, open, tab, setTab, go, jump, back, side, setSide }: Props) {
  const toast = useToast();
  const e = dr.edits[open.id];
  const c = placeCtx(dr.ctx, open);
  const d = fillAll(placeFields(open.isArea), open.d, c);
  const faults = dr.faults.get(open.id) ?? [];
  const mark = dr.marks.get(open.id);
  const all = placeTabs(open.isArea);
  const tabs = all.filter((t) => tabShown(t, d, c));
  const at = tabs.some((t) => t.id === tab) || tab === "uses" ? tab : tabs[0]!.id;
  const cur = tabs.find((t) => t.id === at);
  const top = faults.filter((f) => !f.tab && f.k !== "n" && !all.some((t) => t.fields.some((x) => x.t !== "note" && x.k === f.k)));
  const set = (x: Raw) => dr.put({ ...open, d }, { d: x });
  const make: Make = (k, name, o) => {
    if (k === "flag") return dr.addFlag(name);
    const pins = dr.list.map((p) => p.d.pin as { x: number; y: number });
    const id = dr.add(false, { n: name, draft: true, d: { ...o, pin: { ...(d.pin as Raw), m: "always", conds: [], c: null, s: "", z: 100, ...freeSpot(d.pin as { x: number; y: number }, pins) } } });
    toast.show(PE.made(name, "place"));
    return id;
  };
  const [stop, setStop] = useState(false);
  const remove = async () => {
    if (usedNow(await dr.whoUses(open))) {
      setStop(true);
      setTab("uses");
      return;
    }
    setStop(false);
    dr.del(open);
    if (!open.rev) go(null);
  };
  const copy = () => {
    const pin = d.pin as { x: number; y: number };
    go(dr.add(open.isArea, { n: [...PE.copyName(open.n)].slice(0, PLACE.name).join(""), d: { ...noPlacePics(d), links: [], area_start: "", pin: { ...pin, ...freeSpot(pin, dr.list.map((p) => p.d.pin as typeof pin)) } } }));
  };
  const links = placeLinksOf(dr.list);
  const nameOf = (id: string) => dr.list.find((p) => p.id === id)?.n || LT.noName;
  const inn = comeTo(open.id, links);
  return (
    <>
      <BackBar title={open.n || (open.isArea ? PE.area : PE.list)} back={back} side={side} setSide={setSide} labels={[PE.sideEd, PE.map]}>
        {e?.del ? null : (
          <>
            {open.rev && !open.isArea ? <PlaceBlocks place={open.id}>{PE.toBlocks}</PlaceBlocks> : null}
            <Button onClick={copy} disabled={dr.list.length >= PLACE.max} data-testid="place-copy">
              {PE.copy}
            </Button>
            {open.draft ? null : (
              <Button onClick={() => dr.put(open, { draft: true })} data-testid="place-draft-on">
                {PE.draftOn}
              </Button>
            )}
            <Button tone="danger" onClick={() => void remove()} data-testid="place-del">
              {PE.del}
            </Button>
          </>
        )}
        {e?.was ? (
          <Button onClick={() => dr.undo(open.id)} data-testid="place-undo">
            {LT.undoOne}
          </Button>
        ) : null}
      </BackBar>
      {e?.del ? (
        <p className={gm.strip} data-bad="1">
          {PE.goneSay}
        </p>
      ) : (
        <>
          {open.draft ? (
            <div className={`${gm.strip} ${styles.draft}`} data-testid="place-draft">
              <p>{PE.draftSay}</p>
              <Button onClick={() => dr.put(open, { draft: false })}>{PE.draftDone}</Button>
            </div>
          ) : null}
          {mark ? (
            <p className={gm.strip} data-testid="place-stuck">
              {PE.stuckSay[mark]}
            </p>
          ) : null}
          {stop && at === "uses" ? (
            <p className={gm.strip} data-bad="1" role="alert" data-testid="place-stop">
              {PE.uses.stop}
            </p>
          ) : null}
          {top.map((f) => (
            <p key={f.k + f.why} className={gm.strip} data-bad="1">
              {f.why}
            </p>
          ))}
          <div role="group" aria-label={PE.title} className={gm.tabs} data-k="tabs">
            {[...tabs, { id: "uses", l: PE.tab.uses }].map((t) => (
              <button key={t.id} type="button" aria-pressed={t.id === at} onClick={() => setTab(t.id)} data-bad={faults.some((f) => f.tab === t.id) ? "1" : undefined} data-testid={`place-tab-${t.id}`}>
                {t.l}
              </button>
            ))}
          </div>
          <div className={`${gm.scroll} ${styles.form}`}>
            {at === tabs[0]!.id || faults.some((f) => f.k === "n") ? <CountField label={LT.f.name} value={open.n} max={PLACE.name} placeholder={open.isArea ? PE.phArea : PE.ph} err={faults.find((f) => f.k === "n")?.why} onChange={(n) => dr.put(open, { n })} testId="lf-n" /> : null}
            {at === "uses" ? <Uses worldId={worldId} open={open} dr={dr} go={go} /> : null}
            {at === MOVE_TAB ? <p className={world.small}>{dr.world.linkOnly ? PE.note.only : PE.note.free}</p> : null}
            {cur?.fields.map((f, i) => (shown(f, d, c) ? <FieldView key={f.t === "note" ? `n${i}` : f.k} f={f} d={d} c={c} id={open.id} fresh={!open.rev} err={f.t === "note" ? undefined : faults.find((x) => x.k === f.k)?.why} set={set} make={make} /> : null))}
            {at === MOVE_TAB ? (
              <div data-testid="place-reach">
                {inn.length ? (
                  <>
                    <p className={styles.lab}>{PE.inn}</p>
                    <ul className={styles.uses}>
                      {inn.map((l) => (
                        <li key={l.a}>
                          <Button onClick={() => jump(l.a)}>{(l.dir === "both" ? PE.inBoth : PE.inOne)(nameOf(l.a))}</Button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className={world.small}>{PE.reach(reachOf(open.id, links).map(nameOf).join(" · "))}</p>
              </div>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}

/** 쓰는 곳 — 저장된 것(서버) + 고치는 중까지 얹은 장소끼리의 것. 장소와 진입은 눌러서 가요 */
function Uses({ worldId, open, dr, go }: { worldId: string; open: PlaceOpen; dr: PlaceDraft; go: Props["go"] }) {
  const q = useDoor("w_place_uses", [worldId, open.id], () => w_place_uses(worldId, open.id), open.rev > 0, true);
  const U = PE.uses;
  if (open.rev && !q.data?.ok) return null;
  const out = q.data?.ok ? q.data.data : { refs: [], rooms: 0, built: 0, run: 0 };
  const u = { ...out, refs: [...placeUsesIn(open.id, dr.list, dr.mapNow.start), ...out.refs] };
  const say = (x: PlaceUse) => (x.at === "start" || x.at === "set" ? U.at[x.at] : x.at === "list" ? `${KIND_NAME[x.kind!]} · ${x.n || LT.noName}` : `${U.at[x.at]} · ${x.n || LT.noName}`);
  const to = (x: PlaceUse) => (x.at === "start" ? "cfg" : ["link", "area", "place"].includes(x.at) ? x.id : null);
  return (
    <div data-testid="place-uses">
      <p className={world.small}>{usedNow(u) ? U.say : U.none}</p>
      {u.rooms ? <p>{U.rooms(u.rooms)}</p> : null}
      {u.built ? <p>{U.built(u.built)}</p> : null}
      {u.run ? <p>{U.run(u.run)}</p> : null}
      <ul className={css.uses}>
        {u.refs.map((x) => (
          <li key={`${x.at}${x.id}`}>{to(x) ? <Button onClick={() => go(to(x))}>{say(x)}</Button> : x.at === "entry" || x.at === "move" ? <UseLink at="entry" id={x.id}>{say(x)}</UseLink> : <span>{say(x)}</span>}</li>
        ))}
      </ul>
    </div>
  );
}
