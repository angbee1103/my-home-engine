"use client";
/** 플래그 창(W9-④ · D11-W9-4 2장 ⑤) — 범위 · 켜고 끄는 곳 · 보는 곳 · 이름 바꾸기 · 안 쓰는 것 지우기. 범위는 만들 때 한 번만 정해요(D6b 5-4) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { flagUsesNow } from "@/lib/world/blockEdit/flags";
import type { FlagRow, FlagUse } from "@/lib/world/blockEdit/form";
import { w_flag_uses } from "@/lib/world/data";
import { worldNameKey } from "@/lib/world/input";
import { FLAG_SCOPES, type FlagScope } from "@/lib/world/keys";
import { BLOCK_EDIT, WORLD_SIZE } from "@/lib/world/limits";
import { BE, SCOPE_NAME } from "@/lib/world/textBlocks";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import { UseLink } from "../gm/GmWhere";
import gm from "../gm/gm.module.css";
import styles from "../lists/lists.module.css";
import { Segs } from "../set/parts";
import world from "../world.module.css";
import css from "./blockEdit.module.css";
import type { BlockDraft } from "./useBlockDraft";

const T = BE.flags;
const scopes = FLAG_SCOPES.map((k) => [k, SCOPE_NAME[k]] as const);

export function FlagBox({ worldId, dr, onGo, onClose }: { worldId: string; dr: BlockDraft; /** 쓰는 진입으로 */ onGo: (entry: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const [open, setOpen] = useState("");
  const [making, setMaking] = useState(false);
  const key = worldNameKey(q);
  const rows = dr.flags.filter((f) => !key || worldNameKey(f.n).includes(key));
  const pages = Math.max(1, Math.ceil(rows.length / BLOCK_EDIT.flags));
  const page = Math.min(at, pages);
  const full = dr.flags.length >= WORLD_SIZE.flags;
  return (
    <Dialog open onClose={onClose} title={T.title} wide testId="flag-box" footer={<Button tone="solid" onClick={onClose}>{BE.close}</Button>}>
      <div className={css.flagTop}>
        <input type="search" className={world.input} value={q} placeholder={T.search} aria-label={T.search} onChange={(e) => (setQ(e.target.value), setAt(1))} data-testid="flag-q" />
        <small>{T.countOf(dr.flags.length, WORLD_SIZE.flags)}</small>
        <Button disabled={full} aria-expanded={making} onClick={() => setMaking(!making)} data-testid="flag-new">{T.add}</Button>
      </div>
      {making ? <NewFlag dr={dr} onDone={(id) => (setMaking(false), setQ(""), setOpen(id), setAt(Math.ceil((dr.flags.length + 1) / BLOCK_EDIT.flags)))} /> : null}
      {rows.length ? (
        <ul className={css.flagRows}>
          {rows.slice((page - 1) * BLOCK_EDIT.flags, page * BLOCK_EDIT.flags).map((f) => (
            <li key={f.id} data-testid="flag-row">
              <button type="button" className={gm.pick} aria-expanded={open === f.id} aria-pressed={open === f.id} onClick={() => setOpen(open === f.id ? "" : f.id)}>
                <span><b>{f.n || LT.noName}</b><small>{SCOPE_NAME[f.scope]}</small></span>
                <span className={gm.marks}>
                  {dr.flagBad(f.id) ? <em className={gm.mark} data-bad="1">{BE.badge.bad}</em> : null}
                  {dr.world.on.has(f.id) ? null : <em className={gm.mark} data-soft="1">{T.lonely}</em>}
                </span>
              </button>
              {open === f.id ? <OneFlag key={f.id} worldId={worldId} dr={dr} f={f} onGo={onGo} /> : null}
            </li>
          ))}
        </ul>
      ) : <p className={gm.none}>{key ? LT.noHit : T.none}</p>}
      <Pager page={page} pages={pages} onGo={setAt} />
    </Dialog>
  );
}

function OneFlag({ worldId, dr, f, onGo }: { worldId: string; dr: BlockDraft; f: FlagRow; onGo: (entry: string) => void }) {
  const saved = dr.base.flags.some((x) => x.id === f.id);
  const q = useDoor("w_flag_uses", [worldId, f.id], () => w_flag_uses(worldId, f.id), saved, true);
  const [stop, setStop] = useState(false);
  if (saved && !q.data) return null;
  const u = flagUsesNow(f.id, q.data?.ok ? q.data.data : null, dr.list);
  const used = u.refs.length > 0 || u.run > 0;
  const say = (x: FlagUse) => (x.at === "set" ? T.at.set : x.at === "list" ? `${KIND_NAME[x.kind!]} · ${x.n || LT.noName}` : `${T.at[x.at]} · ${x.n || LT.noName}`);
  const part = (l: string, on: boolean) => {
    const list = u.refs.filter((x) => x.on === on);
    return (
      <div>
        <p className={styles.lab}>{l}</p>
        {list.length ? (
          <ul className={styles.uses}>
            {list.map((x) => <li key={`${x.at}${x.id}`}>{x.at === "entry" ? <Button onClick={() => onGo(x.id)}>{say(x)}</Button> : x.at === "place" ? <UseLink at="place" id={x.id}>{say(x)}</UseLink> : <span>{say(x)}</span>}</li>)}
          </ul>
        ) : <p className={world.small}>{T.nobody}</p>}
      </div>
    );
  };
  return (
    <div className={`${css.flagOne} ${styles.form}`} data-testid="flag-one">
      <CountField label={T.rename} value={f.n} max={WORLD_SIZE.flagName} err={dr.flagBad(f.id) || undefined} onChange={(n) => dr.flag.name(f.id, n)} testId="flag-n" />
      {part(T.on, true)}
      {part(T.see, false)}
      {u.run ? <p>{T.run(u.run)}</p> : null}
      {u.now ? <p>{T.now(u.now)}</p> : null}
      {stop && used ? <p className={world.err} role="alert" data-testid="flag-stop">{T.stop}</p> : null}
      <div className={styles.btns}><Button tone="danger" onClick={() => (used ? setStop(true) : dr.flag.del(f.id))} data-testid="flag-del">{T.del}</Button></div>
    </div>
  );
}

/** 새 플래그 — 이름과 범위. 고르는 칸의 〈+ … 만들기〉에서는 이름이 채워져서 와요 */
export function NewFlag({ dr, name = "", onDone }: { dr: BlockDraft; name?: string; onDone: (id: string) => void }) {
  const [n, setN] = useState(name);
  const [scope, setScope] = useState<FlagScope>("world");
  const taken = dr.flags.some((f) => worldNameKey(f.n) === worldNameKey(n));
  return (
    <div className={`${css.flagNew} ${styles.form}`} data-testid="flag-make">
      <CountField label={T.name} value={n} max={WORLD_SIZE.flagName} err={taken && n.trim() ? BE.why.flagTaken : undefined} onChange={setN} testId="flag-new-n" />
      <div>
        <p className={styles.lab}>{T.scope}</p>
        <Segs label={T.scope} items={scopes} value={scope} onPick={setScope} testId="flag-new-scope" />
        <p className={world.small}>{T.scopeH}</p>
      </div>
      <div className={styles.btns}><Button tone="solid" disabled={!n.trim() || taken} onClick={() => onDone(dr.flag.add(n.trim(), scope))} data-testid="flag-new-ok">{T.make}</Button></div>
    </div>
  );
}
