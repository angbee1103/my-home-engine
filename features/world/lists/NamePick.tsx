"use client";
/** 이름을 적어 고르는 칸(시안 11-3 콤보) — 여덟까지 보여 주고, 딱 맞는 이름이 없으면 그 자리에서 이름만 만들어요(덜 채움) */
import { useEffect, useId, useRef, useState } from "react";
import { LIST_VIEW } from "@/lib/world/limits";
import { worldNameKey } from "@/lib/world/input";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import world from "../world.module.css";
import type { MakeKind } from "./FieldView";
import styles from "./lists.module.css";

type Opt = { id: string; n: string; hidden?: boolean };
type Props = { label: string; value: string; options: readonly Opt[]; onPick: (id: string) => void; /** 비울 수 있는 칸 */ clear?: boolean; /** 비웠을 때의 뜻("어디서나" …) */ none?: string; /** 이름만 만들기 — 저장까지 바로 하는 것(목록 관리의 새 장소)은 번호가 나중에 와요. 못 만들었으면 빈 글 */ mk?: { kind: MakeKind; make: (name: string) => string | Promise<string> }; bad?: boolean; testId?: string };

export function NamePick({ label, value, options, onPick, clear, none, mk, bad, testId }: Props) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState<string | null>(null);
  const now = options.find((o) => o.id === value);
  const key = worldNameKey(q ?? "");
  // 숨긴 것은 새로 고르는 목록에 안 나와요(이미 고른 것은 이름이 보여요)
  const hits = q === null ? [] : options.filter((o) => (!o.hidden || o.id === value) && (!key || worldNameKey(o.n).includes(key)));
  const exact = key ? options.find((o) => worldNameKey(o.n) === key) : undefined;
  const list = hits.slice(0, LIST_VIEW.pick);
  const done = (v: string) => (onPick(v), setQ(null), box.current?.blur());
  // 만드는 동안 다른 칸을 고쳤어도 그 위에 얹히게 — 늘 지금 화면의 것으로 골라요
  const pickNow = useRef(onPick);
  useEffect(() => {
    pickNow.current = onPick;
  });
  const create = async () => {
    const got = mk!.make((q ?? "").trim());
    if (typeof got === "string") return done(got);
    setQ(null);
    box.current?.blur();
    const id = await got;
    if (id) pickNow.current(id);
  };
  return (
    <div className={styles.combo} data-testid={testId}>
      <input
        ref={box}
        className={world.input}
        role="combobox"
        aria-label={label}
        aria-expanded={q !== null}
        aria-controls={`${id}-l`}
        aria-autocomplete="list"
        aria-invalid={bad || undefined}
        autoComplete="off"
        placeholder={none ?? LT.choose}
        value={q ?? now?.n ?? (value ? LT.lost : "")}
        onFocus={() => setQ("")}
        onBlur={() => {
          // 딱 맞는 이름을 적어 두고 나가면 그것으로
          if (exact && exact.id !== value) onPick(exact.id);
          setQ(null);
        }}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            const to = exact ?? list[0];
            if (to) done(to.id);
          } else if (e.key === "Escape" && q !== null) {
            e.stopPropagation();
            e.preventDefault();
            setQ(null);
            box.current?.blur();
          }
        }}
      />
      {clear && value ? (
        <button type="button" className={styles.x} aria-label={`${label} ${LT.clear}`} onClick={() => onPick("")}>
          ✕
        </button>
      ) : null}
      {q !== null ? (
        <ul id={`${id}-l`} role="listbox" aria-label={label} className={styles.pop} onMouseDown={(e) => e.preventDefault()}>
          {list.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button type="button" tabIndex={-1} onClick={() => done(o.id)}>
                {o.n}
              </button>
            </li>
          ))}
          {hits.length > list.length ? <li className={styles.more}>{LT.more(hits.length - list.length)}</li> : null}
          {!hits.length && !(mk && key) ? <li className={styles.more}>{LT.noHit}</li> : null}
          {mk && key && !exact ? (
            <li role="option" aria-selected={false}>
              <button type="button" tabIndex={-1} onClick={() => void create()} data-testid="pick-make">
                {mk.kind === "place" || mk.kind === "flag" ? PE.mk((q ?? "").trim(), mk.kind) : LT.mk((q ?? "").trim(), mk.kind)}
                <small>{mk.kind === "place" ? PE.mkPlace : mk.kind === "flag" ? PE.mkFlag : LT.mkSay}</small>
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
