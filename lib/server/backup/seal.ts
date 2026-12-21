import "server-only";
import { createHmac } from "node:crypto";
import { canonical } from "../../../db/snapshot.mjs";

/**
 * 백업 도장(X1-03) — "이 홈이 만든 파일인가"를 가려요. 열쇠 = 서버만 읽는 자리의 backup_key(설치할 때 저절로 · 어떤 답에도 안 실림).
 *
 * 서버 판은 **홈 번호 · 만든 때 · 자료 묶음**만 묶어요(가짜 문은 사진 파일의 지문 목록도 묶어요 — D10-B15).
 * 사진 원본은 브라우저가 저장소에서 한 장씩 받아 zip에 넣어서, 받다 빠진 사진이 있으면 도장이 틀려 "다른 홈의 파일"이 되기 때문이에요.
 * 사진은 가져올 때 겉봉의 지문(sha256)과 견주고 올리기 세 걸음(진짜 내용 · 위치 정보 · 사본)을 다시 지나요(B15 ②).
 */
export function sealText(homeId: string, madeAt: string, data: Record<string, unknown>): string {
  return `${homeId}\n${madeAt}\n${canonical(data)}`;
}

export function sealOf(key: string, homeId: string, madeAt: string, data: Record<string, unknown>): string {
  return createHmac("sha256", key).update(sealText(homeId, madeAt, data), "utf8").digest("hex");
}
