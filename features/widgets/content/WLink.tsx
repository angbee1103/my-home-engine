"use client";

/**
 * 위젯 안의 링크 한 칸(F18 ② — 흐르는 공지 · 배너창이 같이 써요).
 * - 홈 안 주소(/b/…)는 next/link로(화면을 통째로 새로 열지 않아 브금이 안 끊겨요 — F5).
 * - 바깥 주소(https)는 새 창 + rel="noopener noreferrer"(D4 15장 D) · same이면 이 창에서(rel="noreferrer").
 * - 서랍을 연 동안(편집 중)은 링크가 아니라 글자로만(옮기다 홈을 떠나지 않게 — 23-F17b 6장과 같은 규칙).
 * - 바탕화면에 붙인 공지를 방금 끌어서 옮겼으면(창에 data-moved) 이번 누르기는 열지 않아요.
 */

import Link from "@/components/common/Link";
import type { MouseEvent, ReactNode } from "react";
import { isOutside } from "@/lib/widgets/content";

type Props = {
  href: string;
  className?: string;
  children?: ReactNode;
  label?: string;
  title?: string;
  /** 편집 중 — 링크 대신 글자 */
  off?: boolean;
  /** 바깥 주소를 이 창에서 열기(배너창의 "이 창에서 열기") */
  same?: boolean;
  /** 흐르는 글의 둘째 벌(화면 읽기 · Tab에서 빼요) */
  hidden?: boolean;
  testId?: string;
};

function guard(e: MouseEvent<HTMLElement>) {
  if ((e.currentTarget as HTMLElement).closest("[data-moved]")) e.preventDefault();
}

export function WLink({ href, className, children, label, title, off, same, hidden, testId }: Props) {
  if (off || !href) {
    return (
      <span className={className} title={title} data-testid={testId}>
        {children}
      </span>
    );
  }
  const common = { className, title, "aria-label": hidden ? undefined : label, tabIndex: hidden ? -1 : undefined, onClick: guard, "data-testid": testId };
  if (isOutside(href)) {
    return (
      <a href={href} target={same ? undefined : "_blank"} rel={same ? "noreferrer" : "noopener noreferrer"} {...common}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} {...common}>
      {children}
    </Link>
  );
}
