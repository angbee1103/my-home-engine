"use client";
/**
 * 목록 관리(시안 11-3 PC · 폰 — W9-②) — 주소 `/b/<게시판>/<세계>/lists`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - PC: 왼쪽 종류 · 가운데 목록 · 오른쪽 고치는 칸 / 폰: 종류 → 목록 → 고치는 칸을 한 화면씩.
 * - 고쳐도 [저장] 전에는 세계에 안 걸려요. 〈고칠 것〉이 있으면 저장이 막히고 〈덜 채움〉은 안 막아요.
 */
import { useState } from "react";
import Link from "@/components/common/Link";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get, w_list_base } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { KIND_ORDER, KINDS, isListNow } from "@/lib/world/lists/kinds";
import type { ListBase } from "@/lib/world/lists/spec";
import { STATUS_NAME, WT } from "@/lib/world/text";
import { KIND_NAME, LT } from "@/lib/world/textList";
import type { WorldDetail } from "@/lib/world/types";
import "../fonts";
import { GmMenu } from "../GmMenu";
import { WorldOff } from "../WorldOff";
import set from "../set/set.module.css";
import { useLeaveAsk } from "../set/useLeaveAsk";
import { CfgPane } from "./CfgPane";
import { EditPane } from "./EditPane";
import { ListPane } from "./ListPane";
import { ListClash, ListSaveBar } from "./ListSaveBar";
import styles from "./lists.module.css";
import { useListDraft } from "./useListDraft";

/** 고치는 칸 자리에 목록 설정(분류 · 희귀도 / 뽑는 때)을 연 주소 값 */
export const CFG_AT = "cfg";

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
    if (!id) return go(dr.cfgBad?.k === "madness" ? "madness" : "item", CFG_AT);
    const e = dr.edits[id];
    if (!e) return;
    setTab({ it: id, id: dr.faults.get(id)?.[0]?.tab ?? "" });
    go(e.now.kind, id);
  };
  const save = async (run: () => Promise<Record<string, string> | null>) => {
    const ids = await run();
    if (ids?.[it]) go(kind, ids[it]);
  };
  return (
    <main className={set.place} data-testid="world-lists">
      <header className={set.head}>
        <Link href={`${ROUTES.board(boardId)}?w=${encodeURIComponent(d.id)}&it=gm`} className={set.back} aria-label={WT.back}>
          <Icon name="arrowLeft" size={18} />
        </Link>
        <h1>{LT.title}</h1>
        <span className={set.chip}>{d.name}</span>
        <span className={set.chip}>{STATUS_NAME[d.status]}</span>
        <GmMenu boardId={boardId} worldId={d.id} here="lists" />
      </header>
      <div className={styles.cols} data-view={view}>
        <nav className={styles.nav} aria-label={LT.nav}>
          {KIND_ORDER.map((g) => {
            const kinds = g.kinds.filter(live);
            return kinds.length ? (
              <div key={g.g}>
                <h2>{g.g}</h2>
                {kinds.map((k) => {
                  const mine = Object.values(dr.edits).filter((e) => e.now.kind === k);
                  const bad = mine.some((e) => dr.faults.has(e.now.id));
                  return (
                    <button key={k} type="button" aria-pressed={k === kind} onClick={() => go(k, null)} data-testid={`list-kind-${k}`}>
                      <span>{KIND_NAME[k]}</span>
                      {bad ? <em data-bad="1">{LT.badge.bad}</em> : mine.length ? <em>{mine.length}</em> : null}
                    </button>
                  );
                })}
              </div>
            ) : null;
          })}
        </nav>
        <ListPane key={kind} worldId={d.id} kind={kind} dr={dr} it={it} go={(x) => go(kind, x)} back={() => go(null, null)} />
        <section className={styles.edit} aria-label={it === CFG_AT ? LT.cfg[kind === "madness" ? "madness" : "item"] : KIND_NAME[kind]}>
          {it === CFG_AT && (kind === "item" || kind === "madness") ? (
            <CfgPane kind={kind} dr={dr} back={() => go(kind, null)} />
          ) : it ? (
            <EditPane key={it} worldId={d.id} kind={kind} it={it} dr={dr} tab={tab.it === it ? tab.id : ""} setTab={(id) => setTab({ it, id })} go={go} back={() => go(kind, null)} />
          ) : (
            <p className={styles.none}>{LT.pickOne}</p>
          )}
        </section>
      </div>
      <ListSaveBar dr={dr} onGo={goFault} onSave={() => void save(dr.save)} />
      <ListClash dr={dr} onSettle={(keep) => save(() => dr.settle(keep))} />
      {leave}
    </main>
  );
}
