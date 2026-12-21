"use client";

/**
 * 목록 틀의 태그 줄(전체 N · #태그 N) — 게시판 일곱 개가 같이 써요(ListShell).
 *
 * 태그가 많아 한 줄을 넘으면 처음엔 한 줄만 보이고 끝에 [펼치기]가 생겨요(요청 2026-12-04). [접기]로 다시 한 줄.
 * - 넘치는지는 그려진 자리로 봐요(둘째 줄로 내려간 단추가 있나) — 글자 수로 어림하지 않아요. 창 크기가 바뀌면 다시 봐요.
 * - 고른 태그가 가려진 줄에 있으면(주소로 옴 · 정보창에서 태그를 누름) 저절로 펼쳐요 — 고른 것이 안 보이는 일이 없게.
 * - 접힌 줄의 단추에 키보드(Tab)로 닿으면 펼쳐요 — 안 보이는 단추를 누르는 일이 없게.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { ListPostsResult } from "@/lib/data";
import { TAG_FOLD, allCountText } from "@/lib/text/list";
import type { ListQueryApi } from "./useListQuery";
import styles from "./list.module.css";

type Props = {
  query: ListQueryApi;
  result: ListPostsResult | null;
  setQuery: (patch: { tag: string }) => void;
};

/** 이 단추가 첫 줄 아래에 있나 */
const below = (box: HTMLElement, el: HTMLElement | null) => {
  const first = box.firstElementChild as HTMLElement | null;
  return !!first && !!el && el.offsetTop > first.offsetTop + 1;
};

export function TagRow({ query, result, setQuery }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const tags = result?.tags ?? [];
  const tagsKey = tags.map((t) => `${t.name}:${t.count}`).join("|");
  const orphan = !!query.tag && !!result && !tags.some((t) => t.name === query.tag);

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    setOver(below(el, el.lastElementChild as HTMLElement | null));
  }, []);

  // 창 · 칸 크기가 바뀌면 다시 봐요
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // 태그가 바뀌거나 고른 태그가 바뀌면: 넘치는지 다시 보고, 고른 것이 가려졌으면 펼쳐요
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      measure();
      if (query.tag && below(el, el.querySelector<HTMLElement>('[aria-pressed="true"]'))) setOpen(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [tagsKey, query.tag, orphan, measure]);

  const folded = over && !open;

  return (
    <div className={styles.tagWrap}>
      <div
        ref={box}
        id={id}
        className={styles.tags}
        data-folded={folded ? "1" : undefined}
        role="group"
        aria-label="태그로 거르기"
        onFocus={(e) => {
          if (folded && box.current && below(box.current, e.target as HTMLElement)) setOpen(true);
        }}
      >
        <button type="button" className={styles.tag} aria-pressed={query.tag === ""} onClick={() => setQuery({ tag: "" })}>
          {allCountText(result?.all ?? 0)}
        </button>
        {tags.map((t) => (
          <button key={t.name} type="button" className={styles.tag} aria-pressed={query.tag === t.name} onClick={() => setQuery({ tag: t.name })}>
            #{t.name} <span className={styles.count}>{t.count}</span>
          </button>
        ))}
        {/* 고른 태그가 이 사람의 태그 줄에 없을 때(주소로 옴 · 지워짐)도 풀 수 있게 */}
        {orphan && (
          <button type="button" className={styles.tag} aria-pressed="true" onClick={() => setQuery({ tag: "" })}>
            #{query.tag} <span className={styles.count}>0</span>
          </button>
        )}
      </div>
      {over && (
        <button
          type="button"
          className={styles.tagFold}
          aria-expanded={open}
          aria-controls={id}
          aria-label={`${TAG_FOLD.label} ${open ? TAG_FOLD.close : TAG_FOLD.open}`}
          onClick={() => setOpen((v) => !v)}
        >
          <span>{open ? TAG_FOLD.close : TAG_FOLD.open}</span>
          <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
        </button>
      )}
    </div>
  );
}
