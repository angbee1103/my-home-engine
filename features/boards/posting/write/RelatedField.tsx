"use client";

/**
 * 연관 포스트 묶기(시안 2-5 "글 제목으로 찾아서 묶기" · D4 4-1).
 * 찾는 창에는 **내가 읽을 수 있는 포스팅 글만** 나와요(문 find_posts — D7 G5). 묶은 글은 글 보기의 [연관 포스트]에
 * 정한 차례대로 보이고, 보는 사람이 못 읽는 글은 그 사람에게 빠져요(D7 G7).
 * 2026-12-19(26 문서 8장): 묶음은 **양쪽** — 묶은 글에도 이 글이 보여요. 찾는 창은 한 번 열면 여러 개를 눌러 고르고 빼요
 * (고를 때마다 찾는 말이 지워지지 않음 · 칸을 누르면 최근 글이 먼저 보임 · [다 골랐어요]로 닫음).
 */

import { useDeferredValue, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { RELATED_MAX } from "@/lib/config/limits";
import { find_posts, type LinkedPost } from "@/lib/data";
import { useDoor } from "@/lib/data/useDoor";
import { listDate } from "@/lib/text/date";
import { SET } from "@/lib/text/posting";
import styles from "./settings.module.css";

export function RelatedField({ value, onChange, self }: { value: LinkedPost[]; onChange: (v: LinkedPost[]) => void; self: string | null }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const dq = useDeferredValue(q.trim());
  const found = useDoor<LinkedPost[]>("find_posts", [dq, self], () => find_posts({ q: dq, exclude: self }), open);
  const hits = found.data?.ok ? found.data.data : [];
  const full = value.length >= RELATED_MAX;
  const picked = (id: string) => value.some((v) => v.id === id);
  const toggle = (h: LinkedPost) => {
    if (picked(h.id)) onChange(value.filter((x) => x.id !== h.id));
    else if (!full) onChange([...value, h]);
  };
  const close = () => {
    setOpen(false);
    setQ("");
  };

  return (
    <div className={styles.card} data-testid="related-field">
      <h3 className={styles.cardTitle}>{SET.related}</h3>
      <label className={styles.fieldLabel}>
        <span className="sr-only">{SET.relatedPlaceholder}</span>
        <input
          className={styles.inp}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              close();
            }
          }}
          placeholder={SET.relatedPlaceholder}
        />
      </label>
      {full && <p className={styles.help}>{SET.relatedFull(RELATED_MAX)}</p>}
      {open && (
        <div className={styles.hitsBox}>
          <ul className={styles.hits} aria-label={SET.related}>
            {found.data?.ok && hits.length === 0 && <li className={styles.help}>{SET.relatedNone}</li>}
            {hits.map((h) => {
              const on = picked(h.id);
              return (
                <li key={h.id}>
                  <button type="button" className={styles.hit} data-on={on || undefined} aria-pressed={on} aria-label={SET.relatedAdd(h.title)} disabled={!on && full} onClick={() => toggle(h)}>
                    <span className={styles.hitCheck} aria-hidden="true">
                      {on && <Icon name="check" size={16} />}
                    </span>
                    <span className={styles.hitText}>
                      <span className={styles.hitTitle}>{h.title}</span>
                      <span className={styles.help}>
                        {h.tag ? `#${h.tag} · ` : ""}
                        {listDate(h.created_at)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className={styles.hitsDone} onClick={close}>
            {SET.relatedDone}
          </button>
        </div>
      )}
      {value.length > 0 && (
        <div className={styles.chips}>
          {value.map((r) => (
            <span key={r.id} className={styles.tagc}>
              {r.title}
              <button type="button" aria-label={SET.relatedRemove(r.title)} onClick={() => onChange(value.filter((x) => x.id !== r.id))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <p className={styles.help}>{SET.relatedBoth}</p>
    </div>
  );
}
