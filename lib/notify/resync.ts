/**
 * 앱을 열 때 이 기기의 알림 주소 다시 맞추기(2026-12-27 · 29 문서 4장 2번).
 *
 * 브라우저가 기기 알림 주소를 스스로 바꾸는 일이 있어요(그러면 서버는 옛 주소로 보내서 폰에 안 와요). 앱을 열 때 · 화면으로 돌아올 때
 * 브라우저의 지금 주소를 읽어 이 기기에 적어 둔 주소와 견주고, 다르거나 없으면 다시 구독해서 서버에 한 번 알려요.
 *
 * 지키는 것
 * - 견주기는 **이 기기 안에서만** 해요. 주소가 같으면 서버를 안 불러요(0번).
 * - 다르면 서버를 부르는 것은 push_device_add **한 번**. 되든 안 되든 앱을 한 번 여는 동안(= 화면을 새로 열 때까지) 다시 안 해요(무료 한도).
 * - 이 기기에서 **지금 로그인한 사람이 켠 표**(LOCAL_KEYS.pushOn)가 있을 때만. [끔]으로 끄거나 로그아웃한 기기는 표가 없어서 저절로 켜지지 않아요.
 * - 알림 허용이 이미 "허용"일 때만 — 묻는 창을 띄우지 않아요.
 * 바깥에 닿는 일(브라우저 · 문)은 모두 밖에서 받아요. 그래서 서버를 부른 횟수를 시험으로 지켜요(tests/unit/push-resync.test.ts).
 */

import type { DeviceSub, SubscribeResult } from "./device";

export type ResyncDeps = {
  /** 켠 표에 적어 둔 서버의 공개 열쇠(없으면 null — 켠 적 없음 · 끔 · 로그아웃) */
  mark(): string | null;
  /** 알림 허용이 "허용"인가 */
  granted(): boolean;
  /** 이 기기에 적어 둔 주소 */
  stored(): string | null;
  /** 브라우저의 지금 주소 — null = 구독이 없음 · "unknown" = 못 읽음(서비스 워커가 아직 없음 등 → 아무것도 안 해요) */
  current(): Promise<string | null | "unknown">;
  /** 다시 구독(적어 둔 주소도 새것으로 바뀌어요) */
  subscribe(key: string): Promise<SubscribeResult>;
  /** 적어 둔 주소 되돌리기(서버에 못 알렸을 때 — 다음에 앱을 열면 다시 다른 것으로 보이게) */
  remember(endpoint: string | null): void;
  /** 서버에 알리기(push_device_add 한 번) — 됐나 */
  add(sub: DeviceSub, old: string | null): Promise<boolean>;
};

/** off = 할 일이 아님 · same = 주소가 같음 · unknown = 못 읽음 · done = 다시 등록함 · failed = 못 함 · spent = 이번에 앱을 연 동안 이미 해 봄 */
export type ResyncResult = "off" | "same" | "unknown" | "done" | "failed" | "spent";

/** 켜기 · 끄기 · 다시 맞추기가 서로 겹치지 않게(한 화면에 하나) */
export const pushLock = { held: false };

export function makeResync(deps: ResyncDeps): () => Promise<ResyncResult> {
  let spent = false;
  return async () => {
    if (spent) return "spent";
    const key = deps.mark();
    if (!key || !deps.granted() || pushLock.held) return "off";
    pushLock.held = true;
    try {
      const old = deps.stored();
      const now = await deps.current();
      if (now === "unknown") return "unknown";
      if (now !== null && now === old) return "same";
      // 여기부터는 이번에 앱을 연 동안 한 번뿐 — 실패해도 되풀이하지 않아요
      spent = true;
      const got = await deps.subscribe(key);
      if (!got.ok) return "failed";
      // 그사이 로그아웃했으면(표가 사라짐) 서버에 알리지 않아요
      const ok = deps.mark() === key && (await deps.add(got.sub, old).catch(() => false));
      if (!ok) deps.remember(old);
      return ok ? "done" : "failed";
    } catch {
      return "failed";
    } finally {
      pushLock.held = false;
    }
  };
}
