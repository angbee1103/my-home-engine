"use client";

/**
 * 고르는 창 둘 — 쓰기 화면(6-5 · 6-6)과 보기 화면의 바로 고치기가 같이 써요.
 *
 * - 로그: 포스팅형 글 고르기(시안 6-5 "제목이나 게시판으로 찾기" · 담기 / 담김) — **내가 읽을 수 있는 포스팅 글만**(문 find_posts — D7 G5 · E15).
 * - 다른 버전: "이어붙일 프로필 글을 골라요" — **내가 쓴 카드만**(문 find_cards — D7 10장 ① · E16).
 */

import { useDeferredValue, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { CARD_LIMITS } from "@/lib/config/limits";
import { find_cards, find_posts, type LinkedPost } from "@/lib/data";
import type { CardVersion } from "@/lib/data/card";
import { useDoor } from "@/lib/data/useDoor";
import { listDate } from "@/lib/text/date";
import { PICK, VIEW } from "@/lib/text/card";
import styles from "./pickers.module.css";

type LogProps = { open: boolean; onClose: () => void; value: LinkedPost[]; onChange: (v: LinkedPost[]) => void; self: string | null };

export function LogPicker({ open, onClose, value, onChange, self }: LogProps) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q.trim());
  const found = useDoor<LinkedPost[]>("find_posts", ["card-log", dq, self], () => find_posts({ q: dq, exclude: self }), open);
  const hits = found.data?.ok ? found.data.data : [];
  const full = value.length >= CARD_LIMITS.logs;
  return (
    <Dialog open={open} onClose={onClose} title={PICK.logTitle} wide testId="log-picker" footer={<Button onClick={onClose}>{PICK.close}</Button>}>
      <label className={styles.search}>
        <span className="sr-only">{PICK.logSearch}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={PICK.logSearch} />
      </label>
      {full && <p className={styles.help}>{PICK.full(CARD_LIMITS.logs)}</p>}
      <ul className={styles.list}>
        {found.data?.ok && hits.length === 0 && <li className={styles.help}>{PICK.logNone}</li>}
        {hits.map((h) => {
          const on = value.some((v) => v.id === h.id);
          return (
            <li key={h.id} className={styles.row}>
              <span className={styles.rowText}>
                <strong>{h.title}</strong>
                <small>
                  {h.tag ? `#${h.tag} · ` : ""}
                  {listDate(h.created_at)}
                </small>
              </span>
              <button
                type="button"
                className={styles.toggle}
                aria-pressed={on}
                disabled={!on && full}
                aria-label={`${h.title} · ${on ? PICK.added : PICK.add}`}
                onClick={() => onChange(on ? value.filter((v) => v.id !== h.id) : [...value, h])}
              >
                {on ? PICK.added : PICK.add}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

type VerProps = { open: boolean; onClose: () => void; value: CardVersion[]; onChange: (v: CardVersion[]) => void; self: string | null };

export function VersionPicker({ open, onClose, value, onChange, self }: VerProps) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q.trim());
  const found = useDoor<CardVersion[]>("find_cards", [dq, self], () => find_cards({ q: dq, exclude: self }), open);
  const hits = found.data?.ok ? found.data.data : [];
  const full = value.length >= CARD_LIMITS.versions;
  return (
    <Dialog open={open} onClose={onClose} title={PICK.verTitle} wide testId="version-picker" footer={<Button onClick={onClose}>{PICK.close}</Button>}>
      <p className={styles.help}>{PICK.verNote}</p>
      <label className={styles.search}>
        <span className="sr-only">{PICK.verSearch}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={PICK.verSearch} />
      </label>
      {full && <p className={styles.help}>{PICK.full(CARD_LIMITS.versions)}</p>}
      <ul className={styles.list}>
        {found.data?.ok && hits.length === 0 && <li className={styles.help}>{PICK.verNone}</li>}
        {hits.map((h) => {
          const on = value.some((v) => v.id === h.id);
          return (
            <li key={h.id} className={styles.row}>
              <span className={styles.face} aria-hidden="true">
                <CroppedImage img={h.face?.img ?? null} ratio={1} crop={h.face?.crop} />
              </span>
              <span className={styles.rowText}>
                <strong>{h.title}</strong>
                <small>{h.name || VIEW.verUnnamed}</small>
              </span>
              <button
                type="button"
                className={styles.toggle}
                aria-pressed={on}
                disabled={!on && full}
                aria-label={`${h.title} · ${on ? PICK.added : PICK.add}`}
                onClick={() => onChange(on ? value.filter((v) => v.id !== h.id) : [...value, h])}
              >
                {on ? PICK.added : PICK.add}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
