"use client";

/**
 * 폰에서 글을 쓰는 동안 도구 줄을 자판 바로 위에 붙이기(F7 고칠 것 · 포스타입 쓰기 도구 줄처럼).
 *
 * - 편집기(글 칸 + 도구 줄) 안에 초점이 있고 폰 폭이면 `active` — 그동안 도구 줄은 화면 아래에 붙어요(CSS).
 * - 안드로이드는 자판이 올라오면 화면 자체가 줄어요(app/layout.tsx의 interactiveWidget · 2026-12-15) — 화면 맨 아래 = 자판 바로 위라
 *   올릴 거리는 0이에요. 전에는 여기서도 거리를 쟀는데, 크롬 탭에서는 브라우저 아래 메뉴줄 높이만큼 덜 보인다고 알려 줘서 줄이 떴어요.
 * - 아이폰은 "보이는 화면"(visualViewport)만 줄어요 — 화면 맨 아래에서 보이는 화면 아래 끝까지의 거리(= 자판 높이)만큼 올려요.
 * - 재는 값은 CSS 변수 `--kb`로만 넘겨요(다시 그리기 없이 · 자판이 움직이는 동안 따라감).
 * - visualViewport가 없는 브라우저는 0(도구 줄이 화면 맨 아래 — 예전과 같음).
 * - 그동안 html에 `data-kbd="1"` · `--kb-lift`(자판 + 도구 줄 높이)를 걸어 알림이 도구 줄 위로 뜨고,
 *   확인용 "보는 사람" 막대는 잠깐 숨어요(도구 줄을 가리지 않게).
 * - html에 `--kb`(자판 높이) · `--kb-bar`(도구 줄 높이) · `--vvh`(보이는 화면 높이)도 걸어요 —
 *   편집기 바깥의 칸(폰 메모 잇는 칸)이 도구 줄 바로 위에 같이 붙을 때 써요(2026-12-06).
 */

import { useEffect, useState, type FocusEvent, type RefObject } from "react";
import { useNarrow } from "@/lib/shell/useNarrow";

/** 쓰는 자리(커서)와 도구 줄 사이에 두는 틈(px) */
const CARET_GAP = 12;

/** 커서가 도구 줄 아래로 가려져 있으면 그만큼 화면을 내려요(이미 보이면 그대로) */
function showCaret(root: HTMLElement) {
  const bar = root.querySelector<HTMLElement>("[data-kbd-bar]");
  if (!bar?.offsetHeight || !root.contains(document.activeElement)) return;
  const sel = window.getSelection();
  const at = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  // 빈 줄의 커서는 크기가 0으로 나와요 — 그 줄의 네모로
  const node = sel?.focusNode;
  const line = node instanceof Element ? node : node?.parentElement;
  const caret = at && at.height > 0 ? at.bottom : line?.getBoundingClientRect().bottom;
  if (caret === undefined) return;
  const over = caret + CARET_GAP - bar.getBoundingClientRect().top;
  if (over > 0) window.scrollBy(0, over);
}

export function useKeyboardBar(root: RefObject<HTMLElement | null>) {
  const narrow = useNarrow();
  const [inside, setInside] = useState(false);
  const active = narrow && inside;

  useEffect(() => {
    const el = root.current;
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !el) return;
    const html = document.documentElement;
    const update = () => {
      const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      const bar = el.querySelector<HTMLElement>("[data-kbd-bar]")?.offsetHeight ?? 0;
      el.style.setProperty("--kb", `${kb}px`);
      html.style.setProperty("--kb", `${kb}px`);
      html.style.setProperty("--kb-bar", `${bar}px`);
      html.style.setProperty("--kb-lift", `${kb + bar}px`);
      html.style.setProperty("--vvh", `${Math.round(vv ? vv.height : window.innerHeight)}px`);
    };
    // 자판이 올라와 화면이 줄었는데 쓰는 자리가 도구 줄 뒤(아래)에 있으면 그 위로 굴려요(2026-12-15).
    // 브라우저도 글 칸을 보이게 굴려 주지만 화면에 붙은 도구 줄은 몰라요 — 브라우저가 다 굴린 다음에 봐요
    let height = window.innerHeight;
    let timer = 0;
    const onResize = () => {
      update();
      const shrank = window.innerHeight < height;
      height = window.innerHeight;
      window.clearTimeout(timer);
      if (shrank) timer = window.setTimeout(() => showCaret(el), 120);
    };
    html.dataset.kbd = "1";
    update();
    window.addEventListener("resize", onResize);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    const bar = el.querySelector<HTMLElement>("[data-kbd-bar]");
    if (ro && bar) ro.observe(bar);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      ro?.disconnect();
      el.style.removeProperty("--kb");
      for (const k of ["--kb", "--kb-bar", "--kb-lift", "--vvh"]) html.style.removeProperty(k);
      delete html.dataset.kbd;
    };
  }, [active, root]);

  return {
    active,
    onFocus: () => setInside(true),
    onBlur: (e: FocusEvent<HTMLElement>) => {
      // 초점이 편집기 안에서 옮겨 다니면(글 칸 ↔ 고르는 칸) 그대로 · 바깥으로 나가면 끝
      const next = e.relatedTarget as Node | null;
      if (!next || !e.currentTarget.contains(next)) setInside(false);
    },
  };
}
