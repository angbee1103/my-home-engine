/** Supabase 뿌리 인증서(공개 파일 · PEM) */
export const SUPABASE_ROOT_CAS: string[];
export const SUPABASE_ROOT_CA_INFO: { name: string; sha256: string; notAfter: string }[];
export function isLocalDbHost(host: string): boolean;
/** DB 주소 → 연결의 ssl 설정: 이 컴퓨터 = false · 그 밖 = 인증서 확인 켬 */
export function dbSsl(url: string): false | { ca: string[]; rejectUnauthorized: true };
export const TLS_VERIFY_CODES: string[];
