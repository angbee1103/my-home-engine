import "server-only";

/**
 * 우리 홈 화면에서 온 요청만 받아요(D8 19-2 X1-04 · D7 L6).
 *
 * 로그인을 쿠키로 기억하면, 다른 사이트가 로그인해 있는 사람의 브라우저를 시켜 요청을 보낼 수 있어요
 * (나쁜 페이지를 열기만 했는데 내 글이 지워짐). 그래서 문을 부르는 요청은 전부 아래를 지나야 해요.
 *
 * - 브라우저가 붙이는 "어디서 보냈나" 표시 둘을 봐요: `Sec-Fetch-Site`(요즘 브라우저는 늘 붙임) · `Origin`.
 * - 하나라도 "다른 곳"이면 거절 · 둘 다 없어도 거절(같은 곳이라는 표시가 하나는 있어야 해요).
 * - 읽기 문도 같이 지나요(문은 전부 POST라서 가를 까닭이 없고, 한 가지 규칙이 빠뜨릴 일이 없어요).
 */
export type OriginVerdict = { ok: true } | { ok: false; why: "cross_site" | "origin_mismatch" | "no_signal" | "no_host" };

export function checkOrigin(headers: Headers): OriginVerdict {
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").trim().toLowerCase();
  if (!host) return { ok: false, why: "no_host" };

  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return { ok: false, why: "cross_site" };

  const origin = headers.get("origin");
  if (origin !== null) {
    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return { ok: false, why: "origin_mismatch" };
    }
    if (originHost !== host) return { ok: false, why: "origin_mismatch" };
  }

  if (site === null && origin === null) return { ok: false, why: "no_signal" };
  return { ok: true };
}
