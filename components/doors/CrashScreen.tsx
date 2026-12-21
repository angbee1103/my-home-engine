"use client";

/**
 * 〈문제가 생겼어요〉(D8 7-4 · 시안 없음) — 화면을 그리다 오류가 났을 때. [다시 시도] [홈으로] [오류 정보 복사].
 * 오류 정보에는 엔진 버전 · 때 · 화면 틀 · 오류 종류 · 브라우저 종류만 들어가요(lib/shell/errorInfo.ts).
 * 오류 글(message)은 화면에도 복사에도 안 넣어요 — 글 내용이 섞일 수 있어서.
 */

import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { loginStyles as styles } from "@/components/login/Fields";
import { ROUTES } from "@/lib/routes";
import { errorInfoText } from "@/lib/shell/errorInfo";
import { CRASH } from "@/lib/text/login";
import gate from "@/components/common/gate.module.css";

export function CrashScreen({ error, digest, onRetry }: { error: unknown; digest?: string; onRetry: () => void }) {
  const toast = useToast();
  const [manual, setManual] = useState<string | null>(null);

  async function copy() {
    const text = errorInfoText({ error, digest, pathname: window.location.pathname, ua: navigator.userAgent });
    try {
      await navigator.clipboard.writeText(text);
      toast.show(CRASH.copied);
      setManual(null);
    } catch {
      setManual(text);
      toast.show(CRASH.copyFailed);
    }
  }

  return (
    <main className={gate.gate}>
      <section className={gate.card} data-testid="crash" aria-labelledby="crash-title">
        <h1 id="crash-title" className={gate.title}>
          {CRASH.title}
        </h1>
        <p className={gate.sub}>{CRASH.sub}</p>
        {manual && (
          <pre className={styles.infoText} data-testid="crash-info">
            {manual}
          </pre>
        )}
        <div className={gate.acts}>
          <Button tone="solid" onClick={onRetry}>
            {CRASH.retry}
          </Button>
          <ButtonLink href={ROUTES.home}>{CRASH.home}</ButtonLink>
          <Button onClick={() => void copy()}>{CRASH.copy}</Button>
        </div>
        <p className={styles.hint}>{CRASH.note}</p>
      </section>
    </main>
  );
}
