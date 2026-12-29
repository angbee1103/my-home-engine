"use client";
/** 목록 관리의 저장 줄 · 바뀐 것 · 다른 창에서 바뀐 항목 — 세계 설정의 것과 같은 약속(D6b 13장) */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { LIST_NOW } from "@/lib/world/lists/kinds";
import { sumOf, titleOf } from "@/lib/world/lists/sum";
import type { ListKind } from "@/lib/world/keys";
import type { CfgKey, ListOpen } from "@/lib/world/lists/types";
import type { BondSet } from "@/lib/world/bonds";
import type { MadSet } from "@/lib/world/minds";
import { LK } from "@/lib/world/textKinds";
import { KIND_NAME, LT } from "@/lib/world/textList";
import gm from "../gm/gm.module.css";
import set from "../set/set.module.css";
import world from "../world.module.css";
import type { ListDraft } from "./useListDraft";

const cfgName: Record<CfgKey, string> = { cats: LT.cfg.cats, rars: LT.cfg.rars, madness: LT.cfg.when, boards: LK.cfg.quest, bond: LK.cfg.bond_stage };

export function ListSaveBar({ dr, live, onGo, onStub, onSave }: { dr: ListDraft; /** 진행 중인 세계(저장하면 바로 걸려요) */ live: boolean; onGo: (id: string) => void; onStub: (kind: ListKind, id: string) => void; onSave: () => void }) {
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
  /** 이름만 만들어 둔 것 — 누르면 첫 것으로 */
  const stubs = LIST_NOW.flatMap((k) => [...dr.ctx.names[k]].filter(([, x]) => x.draft).map(([id]) => ({ k, id })));
  const nameOf = (x: ListOpen) => `${KIND_NAME[x.kind]} · ${titleOf(x.kind, x.n, x.d, dr.ctx) || LT.why.empty}`;
  return (
    <div className={gm.foot} role="region" aria-label={LT.save} data-testid="list-savebar">
      {bad ? (
        <Button tone="danger" data-bad="1" onClick={() => onGo(badId ?? "")} data-testid="list-fix">
          {LT.fix(badId !== undefined ? titleOf(dr.edits[badId]!.now.kind, dr.edits[badId]!.now.n, dr.edits[badId]!.now.d, dr.ctx) || KIND_NAME[dr.edits[badId]!.now.kind] : LT.what.cfg)}
        </Button>
      ) : stubs.length ? (
        <Button onClick={() => onStub(stubs[0]!.k, stubs[0]!.id)} data-testid="list-stub">
          {LT.stubs(stubs.length)}
        </Button>
      ) : (
        <small>{live ? LT.live : LT.prep}</small>
      )}
      <span className={world.space} />
      <Button disabled={!dr.n} onClick={() => setOpen(true)} aria-live="polite" data-testid="list-changes">
        {LT.count(dr.n)}
      </Button>
      <Button tone="solid" disabled={!dr.n || bad || dr.busy} onClick={onSave} data-testid="list-save">
        {LT.save}
      </Button>
      <Dialog
        open={open && dr.n > 0}
        onClose={() => setOpen(false)}
        title={LT.changes}
        testId="list-changes-dialog"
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
          {Object.values(dr.edits).map((e) => (
            <li key={e.now.id}>
              <span>
                <b>{nameOf(e.now)}</b>
                <small>{e.del ? LT.what.del : e.was ? LT.what.edit : LT.what.new}</small>
              </span>
              <Button onClick={() => dr.undo(e.now.id)} aria-label={`${nameOf(e.now)} ${LT.undoOne}`}>
                {LT.undoOne}
              </Button>
            </li>
          ))}
          {(Object.keys(dr.cfg) as CfgKey[]).map((k) => (
            <li key={k}>
              <span>
                <b>{cfgName[k]}</b>
                <small>{LT.what.cfg}</small>
              </span>
              <Button onClick={() => dr.undoCfg(k)} aria-label={`${cfgName[k]} ${LT.undoOne}`}>
                {LT.undoOne}
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

/** 겹친 항목마다 지금 저장된 것 · 내 것을 보고 골라요. 다 고르기 전에는 아무것도 저장되지 않아요 */
export function ListClash({ dr, onSettle }: { dr: ListDraft; onSettle: (keep: Record<string, boolean>) => Promise<void> }) {
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const K = LT.clash;
  const say = (x: ListOpen) => `${titleOf(x.kind, x.n, x.d, dr.ctx)}${sumOf(x.kind, x.d, dr.ctx) ? ` — ${sumOf(x.kind, x.d, dr.ctx)}` : ""}${x.hidden ? ` · ${LT.badge.hidden}` : ""}`;
  const cfgSay = (v: unknown) => {
    if (Array.isArray(v)) return v.map((x) => (x as { n: string }).n).join(" · ") || LT.pv.none;
    const b = v as BondSet | MadSet;
    return "upChk" in b ? `${b.name} · 0 ~ ${b.max} · ${LK.cfg.upsOf(b.upChk, b.upBat, b.upHeal)}` : (LT.cfg.whens.find(([k]) => k === b.when)?.[1] ?? "").replace("N", String(b.n));
  };
  const rows = [
    ...(dr.clash?.items ?? []).flatMap((c) => {
      const e = dr.edits[c.id];
      return e ? [{ id: c.id, head: KIND_NAME[e.now.kind], now: c.now ? say(c.now) : K.gone, mine: e.del ? LT.what.del : say(e.now) }] : [];
    }),
    ...(dr.clash?.cfg ?? []).map((c) => ({ id: `cfg:${c.key}`, head: cfgName[c.key], now: cfgSay(c.now), mine: cfgSay(dr.cfg[c.key]?.to) })),
  ];
  const shut = () => (setKeep({}), dr.closeClash());
  return (
    <Dialog
      open={rows.length > 0}
      onClose={shut}
      alert
      title={K.title}
      keepOnOutside
      testId="list-clash"
      footer={
        <>
          <Button onClick={shut}>{K.stay}</Button>
          <Button tone="solid" disabled={dr.busy || !rows.every((r) => keep[r.id] !== undefined)} onClick={async () => (await onSettle(keep), setKeep({}))} data-testid="list-clash-go">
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
