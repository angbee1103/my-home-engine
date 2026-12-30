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
import { cfgName, hasCfg } from "@/lib/world/lists/preview";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { PA } from "@/lib/world/textPaste";
import gm from "../gm/gm.module.css";
import { PasteUndo } from "./PasteUndo";
import { rarOf } from "./rar";
import { useLater } from "./useLater";
import type { ListDraft } from "./useListDraft";

type Props = { worldId: string; kind: ListKind; dr: ListDraft; it: string; go: (id: string | null) => void; back: () => void; /** 그 종류의 수(고치는 중까지) */ all: number };

export function ListPane({ worldId, kind, dr, it, go, back, all }: Props) {
  const narrow = useNarrow();
  const [q, setQ] = useState("");
  // 거르기 하나(시안) — 전체 · 고칠 것 · 덜 채움 · 숨김 · 아이템이면 분류마다("c:분류")
  const [by, setBy] = useState("all");
  const cat = by.startsWith("c:") ? by.slice(2) : "";
  const flt: ListFlt = cat ? "all" : (by as ListFlt);
  const [page, setPage] = useState(1);
  const typed = useLater(q.trim());
  const ask: ListAsk = { kind, q: typed, flt, cat, page, per: narrow ? V.mobile : V.pc };
  const r = useDoor("w_list_rows", [worldId, ask], () => w_list_rows(worldId, ask), true, true);
  // 다음 쪽을 받는 동안 앞의 목록을 그대로 둬요(깜빡이지 않게)
  const [last, setLast] = useState(r.data);
  if (r.data && r.data !== last) setLast(r.data);
  const got = (r.data ?? last)?.ok ? ((r.data ?? last) as Extract<NonNullable<typeof last>, { ok: true }>).data : null;

  const key = worldNameKey(typed);
  const has = (e: { n: string; d: Record<string, unknown> }) => !key || [titleOf(kind, e.n, e.d, dr.ctx), e.d.d, e.d.t].some((x) => typeof x === "string" && worldNameKey(x).includes(key));
  const news = Object.values(dr.edits)
    .filter((e) => !e.was && e.now.kind === kind)
    .filter((e) => has(e.now) && (!cat || e.now.d.cat === cat) && (flt === "all" || (flt === "draft" && e.now.draft) || (flt === "bad" && dr.faults.has(e.now.id)) || (flt === "hidden" && e.now.hidden)))
    .reverse();
  const rows: (ListRow & { tag: string })[] = [
    ...(page === 1 ? news.map((e) => ({ id: e.now.id, n: titleOf(kind, e.now.n, e.now.d, dr.ctx), sub: sumOf(kind, e.now.d, dr.ctx), draft: e.now.draft, hidden: e.now.hidden, bad: dr.faults.has(e.now.id), tag: LT.badge.fresh as string, rar: e.now.d.rar as string })) : []),
    ...(got?.rows ?? []).map((x) => {
      const e = dr.edits[x.id];
      return e
        ? { id: x.id, n: titleOf(kind, e.now.n, e.now.d, dr.ctx), sub: sumOf(kind, e.now.d, dr.ctx), draft: e.now.draft, hidden: e.now.hidden, bad: dr.faults.has(x.id), tag: e.del ? (LT.badge.gone as string) : (LT.badge.moved as string), rar: e.now.d.rar as string }
        : { ...x, tag: "" };
    }),
  ];
  const max = maxOf(kind);
  const turn = <T,>(f: (v: T) => void) => (v: T) => (f(v), setPage(1));
  const cfg = hasCfg(kind) ? kind : null;
  const hint = kind === "threshold" ? LT.searchReach : LT.search;
  return (
    <section className={gm.list} aria-label={KIND_NAME[kind]}>
      <div className={gm.top}>
        <button type="button" className={`${gm.ib} ${gm.bk}`} onClick={back} aria-label={LT.toKinds}>
          <Icon name="arrowLeft" size={18} />
        </button>
        <h2>{KIND_NAME[kind]}</h2>
        <small>{LT.countOf(all, max)}</small>
      </div>
      <div className={gm.find}>
        <input type="search" value={q} placeholder={hint} aria-label={hint} onChange={(e) => turn(setQ)(e.target.value)} data-testid="list-q" />
        <select aria-label={LT.fltOf} value={by} onChange={(e) => turn(setBy)(e.target.value)} data-testid="list-flt">
          {LIST_FLT.map((x) => (
            <option key={x} value={x}>
              {LT.flt[x]}
            </option>
          ))}
          {kind === "item" ? (
            <optgroup label={LT.f.cat}>
              {dr.base.lists.cats.map((x) => (
                <option key={x.id} value={`c:${x.id}`}>
                  {x.n}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>
      <div className={gm.top}>
        <Button tone="solid" disabled={all >= max} onClick={() => go(dr.add(kind))} data-testid="list-add">
          {LT.add1(kind)}
        </Button>
        <Button aria-pressed={it === "paste"} onClick={() => go("paste")} data-testid="list-paste">
          {PA.open}
        </Button>
        {cfg ? (
          <Button aria-pressed={it === "cfg"} onClick={() => go("cfg")} data-testid="list-cfg">
            {cfgName(cfg)}
          </Button>
        ) : null}
      </div>
      {dr.ctx.undo?.kind === kind ? <PasteUndo key={dr.ctx.undo.until} worldId={worldId} u={dr.ctx.undo} busy={dr.n > 0} /> : null}
      {all >= max ? <p className={gm.strip}>{LT.full(kind, max)}</p> : null}
      <ul className={gm.lines} data-testid="list-rows">
        {rows.map((x) => (
          <li key={x.id}>
            <button type="button" className={gm.pick} aria-pressed={x.id === it} onClick={() => go(x.id)} data-testid="list-row" data-off={x.hidden || x.tag === LT.badge.gone ? "1" : undefined}>
              {kind === "item" ? <span data-dot="1" style={{ backgroundColor: rarOf(dr.ctx.lists.rars, x.rar) }} aria-hidden="true" /> : null}
              <span>
                <b>{x.n || LT.why.empty}</b>
                {x.sub ? <small>{x.sub}</small> : null}
              </span>
              <span className={gm.marks}>
                {x.bad ? (
                  <em className={gm.mark} data-bad="1">
                    {LT.badge.bad}
                  </em>
                ) : null}
                {x.tag ? <em className={gm.mark}>{x.tag}</em> : null}
                {x.draft ? (
                  <em className={gm.mark} data-soft="1">
                    {LT.badge.draft}
                  </em>
                ) : null}
                {x.hidden ? (
                  <em className={gm.mark} data-soft="1">
                    {LT.badge.hidden}
                  </em>
                ) : null}
              </span>
            </button>
          </li>
        ))}
        {got && !rows.length ? <li className={gm.none}>{typed || by !== "all" ? LT.noHit : LT.empty}</li> : null}
      </ul>
      {got ? <Pager page={Math.min(page, got.pages)} pages={got.pages} onGo={setPage} /> : null}
    </section>
  );
}
