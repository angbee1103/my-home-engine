"use client";
/**
 * 블록 편집기(시안 10-1 — W9-④) — 주소 `/b/<게시판>/<세계>/blocks?it=<진입>`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - PC: 왼쪽 장소와 진입 · 가운데 진입 설정과 블록(순서 목록 / 흐름도) · 오른쪽 고른 블록의 칸 / 폰: 진입 목록 → 진입 → 블록을 누르면 아래에서 칸이 올라와요.
 * - 고쳐도 [저장] 전에는 세계에 안 걸려요. 엔진이 읽는 모양은 lib/world/engine/blocks.ts 하나(정한 문)로만 드나들어요.
 */
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import type { BlockBase } from "@/lib/world/blockEdit/form";
import { w_block_base, w_get } from "@/lib/world/data";
import { PLACE } from "@/lib/world/limits";
import { BE } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import { TY } from "@/lib/world/textTry";
import type { WorldDetail } from "@/lib/world/types";
import { CountField } from "../Field";
import { GmFrame, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import type { Make } from "../lists/FieldView";
import { useLeaveAsk } from "../set/useLeaveAsk";
import { useTryView } from "../try/TryParts";
import { useTry } from "../try/useTry";
import { WorldOff } from "../WorldOff";
import { BlockSaveBar, EntryClashBox } from "./BlockSaveBar";
import { EntryPane, type Clip } from "./EntryPane";
import { EntryTree } from "./EntryTree";
import { FlagBox, NewFlag } from "./FlagBox";
import type { AskThen } from "./OwnFields";
import { useBlockDraft } from "./useBlockDraft";

export function BlockDesk({ boardId, worldId }: { boardId: string; worldId: string }) {
  const q = useDoor("w_get", [worldId], () => w_get(worldId), true, true);
  const side = q.data?.ok === true && !!q.data.data.gm_side && q.data.data.board_id === boardId;
  const b = useDoor("w_block_base", [worldId], () => w_block_base(worldId), side, true);
  if (!q.data) return null;
  if (!q.data.ok && q.data.error === "blocked") return <WorldOff />;
  if (!q.data.ok || !side || b.data?.ok === false)
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.worldBlocks(boardId, worldId)} />
      </main>
    );
  return b.data?.ok ? <Desk d={q.data.data} base={b.data.data} boardId={boardId} /> : null;
}

