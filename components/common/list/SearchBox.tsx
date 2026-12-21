"use client";

/**
 * 검색 칸(D4 3-10 · 시안 2-1) — 그 게시판 안에서만 · 내가 읽을 수 있는 글만(문이 걸러요).
 * 치는 대로 거르되, 한글을 조합하는 동안에는 주소를 바꾸지 않아요(글자가 깨지지 않게).
 * 치다가 SEARCH_WAIT만큼 멈춘 뒤에 목록을 다시 받아요(한 글자 · 한 음절마다 서버를 부르지 않게 — 백엔드 B4 · 24 문서 R7).
 * [검색](Enter)은 기다리지 않아요.
 */

import { useEffect, useRef, useState } from "react";
import { SEARCH_WAIT } from "@/lib/config/limits";
import { Icon } from "@/components/icons/Icon";
import styles from "./list.module.css";

export function SearchBox({ value, onChange, label, placeholder }: { value: string; onChange: (q: string) => void; label: string; placeholder: string }) {
  const [typed, setTyped] = useState(value);
  const [composing, setComposing] = useState(false);
  const [seen, setSeen] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const later = (q: string) => {
    stop();
    timer.current = setTimeout(() => {
      timer.current = null;
      onChange(q);
    }, SEARCH_WAIT.ms);
  };
  useEffect(() => stop, []);
  // 주소 쪽에서 바뀌면(뒤로 가기 · 태그 누르기) 칸도 따라가요
  if (value !== seen) {
    setSeen(value);
    if (!composing && value !== typed.trim()) setTyped(value);
  }

  return (
    <form
      role="search"
      className={styles.search}
      onSubmit={(e) => {
        e.preventDefault();
        stop();
        onChange(typed.trim());
      }}
    >
      <label className={styles.searchBox}>
        <Icon name="search" size={16} />
        <span className="sr-only">{label}</span>
        <input
          type="search"
          value={typed}
          placeholder={placeholder}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(e) => {
            setComposing(false);
            later(e.currentTarget.value.trim());
          }}
          onChange={(e) => {
            setTyped(e.target.value);
            if (!composing) later(e.target.value.trim());
          }}
        />
      </label>
    </form>
  );
}
