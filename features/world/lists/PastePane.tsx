"use client";
/**
 * 표 붙여넣기(W9-②-다 · 시안 11-3 "표 붙여넣기") — 고치는 칸 자리에 열려요. 표를 고르고 → 붙여넣고 → 줄마다 확인하고 → [N줄 넣기].
 *
 * - 확인은 서버가 해요(저장과 같은 검사). 빨간 칸은 여기서 바로 고칠 수 있고, 고칠 줄은 빼고 넣어요.
 * - 목록 관리의 다른 고침과 달리 **바로 저장돼요.** 그래서 저장 안 한 고침이 있으면 먼저 저장하거나 되돌리게 하고, 넣은 뒤 30분 동안 [되돌리기]가 있어요.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { w_paste_look, w_paste_put } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { PASTE } from "@/lib/world/limits";
import { readPasted, readRow, tablesOf, type PasteTable } from "@/lib/world/lists/paste";
import { MODE, SAME, type PasteAsk, type PasteLook, type RowSt } from "@/lib/world/lists/pasteRun";
import type { ListCtx, Raw } from "@/lib/world/lists/spec";
import { formOf } from "@/lib/world/lists/xlsx";
import { whyText } from "@/lib/world/text";
import { KIND_NAME } from "@/lib/world/textList";
import { PA } from "@/lib/world/textPaste";
import gm from "../gm/gm.module.css";
import { Segs } from "../set/parts";
import { reasonOf } from "../useAct";
import world from "../world.module.css";
import { BackBar } from "./EditPane";
import { NamePick } from "./NamePick";
import css from "./paste.module.css";
import styles from "./lists.module.css";
import type { ListDraft } from "./useListDraft";

const goes = (s: RowSt | undefined) => s !== undefined && s !== "bad" && s !== "full" && s !== "skip";
/** 펼침 목록으로 보여 줄 수 있는 고르는 값의 수 — 넘으면 이름을 적어 고르는 칸 */
const SHORT = 24;

