"use client";

/**
 * 기기 알림 첫 안내 줄(F22 · 시안 없음 — D8 4-5 · 12장): 로그인한 뒤 홈 첫 화면 위 한 줄
 * 〈알림을 이 기기에서도 받으려면 · [알림 켜기] [나중에]〉. [나중에]를 누르면 **그 기기에서** 다시 안 떠요(알림 설정에서 언제든 켬).
 *
 * - 보안 공지 띠(주인에게만 · F21 ②)와 같은 자리 · 같은 높이예요. 둘 다 있으면 보안 공지가 먼저예요(HomeScreen).
 * - 이미 이 기기에서 켰거나 · 알림을 못 받는 브라우저 · 전에 거절함 · 로그인 유지 없이 들어온 경우에는 안 떠요
 *   (켤 수 없는 줄을 띄우지 않으려고 — 아이폰 · 아이패드의 브라우저 안은 띄우고, [알림 켜기]가 켜는 차례를 보여 줘요).
 */

import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import { notify_prefs_get } from "@/lib/data";
import type { NotifyPrefsView } from "@/lib/data/types";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { deviceEndpoint } from "@/lib/notify/device";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import { HINT } from "@/lib/text/notify";
import { openNotifySettings } from "./notifyUi";
import { usePush, usePushOn } from "./usePush";
import styles from "./notify.module.css";

/** 띄울지 — 홈 화면이 띠 높이만큼 바탕을 줄이려고 따로 물어요 */
export function usePushHint(): boolean {
  const ask = useCan();
  const can = isOk(ask("notify.own"));
  const off = useDevicePref("pushHintOff");
  const push = usePush();
  const endpoint = typeof window === "undefined" ? null : deviceEndpoint();
  const q = useDoor<NotifyPrefsView>("notify_prefs_get", [endpoint], () => notify_prefs_get(endpoint), can && !off);
  const p = q.data?.ok ? q.data.data : null;
  const on = usePushOn(p, push.support);
  return can && !off && !!p && !on && (push.reason === null || push.reason === "push_ios_home");
}

export function PushHint() {
  const push = usePush();
  const toast = useToast();
  return (
    <div className={styles.hint} role="status" data-testid="push-hint">
      <b className={styles.hintText}>{HINT.text}</b>
      <button
        type="button"
        className={styles.hintBtn}
        aria-busy={push.busy ? true : undefined}
        onClick={() => {
          if (push.reason) openNotifySettings("how"); // 켜는 차례 · 까닭을 보여 줘요
          else void push.enable();
        }}
        data-testid="push-hint-on"
      >
        {HINT.on}
      </button>
      <button
        type="button"
        className={styles.hintBtn}
        onClick={() => {
          setDevicePref("pushHintOff", true);
          toast.show(HINT.laterDone);
        }}
        data-testid="push-hint-later"
      >
        {HINT.later}
      </button>
    </div>
  );
}
