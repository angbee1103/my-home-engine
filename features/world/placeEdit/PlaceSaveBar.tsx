"use client";
/** 저장 줄 · 바뀐 것 · 다른 창에서 바뀐 장소 — 목록 관리의 것과 같은 약속(D6b 13장) */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { PLACE_KIND_NAME } from "@/lib/world/textPlace";
import type { MapSet, PlaceOpen } from "@/lib/world/placeEdit/form";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import gm from "../gm/gm.module.css";
import set from "../set/set.module.css";
import world from "../world.module.css";
import type { PlaceDraft } from "./usePlaceDraft";

const nameOf = (o: PlaceOpen) => `${o.isArea ? PE.area : PE.list} · ${o.n || LT.why.empty}`;

export function PlaceSaveBar({ dr, live, onGo, onSave }: { dr: PlaceDraft; /** 진행 중인 세계 */ live: boolean; onGo: (id: string) => void; onSave: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.selectBar = "1";
    return () => {
      delete root.dataset.selectBar;
    };
  }, []);
  const [badId] = dr.faults.keys();
  const bad = badId !== undefined || !!dr.cfgBad;
  const stubs = dr.list.filter((o) => o.draft);
  const rows = [
    ...Object.values(dr.edits).map((e) => ({ id: e.now.id, n: nameOf(e.now), s: e.del ? PE.what.del : e.was ? PE.what.edit : PE.what.new, undo: () => dr.undo(e.now.id) })),
    ...(dr.map ? [{ id: "cfg", n: PE.what.cfg, s: PE.what.edit, undo: dr.undoMap }] : []),
    ...dr.flags.map((f) => ({ id: f.id, n: `${PE.what.flag} · ${f.n}`, s: PE.what.new, undo: null })),
  ];
  return (
    <div className={gm.foot} role="region" aria-label={LT.save} data-testid="place-savebar">
      {bad ? (
        <Button tone="danger" data-bad="1" onClick={() => onGo(badId ?? "cfg")} data-testid="place-fix">
          {LT.fix(badId !== undefined ? dr.edits[badId]!.now.n || PE.list : PE.cfg)}
        </Button>
      ) : stubs.length ? (
        <Button onClick={() => onGo(stubs[0]!.id)} data-testid="place-stub">
          {LT.stubs(stubs.length)}
        </Button>
      ) : (
        <small>{live ? LT.live : LT.prep}</small>
      )}
      <span className={world.space} />
      <Button disabled={!dr.n} onClick={() => setOpen(true)} aria-live="polite" data-testid="place-changes">
        {LT.count(dr.n)}
      </Button>
      <Button tone="solid" disabled={!dr.n || bad || dr.busy} onClick={onSave} data-testid="place-save">
        {LT.save}
      </Button>
      <Dialog
        open={open && dr.n > 0}
        onClose={() => setOpen(false)}
        title={LT.changes}
        testId="place-changes-dialog"
        footer={
          <>
            <Button onClick={() => (dr.undo(), setOpen(false))}>{LT.revertAll}</Button>
            <Button tone="solid" onClick={() => setOpen(false)}>
              {LT.close}
            </Button>
          </>
        }
      >
        <ul className={set.rows}>
          {rows.map((x) => (
            <li key={x.id}>
              <span>
                <b>{x.n}</b>
                <small>{x.s}</small>
              </span>
              {x.undo ? (
                <Button onClick={x.undo} aria-label={`${x.n} ${LT.undoOne}`}>
                  {LT.undoOne}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

/** 겹친 장소마다 지금 저장된 것 · 내 것을 보고 골라요. 다 고르기 전에는 아무것도 저장되지 않아요 */
export function PlaceClashBox({ dr, onSettle }: { dr: PlaceDraft; onSettle: (keep: Record<string, boolean>) => Promise<void> }) {
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const K = LT.clash;
  const say = (o: PlaceOpen) => {
    const pin = o.d.pin as { x?: number; y?: number } | undefined;
    return [o.n, o.isArea ? PE.area : PLACE_KIND_NAME[o.d.kind as keyof typeof PLACE_KIND_NAME], pin ? `${pin.x}% · ${pin.y}%` : "", typeof o.d.text === "string" ? [...o.d.text].slice(0, 60).join("") : "", o.draft ? PE.badge.draft : ""].filter(Boolean).join(" · ");
  };
  const cfg = (m: MapSet) => [`${PE.clash.start}: ${dr.list.find((o) => o.id === m.start)?.n ?? PE.cfgT.startNone}`, m.linkOnly ? PE.cfgT.link : "", m.nearOnly ? PE.cfgT.near : "", m.pic ? `${PE.clash.pic} ${PE.clash.has}` : PE.noPic].filter(Boolean).join(" · ");
  const rows = [
    ...(dr.clash?.items ?? []).flatMap((c) => {
      const e = dr.edits[c.id];
      return e ? [{ id: c.id, head: nameOf(e.now), now: c.now ? say(c.now) : K.gone, mine: e.del ? PE.what.del : say(e.now) }] : [];
    }),
    ...(dr.clash?.map && dr.map ? [{ id: "map", head: PE.cfg, now: cfg(dr.clash.map), mine: cfg(dr.map.to) }] : []),
  ];
  const shut = () => (setKeep({}), dr.closeClash());
  return (
    <Dialog
      open={rows.length > 0}
      onClose={shut}
      alert
      title={PE.clash.title}
      keepOnOutside
      testId="place-clash"
      footer={
        <>
          <Button onClick={shut}>{K.stay}</Button>
          <Button tone="solid" disabled={dr.busy || !rows.every((r) => keep[r.id] !== undefined)} onClick={async () => (await onSettle(keep), setKeep({}))} data-testid="place-clash-go">
            {K.go}
          </Button>
        </>
      }
    >
      <p className={world.small}>{K.body}</p>
      {rows.map((r) => (
        <div key={r.id} className={set.clash}>
          <b>{r.head}</b>
          <dl>
            <dt>{K.now}</dt>
            <dd>{r.now}</dd>
            <dt>{K.mine}</dt>
            <dd>{r.mine}</dd>
          </dl>
          <div className={world.segs} role="group" aria-label={r.head}>
            <button type="button" aria-pressed={keep[r.id] === true} onClick={() => setKeep({ ...keep, [r.id]: true })}>
              {K.keep}
            </button>
            <button type="button" aria-pressed={keep[r.id] === false} onClick={() => setKeep({ ...keep, [r.id]: false })}>
              {K.drop}
            </button>
          </div>
        </div>
      ))}
    </Dialog>
  );
}