export function PastePane({ worldId, kind, dr, back }: { worldId: string; kind: ListKind; dr: ListDraft; back: () => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const c = dr.ctx;
  const tables = useMemo(() => tablesOf(kind, c), [kind, c]);
  const [table, setTable] = useState("main");
  const t = tables.find((x) => x.id === table) ?? tables[0]!;
  const [text, setText] = useState("");
  /** 미리보기에서 고친 칸 — "줄:칸" */
  const [fix, setFix] = useState<Record<string, string>>({});
  const [same, setSame] = useState<PasteAsk["same"]>("skip");
  const [mode, setMode] = useState<PasteAsk["mode"]>("add");
  const [cols, setCols] = useState(false);
  const [page, setPage] = useState(1);
  const [onlyBad, setOnlyBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const got = useMemo(() => readPasted(text, t, PASTE.rows), [text, t]);
  const rows = useMemo(() => (Object.keys(fix).length ? got.rows.map((r, i) => r.map((v, j) => fix[`${i}:${j}`] ?? v)) : got.rows), [got, fix]);
  const ask: PasteAsk | null = useMemo(() => (rows.length ? { kind, table: t.id, same, mode, rows } : null), [rows, kind, t, same, mode]);
  const { look, state, again } = useLook(worldId, ask);
  const reset = () => (setText(""), setFix({}), setPage(1), setOnlyBad(false));
  const pick = (id: string) => (setTable(id), setFix({}), setPage(1), setOnlyBad(false));

  const n = look?.ok ?? 0;
  const count = (s: RowSt) => look?.st.filter((x) => x === s).length ?? 0;
  const badRows = new Set(look?.bad.map(([i]) => i));
  const list = rows.map((_, i) => i).filter((i) => !onlyBad || badRows.has(i));
  const per = narrow ? PASTE.mobile : PASTE.pc;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const at = Math.min(page, pages);

  const put = async () => {
    if (!ask || !look || busy || dr.n) return;
    setBusy(true);
    const r = await w_paste_put(worldId, { ...ask, rows: rows.filter((_, i) => goes(look.st[i])) }).catch(() => null);
    setBusy(false);
    if (r?.ok && r.data.saved) {
      reset();
      await refresh();
      toast.show(PA.did(r.data.n));
      return back();
    }
    toast.show(r?.ok ? PA.changed : whyText(r ? reasonOf(r) : undefined, PA.fail));
    again();
  };
  const copy = () =>
    void navigator.clipboard.writeText(t.cols.map((x) => x.l).join("\t")).then(
      () => toast.show(PA.copied),
      () => toast.show(PA.copyFail),
    );
  return (
    <>
      <BackBar title={PA.title(KIND_NAME[kind])} back={back} />
      {dr.n ? (
        <p className={gm.strip} data-bad="1" data-testid="paste-busy">
          {PA.busy}
        </p>
      ) : null}
      <div className={`${gm.scroll} ${styles.form}`} data-testid="paste-pane">
        <p className={world.small}>{PA.lead}</p>
        <div>
          <label className={styles.lab} htmlFor="paste-table">
            {PA.table}
          </label>
          <select id="paste-table" className={`${world.input} ${css.pick}`} value={t.id} onChange={(e) => pick(e.target.value)} data-testid="paste-table">
            {tables.map((x) => (
              <option key={x.id} value={x.id}>
                {x.l}
              </option>
            ))}
          </select>
          <p className={world.small}>{t.id === "main" ? PA.tableHint.main : PA.tableHint.sub(KIND_NAME[kind])}</p>
        </div>
        <div>
          <div className={styles.btns}>
            <Button aria-expanded={cols} onClick={() => setCols(!cols)} data-testid="paste-cols">
              {PA.cols(t.cols.length)} {cols ? "▲" : "▼"}
            </Button>
            <Button onClick={copy} data-testid="paste-copy">
              {PA.copyHead}
            </Button>
            <Button onClick={() => download(new Blob([formOf(kind, c) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), PA.x.file(KIND_NAME[kind]))} data-testid="paste-form">
              {PA.form}
            </Button>
          </div>
          <p className={world.small}>{PA.formSay}</p>
          {cols ? <Cols t={t} c={c} /> : null}
        </div>
        <div>
          <label className={styles.lab} htmlFor="paste-box">
            {PA.box}
          </label>
          <textarea id="paste-box" className={`${world.input} ${css.box}`} rows={5} wrap="off" spellCheck={false} value={text} placeholder={PA.boxPh} onChange={(e) => (setText(e.target.value), setFix({}), setPage(1), setOnlyBad(false))} data-testid="paste-box" />
          {text ? <Button onClick={reset}>{PA.clear}</Button> : null}
          {got.noTab && text.trim() ? <p className={gm.strip} data-bad="1" data-testid="paste-notab">{PA.noTab}</p> : null}
          {got.head ? <p className={world.small}>{PA.headOn}</p> : null}
          {got.lost.length ? <p className={gm.strip}>{PA.headLost(got.lost.join(" · "))}</p> : null}
          {got.extra ? <p className={gm.strip}>{PA.extra}</p> : null}
          {got.more ? <p className={gm.strip}>{PA.more}</p> : null}
        </div>
        {rows.length ? (
          <>
            {t.id === "main" ? (
              look?.same || same !== "skip" ? (
                <div>
                  <p className={styles.lab}>{PA.same}</p>
                  <Segs label={PA.same} items={SAME.map((s) => [s, PA.sames[s]] as const)} value={same} onPick={setSame} testId="paste-same" />
                  <p className={world.small}>{PA.sameSay[same]}</p>
                </div>
              ) : null
            ) : t.to.t === "rows" && t.to.f.fix ? null : (
              <div>
                <p className={styles.lab}>{PA.mode}</p>
                <Segs label={PA.mode} items={MODE.map((s) => [s, PA.modes[s]] as const)} value={mode} onPick={setMode} testId="paste-mode" />
                <p className={world.small}>{PA.modeSay[mode]}</p>
              </div>
            )}
            <div className={css.sum} role="status" data-testid="paste-sum">
              {state === "fail" ? (
                <>
                  <span data-bad="1">{PA.lookFail}</span>
                  <Button onClick={again}>{PA.retry}</Button>
                </>
              ) : !look ? (
                <span>{PA.looking}</span>
              ) : (
                <>
                  <span>{PA.sum.ok(n)}</span>
                  {count("bad") ? <span data-bad="1">{PA.sum.bad(count("bad"))}</span> : null}
                  {count("full") ? <span data-bad="1">{PA.sum.full(count("full"))}</span> : null}
                  {count("draft") ? <span>{PA.sum.draft(count("draft"))}</span> : null}
                  {look.same ? <span>{PA.sum.same(look.same)}</span> : null}
                </>
              )}
            </div>
            {count("bad") ? (
              <label className={css.tick}>
                <input type="checkbox" checked={onlyBad} onChange={(e) => (setOnlyBad(e.target.checked), setPage(1))} />
                {PA.onlyBad}
              </label>
            ) : null}
            {count("bad") ? <p className={world.small}>{PA.badNote}</p> : null}
            {count("draft") ? <p className={world.small}>{PA.draftNote}</p> : null}
            <ul className={styles.rows} data-testid="paste-rows">
              {list.slice((at - 1) * per, at * per).map((i) => (
                <Row key={i} i={i} t={t} c={c} kind={kind} cells={rows[i]!} look={look} set={(j, v) => setFix((was) => ({ ...was, [`${i}:${j}`]: v }))} />
              ))}
            </ul>
            <Pager page={at} pages={pages} onGo={setPage} />
            <Button tone="solid" className={css.go} disabled={!n || busy || dr.n > 0 || state !== "ok"} onClick={() => void put()} data-testid="paste-go">
              {busy ? PA.going : PA.go(n)}
            </Button>
          </>
        ) : null}
        <p className={world.small}>{PA.noPaste}</p>
      </div>
    </>
  );
}

/** 넓은 화면의 오른쪽 — 붙여넣는 차례(미리볼 것이 없어서) */
export function PasteGuide() {
  return (
    <aside className={gm.pv} aria-label={PA.steps.title}>
      <h2 className={gm.pvh}>{PA.steps.title}</h2>
      <ol className={css.steps}>
        {PA.steps.list.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </aside>
  );
}

/** 확인 — 적기를 멈추면 서버에 물어요. 답이 오는 동안에는 앞의 답을 그대로(깜빡이지 않게) */
function useLook(worldId: string, ask: PasteAsk | null) {
  const [got, setGot] = useState<{ ask: PasteAsk; look: PasteLook | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const wait = setTimeout(async () => {
      const r = await w_paste_look(worldId, ask).catch(() => null);
      if (live) setGot({ ask, look: r?.ok ? r.data : null });
    }, PASTE.wait);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [worldId, ask, turn]);
  const mine = ask !== null && got?.ask === ask;
  // 다른 표 · 다른 줄 수의 답은 안 보여 줘요(엉뚱한 줄에 빨간 표시가 안 붙게)
  const near = !!got?.look && !!ask && got.ask.table === ask.table && got.ask.rows.length === ask.rows.length;
  return { look: mine || near ? (got!.look ?? null) : null, state: mine ? (got!.look ? ("ok" as const) : ("fail" as const)) : ("wait" as const), again: () => setTurn((n) => n + 1) };
}

function Cols({ t, c }: { t: PasteTable; c: ListCtx }) {
  const at = { c, d: {}, r: {} };
  return (
    <>
      <ol className={css.cols} data-testid="paste-col-list">
        {t.cols.map((x) => (
          <li key={x.k}>
            <b>{x.l}</b>
            <small>
              {x.need ? PA.help.need : PA.help.may} · {x.help(at)}
            </small>
          </li>
        ))}
      </ol>
      <p className={world.small}>{PA.colHint}</p>
    </>
  );
}

function Row({ i, t, c, kind, cells, look, set }: { i: number; t: PasteTable; c: ListCtx; kind: ListKind; cells: readonly string[]; look: PasteLook | null; set: (j: number, v: string) => void }) {
  const bad = look?.bad.filter(([r]) => r === i) ?? [];
  const note = new Map((look?.note.filter(([r]) => r === i) ?? []).map(([, j, why]) => [j, why]));
  const why = new Map(bad.map(([, j, w]) => [j, w]));
  const st = look?.st[i];
  const par = t.cols.findIndex((x) => x.k === "@p");
  // 고르는 값이 앞 칸에 따라 달라지는 것(효과 → 고를 것)은 이 줄의 앞 칸을 읽어서
  const name = par >= 0 ? cells[par]! : "";
  const cat = par >= 0 && kind === "item" ? [...c.names.item.values()].find((x) => x.n === name)?.cat : undefined;
  const d: Raw = { ...(cat ? { cat, when: "any" } : {}) };
  const r = readRow(t.cols, cells, c, d).r;
  return (
    <li data-testid="paste-row" data-st={st}>
      <div className={styles.btns}>
        <b>{PA.row(i + 1)}</b>
        {st ? (
          <em className={gm.mark} data-bad={st === "bad" || st === "full" ? "1" : undefined} data-soft={st === "skip" || st === "draft" ? "1" : undefined}>
            {PA.st[st]}
          </em>
        ) : null}
      </div>
      {bad.filter(([, j]) => j < 0).map(([, , w]) => (
        <p key={w} className={css.why}>
          {w}
        </p>
      ))}
      <dl className={css.cells}>
        {t.cols.map((x, j) => {
          const w = why.get(j);
          if (!w && !cells[j]) return null;
          return (
            <div key={x.k} data-bad={w ? "1" : undefined} data-off={note.has(j) ? "1" : undefined}>
              <dt>{x.l}</dt>
              <dd>
                {w ? <Fix l={x.l} v={cells[j]!} opts={(x.opts?.({ c, d, r }) ?? []).map((o) => o.n)} set={(v) => set(j, v)} /> : cells[j]}
                {w ? <span className={css.why}>{w}</span> : null}
                {note.has(j) ? <small>{note.get(j)}</small> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </li>
  );
}
/** 빨간 칸 고치기 — 고르는 칸은 목록에서, 아니면 바로 적기(다 적고 나가면 다시 확인해요) */
function Fix({ l, v, opts, set }: { l: string; v: string; opts: readonly string[]; set: (v: string) => void }) {
  const box = useRef<HTMLInputElement>(null);
  if (opts.length > SHORT) return <NamePick label={PA.fix(l)} value="" options={opts.map((n) => ({ id: n, n }))} onPick={set} none={v || undefined} bad testId="paste-fix" />;
  if (opts.length)
    return (
      <select className={world.input} aria-label={PA.fix(l)} aria-invalid="true" value="" onChange={(e) => set(e.target.value)} data-testid="paste-fix">
        <option value="">{v || PA.why.empty}</option>
        {opts.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    );
  const done = () => { const now = box.current?.value ?? ""; if (now !== v) set(now); };
  return <input ref={box} className={world.input} aria-label={PA.fix(l)} aria-invalid="true" defaultValue={v} onBlur={done} onKeyDown={(e) => (e.key === "Enter" && !e.nativeEvent.isComposing ? done() : undefined)} data-testid="paste-fix" />;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
