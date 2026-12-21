"use client";

/**
 * 홈이 열리지 않을 때의 화면 둘(시안 없음 — D8 7-1 · 7-4):
 * - 〈주인 계정에 문제가 있어요〉: 설치를 마친 홈에 주인 줄이 없을 때(X1-08) — 홈의 모든 주소가 이 한 화면(내용 0)
 * - 〈지금은 홈을 불러올 수 없어요〉: 서버 · DB에 못 닿을 때(무료 DB가 쉬는 중일 때 포함) — [다시 시도]
 * - 〈아직 만드는 중이에요〉: 시험용 홈에서 아직 만들지 않은 서버 문을 불렀을 때(백엔드를 만드는 동안만 · 25 문서 4장)
 */

import { Button } from "@/components/common/Button";
import { loginStyles as styles } from "@/components/login/Fields";
import { LoginFrame } from "@/components/login/LoginFrame";
import { BROKEN, NOT_READY, OFFLINE } from "@/lib/text/login";

export function BrokenScreen() {
  return (
    <LoginFrame title={BROKEN.pageTitle} bare testId="owner-missing">
      <h1>{BROKEN.title}</h1>
      <p className={styles.sub}>{BROKEN.sub}</p>
    </LoginFrame>
  );
}

export function OfflineScreen({ onRetry, busy }: { onRetry: () => void; busy?: boolean }) {
  return (
    <LoginFrame title={OFFLINE.title} bare testId="offline">
      <h1>{OFFLINE.title}</h1>
      <p className={styles.sub}>{OFFLINE.sub}</p>
      <div className={styles.acts}>
        <Button tone="solid" onClick={onRetry} disabled={busy}>
          {OFFLINE.retry}
        </Button>
      </div>
    </LoginFrame>
  );
}

export function NotReadyScreen() {
  return (
    <LoginFrame title={NOT_READY.title} bare testId="not-ready">
      <h1>{NOT_READY.title}</h1>
      <p className={styles.sub}>{NOT_READY.sub}</p>
    </LoginFrame>
  );
}