function Desk({ d, base, boardId }: { d: WorldDetail; base: BlockBase; boardId: string }) {
  const dr = useBlockDraft(d.id, base);
  const leave = useLeaveAsk(dr.n);
  useDocTitle(`${d.name} · ${BE.title}`);
  const it = useQueryParam("it");
  const first = useQueryParam("at");
  const bl = useQueryParam("bl");
  const e = dr.rows.find((x) => x.id === it) ?? null;
  const [at, setAt] = useState<{ it: string; sel: string; set: boolean }>({ it: bl ? it : "", sel: bl, set: false });
  const now = at.it === it ? at : { it, sel: "", set: e?.rev === 0 };
  const [view, setView] = useState<"list" | "flow">("list");
  const [clip, setClip] = useState<Clip | null>(null);
  const [flags, setFlags] = useState(false);
  const [place, setPlace] = useState<string | null>(null);
  const [q, setQ] = useState<{ say: string; ok: string; go: () => void } | null>(null);
  /** 고르는 칸의 〈+ 플래그 만들기〉 — 범위를 물은 뒤에 이어 가요 */
  const [newF, setNewF] = useState("");
  const wait = useRef<((id: string) => void) | null>(null);
  const go = (id: string | null) => replaceQuery({ it: id, bl: null });
  // 시험 플레이(W9-⑤-나) — 고치던 것을 그대로 둔 채 겹쳐 띄워요. 저장 안 한 모습으로 돌아요
  const [tryOn, setTryOn] = useState(false);
  const [side, setSide] = useState<Side>("ed");
  const { list, order, rowsAt, edits } = dr;
  const own = useMemo(() => ({ entries: [...new Set(list.map((x) => x.place))].flatMap((p) => rowsAt(p).filter((x) => !edits[x.id]?.del)), flags: dr.flags, entry: it }), [list, order, edits, dr.flags, it]); // eslint-disable-line react-hooks/exhaustive-deps -- rowsAt은 앞의 셋에서만 달라져요
  const tr = useTry({ worldId: d.id, on: tryOn, own, onBlock: (id, sel) => (setTryOn(false), setAt({ it: id, sel, set: false }), go(id)) });
  const tv = useTryView(tr, { boardId, side, setSide, back: <Button onClick={() => setTryOn(false)} data-testid="try-back">{TY.edOff}</Button> });
  const ask: AskThen = (say, ok, run) => setQ({ say, ok, go: run });
  const doneF = (id: string) => (setNewF(""), wait.current?.(id), (wait.current = null), undefined);
  const make: Make = (kind, n, o) => (kind === "flag" ? new Promise<string>((ok) => ((wait.current = ok), setNewF(n))) : dr.stub(kind, n, o));
  /** 고칠 것이 있는 진입으로 — 그 블록까지 열어요 */
  const goFault = (id: string) => {
    const x = dr.rows.find((r) => r.id === id);
    const m = x && (dr.marksOf(x).find((k) => !k.ask) ?? dr.marksOf(x)[0]);
    setAt({ it: id, sel: m?.b ?? "", set: !m?.b });
    go(id);
  };
  const save = async (run: () => Promise<Record<string, string> | null>) => {
    const ids = await run();
    if (!ids?.[it]) return;
    setAt({ ...now, it: ids[it]! });
    go(ids[it]!);
  };
  if (tryOn)
    return (
      <GmFrame boardId={boardId} d={d} here="blocks" title={BE.title} testId="world-blocks" view="set-sec" side={side} foot={tv.foot}>
        {tv.main}
        {tv.side}
        {leave}
      </GmFrame>
    );
  return (
    <GmFrame boardId={boardId} d={d} here="blocks" title={BE.title} testId="world-blocks" view={e ? "edit" : "kinds"} side="ed" foot={<BlockSaveBar dr={dr} live={d.status !== "prep"} onGo={goFault} onFlags={() => setFlags(true)} onSave={() => void save(dr.save)} onTry={() => (setSide("ed"), setTryOn(true))} />}>
      <EntryTree dr={dr} it={it} first={first} go={go} toPlaces={ROUTES.worldPlaces(boardId, d.id)} onFlags={() => setFlags(true)} onPlace={() => setPlace("")} onAdd={(p) => go(dr.add(p))} />
      {e ? (
        <EntryPane
          key={e.id} dr={dr} e={e} view={view} setView={setView} sel={now.sel} pick={(sel) => setAt({ ...now, sel })} go={go} clip={clip} setClip={setClip} make={make} ask={ask}
          openSet={now.set} setOpenSet={(set) => setAt({ ...now, set })}
        />
      ) : (
        <section className={gm.item} aria-label={BE.title}><p className={gm.none}>{it ? LT.lost : BE.pickOne}</p></section>
      )}
      <EntryClashBox dr={dr} onSettle={(how) => save(() => dr.settle(how))} />
      {flags ? <FlagBox worldId={d.id} dr={dr} onGo={(id) => (setFlags(false), go(id))} onClose={() => setFlags(false)} /> : null}
      <Dialog open={!!newF} onClose={() => doneF("")} title={BE.flags.newT} testId="flag-ask">
        {newF ? <NewFlag key={newF} dr={dr} name={newF} onDone={doneF} /> : null}
      </Dialog>
      <Dialog
        open={place !== null} onClose={() => setPlace(null)} title={BE.addP} testId="place-ask"
        footer={<Button tone="solid" disabled={!place?.trim()} onClick={() => { const n = place!.trim(); setPlace(null); void dr.stub("place", n); }} data-testid="place-ask-ok">{BE.flags.make}</Button>}
      >
        <CountField label={BE.flags.name} value={place ?? ""} max={PLACE.name} onChange={setPlace} testId="place-ask-n" />
      </Dialog>
      <Dialog
        open={q !== null} onClose={() => setQ(null)} title={BE.ask.title} alert testId="block-ask"
        footer={<><Button onClick={() => setQ(null)}>{BE.ask.no}</Button><Button tone="danger" onClick={() => (q?.go(), setQ(null))} data-testid="block-ask-ok">{q?.ok}</Button></>}
      >
        <p>{q?.say}</p>
      </Dialog>
      {leave}
    </GmFrame>
  );
}
