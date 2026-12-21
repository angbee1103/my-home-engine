/*
 * 주인 비밀번호 되찾기 도구(백엔드 B16 · db/README.md "주인 비밀번호를 잊었을 때") — owner-password.html이 불러요.
 *
 * - 새 비밀번호의 지문을 **이 브라우저 안에서만** 만들어요(서버 · 바깥으로 아무것도 안 보내요). 비밀번호는 화면을 닫으면 사라져요.
 * - 지문의 모양은 서버(lib/server/password.ts)와 같아요: scrypt$<logN>$<r>$<p>$<소금>$<지문> · 세기 2^16 · r 8 · p 1 · 32바이트 ·
 *   비밀번호는 NFC로 맞춘 뒤. tests/unit/owner-password-tool.test.ts가 서버의 확인 함수로 맞는지 봐요.
 * - 만든 SQL 한 줄을 Supabase › SQL Editor에 붙여넣으면 주인 계정의 비밀번호가 바뀌고, 주인의 다른 기기 로그인이 모두 끝나요.
 */
(function (root) {
  "use strict";
  var COST = { logN: 16, r: 8, p: 1, keyLen: 32 };

  function R(a, b) {
    return (a << b) | (a >>> (32 - b));
  }
  /* Salsa20/8 — B(16 words)를 그 자리에서 바꿔요 */
  function salsa8(B, x) {
    for (var i = 0; i < 16; i++) x[i] = B[i];
    for (var k = 0; k < 8; k += 2) {
      x[4] ^= R(x[0] + x[12], 7); x[8] ^= R(x[4] + x[0], 9); x[12] ^= R(x[8] + x[4], 13); x[0] ^= R(x[12] + x[8], 18);
      x[9] ^= R(x[5] + x[1], 7); x[13] ^= R(x[9] + x[5], 9); x[1] ^= R(x[13] + x[9], 13); x[5] ^= R(x[1] + x[13], 18);
      x[14] ^= R(x[10] + x[6], 7); x[2] ^= R(x[14] + x[10], 9); x[6] ^= R(x[2] + x[14], 13); x[10] ^= R(x[6] + x[2], 18);
      x[3] ^= R(x[15] + x[11], 7); x[7] ^= R(x[3] + x[15], 9); x[11] ^= R(x[7] + x[3], 13); x[15] ^= R(x[11] + x[7], 18);
      x[1] ^= R(x[0] + x[3], 7); x[2] ^= R(x[1] + x[0], 9); x[3] ^= R(x[2] + x[1], 13); x[0] ^= R(x[3] + x[2], 18);
      x[6] ^= R(x[5] + x[4], 7); x[7] ^= R(x[6] + x[5], 9); x[4] ^= R(x[7] + x[6], 13); x[5] ^= R(x[4] + x[7], 18);
      x[11] ^= R(x[10] + x[9], 7); x[8] ^= R(x[11] + x[10], 9); x[9] ^= R(x[8] + x[11], 13); x[10] ^= R(x[9] + x[8], 18);
      x[12] ^= R(x[15] + x[14], 7); x[13] ^= R(x[12] + x[15], 9); x[14] ^= R(x[13] + x[12], 13); x[15] ^= R(x[14] + x[13], 18);
    }
    for (i = 0; i < 16; i++) B[i] = (B[i] + x[i]) | 0;
  }
  /* BlockMix(Salsa20/8) — B(32r words) → Y, 결과를 B로 */
  function blockMix(B, Y, X, x, r) {
    var i, j;
    for (j = 0; j < 16; j++) X[j] = B[(2 * r - 1) * 16 + j];
    for (i = 0; i < 2 * r; i++) {
      for (j = 0; j < 16; j++) X[j] ^= B[i * 16 + j];
      salsa8(X, x);
      for (j = 0; j < 16; j++) Y[i * 16 + j] = X[j];
    }
    for (i = 0; i < r; i++) for (j = 0; j < 16; j++) B[i * 16 + j] = Y[2 * i * 16 + j];
    for (i = 0; i < r; i++) for (j = 0; j < 16; j++) B[(i + r) * 16 + j] = Y[(2 * i + 1) * 16 + j];
  }
  function roMix(B, N, r) {
    var n = 32 * r;
    var V = new Int32Array(n * N);
    var Y = new Int32Array(n);
    var X = new Int32Array(16);
    var x = new Int32Array(16);
    var i, j, k;
    for (i = 0; i < N; i++) {
      V.set(B, i * n);
      blockMix(B, Y, X, x, r);
    }
    for (i = 0; i < N; i++) {
      j = B[(2 * r - 1) * 16] & (N - 1);
      for (k = 0; k < n; k++) B[k] ^= V[j * n + k];
      blockMix(B, Y, X, x, r);
    }
  }
  function le32(bytes) {
    var out = new Int32Array(bytes.length / 4);
    for (var i = 0; i < out.length; i++) out[i] = bytes[4 * i] | (bytes[4 * i + 1] << 8) | (bytes[4 * i + 2] << 16) | (bytes[4 * i + 3] << 24);
    return out;
  }
  function bytesLe(words) {
    var out = new Uint8Array(words.length * 4);
    for (var i = 0; i < words.length; i++) {
      out[4 * i] = words[i] & 255; out[4 * i + 1] = (words[i] >>> 8) & 255; out[4 * i + 2] = (words[i] >>> 16) & 255; out[4 * i + 3] = (words[i] >>> 24) & 255;
    }
    return out;
  }
  async function pbkdf2(subtle, pw, salt, len) {
    var key = await subtle.importKey("raw", pw, "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: 1, hash: "SHA-256" }, key, len * 8));
  }
  /** scrypt(비밀번호 바이트, 소금, 세기) → 지문 바이트 */
  async function scrypt(subtle, pw, salt, c) {
    var N = Math.pow(2, c.logN);
    var blk = 128 * c.r;
    var B = await pbkdf2(subtle, pw, salt, c.p * blk);
    for (var i = 0; i < c.p; i++) {
      var w = le32(B.subarray(i * blk, (i + 1) * blk));
      roMix(w, N, c.r);
      B.set(bytesLe(w), i * blk);
    }
    return pbkdf2(subtle, pw, B, c.keyLen);
  }
  function b64url(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  /** 새 비밀번호 → 서버와 같은 모양의 지문 */
  async function hashPassword(pw, opts) {
    var c = (opts && opts.cost) || COST;
    var cr = (opts && opts.crypto) || root.crypto;
    var salt = (opts && opts.salt) || cr.getRandomValues(new Uint8Array(16));
    var key = await scrypt(cr.subtle, new TextEncoder().encode(String(pw).normalize("NFC")), salt, c);
    return ["scrypt", c.logN, c.r, c.p, b64url(salt), b64url(key)].join("$");
  }
  /** Supabase SQL Editor에 붙일 줄 — 주인 줄의 지문을 바꾸고 · 주인의 로그인 표시 · 로그인 잠금을 지워요 */
  function sqlFor(hash) {
    if (!/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(hash)) throw new Error("bad hash");
    return [
      "update app.member_secrets set pw_hash = '" + hash + "', changed_at = now() where member_id = (select id from app.members where role = 'owner');",
      "delete from app.sessions where member_id = (select id from app.members where role = 'owner');",
      "delete from app.rate_counters where kind in ('login', 'login_ip');",
    ].join("\n");
  }
  root.OwnerPasswordTool = { hashPassword: hashPassword, sqlFor: sqlFor, COST: COST };
})(typeof window !== "undefined" ? window : globalThis);

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("f");
    var out = document.getElementById("out");
    var msg = document.getElementById("msg");
    var copy = document.getElementById("copy");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var a = document.getElementById("pw").value;
      var b = document.getElementById("pw2").value;
      out.value = "";
      copy.disabled = true;
      if (a.length < 10) return void (msg.textContent = "비밀번호는 10자 이상으로 써 주세요.");
      if (a.length > 200) return void (msg.textContent = "비밀번호는 200자까지예요.");
      if (a !== b) return void (msg.textContent = "두 칸의 비밀번호가 달라요.");
      msg.textContent = "만드는 중이에요(몇 초 걸려요) …";
      try {
        var hash = await window.OwnerPasswordTool.hashPassword(a);
        out.value = window.OwnerPasswordTool.sqlFor(hash);
        copy.disabled = false;
        msg.textContent = "만들었어요. 아래 글을 복사해 Supabase › SQL Editor에 붙여넣고 [Run]을 눌러 주세요.";
      } catch {
        msg.textContent = "이 브라우저에서는 만들 수 없어요. 크롬 최신판으로 열어 주세요.";
      }
      document.getElementById("pw").value = "";
      document.getElementById("pw2").value = "";
    });
    copy.addEventListener("click", function () {
      navigator.clipboard.writeText(out.value).then(function () {
        msg.textContent = "복사했어요.";
      });
    });
  });
}
