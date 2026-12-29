"use client";
/** 가운데 목록 — 찾기 · 거르기 · 쪽은 서버에서 받고, 아직 저장 안 한 새 항목과 고친 이름은 그 위에 얹어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { w_list_rows } from "@/lib/world/data";
import { worldNameKey } from "@/lib/world/input";
import type { ListKind } from "@/lib/world/keys";
import { LIST_VIEW as V } from "@/lib/world/limits";
import { maxOf } from "@/lib/world/lists/kinds";
import { sumOf, titleOf } from "@/lib/world/lists/sum";
import { LIST_FLT, type ListAsk, type ListFlt, type ListRow } from "@/lib/world/lists/types";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { Segs } from "../set/parts";
import world from "../world.module.css";
import { useLater } from "./useLater";
import styles from "./lists.module.css";
import type { ListDraft } from "./useListDraft";

type Props = { worldId: string; kind: ListKind; dr: ListDraft; it: string; go: (id: string | null) => void; back: () => void };

export function ListPane({ worldId, kind, dr, it, go, back }: Props) {
  const narrow = useNarrow();
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState<ListFlt>("all");
  const [cat, setCat] = useState("");
  const [page, setPage] = useState(1);
  const typed = useLater(q.trim());
  const ask: ListAsk = { kind, q: typed, flt, cat, page, per: narrow ? V.mobile : V.pc };
  const r = useDoor("w_list_rows", [worldId, ask], () => w_list_rows(worldId, ask), true, true);
  // 다음 쪽을 받는 동안 앞의 목록을 그대로 둬요(깜빡이지 않게)
  const [last, setLast] = useState(r.data);
  if (r.data && r.data !== last) setLast(r.data);
  const got = (r.data ?? last)?.ok ? ((r.data ?? last) as Extract<NonNullable<typeof last>, { ok: true }>).data : null;

  const key = worldNameKey(typed);
  const news = Object.values(dr.edits)
    .filter((e) => !e.was && e.now.kind === kind)
    .filter((e) => (!key || worldNameKey(titleOf(kind, e.now.n, e.now.d, dr.ctx)).includes(key)) && (!cat || e.now.d.cat === cat) && (flt === "all" || (flt === "draft" && e.now.draft) || (flt === "bad" && dr.faults.has(e.now.id)) || (flt === "hidden" && e.now.hidden)))
    .reverse();
  const rows: (ListRow & { tag: string })[] = [
    ...(page === 1 ? news.map((e) => ({ id: e.now.id, n: titleOf(kind, e.now.n, e.now.d, dr.ctx), sub: sumOf(kind, e.now.d, dr.ctx), draft: e.now.draft, hidden: e.now.hidden, bad: dr.faults.has(e.now.id), tag: LT.badge.fresh as string })) : []),
    ...(got?.rows ?? []).map((x) => {
      const e = dr.edits[x.id];
      return e
        ? { id: x.id, n: titleOf(kind, e.now.n, e.now.d, dr.ctx), sub: sumOf(kind, e.now.d, dr.ctx), draft: e.now.draft, hidden: e.now.hidden, bad: dr.faults.has(x.id), tag: e.del ? (LT.badge.gone as string) : (LT.badge.moved as string) }
        : { ...x, tag: "" };
    }),
  ];
  const all = (got?.all ?? 0) + Object.values(dr.edits).filter((e) => !e.was && e.now.kind === kind).length;
  const max = maxOf(kind);
  const turn = <T,>(f: (v: T) => void) => (v: T) => (f(v), setPage(1));
  const cfg = kind === "item" || kind === "madness" ? kind : null;
  return (
    <section className={styles.list} aria-label={KIND_NAME[kind]}>
      <div className={styles.head}>
        <button type="button" className={styles.back} onClick={back} aria-label={LT.toKinds}>
          <Icon name="arrowLeft" size={18} />
        </button>
        <h2>{KIND_NAME[kind]}</h2>
        <small>{LT.countOf(all, max)}</small>
      </div>
      <input className={world.input} type="search" value={q} placeholder={kind === "threshold" ? LT.searchReach : LT.search} aria-label={kind === "threshold" ? LT.searchReach : LT.search} onChange={(e) => turn(setQ)(e.target.value)} data-testid="list-q" />
      <Segs label={LT.search} items={LIST_FLT.map((x) => [x, LT.flt[x]] as const)} value={flt} onPick={turn(setFlt)} testId="list-flt" />
      {kind === "item" ? (
        <select className={world.input} aria-label={LT.f.cat} value={cat} onChange={(e) => turn(setCat)(e.target.value)} data-testid="list-cat">
          <option value="">{LT.allCats}</option>
          {dr.base.lists.cats.map((x) => (
            <option key={x.id} value={x.id}>
              {x.n}
            </option>
          ))}
        </select>
      ) : null}
      <div className={styles.btns}>
        <Button tone="solid" disabled={all >= max} onClick={() => go(dr.add(kind))} data-testid="list-add">
          {LT.add1(kind)}
        </Button>
        {cfg ? (
          <Button aria-pressed={it === "cfg"} onClick={() => go("cfg")} data-testid="list-cfg">
            {LT.cfg[cfg]}
          </Button>
        ) : null}
      </div>
      {all >= max ? <p className={world.small}>{LT.full(kind, max)}</p> : null}
      <ul className={styles.items} data-testid="list-rows">
        {rows.map((x) => (
          <li key={x.id}>
            <button type="button" aria-pressed={x.id === it} onClick={() => go(x.id)} data-testid="list-row" data-off={x.hidden || x.tag === LT.badge.gone ? "1" : undefined}>
              <b>{x.n || LT.why.empty}</b>
              {x.sub ? <small>{x.sub}</small> : null}
              <span className={styles.tags}>
                {x.bad ? <em data-bad="1">{LT.badge.bad}</em> : null}
                {x.tag ? <em>{x.tag}</em> : null}
                {x.draft ? <em>{LT.badge.draft}</em> : null}
                {x.hidden ? <em>{LT.badge.hidden}</em> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {got && !rows.length ? <p className={styles.none}>{typed || flt !== "all" || cat ? LT.noHit : LT.empty}</p> : null}
      {got ? <Pager page={Math.min(page, got.pages)} pages={got.pages} onGo={setPage} /> : null}
    </section>
  );
}
