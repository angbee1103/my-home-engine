/**
 * 고르는 칸을 펼친 목록의 높이 · 자리(확인 2026-12-31 — 여덟 줄까지만 보여 주고 끊던 것을, 전부 담고 안에서 스크롤로).
 * 아홉째 줄이 반쯤 걸쳐 보여서 더 있는 것이 드러나요. 화면 맨 위 층(popover)에 띄워서 스크롤 틀(전투 행동 줄 · 창)에 안 잘리고,
 * 아래가 모자라면 위로 펼쳐요. 폰 자판이 올라오거나 뒤가 스크롤되면 다시 맞춰요. 펼칠 때는 지금 고른 것이 보이게 · 글을 쓰는 동안(typed)은 맨 위부터.
 */
import { useLayoutEffect, type RefObject } from "react";
import { LIST_VIEW } from "@/lib/world/limits";

const GAP = 6;

export function usePop(ref: RefObject<HTMLUListElement | null>, open: boolean, typed: string) {
  useLayoutEffect(() => {
    const ul = ref.current;
    const box = ul?.parentElement;
    if (!open || !ul || !box) return;
    // 맨 위 층이 없는 옛 브라우저는 칸 바로 아래에(전처럼)
    const top = typeof ul.showPopover === "function";
    if (top && !ul.matches(":popover-open")) {
      ul.setAttribute("popover", "manual");
      ul.showPopover();
    }
    const fit = () => {
      const kept = ul.scrollTop;
      ul.style.maxHeight = "none";
      const rows = [...ul.children] as HTMLElement[];
      const next = rows[LIST_VIEW.pick];
      const want = next ? next.offsetTop + next.offsetHeight * 0.6 : ul.offsetHeight;
      const at = box.getBoundingClientRect();
      const v = window.visualViewport;
      const from = v?.offsetTop ?? 0;
      const to = from + (v?.height ?? window.innerHeight);
      const [below, above] = [to - at.bottom - GAP, at.top - from - GAP];
      const up = below < want && above > below;
      ul.dataset.up = up ? "1" : "0";
      ul.style.maxHeight = `${Math.round(Math.max(0, Math.min(want, up ? above : below)))}px`;
      if (top) {
        ul.style.left = `${at.left}px`;
        ul.style.width = `${at.width}px`;
        ul.style.top = up ? "auto" : `${at.bottom}px`;
        ul.style.bottom = up ? `${document.documentElement.clientHeight - at.top}px` : "auto";
      }
      ul.scrollTop = kept;
    };
    fit();
    const on = ul.querySelector<HTMLElement>('[aria-selected="true"]');
    ul.scrollTop = !typed && on ? on.offsetTop - (ul.clientHeight - on.offsetHeight) / 2 : 0;
    const moved = (e: Event) => void (e.target !== ul && fit());
    window.addEventListener("scroll", moved, true);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [ref, open, typed]);
}

/** 화살표로 옮긴 줄이 목록 안에서 보이게(바깥 화면은 안 움직여요) */
export function showRow(ul: HTMLUListElement | null, i: number) {
  const li = ul?.children[i] as HTMLElement | undefined;
  if (!ul || !li) return;
  if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop;
  else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight;
}
