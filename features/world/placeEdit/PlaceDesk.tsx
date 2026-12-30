"use client";
/**
 * 장소 · 지도 편집(시안 11-5 · 11-6 — W9-③) — 주소 `/b/<게시판>/<세계>/places`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - PC: 왼쪽 장소 목록 · 가운데 고치는 칸 · 오른쪽 지도와 장소 카드 / 폰: 목록 → 장소([수정] [지도]).
 * - 고쳐도 [저장] 전에는 세계에 안 걸려요(약속은 목록 관리와 같아요).
 */
import { useCallback, useRef, useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get, w_place_base } from "@/lib/world/data";
import { freeSpot } from "@/lib/world/placeEdit/face";
import { areaOf, type PlaceBase } from "@/lib/world/placeEdit/form";
import { PE } from "@/lib/world/textPlaceEdit";
import type { WorldDetail } from "@/lib/world/types";
import { GmFrame, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { useLeaveAsk } from "../set/useLeaveAsk";
import { WorldOff } from "../WorldOff";
import { MapCfg } from "./MapCfg";
import { MapView } from "./MapView";
import { PlaceForm } from "./PlaceForm";
import { PlaceList } from "./PlaceList";
import { PlaceClashBox, PlaceSaveBar } from "./PlaceSaveBar";
import { usePlaceDraft } from "./usePlaceDraft";

export function PlaceDesk({ boardId, worldId }: { boardId: string; worldId: string }) {
  const q = useDoor("w_get", [worldId], () => w_get(worldId), true, true);
  const side = q.data?.ok === true && !!q.data.data.gm_side && q.data.data.board_id === boardId;
  const b = useDoor("w_place_base", [worldId], () => w_place_base(worldId), side, true);
  if (!q.data) return null;
  if (!q.data.ok && q.data.error === "blocked") return <WorldOff />;
  if (!q.data.ok || !side || b.data?.ok === false)
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.worldPlaces(boardId, worldId)} />
      </main>
    );
  return b.data?.ok ? <Desk d={q.data.data} base={b.data.data} boardId={boardId} /> : null;
}

function Desk({ d, base, boardId }: { d: WorldDetail; base: PlaceBase; boardId: string }) {
  const dr = usePlaceDraft(d.id, base);
  const leave = useLeaveAsk(dr.n);
  useDocTitle(`${d.name} · ${PE.title}`);
  const it = useQueryParam("it");
  const go = (id: string | null) => replaceQuery({ it: id });
  const open = dr.rows.find((o) => o.id === it) ?? null;
  const [tab, setTab] = useState<{ it: string; id: string }>({ it: "", id: "" });
  const [sideAt, setSideAt] = useState<{ it: string; s: Side }>({ it: "", s: "ed" });
  const side: Side = sideAt.it === it ? sideAt.s : "ed";
  const setSide = (s: Side) => setSideAt({ it, s });
  // 보는 겹 — 고른 장소가 있는 겹(지역 줄은 바깥). 손으로 바꾼 겹은 다른 장소를 고르기 전까지. 〈지도 · 공통〉 · 고른 것 없음이면 보던 겹 그대로
  const [last, setLast] = useState("");
  const [layerAt, setLayerAt] = useState<{ it: string; a: string } | null>(null);
  const own = open ? areaOf(open) : last;
  if (own !== last) setLast(own);
  const raw = layerAt?.it === it ? layerAt.a : own;
  const layer = raw && dr.list.some((o) => o.isArea && o.id === raw) ? raw : "";
  const center = useRef({ x: 50, y: 50 });
  const onView = useCallback((at: { x: number; y: number }) => void (center.current = at), []);
  /** 지도에서 고르기 — 폰에서 보던 [지도]와 보던 탭은 그대로 */
  const pick = (id: string) => {
    setSideAt({ it: id, s: side });
    if (tab.it === it) setTab({ it: id, id: tab.id });
    go(id);
  };
  const add = (isArea: boolean) => {
    const at = isArea ? "" : layer;
    const taken = dr.list.filter((o) => areaOf(o) === at).map((o) => o.d.pin as { x: number; y: number });
    const spot = freeSpot(at === layer ? center.current : { x: 50, y: 50 }, taken);
    go(dr.add(isArea, { d: { ...(isArea ? {} : { area: at }), pin: { m: "always", conds: [], c: null, s: "", z: 100, ...spot } } }));
  };
  const goFault = (id: string) => {
    setTab({ it: id, id: dr.faults.get(id)?.[0]?.tab ?? "" });
    setSideAt({ it: id, s: "ed" });
    go(id);
  };
  const save = async (run: () => Promise<Record<string, string> | null>) => {
    const ids = await run();
    if (!ids?.[it]) return;
    setSideAt({ it: ids[it], s: side });
    setTab({ it: ids[it], id: tab.it === it ? tab.id : "" });
    go(ids[it]);
  };
  const cfg = it === "cfg";
  return (
    <GmFrame boardId={boardId} d={d} here="places" title={PE.title} testId="world-places" view={open || cfg ? "edit" : "list"} side={side} foot={<PlaceSaveBar dr={dr} live={d.status !== "prep"} onGo={goFault} onSave={() => void save(dr.save)} />}>
      <PlaceList dr={dr} it={it} go={go} onAdd={add} />
      <section className={gm.item} aria-label={cfg ? PE.cfg : PE.list}>
        {cfg ? (
          <MapCfg boardId={boardId} worldId={d.id} dr={dr} back={() => go(null)} side={side} setSide={setSide} />
        ) : open ? (
          <PlaceForm key={open.id} worldId={d.id} dr={dr} open={open} tab={tab.it === it ? tab.id : ""} setTab={(id) => setTab({ it, id })} go={go} jump={pick} back={() => go(null)} side={side} setSide={setSide} />
        ) : (
          <p className={gm.none}>{PE.pickOne}</p>
        )}
      </section>
      <MapView dr={dr} layer={layer} setLayer={(a) => setLayerAt({ it, a })} sel={open} onPick={pick} onView={onView} />
      <PlaceClashBox dr={dr} onSettle={(keep) => save(() => dr.settle(keep))} />
      {leave}
    </GmFrame>
  );
}
