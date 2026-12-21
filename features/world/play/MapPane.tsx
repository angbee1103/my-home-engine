"use client";
/**
 * 지도 탭(W5-① · 시안 10-13 World-Map "지도 탭" — 지도 그림 · 핀 · 크게 보기는 5단계 ③).
 * 이번에는 **장소 목록(쪽 넘기기) + 장소 카드(펼치기) + [이동]**이에요. 장소의 겉은 서버가 걸러 줘요(w_places — 해금 전 = "?" · 핀 없는 · 조건 전 핀 = 없음 · Y65).
 * 이동은 그 방을 만든 사람과 GM만(서버가 다시 봐요) · 누르면 확인 창 → 서버(w_move)가 막히면 까닭.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { w_move, w_places } from "@/lib/world/data";
import { ROOM_LIMITS } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { PLACE_KIND_MEAN, PLACE_KIND_NAME, PLT } from "@/lib/world/textPlace";
import { TT } from "@/lib/world/textTime";
import type { PlaceFace, PlacesView, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import styles from "./play.module.css";
import css from "./place.module.css";
import { useGmOn } from "./gmMode";

type Props = { v: PlayView; room: PlayRoom | null; onPick: (id: string) => void; onMoved: () => Promise<void>; /** 바뀌면 지도를 다시 받아요(방이 옮겨짐 · 새 방 · 이 방의 대화 아닌 줄) */ tick?: string };

