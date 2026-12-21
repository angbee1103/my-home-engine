/**
 * 보안 머리말 (D8 19-5 · X1-76) — 모든 응답에 붙는 머리말을 한곳에서 정해요.
 *
 * - F0: 틀(iframe) 막기 · 파일 종류 추측 막기 · 주소 안 흘리기 · 기기 권한 끄기는 처음부터 진짜로 걸었어요.
 * - 콘텐츠 보안 정책(CSP)은 F0 ~ B15 동안 "보고만 하기(Report-Only)"였고, **B16에서 진짜로 걸었어요**(실험 20 · X1-76).
 *   허용 목록 = 이 홈 · 유튜브 브금(F5) · 구글 폰트(F11) · 사진 저장소(B5 · 빌드할 때의 환경 값).
 * - 스크립트의 'unsafe-inline'은 남겨요: Next가 화면을 그릴 때 쓰는 줄 안 스크립트를 허락하려면 nonce가 필요한데,
 *   nonce는 모든 화면을 요청마다 서버에서 그리게 만들어(정적 화면 · 한 시간 ISR이 없어져) 서버 호출 한도를 많이 써요(24 문서).
 *   대신 바깥 출처의 스크립트 · 틀 · 개체는 허용 목록 밖이면 막혀요. 글 · 댓글의 HTML은 서버 · 화면 둘 다 허용 목록으로 다듬어요(D5).
 *   (V1 보안 점검에 넘김 — D10-B16)
 */

export type SecurityHeader = { key: string; value: string };

/** 다른 사이트가 이 홈을 틀(iframe) 안에 넣지 못하게 · 파일 종류를 추측하지 않게 등 */
const enforced: SecurityHeader[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/**
 * 사진 저장소(R2)의 주소(B5 · X1-76) — 잠깐 쓰는 주소(https://<계정 번호>.r2.cloudflarestorage.com)와 공개 통의 고정 주소(R2_PUBLIC_URL).
 * 빌드할 때의 환경 값으로 정해요(next.config.ts가 넘겨요). 그림 · 영상 · 소리 · 글꼴 · 올리기(connect)에 열어요.
 * 값이 모양에 안 맞으면 넣지 않아요(머리말에 엉뚱한 글자가 섞이지 않게).
 */
export function storageOrigins(env: { R2_ACCOUNT_ID?: string; R2_ENDPOINT?: string; R2_PUBLIC_URL?: string }): string[] {
  const out: string[] = [];
  const origin = (raw: string | undefined) => {
    if (!raw) return null;
    try {
      const u = new URL(raw.trim());
      return u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) ? u.origin : null;
    } catch {
      return null;
    }
  };
  const account = env.R2_ACCOUNT_ID?.trim() ?? "";
  if (/^[a-f0-9]{32}$/.test(account)) out.push(`https://${account}.r2.cloudflarestorage.com`);
  for (const o of [origin(env.R2_ENDPOINT), origin(env.R2_PUBLIC_URL)]) if (o && !out.includes(o)) out.push(o);
  return out;
}

/**
 * Supabase 프로젝트의 주소(https://<프로젝트>.supabase.co) — 세계형 실시간(W2-②)이 붙는 곳. 값을 하나 덜 넣게 DB 주소에서 알아내요:
 * 풀러 주소는 사용자 이름에(postgres.<프로젝트>), 직접 주소는 서버 이름에(db.<프로젝트>.supabase.co) 프로젝트 이름이 있어요. 모르면 null.
 */
export function supabaseOrigin(env: { SUPABASE_URL?: string; POSTGRES_URL?: string }): string | null {
  const parse = (raw: string | undefined) => {
    try {
      return raw?.trim() ? new URL(raw.trim()) : null;
    } catch {
      return null;
    }
  };
  const set = parse(env.SUPABASE_URL);
  if (set) return set.protocol === "https:" || (set.protocol === "http:" && (set.hostname === "localhost" || set.hostname === "127.0.0.1")) ? set.origin : null;
  const db = parse(env.POSTGRES_URL);
  const ref = /^postgres\.([a-z0-9]{20})$/.exec(db ? decodeURIComponent(db.username) : "")?.[1] ?? /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(db?.hostname ?? "")?.[1];
  return ref ? `https://${ref}.supabase.co` : null;
}
/** 실시간을 쓰는 홈에서만 브라우저가 붙을 수 있게 여는 주소(wss://…) — 공개 열쇠를 안 넣은 홈은 아무것도 안 열어요 */
export function liveOrigins(env: { SUPABASE_URL?: string; POSTGRES_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string }): string[] {
  const o = env.SUPABASE_PUBLISHABLE_KEY?.trim() ? supabaseOrigin(env) : null;
  return o ? [o.replace(/^http/, "ws")] : [];
}

/**
 * CSP — B16부터 진짜로 걸어요(막아요).
 * 개발 서버는 다시 그리기 때문에 'unsafe-eval'이 필요해서 개발 때만 더해요.
 */
export function cspPolicy(isDev: boolean, storage: string[], live: string[] = []): string {
  // 브금 플레이어(F5)의 유튜브 스크립트 — 처음 누른 뒤 · 브금이 켜져 있을 때만 불러요(components/shell/bgm/youtubeApi.ts)
  const script = ["'self'", "'unsafe-inline'", "https://www.youtube.com", "https://s.ytimg.com", ...(isDev ? ["'unsafe-eval'"] : [])];
  return [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    // 페어 글꼴 창(F11)의 구글 폰트 — 이름 검사(X1-78)를 지난 이름으로 엔진이 만든 주소만 불러요 · 올린 글꼴은 blob:
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    ["img-src 'self' data: blob: https://i.ytimg.com", ...storage].join(" "),
    ["font-src 'self' data: blob: https://fonts.gstatic.com", ...storage].join(" "),
    ["media-src 'self' blob:", ...storage].join(" "),
    // blob: · data: = 이 브라우저 안의 그림을 다시 읽을 때(F12 원본 한 번에 받기 · 이미지로 저장) · 저장소 = 사진 올리기 · 원본 받기(B5 — 그 통에 CORS도)
    // live = 세계형 실시간(W2-②)이 붙는 Supabase 주소 하나(wss만)
    ["connect-src 'self' blob: data:", ...storage, ...live].join(" "),
    // 서식 글의 유튜브는 [여기서 재생]을 누른 뒤에만 · 브금 플레이어(F5)도 이 주소로만 틀을 만들어요(쿠키를 덜 남기는 주소)
    "frame-src https://www.youtube-nocookie.com",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join("; ");
}

export function securityHeaders(isDev: boolean, storage: string[] = [], live: string[] = []): SecurityHeader[] {
  return [
    ...enforced,
    { key: "Content-Security-Policy", value: cspPolicy(isDev, storage, live) },
  ];
}
