import "server-only";
import { supabaseOrigin } from "@/lib/security/headers";

/**
 * 서버만 읽는 환경 값 — 이름은 여기 한 곳에만 적어요(값은 Vercel 환경 변수에만 · 25 문서 2장 6번).
 *
 * 이 파일은 브라우저로 내려가면 안 돼요. 맨 위 `server-only`가 빌드에서 막고,
 * `npm run check:strip`이 브라우저 파일에서 아래 표식 낱말을 찾아 한 번 더 봐요(D7 L4).
 */
export const SERVER_ONLY_MARKER = "v2-server-only-7c1e-b0";

export type ServerEnv = {
  /** 서버가 평소에 쓰는 DB 주소(풀러 · 거래 모드 6543) */
  POSTGRES_URL: string;
};

export class EnvMissing extends Error {
  constructor(readonly key: keyof ServerEnv) {
    super(`server env missing: ${key}`);
    this.name = "EnvMissing";
  }
}

/** 값이 없으면 오류(문 틀이 받아서 "서버 오류" 한 가지 답으로 바꿔요 — 값 이름은 서버 기록에만) */
export function serverEnv(): ServerEnv {
  const POSTGRES_URL = process.env.POSTGRES_URL?.trim();
  if (!POSTGRES_URL) throw new EnvMissing("POSTGRES_URL");
  return { POSTGRES_URL };
}

/**
 * 설치 비밀 값(D8 7-1 · X1-08) — 설치하는 사람이 정해 서버 설정에만 넣어요(무작위 SETUP_SECRET_MIN자 이상 · X1-85).
 * 없으면 null(설치 화면은 〈설치 비밀 값을 먼저 정해 주세요〉에서 멈춰요). 설치를 마친 뒤에는 다시 쓰이지 않아요(가이드: 지워 주세요).
 * 앞뒤 빈칸은 떼요(값을 붙여넣다 생기는 줄바꿈 때문에 틀리지 않게).
 */
export function setupSecret(): string | null {
  const v = process.env.SETUP_SECRET?.trim();
  return v ? v : null;
}

/**
 * 사진 저장소(R2) 값(D10-B5) — 설치하는 사람이 Vercel 환경 값에 넣어요(이름만 .env.example에).
 * - R2_ACCOUNT_ID = Cloudflare 계정 번호(주소 https://<번호>.r2.cloudflarestorage.com) · R2_ACCESS_KEY_ID · R2_SECRET_ACCESS_KEY = R2 열쇠(통 둘에 읽고 쓰기만)
 * - R2_BUCKET_PUBLIC · R2_BUCKET_PRIVATE = 통 이름 둘(공개 통 = 꾸밈만 · 비공개 통 = 나머지 전부)
 * - R2_PUBLIC_URL = (고르기) 공개 통의 고정 주소(자기 도메인 또는 r2.dev). 비우면 꾸밈 그림도 잠깐 쓰는 주소로 나가요
 * - R2_ENDPOINT · R2_REGION = 시험용 저장소에서만(비우면 R2 주소 · "auto")
 * 하나라도 빠지면 null(사진 문은 "서버 오류" 한 가지 답 · 연결 점검에 빨간 줄).
 */
export type StorageEnv = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketPublic: string;
  bucketPrivate: string;
  publicBase: string | null;
};

const BUCKET_NAME = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export function storageEnv(): StorageEnv | null {
  const v = (k: string) => process.env[k]?.trim() ?? "";
  const account = v("R2_ACCOUNT_ID");
  const endpoint = v("R2_ENDPOINT") || (/^[a-f0-9]{32}$/.test(account) ? `https://${account}.r2.cloudflarestorage.com` : "");
  const accessKeyId = v("R2_ACCESS_KEY_ID");
  const secretAccessKey = v("R2_SECRET_ACCESS_KEY");
  const bucketPublic = v("R2_BUCKET_PUBLIC");
  const bucketPrivate = v("R2_BUCKET_PRIVATE");
  if (!endpoint || !accessKeyId || !secretAccessKey || !BUCKET_NAME.test(bucketPublic) || !BUCKET_NAME.test(bucketPrivate)) return null;
  if (bucketPublic === bucketPrivate) return null; // 통이 하나면 비공개 사진이 공개 통에 놓여요 — 받지 않아요
  const pub = v("R2_PUBLIC_URL").replace(/\/+$/, "");
  let publicBase: string | null = null;
  if (pub) {
    try {
      const u = new URL(pub);
      if (u.protocol === "https:" && !u.search && !u.hash) publicBase = `${u.origin}${u.pathname === "/" ? "" : u.pathname}`;
    } catch {
      publicBase = null;
    }
  }
  return { endpoint, region: v("R2_REGION") || "auto", accessKeyId, secretAccessKey, bucketPublic, bucketPrivate, publicBase };
}

/** 홈의 시간대(D8 6-4 · HOME_TZ) — 설치할 때 한 번 홈 안쪽 설정에 적어요. 없거나 모르는 이름이면 처음 값 */
export function homeTimeZone(fallback: string): string {
  const v = process.env.HOME_TZ?.trim();
  if (!v || v.length > 64) return fallback;
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return v;
  } catch {
    return fallback;
  }
}

