"use client";

/**
 * 공용 버튼 — 시안의 .btn 모양(1.5px 테두리 · 면 색 바탕 · 높이 TOUCH_MIN).
 * - tone: plain(테두리) · solid(글씨 색으로 채움) · danger(경고 색 — 되돌릴 수 없는 일)
 * - data-btn = 색의 이름. 세계의 테마를 입는 화면(features/world/gm)이 이 표식으로 모양을 덧입혀요.
 * - 막힌 버튼은 `Blocked`로 감싸요(흐리게 + 까닭). 여기의 disabled는 "고른 것 없음"처럼 흐리게만 할 때.
 */

import Link from "@/components/common/Link";
import type { ComponentPropsWithRef, ReactNode } from "react";
import styles from "./button.module.css";

export type Tone = "plain" | "solid" | "danger" | "dangerSolid" | "text";

export function cls(tone: Tone = "plain", extra?: string): string {
  return [styles.btn, styles[tone], extra].filter(Boolean).join(" ");
}

type ButtonProps = ComponentPropsWithRef<"button"> & { tone?: Tone };

export function Button({ tone = "plain", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cls(tone, className)} data-btn={tone} {...rest} />;
}

export function ButtonLink({ href, tone = "plain", children, className }: { href: string; tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cls(tone, className)} data-btn={tone}>
      {children}
    </Link>
  );
}
