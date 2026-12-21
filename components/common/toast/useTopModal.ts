"use client";

/**
 * 지금 열려 있는 가장 위의 "가운데 창"(`<dialog>`를 showModal로 연 것)을 알려 줘요.
 *
 * 왜: 가운데 창은 브라우저가 늘 맨 위 층에 그리고, 그 밖의 화면은 누를 수 없게 해요.
 * 알림(토스트)이 창 밖에 있으면 창 뒤에 가려 안 보이고 [되돌리기]도 못 눌러요
 * (예: 사진 크게 보기 안에서 고친 뒤의 〈고쳤어요〉). 그래서 창이 열려 있는 동안에는
 * 알림을 그 창 안에 그려요 — ToastProvider가 이 값으로 자리를 정해요.
 */

import { useEffect, useState } from "react";

function isModal(d: HTMLDialogElement): boolean {
  try {
    return d.matches(":modal");
  } catch {
    // :modal을 모르는 옛 브라우저 — 열린 창은 모두 가운데 창으로 봐요
    return d.open;
  }
}

/** 열린 가운데 창 가운데 문서에서 가장 뒤의 것 — 창 안에서 연 창(예: 크게 보기 안의 영역 고르기)은 늘 그 창 뒤에 와요 */
function findTop(): HTMLDialogElement | null {
  const open = Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).filter(isModal);
  return open.at(-1) ?? null;
}

export function useTopModal(): HTMLDialogElement | null {
  const [top, setTop] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    const update = () => {
      const next = findTop();
      setTop((cur) => (cur === next ? cur : next));
    };
    update();
    const mo = new MutationObserver(update);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => mo.disconnect();
  }, []);
  return top;
}
