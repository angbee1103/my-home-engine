"use client";
/** 줄로 된 칸(W9-②-나) — 줄 더하기 · 빼기 · 차례, 줄 하나를 골라 그 줄만의 칸 고치기(시설의 레벨 · 펫의 단계 · 시간대마다의 탐색 표). 줄의 모양은 lib/world/lists/spec.ts */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import type { ListKind } from "@/lib/world/keys";
import { LIST_VIEW } from "@/lib/world/limits";
import { byName, options, rowFirst } from "@/lib/world/lists/check";
import { KINDS } from "@/lib/world/lists/kinds";
import { SRC_KIND, labelOf, pairOf, pairTo, shown, type Col, type Field, type ListCtx, type Raw, type Src } from "@/lib/world/lists/spec";
import { LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import { PickBox, TextNum } from "../fx/EffectLine";
import fx from "../fx/fx.module.css";
import { NumBox } from "../NumBox";
import { Segs } from "../set/parts";
import { ShotField, withFit } from "../ShotField";
import world from "../world.module.css";
import { FieldView, type Make, type MakeKind } from "./FieldView";
import { NamePick } from "./NamePick";
import styles from "./lists.module.css";

/** 그 자리에서 이름만 만들 수 있는 것(그 시스템을 켠 세계에서만) */
export function mkOf(src: Src, c: ListCtx, make: Make, d: Raw = {}): { kind: MakeKind; make: (n: string) => string | Promise<string> } | undefined {
  // 장소(W9-③) — 장소 편집에서는 같은 겹에 덜 채운 장소를 · 목록 관리에서는 바로 하나 만들어요. 플래그는 장소 편집에서만(세계 전체 범위)
  if (["places", "places+", "camps", "layer", "kicks", "inner"].includes(src)) return { kind: "place", make: (n) => make("place", n, { ...(src === "camps" ? { kind: "camp" } : {}), area: src === "inner" ? c.pl!.id : src === "layer" || src === "kicks" ? (c.pl!.isArea ? "" : String(d.area ?? "")) : "" }) };
  if (src === "flags") return c.pl || c.be ? { kind: "flag", make: (n) => make("flag", n) } : undefined;
  const kind = src === "foes" ? "enemy" : SRC_KIND[src];
  if (c.pl || !kind || !KINDS[kind]?.on(c)) return undefined;
  const ammo = src === "ammo" ? c.lists.cats.find((x) => x.m === "ammo") : undefined;
  return { kind, make: (n) => make(kind, n, ammo ? { cat: ammo.id } : undefined) };
}
/** 소수로 적는 칸 — 적는 중인 글자를 들고 있다가 숫자가 되면 넘겨요 */
function DecBox({ label, aria, value, min, max, step, onSet }: { label: string; aria: string; value: number; min: number; max: number; step: number; onSet: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const fit = (n: number) => Number((Math.round(Math.min(max, Math.max(min, n)) / step) * step).toFixed(2));
  return (
    <label className={fx.f}>
      <small>{label}</small>
      <input
        className={world.input}
        inputMode="decimal"
        autoComplete="off"
        aria-label={aria}
        value={text ?? String(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 6);
          setText(t);
          if (t && Number.isFinite(Number(t))) onSet(fit(Number(t)));
        }}
        onBlur={() => setText(null)}
      />
    </label>
  );
}

type RowsF = Extract<Field, { t: "rows" }>;
type Props = { f: RowsF; v: unknown; d: Raw; c: ListCtx; id: string; kind?: ListKind; set: (x: unknown) => void; make: Make; testId: string };

export function RowsField({ f, v, d, c, id, kind, set, make, testId }: Props) {
  const raw = Array.isArray(v) ? v : [];
  const n = f.fix ? f.fix(d, c) : raw.length;
  const rows: Raw[] = Array.from({ length: n }, (_, i) => {
    const r = raw[i];
    return f.wrap ? { rows: Array.isArray(r) ? r : [] } : r && typeof r === "object" ? (r as Raw) : f.fix ? rowFirst(f, d, c) : {};
  });
  // 줄이 정해진 표에서 지금 안 보이는 뒤쪽 줄(최대 레벨을 잠깐 줄임)은 그대로 들고 있어요
  const save = (l: Raw[]) => set([...(f.wrap ? l.map((r) => r.rows) : l), ...(f.fix ? raw.slice(n) : [])]);
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / LIST_VIEW.rows));
  const at = Math.min(page, pages);
  const from = (at - 1) * LIST_VIEW.rows;
  const put = (i: number, o: Raw) => save(rows.map((y, j) => (j === i ? { ...y, ...o } : y)));
  const move = (i: number, by: number) => {
    const l = [...rows];
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    save(l);
  };
  return (
    <div data-testid={testId}>
      {f.fix ? null : (
        <>
          <p className={styles.lab}>{labelOf(f, c, d)}</p>
          <ul className={`${styles.rows} ${styles.cells}`}>
            {rows.slice(from, from + LIST_VIEW.rows).map((r, k) => {
              const i = from + k;
              return (
                <li key={i} data-testid={`${testId}-row`}>
                  {f.cols.map((col) => (col.t === "id" || (col.show && !col.show(r, d, c)) ? null : <Cell key={col.k} col={col} r={r} i={i} d={d} c={c} put={(o) => put(i, o)} make={make} testId={`${testId}-${col.k}`} />))}
                  <span className={styles.btns}>
                    {f.order ? (
                      <>
                        <Button aria-label={LT.rowUp(f.l, i + 1)} disabled={i === 0} onClick={() => move(i, -1)}>
                          ↑
                        </Button>
                        <Button aria-label={LT.rowDown(f.l, i + 1)} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                          ↓
                        </Button>
                      </>
                    ) : null}
                    <Button aria-label={LT.rowDel(f.l, i + 1)} onClick={() => save(rows.filter((_, j) => j !== i))}>
                      {LT.eff.del}
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
          {pages > 1 ? <Pager page={at} pages={pages} onGo={setPage} /> : null}
          {rows.length < f.max ? (
            <Button
              onClick={() => {
                const key = f.cols.find((x) => x.t === "id")?.k;
                save([...rows, rowFirst(f, d, c, key ? rows.map((r) => String(r[key] ?? "")) : [])]);
                setPage(Math.ceil((rows.length + 1) / LIST_VIEW.rows));
              }}
              data-testid={`${testId}-add`}
            >
              {f.add}
            </Button>
          ) : null}
        </>
      )}
      {f.sub && rows.length && (!f.sub.show || f.sub.show(d, c)) ? <SubField f={f} rows={rows} d={d} c={c} id={id} kind={kind} put={put} make={make} testId={testId} /> : null}
    </div>
  );
}

/** 줄 하나를 골라 그 줄만의 칸들 */
function SubField({ f, rows, d, c, id, kind, put, make, testId }: { f: RowsF; rows: Raw[]; d: Raw; c: ListCtx; id: string; kind?: ListKind; put: (i: number, o: Raw) => void; make: Make; testId: string }) {
  const [at0, setAt] = useState(0);
  const sub = f.sub!;
  const at = Math.min(at0, rows.length - 1);
  const r = rows[at]!;
  const view = { ...d, ...r };
  return (
    <div className={styles.sub}>
      <p className={styles.lab}>{sub.l}</p>
      <Segs label={sub.l} items={rows.map((x, i) => [String(i), sub.name(i, x, d, c)] as const)} value={String(at)} onPick={(x) => setAt(Number(x))} testId={`${testId}-pick`} />
      {sub.fields.map((x, i) => (shown(x, view, c) ? <FieldView key={x.t === "note" ? `n${i}` : `${at}-${x.k}`} f={x} d={view} c={c} id={id} kind={kind} fresh={false} set={(next) => x.t !== "note" && put(at, { [x.k]: next[x.k] })} make={make} /> : null))}
    </div>
  );
}

function Cell({ col, r, i, d, c, put, make, testId }: { col: Exclude<Col, { t: "id" }>; r: Raw; i: number; d: Raw; c: ListCtx; put: (o: Raw) => void; make: Make; testId: string }) {
  const l = labelOf(col, c, d);
  const aria = `${l} ${i + 1}`;
  const v = r[col.k];
  switch (col.t) {
    case "dd": {
      const src = typeof col.src === "function" ? col.src(r) : col.src;
      const now = col.pair ? pairOf(r) : String(v ?? "");
      const to = (x: string) => put(col.pair ? pairTo(x) : { [col.k]: x });
      const list = options(src, c, d);
      if (byName(src))
        return (
          <div className={fx.f}>
            <small>{l}</small>
            <NamePick label={aria} value={now} options={list} onPick={to} clear={col.none !== undefined} mk={mkOf(src, c, make, d)} testId={testId} />
          </div>
        );
      return (
        <PickBox label={l} value={now} onChange={to} testId={testId}>
          {col.none !== undefined || !now ? <option value="">{col.none ?? LT.choose}</option> : null}
          {now && !list.some((o) => o.id === now) ? <option value={now}>{LT.lost}</option> : null}
          {list.map((o) => (
            <option key={o.id} value={o.id}>
              {o.n}
            </option>
          ))}
        </PickBox>
      );
    }
    case "opt":
      return (
        <PickBox label={l} value={String(v ?? col.d)} onChange={(x) => put({ [col.k]: x, ...Object.fromEntries((col.resets ?? []).map((k) => [k, ""])) })} testId={testId}>
          {col.opts.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </PickBox>
      );
    case "num": {
      const max = typeof col.max === "function" ? col.max(r) : col.max;
      if (col.opt) return <TextNum label={l} value={v === null || v === undefined ? "" : String(v)} max={String(max).length} onChange={(x) => put({ [col.k]: x === "" ? null : Math.min(max, Number(x)) })} testId={testId} />;
      const now = typeof v === "number" ? v : (col.d ?? col.min);
      if (col.step) return <DecBox label={l} aria={aria} value={now} min={col.min} max={max} step={col.step} onSet={(x) => put({ [col.k]: x })} />;
      return (
        <label className={fx.f}>
          <small>{l}</small>
          <NumBox label={aria} value={now} min={col.min} max={max} onSet={(x) => put({ [col.k]: x })} testId={testId} />
        </label>
      );
    }
    case "txt":
      return (
        <div className={styles.wide}>
          <CountField label={l} value={typeof v === "string" ? v : ""} max={col.max} onChange={(x) => put({ [col.k]: x })} placeholder={col.ph} testId={testId} />
        </div>
      );
    case "pic":
      return (
        <div className={styles.wide}>
          <ShotField label={l} empty={LT.noPic} file={typeof v === "string" ? v : null} fit={r[`${col.k}_fit`]} frame={col.frame} set={(file, fit) => put(withFit({}, col.k, file, fit, true))} testId={testId} />
        </div>
      );
  }
}
