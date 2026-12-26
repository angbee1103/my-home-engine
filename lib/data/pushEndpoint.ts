/**
 * 기기 알림 서비스의 주소 — **정해진 곳만** 받아요(백엔드 B13 · 정답지 S22 · Z39 · 가짜 문과 서버 문이 같이 써요).
 *
 * 기기 줄의 주소(endpoint)는 브라우저가 알려 준 값이고, 서버는 알림을 보낼 때 그 주소로 요청을 보내요.
 * 아무 주소나 받으면 누가 우리 서버를 시켜 다른 곳(안쪽 주소 · 남의 사이트)을 두드리게 할 수 있어서,
 * 브라우저들이 실제로 쓰는 기기 알림 서비스만 받아요(등록할 때 · 보낼 때 두 번 봐요).
 *
 * - 크롬 · 삼성 인터넷 · 엣지(안드로이드) · 오페라 = 구글(fcm.googleapis.com) / 애플(아이폰 · 아이패드 홈 화면 앱 · 맥 사파리) =
 *   web.push.apple.com / 파이어폭스 = updates.push.services.mozilla.com / 윈도의 엣지 = *.notify.windows.com
 * - https · 기본 포트 · 사용자 이름 · 비밀번호 칸 없음 · 길이 PUSH_ENDPOINT_MAX까지.
 * 서비스가 늘면 여기에 한 줄 더해요(공식 문서로 확인한 뒤).
 */

export const PUSH_HOSTS: readonly (string | RegExp)[] = [
  "fcm.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
export const PUSH_ENDPOINT_MAX = 1000;

/** 받아도 되는 기기 알림 서비스 주소인가 */
export function pushEndpointOk(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length < 20 || raw.length > PUSH_ENDPOINT_MAX) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port !== "" || u.username !== "" || u.password !== "") return false;
  if (u.href !== raw) return false; // 고쳐 써야 하는 모양(빈칸 · 대문자 호스트 …)은 받지 않아요
  const host = u.hostname;
  return PUSH_HOSTS.some((h) => (typeof h === "string" ? h === host : h.test(host)));
}

/** 서비스의 짧은 이름(기록 · 시험 알림의 답에 — 기기 주소는 적지 않으려고) */
export type PushService = "google" | "apple" | "mozilla" | "windows" | "other";
export function pushServiceOf(endpoint: string): PushService {
  let host = "";
  try {
    host = new URL(endpoint).hostname;
  } catch {
    return "other";
  }
  if (host === "fcm.googleapis.com") return "google";
  if (host === "web.push.apple.com") return "apple";
  if (host === "updates.push.services.mozilla.com") return "mozilla";
  return host.endsWith(".notify.windows.com") ? "windows" : "other";
}

/**
 * 가짜 문이 쓰던 "이 기기의 주소 흉내"(lib/notify/device.ts — `fake-…`) 또는 진짜 서비스 주소.
 * 가짜 문만 흉내 주소를 받아요(서버 문은 진짜 서비스 주소만 — pushEndpointOk).
 */
export const FAKE_ENDPOINT = /^[\w:.-]{8,200}$/;
export const endpointShapeOk = (raw: unknown): raw is string => (typeof raw === "string" && FAKE_ENDPOINT.test(raw)) || pushEndpointOk(raw);