export function MapPane({ v, room, onPick, onMoved, tick }: Props) {
  const toast = useToast();
  const qc = useQueryClient();
  const narrow = useNarrow();
  const gmOn = useGmOn(v.gm);
  const per = narrow ? ROOM_LIMITS.perMobile : ROOM_LIMITS.perPc;
  // 보는 겹(W5-② · D6c 4장 6): undefined = 이 방의 장소가 있는 겹 · null = 바깥 지도 · 지역 번호 = 그 지역 안(보기만)
  const [view, setView] = useState<string | null | undefined>(undefined);
  const [viewRoom, setViewRoom] = useState(room?.id ?? null);
  if (viewRoom !== (room?.id ?? null)) {
    setViewRoom(room?.id ?? null);
    setView(undefined);
  }
  const layerArg = view === undefined ? null : view === null ? "" : view;
  // 방의 장소가 바뀌면(블록 · 다른 사람이 옮김) 열쇠가 바뀌어 새로 받아요 — 확인 12-19
  // GM 모드가 아니면(GM 쪽이 자기 캐릭터로 말하는 중) 참여자가 보는 지도 · 참여자와 같은 이동(D11-W5-3 14장)
  const mode: "gm" | "char" = v.gm && !gmOn ? "char" : "gm";
  const q = useDoor("w_places", [v.world.id, room?.id ?? null, room?.place?.id ?? "", layerArg ?? "-", mode], () => w_places(v.world.id, room?.id ?? null, layerArg, mode), true, true);
  const [sel, setSel] = useState("");
  // 처음 그릴 때는 위의 물음이 이미 받아요 — 그 뒤 tick이 바뀔 때만 다시(보던 목록은 그대로 두고 뒤에서)
  const seen = useRef(tick);
  const { refetch } = q;
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    void refetch();
  }, [tick, refetch]);
  const [at, setAt] = useState(1);
  const [ask, setAsk] = useState<PlaceFace | null>(null);
  const [busy, setBusy] = useState(false);
  const data: PlacesView | null = q.data?.ok ? q.data.data : null;
  if (q.isLoading) return <p className={world.small}>{PLT.loading}</p>;
  if (!data) return <p className={world.small}>{PLT.loadFail}</p>;
  if (!data.on)
    return (
      <div className={css.pv} data-testid="map-none">
        <p className={world.small}>{PLT.none}</p>
        {v.gm ? <p className={world.small}>{PLT.noneGm}</p> : null}
      </div>
    );
  if (!room) return <p className={world.small}>{PLT.noRoom}</p>;
  const list = data.list;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const page = Math.min(at, pages);
  const roomsAt = (p: PlaceFace) => v.rooms.filter((r) => r.place?.id === p.id && !r.done_at);

  const move = async () => {
    if (!ask || busy) return;
    setBusy(true);
    const r = await w_move(room.id, ask.id, data.room?.place ?? null, mode).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      const why = r && !r.ok ? r.reason : undefined;
      toast.show(why === "place_locked" && ask.lock ? ask.lock : whyText(why, PLT.moveFail));
    } else toast.show(PLT.moved(ask.name ?? ""));
    setAsk(null);
    await Promise.all([onMoved(), qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && (x.queryKey[2] === "w_places" || x.queryKey[2] === "w_entries") }).catch(() => undefined)]);
  };

  const card = (p: PlaceFace) => {
    const here = roomsAt(p);
    const seen = data.visited.includes(p.id);
    const go = p.go;
    const why = p.here
      ? data.move === null ? PLT.noMove : PLT.hereHint
      : data.move === null ? PLT.noMove
      : data.move !== "ok" ? whyText(data.move, PLT.moveFail)
      : go === "ok" ? (data.gm ? PLT.gmHint : PLT.moveHint)
      : go === "place_locked" && p.lock ? p.lock
      : go === "move_cost" && p.lack.length ? PLT.lack(p.lack)
      : go === "area_exit" && p.exits ? PLT.exitOnly(p.exits)
      : whyText(go ?? undefined, PLT.moveFail);
    // 지역 줄은 그 안에 있어도 누르면 처음 장소로(D6c 5장)
    const can = (!p.here || !!p.area) && data.move === "ok" && go === "ok";
    return (
      <div className={css.card} data-k="fr" aria-label={p.name ?? PLT.unknown} data-testid="place-card">
        <div className={css.ch}>
          <h3>{p.name ?? PLT.unknown}</h3>
          <span className={css.tag} data-kind={p.kind ?? "q"}>
            {p.kind ? PLACE_KIND_NAME[p.kind] : PLT.sub({ here: false, kind: null, rooms: 0 })}
          </span>
          {p.area ? (
            <span className={css.tag} data-kind="area" data-testid="place-area">
              {PLT.areaTag}
            </span>
          ) : null}
          {p.seen && p.seen !== "yes" ? (
            <span className={css.tag} data-kind="q" data-testid="place-seen">
              {PLT.seenTag[p.seen]}
            </span>
          ) : null}
          {p.far ? (
            <span className={css.tag} data-kind="q" data-testid="place-far">
              {PLT.farTag}
            </span>
          ) : null}
          {p.kick ? (
            <span className={css.tag} data-kind="q">
              {PLT.kickTag}
            </span>
          ) : null}
        </div>
        <p className={css.desc}>{p.name === null ? PLT.unknownDesc : p.area ? PLT.areaSub(p.area.inner, p.area.start) : p.text}</p>
        {p.area && p.name !== null ? <p className={world.small}>{PLT.areaRooms(p.rooms)}</p> : null}
        {p.exit ? <p className={world.small} data-testid="place-exit">{PLT.exitTag}</p> : null}
        {p.name !== null ? (
          <dl className={css.rows}>
            <div>
              <dt>{PLT.rows.kind}</dt>
              <dd>{p.kind ? `${PLACE_KIND_NAME[p.kind]} — ${PLACE_KIND_MEAN[p.kind]}` : ""}</dd>
            </div>
            {p.when ? (
              <div>
                <dt>{PLT.rows.when}</dt>
                <dd>
                  {PLT.whenName[p.when]}
                  {p.when === "first" ? PLT.whenSeen(seen) : ""}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>{PLT.rows.cost}</dt>
              <dd>{p.cost ? PLT.costEach(p.cost) : PLT.noCost}</dd>
            </div>
            {p.fx?.length ? (
              <div data-testid="place-fx">
                <dt>{TT.fxHead}</dt>
                <dd>
                  {p.fx.map((f, i) => (
                    <span key={i} className={css.fx}>
                      {`${f.when} · ${f.text}`}
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}
            {data.linkOnly && !p.here ? (
              <div>
                <dt>{PLT.rows.link}</dt>
                <dd data-no={p.near ? undefined : "1"}>{p.near ? PLT.linkYes : PLT.linkNo}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        {p.name !== null ? (
          <>
            <h4 className={css.sub}>{PLT.hereRooms}</h4>
            {here.length ? (
              <ul className={css.here}>
                {here.map((r) => (
                  <li key={r.id} data-on={r.id === room.id ? "1" : undefined}>
                    <button type="button" onClick={() => onPick(r.id)}>
                      <b>{r.name}</b>
                      <span>{`${r.chars.length}명`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={world.small}>{PLT.noHereRooms}</p>
            )}
          </>
        ) : null}
        <div className={css.mv}>
          {p.area && p.name !== null && (data.gm || p.here) ? (
            <Button onClick={() => setView(p.id)} data-testid="place-inside">
              {PLT.areaOpen}
            </Button>
          ) : null}
          <Button tone="solid" data-k="btn pri" disabled={!can} onClick={() => setAsk(p)} data-testid="place-move">
            {p.here && !p.area ? PLT.moveHere : PLT.moveTo(room.name)}
          </Button>
          <p className={css.why} data-no={!can && !p.here ? "1" : undefined} data-testid="place-why">
            {why}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className={css.pv} data-testid="map">
      {data.gm ? (
        <div className={css.gm} data-testid="map-gm">
          <p className={world.small}>{PLT.gmNote}</p>
          {data.stuck?.length ? (
            <div data-testid="map-stuck">
              <h4 className={css.sub}>{PLT.stuckHead}</h4>
              {data.stuck.some((x) => x.kind === "none") ? <p className={css.why} data-no="1">{PLT.stuckNone(data.stuck.filter((x) => x.kind === "none").map((x) => x.name).join(" · "))}</p> : null}
              {data.stuck.some((x) => x.kind === "cond") ? <p className={world.small}>{PLT.stuckCond(data.stuck.filter((x) => x.kind === "cond").map((x) => x.name).join(" · "))}</p> : null}
              {data.stuck.some((x) => x.kind === "area") ? <p className={css.why} data-no="1">{PLT.stuckArea(data.stuck.filter((x) => x.kind === "area").map((x) => x.name).join(" · "))}</p> : null}
              {data.stuck.some((x) => x.kind === "kick") ? <p className={css.why} data-no="1">{PLT.stuckKick(data.stuck.filter((x) => x.kind === "kick").map((x) => x.name).join(" · "))}</p> : null}
              <p className={world.small}>{PLT.stuckHint}</p>
            </div>
          ) : null}
        </div>
      ) : null}
      <h3 className={css.sub}>{PLT.head}</h3>
      {data.layer || data.hereLayer ? (
        <div className={css.layer} data-testid="map-layer">
          <b>{data.layer ? PLT.layerPath(data.areaName ?? "") : PLT.layerOut}</b>
          {data.layer ? (
            <Button onClick={() => setView(null)} data-testid="map-out">
              {PLT.toOut}
            </Button>
          ) : null}
          {(data.layer ?? null) !== (data.hereLayer ?? null) ? (
            <>
              <Button onClick={() => setView(undefined)} data-testid="map-here">
                {PLT.toHere}
              </Button>
              <p className={world.small}>{PLT.viewOnly}</p>
            </>
          ) : null}
        </div>
      ) : null}
      <ul className={css.list}>
        {list.slice((page - 1) * per, page * per).map((p) => {
          const open = sel === p.id;
          const n = roomsAt(p).length;
          return (
            <li key={p.id} className={css.row} data-cur={p.here ? "1" : undefined} data-testid="place-row">
              <button type="button" className={styles.rm} data-k="rm" aria-expanded={open} onClick={() => setSel(open ? "" : p.id)}>
                <span>
                  <b>{p.name ?? PLT.unknown}</b>
                  <small>{PLT.sub({ here: p.here, kind: p.area ? PLT.areaTag : p.kind ? PLACE_KIND_NAME[p.kind] : null, rooms: p.area ? p.rooms : n })}</small>
                </span>
                <i aria-hidden="true">{open ? "▲" : "▼"}</i>
              </button>
              {open ? card(p) : null}
            </li>
          );
        })}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
      <p className={`${world.small} ${css.foot}`} data-testid="map-foot">
        {PLT.note}
        {data.linkOnly ? ` ${PLT.noteLink}` : ""}
        {data.nearOnly ? ` ${PLT.nearNote}` : ""}
      </p>
      {ask ? (
        <Dialog
          open
          onClose={() => setAsk(null)}
          title={PLT.askTitle(room.name, ask.name ?? "")}
          testId="move-ask"
          footer={
            <>
              <Button onClick={() => setAsk(null)}>{PLT.cancel}</Button>
              <Button tone="solid" disabled={busy} onClick={() => void move()} data-testid="move-go">
                {PLT.go}
              </Button>
            </>
          }
        >
          <ul className={css.ask}>
            {data.gm ? <li data-testid="move-ask-gm">{PLT.gmAsk}</li> : null}
            {data.with.length ? <li>{PLT.askWith(data.with)}</li> : null}
            {ask.cost && !data.gm ? <li>{PLT.askCost(ask.cost)}</li> : null}
            {ask.text && ask.when && (ask.when === "every" || !data.visited.includes(ask.id)) ? <li>{PLT.askText(PLT.whenName[ask.when])}</li> : null}
          </ul>
        </Dialog>
      ) : null}
    </div>
  );
}
