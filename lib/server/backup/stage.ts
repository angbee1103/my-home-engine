import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { BACKUP_PART, BACKUP_STAGE } from "@/lib/config/limits";
import type { Store } from "../storage";
import { autoKey } from "./auto";

/**
 * 백업 가져오기의 큰 자료 묶음을 주고받는 길(백엔드 B15 ② · 실험 21 · X1-77 · D10-B15 ② 244 ~ 246).
 *
 * 1. 브라우저가 자료 묶음(겉봉 + data)을 눌러 담아(gzip) 서버 문 backup_stage에 크기를 알리면, 서버가 비공개 통의 임시 자리
 *    `bk/in-<번호>.json.gz`의 올리기 주소를 줘요(크기 · 종류를 서명에 묶음 — X1-74). 브라우저가 저장소에 바로 올려요(서버 함수의 몸 4.5MB를 안 거침).
 * 2. 요약(backup_preview): 서버가 그 파일을 꺼내 읽고 **지문(sha256)**을 재서 "통과표"(stage 글자)에 묶어 돌려줘요.
 *    통과표 = 번호 · 지문 · 보는 사람 · 끝나는 때를 도장 열쇠로 서명한 글자(DB에 줄을 안 만들어요).
 * 3. [가져오기](backup_import): 통과표를 확인하고 파일을 **다시** 꺼내 지문을 재요 — 요약을 본 뒤에 올리기 주소로 파일을 바꿔 치웠으면 달라서 거절(X1-77).
 * `bk/`의 파일은 날마다 도는 일이 DAILY_RUN.orphanHours 뒤에 지우고(B15 ①과 같은 자리), 가져오기가 끝나면 바로 지워요.
 */

const ID = /^[A-Za-z0-9_-]{20}$/;
export const STAGE_TYPE = "application/gzip";
export const newStageId = (): string => randomBytes(15).toString("base64url");
export const stageKey = (id: string): string | null => (ID.test(id) ? `bk/in-${id}.json.gz` : null);

const sign = (key: string, text: string) => createHmac("sha256", key).update(text, "utf8").digest("base64url");

/** 통과표 만들기 */
export function stageToken(key: string, id: string, sha: string, viewerId: string, now: Date): string {
  const exp = Math.floor(now.getTime() / 1000) + BACKUP_STAGE.minutes * 60;
  return `${id}.${sha}.${exp}.${sign(key, `stage\n${id}\n${sha}\n${viewerId}\n${exp}`)}`;
}

/** 통과표 읽기 — 서명이 맞고 · 그 사람의 것이고 · 아직 안 끝났으면 { id, sha } */
export function readStageToken(key: string, token: unknown, viewerId: string, now: Date): { id: string; sha: string } | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const [id, sha, expRaw, sig] = token.split(".");
  if (!id || !sha || !expRaw || !sig || !ID.test(id) || !/^[0-9a-f]{64}$/.test(sha) || !/^[0-9]{1,12}$/.test(expRaw)) return null;
  const want = Buffer.from(sign(key, `stage\n${id}\n${sha}\n${viewerId}\n${expRaw}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (Number(expRaw) * 1000 < now.getTime()) return null;
  return { id, sha };
}

export const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** 눌러 담은 JSON 풀기 — 푼 크기가 끝을 넘으면(부풀린 압축) · 모양이 틀리면 null */
export function unpackJson(gz: Uint8Array, maxBytes = BACKUP_PART.jsonBytes): unknown {
  let text: string;
  try {
    text = gunzipSync(gz, { maxOutputLength: maxBytes }).toString("utf8");
  } catch {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 임시 자리의 자료 묶음을 꺼내요(없거나 너무 크면 null) */
export async function readStaged(store: Store, id: string): Promise<{ gz: Uint8Array; sha: string } | null> {
  const key = stageKey(id);
  if (!key) return null;
  const got = await store.get("priv", key, BACKUP_PART.gzBytes);
  if (!got) return null;
  return { gz: got.bytes, sha: sha256(got.bytes) };
}

/** 자동 백업 파일을 서버 안에서 꺼내 풀어요(되돌리기 — 주소를 만드는 길은 여전히 없어요 · S11) */
export async function readAutoBackup(store: Store, id: string): Promise<{ home_id: string; data: unknown } | null> {
  const key = autoKey(id);
  if (!key) return null;
  const got = await store.get("priv", key, BACKUP_PART.gzBytes);
  if (!got) return null;
  const o = unpackJson(got.bytes);
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  return typeof r.home_id === "string" ? { home_id: r.home_id, data: r.data } : null;
}