/**
 * 날마다 도는 길의 비밀 값(D8 6-1 "누가 부르나: 서버의 예약만" · 백엔드 B14 · 실험 4 — D10-B14).
 * Vercel의 예약 실행은 이 이름(CRON_SECRET)의 값이 있으면 `Authorization: Bearer <값>`을 붙여 불러요(공식 문서 2026-12-14).
 * **고르는 값이에요** — 안 넣어도 날마다 도는 일은 돌아요(누가 홈을 열 때의 예비 길 · 예약이 비밀 값 없이 와도 "홈을 연 것"과 같은 일만).
 * 넣으면 예약이 정한 시각에 바로 돌아요. 16자보다 짧으면 없는 것으로 봐요(짐작하기 쉬운 값을 막으려고).
 */
export function cronSecret(): string | null {
  const v = process.env.CRON_SECRET?.trim();
  return v && v.length >= 16 && v.length <= 200 ? v : null;
}

/**
 * 시험용 공지 파일 주소(B14 · 실험 3) — **진짜 홈(Vercel의 Production)에서는 읽지 않아요.** 엔진의 공지 파일 주소(NOTICE_FILE_URL)는
 * 배포 전에 정하는 값이라(13 문서), 그 전에는 시험용 홈(Preview)에서만 이 값으로 "서버가 공지 파일을 읽어 오는 길"을 시험해요.
 * https 주소만 받아요.
 */
export function noticeTestUrl(): string | null {
  if (process.env.VERCEL_ENV === "production") return null;
  const v = process.env.NOTICE_FILE_URL_TEST?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * 세계형 실시간(W2-② · D11-W2-2) 값 — **고르는 값이에요.** 안 넣은 홈은 전처럼 돌고, 세계의 새 글만 저절로 안 떠요([새 글 보기]로 받아요).
 * - SUPABASE_PUBLISHABLE_KEY = 공개 열쇠(sb_publishable_…) — 브라우저에 가도 되는 값. 이 값만으로는 아무 채널에도 못 붙어요
 * - REALTIME_SIGNING_KEY = 출입증에 서명하는 **비밀 열쇠**(ES256 JWK 한 줄 — /tools/realtime-key.html이 만들어 줘요 · Supabase에도 같은 것을 넣어요). 서버만 읽어요
 * - SUPABASE_URL = (거의 안 넣어요) 프로젝트 주소 — 비우면 DB 주소(POSTGRES_URL)에 든 프로젝트 이름으로 알아내요
 * why: none = 둘 다 비어 있음(안 쓰는 홈) · key = 공개 열쇠가 없거나 모양이 틀림 · sign = 서명 열쇠가 없거나 모양이 틀림 · url = 프로젝트 주소를 모름
 */
export type SigningJwk = { kty: "EC"; crv: "P-256"; kid: string; d: string; x: string; y: string };
export type LiveEnv = { url: string; key: string; jwk: SigningJwk };
export type LiveEnvAnswer = { ok: true; env: LiveEnv } | { ok: false; why: "none" | "key" | "sign" | "url" };

const B64U = /^[A-Za-z0-9_-]{43}$/;
function readJwk(raw: string): SigningJwk | null {
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    const str = (k: string) => (typeof j[k] === "string" ? (j[k] as string) : "");
    if (j.kty !== "EC" || j.crv !== "P-256" || !/^[A-Za-z0-9_-]{1,128}$/.test(str("kid")) || ![str("d"), str("x"), str("y")].every((v) => B64U.test(v))) return null;
    return { kty: "EC", crv: "P-256", kid: str("kid"), d: str("d"), x: str("x"), y: str("y") };
  } catch {
    return null;
  }
}

export function liveEnv(): LiveEnvAnswer {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const sign = process.env.REALTIME_SIGNING_KEY?.trim() ?? "";
  if (!key && !sign) return { ok: false, why: "none" };
  // 비밀 열쇠(sb_secret_…)를 잘못 넣으면 받지 않아요 — 이 값은 브라우저로 가요
  if (!/^[A-Za-z0-9_.-]{20,2000}$/.test(key) || key.startsWith("sb_secret_") || isServiceKey(key)) return { ok: false, why: "key" };
  const jwk = readJwk(sign);
  if (!jwk) return { ok: false, why: "sign" };
  const url = supabaseOrigin({ SUPABASE_URL: process.env.SUPABASE_URL, POSTGRES_URL: process.env.POSTGRES_URL });
  return url ? { ok: true, env: { url, key, jwk } } : { ok: false, why: "url" };
}
/** 옛 모양의 열쇠(JWT)인데 힘이 센 것(service_role)인가 — 브라우저로 내보내면 안 돼요 */
function isServiceKey(key: string): boolean {
  const body = key.split(".")[1];
  if (!body) return false;
  try {
    return (JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { role?: unknown }).role !== "anon";
  } catch {
    return true;
  }
}
