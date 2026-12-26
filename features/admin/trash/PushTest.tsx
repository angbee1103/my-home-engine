"use client";

/**
 * 연결 점검 칸의 [시험 알림 보내기](2026-12-27 · 29 문서 4장 5번) — 지금 이 기기로 바로 보내고, 기기 알림 서비스(구글 · 애플 …)의 답을 한 줄로.
 * 누가: **홈 주인만**(push.test) — 공동 작성자의 화면에는 단추가 없고, 서버 문(push_test)도 주인만 받아요(정답지 Z38-owner).
 * 이 기기가 기기 알림을 안 켰거나 알림 허용이 꺼져 있으면 보내지 않고 그렇다고 알려요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import home from "@/features/admin/home/home.module.css";
import { push_test } from "@/lib/data";
import type { PushTestView } from "@/lib/data/types";
import { deviceEndpoint, permissionState, unsubscribeDevice } from "@/lib/notify/device";
import { ADMIN_TRASH } from "@/lib/text/adminTrash";
import styles from "./trash.module.css";

const T = ADMIN_TRASH.ver.pushTest;
export type PushTestLine = { text: string; warn: boolean };

function lineOf(r: PushTestView): PushTestLine {
  if (r.state === "off") return { text: T.off, warn: true };
  if (r.state === "fake") return { text: T.fake, warn: false };
  const s = T.service[r.service];
  const n = r.status ?? 0;
  if (r.state === "ok") return { text: T.ok(s, n, r.tries), warn: false };
  if (r.state === "gone") return { text: T.gone(s, n), warn: true };
  if (r.state === "refused") return { text: T.refused(s, n), warn: true };
  return { text: T.unreached(s, r.why ?? "?"), warn: true };
}

async function send(): Promise<PushTestLine> {
  const endpoint = deviceEndpoint();
  if (!endpoint) return { text: T.off, warn: true };
  if (endpoint.startsWith("https://") && permissionState() !== "granted") return { text: T.denied, warn: true };
  const r = await push_test(endpoint).catch(() => null);
  if (!r) return { text: T.failed, warn: true };
  if (!r.ok) return { text: r.reason === "flood" ? T.flood : T.failed, warn: true };
  if (r.data.state === "gone") await unsubscribeDevice(); // 없는 주소는 풀어 둬요 — 다시 켤 때 새 주소를 받게
  return lineOf(r.data);
}

/** 단추와 답을 따로 그려요(답은 점검 줄들과 같은 모양 · 단추는 [지금 점검하기] 옆) */
export function usePushTest() {
  const [line, setLine] = useState<PushTestLine | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      setLine(await send());
    } finally {
      setBusy(false);
    }
  };
  return { line, busy, run };
}

export function PushTestButton({ busy, run }: { busy: boolean; run: () => Promise<void> }) {
  return (
    <Button className={home.btnSm} onClick={() => void run()} disabled={busy} data-testid="ver-push-test">
      {busy ? T.sending : T.button}
    </Button>
  );
}

export function PushTestRow({ line }: { line: PushTestLine }) {
  return (
    <div className={`${styles.chk} ${styles.chkWrap}`} role="status" data-testid="ver-push-test-line">
      <span>{T.row}</span>
      <span className={line.warn ? styles.w : undefined}>{line.text}</span>
    </div>
  );
}
