"use client";
/**
 * 목록 관리(시안 11-3 PC · 폰 — W9-②) — 주소 `/b/<게시판>/<세계>/lists`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - PC: 왼쪽 종류 · 가운데 목록 · 오른쪽 고치는 칸 / 폰: 종류 → 목록 → 고치는 칸을 한 화면씩.
 * - 고쳐도 [저장] 전에는 세계에 안 걸려요. 〈고칠 것〉이 있으면 저장이 막히고 〈덜 채움〉은 안 막아요.
 */
import { useEffect, useRef, useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get, w_list_base } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { KIND_ORDER, KINDS, isListNow } from "@/lib/world/lists/kinds";
import { cfgName, hasCfg } from "@/lib/world/lists/preview";
import type { CfgKey } from "@/lib/world/lists/types";
import type { ListBase } from "@/lib/world/lists/spec";
import { KIND_NAME, LT } from "@/lib/world/textList";
import type { WorldDetail } from "@/lib/world/types";
import { ButtonLink } from "@/components/common/Button";
import { GmFrame, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { WorldOff } from "../WorldOff";
import { useLeaveAsk } from "../set/useLeaveAsk";
import { CfgPane } from "./CfgPane";
import { EditPane } from "./EditPane";
import { ListPane } from "./ListPane";
import { ListClash, ListSaveBar } from "./ListSaveBar";
import { PasteGuide, PastePane } from "./PastePane";
import { PvPane } from "./PvPane";
import { useListDraft } from "./useListDraft";

/** 고치는 칸 자리에 목록 설정(분류 · 희귀도 / 뽑는 때)을 연 주소 값 */
export const CFG_AT = "cfg";
/** 표 붙여넣기를 연 주소 값(W9-②-다) */
export const PASTE_AT = "paste";

export function ListPlace({ boardId, worldId }: { boardId: string; worldId: string }) {
  const q = useDoor("w_get", [worldId], () => w_get(worldId), true, true);
  const gm = q.data?.ok === true && !!q.data.data.gm_side && q.data.data.board_id === boardId;
  const b = useDoor("w_list_base", [worldId], () => w_list_base(worldId), gm, true);
  if (!q.data) return null;
  if (!q.data.ok && q.data.error === "blocked") return <WorldOff />;
  if (!q.data.ok || !gm || b.data?.ok === false)
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.worldLists(boardId, worldId)} />
      </main>
    );
  return b.data?.ok ? <Lists d={q.data.data} base={b.data.data} boardId={boardId} /> : null;
}

