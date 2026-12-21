"use client";
/**
 * 이름을 쓰거나 ▾로 고르는 칸(시안 11-1 · 11-3의 "이름 쓰기 + ▾" — 고르는 것이 많은 목록에).
 * 이름을 정확히 쓰면 바로 들어가고, 쓰는 동안 비슷한 이름이 아래에 떠요. 목록에 없는 이름은 안 들어가요(칸을 벗어나면 고른 이름으로 돌아가요).
 */
import { useId, useState, type KeyboardEvent } from "react";
import styles from "./world.module.css";

export type NameOption = { id: string; n: string; /** 이름 옆의 작은 말(분류) */ sub?: string; /** 이미 다른 줄에서 고른 것 */ off?: boolean };
const SHOW = 8;
const T = { ph: "이름을 쓰거나 ▾로 골라요", open: (l: string) => `${l} 목록 열기`, none: "목록에 없는 이름이에요", more: (n: number) => `비슷한 것이 ${n}개 더 있어요 · 더 써서 좁혀요` };

export function PickName({ label, value, options, onPick, testId }: { label: string; value: string; options: readonly NameOption[]; onPick: (id: string) => void; testId?: string }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const q = (text ?? "").trim();
  const hit = q ? options.filter((o) => o.n.includes(q)) : options;
  const show = hit.slice(0, SHOW);
  const close = () => {
    setOpen(false);
    setText(null);
    setAt(0);
  };
  const pick = (o: NameOption | undefined) => {
    if (!o || o.off) return;
    onPick(o.id);
    close();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setAt((n) => Math.min(show.length - 1, Math.max(0, n + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(show[at]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      close();
    }
  };
  return (
    <div className={styles.pickName} onBlur={(e) => (e.currentTarget.contains(e.relatedTarget) ? undefined : close())} data-testid={testId}>
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && show[at] ? `${id}-${at}` : undefined}
        autoComplete="off"
        placeholder={T.ph}
        value={text ?? options.find((o) => o.id === value)?.n ?? ""}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          setOpen(true);
          setAt(0);
          const same = options.find((o) => o.n === t.trim() && !o.off);
          if (same && same.id !== value) onPick(same.id);
        }}
        onKeyDown={key}
      />
      <button type="button" aria-label={T.open(label)} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        ▾
      </button>
      {open ? (
        <ul id={id} role="listbox" aria-label={label}>
          {show.map((o, i) => (
            <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={o.id === value} aria-disabled={o.off} data-at={i === at ? "1" : undefined} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
              {o.n}
              {o.sub ? <small>{o.sub}</small> : null}
            </li>
          ))}
          {!hit.length ? <li role="presentation">{T.none}</li> : null}
          {hit.length > SHOW ? <li role="presentation">{T.more(hit.length - SHOW)}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
