"use client";

/**
 * 홈 첫 화면의 보안 공지 띠(F21 ② · D8 7-3 "보안 공지는 주인에게 홈 첫 화면에도 띄워요" · 시안에 없는 조각 — D8 12장).
 *
 * - **주인에게만**(notice.band) · 안 읽은 **보안** 공지만 · 가장 새 것 하나. [읽음]을 누르면 사라져요(사람마다 — 버전 · 공지 탭과 같은 읽음).
 * - 글자로만(주소가 적혀 있어도 누를 수 없는 글자). [버전 · 공지에서 보기] = 제어판 › 휴지통 · 백업 › 버전 · 공지.
 * - 그 밖의 사람에게는 문이 늘 빈 목록을 줘요(화면도 권한 함수로 한 번 더 가려요 — 문을 부르지도 않아요).
 */

import Link from "@/components/common/Link";
import { isOk } from "@/lib/auth/can";
import { notice_band, notice_read } from "@/lib/data";
import type { NoticeItem } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { ADMIN_TRASH } from "@/lib/text/adminTrash";
import styles from "./trash.module.css";

const T = ADMIN_TRASH.band;

/** 띄울 공지(주인 · 안 읽은 보안 공지 가장 새 것 하나) — 없으면 null. 홈 화면이 띠 높이만큼 바탕을 줄이려고 따로 물어요 */
export function useSecurityBand(): NoticeItem | null {
  const ask = useCan();
  const on = isOk(ask("notice.band"));
  const q = useDoor<NoticeItem[]>("notice_band", [], notice_band, on);
  return (on && q.data?.ok ? q.data.data[0] : null) ?? null;
}

/** 띠 — 홈 바탕 위가 아니라 **바탕 바로 위 한 줄**에 놓여서 위젯 · 폴더를 가리지 않아요 */
export function SecurityBand({ notice: n }: { notice: NoticeItem }) {
  const refresh = useRefreshDoors();
  return (
    <div className={styles.band} role="status" data-testid="security-band">
      <b className={styles.bandTitle} title={n.title}>
        {T.label} · {n.title}
      </b>
      <Link className={styles.bandLink} href={`${ROUTES.admin("trash")}?tab=ver`}>
        {T.more}
      </Link>
      <button
        type="button"
        className={styles.bandBtn}
        aria-label={T.readOf(n.title)}
        onClick={async () => {
          await notice_read([n.id]);
          await refresh();
        }}
        data-testid="security-band-read"
      >
        {T.read}
      </button>
    </div>
  );
}
