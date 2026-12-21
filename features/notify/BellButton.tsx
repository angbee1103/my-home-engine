"use client";

/**
 * 메뉴줄(PC "알림 N") · 모바일 머리줄(종 모양 + 숫자)의 알림 단추(F22 · 시안 1-1 · 1-2 · D4 5-1 · 9장).
 * 로그인한 사람에게만(useCanNotify — 부르는 쪽이 가려요). N = 안 읽은 수 · 0이면 숫자 없음 ·
 * 알림 설정 › 받는 방법의 "사이트 안"을 끄면 숫자를 안 보여요(목록에는 그대로 쌓여요 — D8 4-1).
 */

import { Icon } from "@/components/icons/Icon";
import { notify_count } from "@/lib/data";
import type { NotifyCount } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { BELL } from "@/lib/text/notify";
import { openBell } from "./notifyUi";
import styles from "./notify.module.css";

export function BellButton({ className, iconOnly }: { className?: string; iconOnly?: boolean }) {
  const q = useDoor<NotifyCount>("notify_count", [], notify_count);
  const c = q.data?.ok ? q.data.data : null;
  const n = c && c.site ? c.unread : 0;
  return (
    <button type="button" className={className} aria-label={BELL.button(n)} onClick={openBell} data-testid="bell" data-unread={n}>
      {iconOnly ? <Icon name="bell" size={20} /> : BELL.title}
      {n > 0 && <span className={iconOnly ? styles.badge : styles.count}>{n > 99 ? "99+" : n}</span>}
    </button>
  );
}
