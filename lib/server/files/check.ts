import "server-only";
import { randomBytes } from "node:crypto";
import { StorageMissing, type Store } from "../storage";

/**
 * 연결 점검의 "사진 저장소 (R2)" 줄(D8 7-2 · D10-B5) — 설치 화면(B2)이 부르고, 제어판 연결 점검(B14)도 같은 함수를 써요.
 *
 * 통 둘 각각에 작은 시험 파일을 쓰고 · 읽고 · 지워 봐요(probe/<무작위>). 값이 빠졌거나 열쇠 · 통 이름이 틀리면 빨간 줄.
 * 쪽지에는 어느 갈래가 틀렸는지만(값 · 열쇠 글자는 안 실어요 — S12).
 * "비공개 통이 정말 밖에서 안 열리나"는 서버가 알 수 있는 길이 없어서(통의 공개 설정은 Cloudflare 화면에만 있어요),
 * 설치 가이드의 확인 칸으로 둬요(D10-B5 7장).
 */
export type StorageCheck = { ok: boolean; note: string; why?: "missing" | "write" | "read" | "cert" };

/**
 * 보안 연결(TLS)에서 막혔나 — 새 Cloudflare 계정은 계정 전용 주소의 인증서가 늦게 붙어요(보통 몇 분 ~ 몇 시간 · 길면 하루 —
 * 설치 가이드 재료 · 25-B5 기록 9장). 그때는 고장이 아니라 기다리면 되는 일이라 따로 알려요(B14).
 */
export function isTlsTrouble(e: unknown): boolean {
  const seen = new Set<unknown>();
  let x: unknown = e;
  for (let i = 0; i < 5 && x && typeof x === "object" && !seen.has(x); i++) {
    seen.add(x);
    const o = x as { code?: unknown; message?: unknown; cause?: unknown };
    const words = `${typeof o.code === "string" ? o.code : ""} ${typeof o.message === "string" ? o.message : ""}`;
    if (/SSL|TLS|CERT|EPROTO|handshake/i.test(words)) return true;
    x = o.cause;
  }
  return false;
}

const CERT_NOTE = "사진 저장소에 보안 연결을 못 했어요 · 새로 만든 저장소 계정이면 인증서가 붙을 때까지(길면 하루) 기다렸다 다시 점검해 주세요";

export async function checkStorage(store: () => Store): Promise<StorageCheck> {
  let s: Store;
  try {
    s = store();
  } catch (e) {
    if (e instanceof StorageMissing) return { ok: false, note: "사진 저장소 값이 비어 있어요(R2 계정 번호 · 열쇠 · 통 이름 둘)", why: "missing" };
    return { ok: false, note: "사진 저장소 값을 읽지 못했어요", why: "missing" };
  }
  const word = randomBytes(12).toString("hex");
  const body = new TextEncoder().encode(`probe ${word}`);
  for (const bucket of ["priv", "pub"] as const) {
    const name = bucket === "priv" ? "비공개 통" : "공개 통";
    const key = `probe/${word}`;
    try {
      await s.put(bucket, key, body, { type: "text/plain" });
    } catch (e) {
      if (isTlsTrouble(e)) return { ok: false, note: CERT_NOTE, why: "cert" };
      return { ok: false, note: `${name}에 쓰지 못했어요(열쇠 · 통 이름을 확인해 주세요)`, why: "write" };
    }
    try {
      const got = await s.get(bucket, key, 1024);
      if (!got || new TextDecoder().decode(got.bytes) !== `probe ${word}`) return { ok: false, note: `${name}에서 다시 읽지 못했어요`, why: "read" };
    } catch (e) {
      if (isTlsTrouble(e)) return { ok: false, note: CERT_NOTE, why: "cert" };
      return { ok: false, note: `${name}에서 다시 읽지 못했어요`, why: "read" };
    } finally {
      await s.remove(bucket, [key]).catch(() => undefined);
    }
  }
  return { ok: true, note: "통 둘에 쓰고 읽고 지울 수 있어요" };
}