function Lists({ d, base, boardId }: { d: WorldDetail; base: ListBase; boardId: string }) {
  const worldId = d.id;
  const dr = useListDraft(d.id, base);
  const leave = useLeaveAsk(dr.n);
  useDocTitle(`${d.name} · ${LT.title}`);
  const rawKind = useQueryParam("kind");
  const it = useQueryParam("it");
  const live = (k: ListKind) => KINDS[k]!.on(base);
  const kind: ListKind = isListNow(rawKind) && live(rawKind) ? rawKind : "item";
  // 폰에서 어느 칸을 보나 — 주소 그대로(뒤로 가기 · 새로 고침에도 같은 칸)
  const view = it ? "edit" : rawKind ? "list" : "kinds";
  const go = (k: ListKind | null, item: string | null) => replaceQuery({ kind: k, it: item });
  const [tab, setTab] = useState<{ it: string; id: string }>({ it: "", id: "" });
  const goFault = (id: string) => {
    if (!id) return go(({ madness: "madness", boards: "quest", bond: "bond_stage" } as Partial<Record<CfgKey, ListKind>>)[dr.cfgBad!.k] ?? "item", CFG_AT);
    const e = dr.edits[id];
    if (!e) return;
    setTab({ it: id, id: dr.faults.get(id)?.[0]?.tab ?? "" });
    go(e.now.kind, id);
  };
  // 고치기 / 미리보기 — 미리보기 칸이 따로 없는 좁은 화면에서만. 다른 항목을 열면 다시 고치기부터
  const [sideAt, setSideAt] = useState<{ it: string; s: Side }>({ it: "", s: "ed" });
  const side: Side = sideAt.it === it ? sideAt.s : "ed";
  const setSide = (s: Side) => setSideAt({ it, s });
  // 왼쪽 목록이 길어서 — 주소로 바로 열어도 고른 종류가 보이는 곳까지만 밀어요
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }); // 요즘 브라우저는 값을 돌려줘요 — 효과의 끝맺음으로 넘기지 않게 중괄호로
  }, [kind]);
  const isCfg = it === CFG_AT && hasCfg(kind);
  /** 그 종류의 수 — 이름표가 스킬만 빼고 다 있어서 세기만 해요(스킬은 서버가 센 수에 새것을 더함) */
  const countOf = (k: ListKind) => (k === "skill" ? base.skills + Object.values(dr.edits).filter((e) => e.now.kind === k && (!e.was || e.del)).reduce((n, e) => n + (e.del ? -1 : 1), 0) : dr.ctx.names[k].size);
  const save = async (run: () => Promise<Record<string, string> | null>) => {
    const ids = await run();
    if (ids?.[it]) go(kind, ids[it]);
  };
  const off = KIND_ORDER.flatMap((g) => g.kinds).filter((k) => !live(k));
  return (
    <GmFrame boardId={boardId} d={d} here="lists" title={LT.title} testId="world-lists" view={view} side={side} foot={<ListSaveBar dr={dr} live={d.status !== "prep"} onGo={goFault} onStub={(k, id) => go(k, id)} onSave={() => void save(dr.save)} />}>
      <nav ref={nav} className={gm.nav} data-slim="1" aria-label={LT.nav}>
        {KIND_ORDER.map((g) => {
          const kinds = g.kinds.filter(live);
          return kinds.length ? (
            <div key={g.g}>
              <h2>{g.g}</h2>
              {kinds.map((k) => {
                const mine = Object.values(dr.edits).filter((e) => e.now.kind === k);
                const bad = mine.some((e) => dr.faults.has(e.now.id));
                const stubs = [...dr.ctx.names[k].values()].filter((x) => x.draft).length;
                return (
                  <button key={k} type="button" className={gm.pick} aria-pressed={k === kind} onClick={() => go(k, null)} data-testid={`list-kind-${k}`}>
                    <span>
                      <b>{KIND_NAME[k]}</b>
                      <small>{LT.ea(countOf(k))}</small>
                    </span>
                    <span className={gm.marks}>
                      {bad ? (
                        <em className={gm.mark} data-bad="1">
                          {LT.badge.bad}
                        </em>
                      ) : mine.length ? (
                        <em className={gm.mark}>{LT.badge.movedN(mine.length)}</em>
                      ) : stubs ? (
                        <em className={gm.mark} data-soft="1">
                          {LT.badge.stub(stubs)}
                        </em>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null;
        })}
        {off.length ? (
          <>
            <p>{LT.offKinds(off.map((k) => KIND_NAME[k]).join(" · "))}</p>
            <ButtonLink href={`${ROUTES.edit(boardId, worldId)}?sec=sys&sub=on`}>{LT.toSys}</ButtonLink>
          </>
        ) : null}
      </nav>
      <ListPane key={kind} worldId={d.id} kind={kind} dr={dr} it={it} go={(x) => go(kind, x)} back={() => go(null, null)} all={countOf(kind)} />
      <section className={gm.item} aria-label={isCfg && hasCfg(kind) ? cfgName(kind) : KIND_NAME[kind]}>
        {isCfg && hasCfg(kind) ? (
          <CfgPane key={kind} kind={kind} dr={dr} go={go} back={() => go(kind, null)} side={side} setSide={setSide} />
        ) : it === PASTE_AT ? (
          <PastePane key={kind} worldId={d.id} kind={kind} dr={dr} back={() => go(kind, null)} />
        ) : it ? (
          <EditPane key={it} worldId={d.id} kind={kind} it={it} dr={dr} tab={tab.it === it ? tab.id : ""} setTab={(id) => setTab({ it, id })} go={go} back={() => go(kind, null)} side={side} setSide={setSide} />
        ) : (
          <p className={gm.none}>{LT.pickOne}</p>
        )}
      </section>
      {it === PASTE_AT ? <PasteGuide /> : <PvPane worldId={d.id} kind={kind} it={it} cfg={isCfg} dr={dr} />}
      <ListClash dr={dr} onSettle={(keep) => save(() => dr.settle(keep))} />
      {leave}
    </GmFrame>
  );
}
