/**
 * 이 기기의 기기 알림(웹 푸시) — 브라우저 쪽 손잡이(F22 · D8 4-5 · X1-14).
 *
 * - 기기 주소(endpoint): 진짜 서버(B13)에서는 브라우저가 기기 알림을 구독할 때 주는 주소예요(subscribeDevice — 서버의 공개 열쇠로 구독).
 *   가짜 자료에서는 이 브라우저에 지어낸 번호 하나를 두고 그 번호를 주소 흉내로 써요. 어느 쪽이든 이 기기에 적어 둬요
 *   (LOCAL_KEYS.device — 기기의 것이라 로그아웃해도 남아요 · 주소만 · 열쇠는 브라우저가 들고 있어요).
 * - 로그아웃할 때 이 주소를 문에 같이 보내서 서버가 이 기기의 줄을 지워요(그래야 로그아웃한 폰에 알림이 안 가요 — D8 4-5).
 * - 못 켜는 까닭 넷(D8 4-5 · 12장): 아이폰 · 아이패드의 브라우저 안 · 전에 거절함 · 알림을 못 받는 브라우저 ·
 *   "로그인 유지" 없이 들어옴(X1-14 — 이것은 권한 함수 push.enable이 답해요).
 * - 실제로 알림을 보내는 일은 서버예요(lib/server/push). 받는 일은 서비스 워커(public/sw.js)가 해요.
 */

import { LOCAL_KEYS } from "@/lib/config/keys";

/** 이 기기의 주소(없으면 null — 기기 알림을 한 번도 켠 적 없음) */
export function deviceEndpoint(): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(LOCAL_KEYS.device.name);
  } catch {
    return null;
  }
}

let memoryEndpoint: string | null = null;

/** 이 기기의 주소를 만들어 두고 돌려줘요(기기 알림을 켤 때) */
export function ensureDeviceEndpoint(): string {
  const have = deviceEndpoint() ?? memoryEndpoint;
  if (have) return have;
  let id: string;
  try {
    id = crypto.randomUUID();
  } catch {
    id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  const ep = `fake-${id}`;
  memoryEndpoint = ep;
  try {
    window.localStorage.setItem(LOCAL_KEYS.device.name, ep);
  } catch {
    /* 저장소가 막혀 있으면 이 탭이 열려 있는 동안만 */
  }
  return ep;
}

/** 브라우저 쪽에서 본 기기 알림을 켤 수 있나 — ok 말고는 그 까닭(권한 함수의 "로그인 유지" 까닭은 따로) */
export type PushSupport = "ok" | "push_ios_home" | "push_denied" | "push_unsupported";

function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "push_unsupported";
  // 아이폰 · 아이패드는 "홈 화면에 추가"한 앱 안에서만 기기 알림이 돼요(브라우저 안에는 알림 기능이 아예 없어요)
  if (isAppleMobile() && !isStandalone()) return "push_ios_home";
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return "push_unsupported";
  if (Notification.permission === "denied") return "push_denied";
  return "ok";
}

/** 기다리는 끝(밀리초) — 어느 단계에서도 말없이 멈추지 않게(B13 기기 확인 · 갤럭시에서 [켬]이 아무 말 없이 멈춤) */
const WAIT = {
  /** "알림을 허용할까요?" 창 — 사람이 읽고 누를 시간을 넉넉히(창이 아예 안 뜨는 브라우저도 있어서 끝을 둬요) */
  permission: 30_000,
  /** 서비스 워커 준비 */
  worker: 8_000,
  /** 이 기기의 지금 구독 읽기 · 풀기 */
  current: 5_000,
  /** 기기 알림 서비스(구글 · 애플 · 모질라)에 구독 */
  subscribe: 20_000,
} as const;

/** 정해진 시간 안에 안 끝나면 "time"으로 끝내요 */
async function within<T>(work: Promise<T>, ms: number): Promise<T | "time"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<"time">((ok) => (timer = setTimeout(() => ok("time"), ms)))]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 오류의 짧은 이름만(내용 · 주소는 안 실어요) */
function errName(e: unknown): string {
  return e instanceof Error ? e.name : typeof e === "string" ? "Error" : "Unknown";
}

/** 브라우저의 알림 허용 상태(읽을 수 없으면 "none") */
export function permissionState(): string {
  try {
    return typeof Notification === "undefined" ? "none" : Notification.permission;
  } catch {
    return "none";
  }
}

/**
 * 브라우저가 "알림을 허용할까요?"를 물어요(이미 허용했으면 묻지 않음).
 * 답: granted(허용) · denied(거절 · 브라우저나 폰 설정에서 막힘) · default(창을 닫음) · time(창이 안 뜨고 답이 없음) · error
 */
export async function askPermission(): Promise<"granted" | "denied" | "default" | "time" | "error"> {
  try {
    if (Notification.permission === "granted") return "granted";
    // 옛 브라우저는 답을 콜백으로만 줘요 — 둘 다 받아요
    const asked = new Promise<NotificationPermission>((ok, no) => {
      try {
        const r = Notification.requestPermission((v) => ok(v));
        if (r && typeof r.then === "function") r.then(ok, no);
      } catch (e) {
        no(e);
      }
    });
    const r = await within(asked, WAIT.permission);
    return r === "time" ? "time" : r;
  } catch {
    return "error";
  }
}

