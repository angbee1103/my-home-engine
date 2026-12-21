import "server-only";

const B64U = /^[A-Za-z0-9_-]+$/;

/** 기기가 준 열쇠 둘의 모양(p256dh = 압축 안 한 점 65바이트 · auth = 16바이트 · base64url — RFC 8291) */
export function pushKeysOk(raw: unknown): raw is { p256dh: string; auth: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const k = raw as Record<string, unknown>;
  if (typeof k.p256dh !== "string" || typeof k.auth !== "string" || !B64U.test(k.p256dh) || !B64U.test(k.auth)) return false;
  if (k.p256dh.length > 100 || k.auth.length > 40) return false;
  const p = Buffer.from(k.p256dh, "base64url");
  const a = Buffer.from(k.auth, "base64url");
  return p.length === 65 && p[0] === 4 && a.length === 16;
}
