/*
 * 서비스 워커 — "앱으로 설치할 수 있는 홈"이라는 표시 + 기기 알림 받기(백엔드 B13).
 *
 * - fetch를 가로채지 않아요: 화면 · 자료를 기기에 저장해 두지 않아서 로그아웃하면 남는 것이 없어요(X1-80).
 * - 기기 알림(push): 서버가 기기마다 잠가 보낸 글(RFC 8291)을 브라우저가 풀어서 이 파일에 줘요.
 *   글은 { t: 홈 이름, b: 무슨 일, u: 누르면 갈 주소(이 홈 안), g: 같은 자리의 알림을 하나로 바꿔 끼우는 표, i: 홈 화면 아이콘 주소 }뿐이에요(D8 15장 ④).
 *   받으면 ① 알림을 띄우고 ② 열려 있는 홈 화면에 "새 알림" 신호를 보내 종 모양 숫자를 다시 받게 해요(몇 초마다 묻지 않아요 — 24 문서 R7).
 * - 알림을 누르면(notificationclick): 열려 있는 홈 창이 있으면 그 창에서 그 주소로 · 없으면 새 창으로. 이 홈 밖의 주소는 열지 않아요.
 * - 고치면 브라우저가 다음에 열 때 새 판으로 바꿔요(next.config.ts가 이 파일을 저장해 두지 말라고 알려요).
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/* 이 홈 안의 주소만(바깥 주소 · 이상한 값이면 홈으로) */
function inside(raw) {
  try {
    const u = new URL(typeof raw === "string" ? raw : "/", self.location.origin);
    return u.origin === self.location.origin ? u.href : self.location.origin + "/";
  } catch {
    return self.location.origin + "/";
  }
}

function text(v, max) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = text(data.t, 60) || "알림";
  const body = text(data.b, 120);
  const url = inside(data.u);
  const tag = text(data.g, 40) || undefined;
  const icon = typeof data.i === "string" ? inside(data.i) : self.location.origin + "/app-icon/192.png";
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, { body, tag, renotify: !!tag, data: { url }, icon }),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
        for (const c of list) c.postMessage({ type: "v2-notify" });
      }),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = inside(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin !== self.location.origin) continue;
        return c.focus().then((w) => (w && "navigate" in w ? w.navigate(url) : undefined)).catch(() => self.clients.openWindow(url));
      }
      return self.clients.openWindow(url);
    }),
  );
});