/** 알림 설정에 보일 기기 이름(짧게 · 무엇인지만 — 서버에 다른 것은 안 보내요) */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "안드로이드" : isAppleMobile() ? "아이폰 · 아이패드" : /Windows/.test(ua) ? "윈도우" : /Mac/.test(ua) ? "맥" : "기기";
  const br = /SamsungBrowser/.test(ua) ? "삼성 인터넷" : /Edg\//.test(ua) ? "엣지" : /Chrome\//.test(ua) ? "크롬" : /Firefox\//.test(ua) ? "파이어폭스" : /Safari\//.test(ua) ? "사파리" : "브라우저";
  return `${os} · ${br}`;
}

/* ── 진짜 구독(백엔드 B13) ─────────────────────────────────── */

/** 서비스 워커가 준비될 때까지(배포 판에서만 등록돼요 — components/shell/ServiceWorker.tsx) · 오래 걸리면 포기 */
async function workerReady(ms: number = WAIT.worker): Promise<ServiceWorkerRegistration | null> {
  try {
    if (!("serviceWorker" in navigator)) return null;
    const r = await within(navigator.serviceWorker.ready, ms);
    return r === "time" ? null : r;
  } catch {
    return null;
  }
}

function keyBytes(b64u: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

export type DeviceSub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** 켜다가 멈춘 곳(화면 글은 lib/text/notify의 SET.pushStep) */
export type PushStep = "worker" | "current" | "subscribe" | "answer";

export type SubscribeResult = { ok: true; sub: DeviceSub } | { ok: false; step: PushStep; detail: string };

/**
 * 이 기기를 기기 알림 서비스에 구독시켜요(브라우저가 "허용"한 뒤) — key = 서버의 공개 열쇠(notify_prefs_get의 push_key).
 * 다른 열쇠로 구독돼 있으면(홈을 새로 설치함 등) 풀고 다시 해요. 주소는 이 기기에 적어 둬요.
 * 못 하면 멈춘 곳과 오류의 짧은 이름을 돌려줘요(B13 기기 확인 — 말없이 멈추지 않게).
 */
export async function subscribeDevice(key: string): Promise<SubscribeResult> {
  const reg = await workerReady();
  if (!reg) return { ok: false, step: "worker", detail: "serviceWorker" in navigator ? "time" : "none" };
  const want = keyBytes(key);
  let sub: PushSubscription | null;
  try {
    const now = await within(reg.pushManager.getSubscription(), WAIT.current);
    if (now === "time") return { ok: false, step: "current", detail: "time" };
    sub = now;
    if (sub && !sameKey(sub.options.applicationServerKey, want)) {
      await within(
        sub.unsubscribe().catch(() => false),
        WAIT.current,
      );
      sub = null;
    }
  } catch (e) {
    return { ok: false, step: "current", detail: errName(e) };
  }
  if (!sub) {
    try {
      // 기기 알림 서비스에 닿지 못하면(망이 막힘 등) 오래 기다리지 않고 포기해요
      const made = await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want }), WAIT.subscribe);
      if (made === "time") return { ok: false, step: "subscribe", detail: "time" };
      sub = made;
    } catch (e) {
      return { ok: false, step: "subscribe", detail: errName(e) };
    }
  }
  const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) return { ok: false, step: "answer", detail: j.endpoint ? "keys" : "endpoint" };
  memoryEndpoint = j.endpoint;
  try {
    window.localStorage.setItem(LOCAL_KEYS.device.name, j.endpoint);
  } catch {
    /* 저장소가 막혀 있으면 이 탭이 열려 있는 동안만 */
  }
  return { ok: true, sub: { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } };
}

/** 이 기기에 적어 둔 주소를 바꿔요(null = 지움) */
export function rememberEndpoint(endpoint: string | null): void {
  memoryEndpoint = endpoint;
  try {
    if (endpoint) window.localStorage.setItem(LOCAL_KEYS.device.name, endpoint);
    else window.localStorage.removeItem(LOCAL_KEYS.device.name);
  } catch {
    /* 저장소가 막혀 있으면 이 탭이 열려 있는 동안만 */
  }
}

/** 브라우저가 지금 쓰는 기기 알림 주소 — null = 구독이 없음 · "unknown" = 못 읽음(서비스 워커가 아직 없음 · 답이 없음) */
export async function currentEndpoint(): Promise<string | null | "unknown"> {
  try {
    const reg = await workerReady();
    if (!reg) return "unknown";
    const sub = await within(reg.pushManager.getSubscription(), WAIT.current);
    return sub === "time" ? "unknown" : (sub?.endpoint ?? null);
  } catch {
    return "unknown";
  }
}

/** 이 기기에서 (지금 로그인한 사람이) 기기 알림을 켠 표 — 값은 서버의 공개 열쇠 · 없으면 null */
export function pushMark(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_KEYS.pushOn.name);
  } catch {
    return null;
  }
}
/** 켠 표 적기(key = 서버의 공개 열쇠) · 지우기(null — [끔]) */
export function setPushMark(key: string | null): void {
  try {
    if (key) window.localStorage.setItem(LOCAL_KEYS.pushOn.name, key);
    else window.localStorage.removeItem(LOCAL_KEYS.pushOn.name);
  } catch {
    /* 저장소가 막혀 있으면 다시 맞추기를 안 할 뿐이에요 */
  }
}

/** 이 기기의 구독을 풀어요(기기 알림 끄기 — 서버의 줄은 push_device_remove가 지워요) */
export async function unsubscribeDevice(): Promise<void> {
  try {
    const reg = await workerReady(WAIT.current);
    const sub = await reg?.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {
    /* 못 풀어도 서버 줄이 없으면 알림은 안 와요 */
  }
}

