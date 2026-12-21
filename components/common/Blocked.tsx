"use client";

/**
 * 보이되 막힘 + 까닭(D4 3-8 · D2 5장).
 *
 * 버튼은 보이는데 흐리고, 바로 옆(또는 아래)에 까닭 한 줄이 붙어요. 눌러도 일이 일어나지 않고,
 * 누르면 같은 까닭이 알림으로 한 번 더 떠요. 키보드로도 닿아요(disabled가 아니라 aria-disabled).
 *
 * 설정 · 역할로 금지한 것은 여기가 아니라 "아예 안 보임"이에요.
 * 화면은 can()의 답을 `ByAnswer`에 넘기면 됨 / 안 보임 / 막힘이 알아서 그려져요.
 */

import { useId, type MouseEvent, type ReactNode } from "react";
import type { Answer } from "@/lib/auth/types";
import { reasonText, type BlockKey, type ReasonContext } from "@/lib/text/reasons";
import { Button, type Tone } from "./Button";
import { useToast } from "./toast/ToastProvider";
import styles from "./blocked.module.css";

type BlockedProps = {
  reason: BlockKey;
  ctx?: ReasonContext;
  children: ReactNode;
  tone?: Tone;
  /** 까닭 줄의 자리: 옆(처음 값) · 아래 */
  place?: "side" | "below";
  /** 까닭 줄을 숨기고 누를 때만 알림(좁은 자리 — 대표 테마 [×] 같은 것) */
  quiet?: boolean;
  className?: string;
};

export function Blocked({ reason, ctx, children, tone = "plain", place = "side", quiet, className }: BlockedProps) {
  const toast = useToast();
  const id = useId();
  const text = reasonText(reason, ctx);
  return (
    <span className={[styles.wrap, place === "below" ? styles.below : "", className].filter(Boolean).join(" ")} data-blocked={reason}>
      <Button
        tone={tone}
        aria-disabled="true"
        aria-describedby={text ? id : undefined}
        title={quiet && text ? text : undefined}
        onClick={(e) => {
          e.preventDefault();
          if (text) toast.show(text);
        }}
      >
        {children}
      </Button>
      {text && (
        <span id={id} className={quiet ? "sr-only" : styles.reason}>
          {text}
        </span>
      )}
    </span>
  );
}

/** 까닭 줄만(칸 · 고르는 줄 아래에 붙일 때) */
export function ReasonLine({ reason, ctx, id }: { reason: BlockKey; ctx?: ReasonContext; id?: string }) {
  const text = reasonText(reason, ctx);
  if (!text) return null;
  return (
    <span id={id} className={styles.reason}>
      {text}
    </span>
  );
}

/**
 * can()의 답대로 버튼을 그려요.
 * - ok → 누를 수 있는 버튼 · hidden / notfound → 아무것도 안 그림 · blocked → 흐리게 + 까닭
 */
export function ByAnswer({
  answer,
  onClick,
  children,
  tone,
  ctx,
  place,
}: {
  answer: Answer;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  tone?: Tone;
  ctx?: ReasonContext;
  place?: "side" | "below";
}) {
  if (answer.result === "ok")
    return (
      <Button tone={tone} onClick={onClick}>
        {children}
      </Button>
    );
  if (answer.result === "blocked")
    return (
      <Blocked reason={answer.reason} ctx={ctx} tone={tone} place={place}>
        {children}
      </Blocked>
    );
  return null;
}
