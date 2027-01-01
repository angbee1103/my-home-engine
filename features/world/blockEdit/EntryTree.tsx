"use client";
/** 장소와 진입(시안 10-1 왼쪽) — 〈모든 대화방〉 · 장소마다. 접으면 좁은 띠. 장소의 이름 · 차례 · 지우기는 장소 편집에서(확정 2027-01-01 — D11-W9-4 2장 ④) */
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { Icon } from "@/components/icons/Icon";
import type { EntryOpen } from "@/lib/world/blockEdit/form";
import { worldNameKey } from "@/lib/world/input";
import { BLOCK_EDIT, WORLD_SIZE } from "@/lib/world/limits";
import { BE, KIND_SAY } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import gm from "../gm/gm.module.css";
import css from "./blockEdit.module.css";
import type { BlockDraft } from "./useBlockDraft";

type Props = { dr: BlockDraft; it: string; /** 장소 편집에서 온 장소 — 맨 앞에 */ first: string; go: (id: string) => void; toPlaces: string; onFlags: () => void; onPlace: () => void; onAdd: (place: string | null) => void };
export function EntryTree({ dr, it, first, go, toPlaces, onFlags, onPlace, onAdd }: Props) {
  const [q, setQ] = useState("");
  const [slim, setSlim] = useState(false);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [at, setAt] = useState(1);
  const key = worldNameKey(q);
  const open = dr.rows.find((e) => e.id === it);
  const hit = (e: EntryOpen) => !key || worldNameKey(e.n).includes(key);
  const groups = [{ id: null as string | null, n: BE.all }, ...dr.ctx.places.filter((p) => p.k !== "a").map((p) => ({ id: p.id as string | null, n: p.n }))]
    .map((g) => ({ ...g, all: dr.rowsAt(g.id) }))
    .map((g) => ({ ...g, rows: key && worldNameKey(g.n).includes(key) ? g.all : g.all.filter(hit) }))
    .filter((g) => !key || g.rows.length || worldNameKey(g.n).includes(key))
    // 진입이 있는 곳이 먼저 — 장소가 많은 세계에서 빈 장소에 묻히지 않게
    .sort((a, b) => Number(b.id === first) - Number(a.id === first) || Number(b.id === null) - Number(a.id === null) || Number(b.all.length > 0) - Number(a.all.length > 0));
  const pages = Math.max(1, Math.ceil(groups.length / BLOCK_EDIT.page));
  const [seen, setSeen] = useState("");
  if (seen !== it) {
    setSeen(it);
    const i = groups.findIndex((g) => open && g.id === open.place);
    if (i >= 0) setAt(Math.floor(i / BLOCK_EDIT.page) + 1);
  }
  const page = Math.min(at, pages);
  // 다른 곳(고칠 것 · 플래그 창 · 새 진입 · 주소)에서 고른 진입이 줄 밖에 있으면 보이게
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // 새 크롬의 scrollIntoView는 약속(Promise)을 돌려줘요 — 그대로 돌려주면 정리할 때 화면이 멈춰요
    void here.current?.scrollIntoView({ block: "nearest" });
  }, [it, page]);
  const full = dr.list.length >= WORLD_SIZE.entries;
  return (
    <section className={`${gm.nav} ${css.tree}`} data-shut={slim ? "1" : undefined} aria-label={BE.list}>
      <button type="button" className={css.strip} onClick={() => setSlim(false)} aria-label={BE.unfold} data-testid="tree-unfold">
        <Icon name="chevronRight" size={16} />
        <b>{BE.list}</b>
        <span>{open?.n}</span>
      </button>
      <div className={css.treeIn}>
        <div className={css.treeHead} data-testid="tree-head">
          <div className={css.treeTop}>
            <b>{BE.list}</b>
            <small>{BE.countOf(dr.list.length, WORLD_SIZE.entries)}</small>
            <button type="button" className={`${gm.ib} ${css.slimBtn}`} onClick={() => setSlim(true)} aria-label={BE.fold} data-testid="tree-fold"><Icon name="chevronLeft" size={16} /></button>
          </div>
          <input type="search" className={css.q} value={q} placeholder={BE.search} aria-label={BE.search} onChange={(e) => (setQ(e.target.value), setAt(1))} data-testid="entry-q" />
          <div className={css.treeBtns}>
            <Button onClick={onFlags} data-testid="flags-open">{BE.flags.btn}</Button>
            <Button onClick={onPlace} data-testid="place-stub">{BE.addP}</Button>
            <ButtonLink href={toPlaces}>{BE.toPlace}</ButtonLink>
          </div>
        </div>
        {full ? <p className={gm.strip}>{BE.full(WORLD_SIZE.entries)}</p> : null}
        {groups.slice((page - 1) * BLOCK_EDIT.page, page * BLOCK_EDIT.page).map((g) => {
          const k = g.id ?? "";
          const folded = !key && (shut[k] ?? false);
          const draft = g.id && dr.world.drafts.has(g.id);
          return (
            <div key={k} className={css.group} data-testid="entry-group">
              <div className={css.groupHead}>
                <button type="button" aria-expanded={!folded} aria-label={folded ? BE.unfoldP(g.n) : BE.foldP(g.n)} onClick={() => setShut((s) => ({ ...s, [k]: !folded }))}>
                  <Icon name={folded ? "chevronRight" : "chevronDown"} size={14} />
                  <b>{g.n}</b>
                  <small>{draft ? BE.badge.draft : g.all.length || ""}</small>
                </button>
                <Button aria-label={`${g.n} ${BE.addE}`} title={BE.addE} disabled={full} onClick={() => onAdd(g.id)} data-testid="entry-add">+</Button>
              </div>
              {folded ? null : (
                <ul>
                  {g.rows.map((e, i) => {
                    const ed = dr.edits[e.id];
                    const marks = ed?.del ? [] : dr.marksOf(e);
                    const bad = marks.some((m) => !m.ask);
                    const on = e.id === it;
                    return (
                      <li key={e.id} ref={on ? here : undefined} data-on={on ? "1" : undefined}>
                        <button type="button" className={gm.pick} aria-pressed={on} data-off={ed?.del ? "1" : undefined} onClick={() => go(e.id)} data-testid="entry-item">
                          <span>
                            <b>{e.n || LT.why.empty}</b>
                            <small>{KIND_SAY[e.kind]}{e.lazy ? "" : marks.length && !bad ? ` · ${BE.badge.ask} ${marks.length}` : ""}</small>
                          </span>
                          <span className={gm.marks}>
                            {bad ? <em className={gm.mark} data-bad="1">{BE.badge.bad}</em> : null}
                            {ed ? <em className={gm.mark}>{ed.del ? BE.badge.gone : ed.was ? BE.badge.moved : BE.badge.fresh}</em> : null}
                            {e.draft ? <em className={gm.mark} data-soft="1">{BE.badge.draft}</em> : null}
                          </span>
                        </button>
                        {on && !key && g.rows.length > 1 ? (
                          <div className={css.ops}>
                            <Button aria-label={`${e.n} ${BE.up}`} disabled={i === 0} onClick={() => dr.shift(e, -1)} data-testid="entry-up">↑</Button>
                            <Button aria-label={`${e.n} ${BE.down}`} disabled={i === g.rows.length - 1} onClick={() => dr.shift(e, 1)} data-testid="entry-down">↓</Button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                  {g.rows.length ? null : <li className={css.noE}>{g.id === null ? BE.allSay : BE.noEntry}</li>}
                </ul>
              )}
            </div>
          );
        })}
        {groups.length ? null : <p className={gm.none}>{LT.noHit}</p>}
        <Pager page={page} pages={pages} onGo={setAt} />
      </div>
    </section>
  );
}
