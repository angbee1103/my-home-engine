import "server-only";
import { randomBytes } from "node:crypto";
import type { Db, Tx } from "./db";

/**
 * 서버만 읽는 자리(app.home_secrets · D8 18장 B · D10 B1) — 홈마다 한 번 무작위로 만들어 두는 값이에요.
 *
 * - 아무도 못 읽어요(주인 포함). 안쪽 읽기 역할에도 권한이 없어서, 이 파일은 "서버 그대로"인 연결로만 써요.
 * - 어떤 문의 답 · 백업 파일 · 오류 정보 · 서버 기록에도 싣지 않아요(D8 17장 S11 · S12).
 * - 이름은 배포 뒤 바꾸지 않아요. 묶음이 새 값을 쓸 때 아래 목록에 이름을 더해요.
 */
export const SECRET_NAMES = [
  /** 세는 표의 열쇠에 섞는 값(접속한 곳 · 아이디를 그대로 적지 않으려고 — D2 12장 D) */
  "rate_pepper",
  /** 다시 정하기 코드의 지문에 섞는 값(코드는 읽을 수 없는 모양으로만 — D2 2-5 · B2) */
  "code_pepper",
  /** 백업 도장 열쇠(X1-03 · 설치할 때 저절로 — 쓰는 곳은 B15) */
  "backup_key",
  /** 기기 알림(웹 푸시)을 보내는 열쇠 한 벌(설치할 때 저절로 — 실험 25 · 쓰는 곳은 B13). 공개 쪽도 서버 문으로만 내줘요 */
  "vapid_public",
  "vapid_private",
  /** 세계형의 1분 예약(DB)이 우리 서버를 부를 때 보여 주는 값(W7-③ · 빌드가 저절로 만들어요 — scripts/db/migrate.mjs) */
  "wake_key",
] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

const cache = new WeakMap<object, Map<SecretName, string>>();

/**
 * 값을 받아요 — 없으면 무작위로 만들어 넣고 받아요(둘이 동시에 불러도 같은 값 하나).
 * 거래 밖의 연결로 불러요(문 앞 걸음 `guard` · 설치). 한 번 받은 값은 이 서버가 떠 있는 동안 기억해요(값은 바뀌지 않아요).
 */
export async function ensureSecret(db: Db | Tx, name: SecretName, make: () => string = () => randomBytes(32).toString("base64url")): Promise<string> {
  const mine = cache.get(db) ?? new Map<SecretName, string>();
  cache.set(db, mine);
  const had = mine.get(name);
  if (had) return had;
  const fresh = make();
  // 이미 있으면 그 줄을 그대로 돌려받아요(있는 값을 덮어쓰지 않아요 — 이름 칸만 제 값으로 다시 적음)
  const rows = await db`
    insert into app.home_secrets (name, value) values (${name}, ${fresh})
    on conflict (name) do update set name = excluded.name
    returning value`;
  const value = rows[0]!.value as string;
  mine.set(name, value);
  return value;
}

/** 이미 있는 값만 읽어요(없으면 null) — 문의 거래 안에서(서버 그대로 도는 문만) */
export async function readSecret(tx: Db | Tx, name: SecretName): Promise<string | null> {
  const rows = await tx`select value from app.home_secrets where name = ${name}`;
  return (rows[0]?.value as string | undefined) ?? null;
}
