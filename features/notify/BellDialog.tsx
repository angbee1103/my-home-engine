"use client";

/**
 * 알림 창(F22 · 시안 없음 — 10-5 "알림" 창의 모양 · D4 9장 · D8 4-3).
 *
 * - 내 알림만 · 새 것이 위 · 한 쪽 NOTI_PAGE(PC 6 · 모바일 5) · ‹ › 쪽 넘기기.
 * - 한 줄 = 어디(작은 윗글) + 무슨 일(굵게 · 안 읽은 줄) + 언제 · 종류(작은 아랫글) + 안 읽은 점.
 * - 누르면 그곳으로 가고 읽음이 돼요. 볼 수 없게 된 글의 알림은 〈볼 수 없는 글이에요〉만 · 눌러도 안 가요(D7 G12).
 * - [모두 읽음](D8 4-3 · 확정 2026-12-02 ①) · [닫기] · 위쪽 [알림 설정](⚙ — 내 정보 · 알림 설정과 같은 창).
 * 누가: 로그인한 사람(notify.own — 손님 · 승인 대기에게는 종 모양이 없어요).
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { NOTI_PAGE } from "@/lib/config/limits";
import { notify_list, notify_read } from "@/lib/data";
import type { NotifyItem, NotifyPage, NotifyTarget } from "@/lib/data/types";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { targetUrl } from "@/lib/data/notifyRules";
import { useNarrow } from "@/lib/shell/useNarrow";
import { BELL, noteText, noteWhen, noteWhere } from "@/lib/text/notify";
import { todayKey } from "@/lib/widgets/ddayMath";
import { closeNotify, openNotifySettings } from "./notifyUi";
import styles from "./notify.module.css";

/** 알림이 가리키는 곳 → 화면 주소(lib/routes에서만 — 기기 알림도 같은 함수 · lib/data/notifyRules.ts) */
export function hrefOf(to: NotifyTarget): string {
  return targetUrl(to);
}

export function BellDialog({ open }: { open: boolean }) {
  const narrow = useNarrow();
  const per = narrow ? NOTI_PAGE.mobile : NOTI_PAGE.pc;
  const [page, setPage] = useState(1);
  const q = useDoor<NotifyPage>("notify_list", [page, per], () => notify_list({ page, per }), open);
  const data = q.data?.ok ? q.data.data : null;
  const router = useRouter();
  const refresh = useRefreshDoors();
  const toast = useToast();
  const today = todayKey();

  const go = async (n: NotifyItem) => {
    if (!n.to) return;
    if (!n.read) await notify_read([n.id]).catch(() => null);
    closeNotify();
    router.push(hrefOf(n.to));
    void refresh();
  };

  return (
    <Dialog
      open={open}
      onClose={closeNotify}
      title={BELL.title}
      testId="bell-dialog"
      footer={
        <>
          <Button
            onClick={async () => {
              const r = await notify_read("all").catch(() => null);
              if (r?.ok) {
                await refresh();
                toast.show(BELL.readAllDone);
              }
            }}
            disabled={!data || data.unread === 0}
            data-testid="bell-read-all"
          >
            {BELL.readAll}
          </Button>
          <Button tone="solid" onClick={closeNotify}>
            {BELL.close}
          </Button>
        </>
      }
    >
      <div className={styles.bellTop}>
        <button type="button" className={styles.gear} onClick={() => openNotifySettings("kind")} data-testid="bell-settings">
          <Icon name="gear" size={16} />
          {BELL.settings}
        </button>
      </div>
      {q.data && !q.data.ok ? <p className={styles.cl}>{BELL.loadFailed}</p> : null}
      <ul className={styles.list} aria-label={BELL.title} data-testid="bell-list">
        {(data?.items ?? []).map((n) => (
          <li key={n.id}>
            <NoteLine n={n} today={today} onGo={() => void go(n)} />
          </li>
        ))}
      </ul>
      {data && data.total === 0 ? <p className={styles.cl}>{BELL.empty}</p> : null}
      {data && data.pages > 1 ? (
        <div className={styles.pager}>
          <Button aria-label={BELL.prev} disabled={data.page <= 1} onClick={() => setPage(Math.max(1, data.page - 1))}>
            ‹
          </Button>
          <span className={styles.pagerText}>{BELL.page(data.page, data.pages)}</span>
          <Button aria-label={BELL.next} disabled={data.page >= data.pages} onClick={() => setPage(Math.min(data.pages, data.page + 1))}>
            ›
          </Button>
        </div>
      ) : null}
      <p className={styles.cl}>{BELL.note}</p>
    </Dialog>
  );
}

function NoteLine({ n, today, onGo }: { n: NotifyItem; today: string; onGo: () => void }) {
  const where = noteWhere(n);
  const inner = (
    <>
      {where ? <span className={styles.where}>{where}</span> : null}
      <b className={styles.what}>{noteText(n, today)}</b>
      <small className={styles.when}>{n.gone ? `${noteWhen(n)} · ${BELL.goneHint}` : noteWhen(n)}</small>
      {!n.read ? <i className={styles.dot} aria-label={BELL.unread} /> : null}
    </>
  );
  // 갈 곳이 없으면(볼 수 없는 글 · 이제는 못 여는 제어판 탭) 누를 수 없는 줄이에요
  if (!n.to)
    return (
      <div className={styles.line} data-unread={n.read ? undefined : "1"} data-gone={n.gone ? "1" : undefined} data-testid="bell-line">
        {inner}
      </div>
    );
  return (
    <button type="button" className={styles.line} data-unread={n.read ? undefined : "1"} onClick={onGo} data-testid="bell-line">
      {inner}
    </button>
  );
}
