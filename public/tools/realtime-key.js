/*
 * 실시간 열쇠 만들기 도구(세계형 W2-② · D11-W2-2) — realtime-key.html이 불러요.
 *
 * - 출입증에 서명하는 열쇠(ES256 · P-256)를 **이 브라우저 안에서만** 만들어요(서버 · 바깥으로 아무것도 안 보내요 · 남기지도 않아요).
 * - 나오는 한 줄은 Supabase의 명령 도구(supabase gen signing-key)가 내는 것과 같은 모양(JWK)이에요. Supabase와 Vercel 두 곳에 같은 줄을 넣어요.
 *   tests/unit/realtime-key-tool.test.ts가 서버(lib/server/env.ts)가 이 줄을 받는지 봐요.
 */
(function (root) {
  "use strict";
  async function makeKey(cr) {
    var c = cr || root.crypto;
    var pair = await c.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    var j = await c.subtle.exportKey("jwk", pair.privateKey);
    return JSON.stringify({ kty: "EC", kid: c.randomUUID(), use: "sig", key_ops: ["sign", "verify"], alg: "ES256", ext: true, d: j.d, crv: "P-256", x: j.x, y: j.y });
  }
  root.RealtimeKeyTool = { makeKey: makeKey };
})(typeof window !== "undefined" ? window : globalThis);

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {
    var make = document.getElementById("make");
    var out = document.getElementById("out");
    var msg = document.getElementById("msg");
    var copy = document.getElementById("copy");
    make.addEventListener("click", async function () {
      if (out.value && !window.confirm("새로 만들면 지금 보이는 열쇠는 사라져요. 새로 만들까요?")) return;
      try {
        out.value = await window.RealtimeKeyTool.makeKey();
        copy.disabled = false;
        msg.textContent = "만들었어요. [복사]를 눌러 아래 두 곳에 같은 줄을 넣어 주세요.";
      } catch {
        msg.textContent = "이 브라우저에서는 만들 수 없어요. 크롬 최신판으로 열어 주세요.";
      }
    });
    copy.addEventListener("click", function () {
      navigator.clipboard.writeText(out.value).then(
        function () {
          msg.textContent = "복사했어요.";
        },
        function () {
          out.select();
          msg.textContent = "복사가 막혀 있어요. 글을 골라 직접 복사해 주세요.";
        },
      );
    });
  });
}
