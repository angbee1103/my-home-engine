import "server-only";
import { randomBytes } from "node:crypto";
import { ROW_ID } from "@/lib/config/limits";

/**
 * 새 줄 번호(id) — 서버만 만들어요(브라우저가 보낸 번호로 줄을 만들지 않아요 · D7 E3).
 * 짐작할 수 없는 무작위 글자예요. 글자 수 · 글자 종류는 설정값 파일의 ROW_ID(D10 B1).
 */
export function newId(): string {
  const a = ROW_ID.alphabet; // 32자라 바이트의 아래 5비트를 그대로 써도 고르게 나와요
  const buf = randomBytes(ROW_ID.length);
  let out = "";
  for (const b of buf) out += a[b & 31];
  return out;
}

/** 브라우저가 보낸 번호가 "번호 모양"인가(찾기 전에 — 너무 길거나 글자가 아니면 DB에 묻지 않아요) */
export function isIdLike(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length > 0 && raw.length <= ROW_ID.max;
}
