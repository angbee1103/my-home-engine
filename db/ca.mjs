/**
 * DB 연결의 인증서 확인(V1 보안 점검 1차 · 27 문서 2장 다 · 3장 ③ — 확정 2026-12-15).
 *
 * 전에는 연결 설정이 `ssl: "require"`였어요. 이 값은 "암호화는 하되 **상대가 진짜 DB인지는 안 봄**"이에요
 * (postgres 라이브러리가 `rejectUnauthorized: false`로 바꿔요 · Supabase 공식 문서의 require 설명과 같음).
 * 지금은 서버(Vercel)와 DB 사이에서 **인증서의 서명 · 기한 · 서버 이름**까지 확인해요(공식 문서의 verify-full과 같은 세기).
 *
 * - Supabase의 DB · 풀러는 **Supabase가 직접 만든 뿌리 인증서**로 서명돼요(공개 인증 기관이 아니라서 Node가 처음부터 믿지 않아요).
 *   그래서 그 뿌리 인증서를 여기 실어요. 뿌리 인증서는 누구나 받는 **공개 파일**이에요(비밀 값 아님 — 열쇠가 아니라 열쇠의 "진짜 확인서").
 * - 뿌리가 **둘**이에요: 2021년 것(공식 문서 · 제어판에서 받는 `prod-ca-2021.crt`)과 2025년에 새로 만든 것. 이름은 둘 다
 *   "Supabase Root 2021 CA"지만 열쇠가 달라요. Supabase 공식 CLI가 두 개를 같이 믿어서(`supabase/cli`의
 *   `apps/cli/src/command-internal/supabase-ca-templates/` · 2026-12-15에 확인) 여기도 둘 다 실어요 — 하나만 실으면
 *   다른 쪽으로 서명된 서버에 못 닿아요.
 * - Node가 원래 믿는 공개 인증 기관도 같이 믿어요(나중에 Supabase가 공개 인증서로 바꿔도 끊기지 않게 · Supabase가 아닌 DB도).
 * - 이 컴퓨터의 DB(localhost — 시험 · 자동 시험)는 암호화 없이 그대로예요.
 * - 설치한 사람이 할 일은 없어요(환경 값 0 · 파일을 받을 일 0).
 *
 * **보수(꼭 기억)**: Supabase가 뿌리 인증서를 또 바꾸면 DB에 못 닿아요 — 빌드가 "인증서를 확인하지 못했어요"로 멈추고(DB는 그대로),
 * 돌고 있던 홈은 서버 오류가 나요. 그때는 새 뿌리를 아래 목록에 **더하고**(옛것은 그대로) 판을 올려요. 끝나는 날은 2031-04-26 ·
 * 2035-09-01이에요(프로젝트 문서 27번 8장에 적어 둠). 지문은 시험(tests/unit/db-ca.test.ts)이 고정해요 — 이 파일이 바뀌면 시험이 알려 줘요.
 *
 * 이 파일은 서버(lib/server/db.ts)와 빌드 때의 변경 실행기(scripts/db/migrate.mjs)가 같이 써요.
 */
import { rootCertificates } from "node:tls";

/** Supabase 뿌리 인증서(공개 파일) — 받은 곳 · 지문 · 기한은 SUPABASE_ROOT_CA_INFO */
export const SUPABASE_ROOT_CAS = [
  // prod-ca-2021 — 2021-04-28 ~ 2031-04-26
  `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----
`,
  // prod-ca-2025 — 2025-09-03 ~ 2035-09-01
  `-----BEGIN CERTIFICATE-----
MIIDxzCCAq+gAwIBAgIUeX+gpfmsRW9asFkRvjyXjHxbfgcwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTI1MDkwMzA4MDEyNVoXDTM1MDkwMTA4MDEyNVow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA5Ve7
i9UAmc7luUilELPtqzEk8nGHxg7nY0aCStr625M7+K4OPO6RUllTsHh47k1jWyzm
LXLlyYwCsYCjQp+3vn06H+F/HRUxBt6CK2B7bNng230exTunk0xFvfkX6YgHR7B3
1B7L25Rq3PhuRFPV4hnGYRam2XBZC4UNPqoAgrhV0HOYzXXAVoTr2yaBTMnB331Z
RwOmINh7eqTCk/JRZbb6vfZOhZRAVAe9AoRLoG8aKwmeoLGwlu0UuFx6z3E+6bmA
fSNa8Lx02GEoCdPLw9IRKUFq/SgBpQUKm44H1fDwTjH2CMM0N4p0mL/6wXnNeHvt
C40MmKZ0RcVmHE5wBwIDAQABo2MwYTAdBgNVHQ4EFgQUjvEE541toZcwtXQlZlcB
YOBRTnowHwYDVR0jBBgwFoAUjvEE541toZcwtXQlZlcBYOBRTnowDwYDVR0TAQH/
BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAYYwDQYJKoZIhvcNAQELBQADggEBACD5IcGP
XKvS9qg0CgEQPFqYavt5c7P+0xxFgiZe+xoG8fUw58yNeK2APtgGPRpxEOGfAlNx
z9HDt4gcyHEE00B3qAVDm49pqNxioFWzNqU2LGfM/HL1QmN6urR7hCOkVCJddvOc
FhFX4nZDuRfaBboDvS5HlK3Pzxddp9hvrJi2bemr8HLqYc3HzmVckgPGSLML6t+h
4LRCXSlQsDgQ1LZ4KHsl4cq7K51N6FOXQBLB5q4lMKhs0VUhCT8Pdsj12+84laCV
c22q6p2mdT9SaernCSRnWazXWisgpjv3H7Ex4S1DCYjJIwn3PUToGFv1r8YRN2/S
O19yVSxxCIf64Sg=
-----END CERTIFICATE-----
`,
];

/** 시험이 견주는 값(SHA-256 지문 · 끝나는 날) — 파일이 바뀌면 여기도 같이 바꿔야 해요 */
export const SUPABASE_ROOT_CA_INFO = [
  { name: "prod-ca-2021", sha256: "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA", notAfter: "2031-04-26" },
  { name: "prod-ca-2025", sha256: "5F:9B:77:95:1A:7A:A1:30:3F:9B:58:EE:A9:BF:A8:9E:35:8C:FD:C1:5F:97:86:FF:10:D4:93:0A:72:2C:9A:E2", notAfter: "2035-09-01" },
];

/** 이 컴퓨터의 DB인가(시험 · 자동 시험) — 암호화 없이 잇는 곳은 여기뿐이에요 */
export function isLocalDbHost(host) {
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

/**
 * DB 주소 → 연결의 ssl 설정(postgres 라이브러리 · Node tls의 설정 그대로).
 * - 이 컴퓨터 = false(암호화 없음)
 * - 그 밖 = 인증서 확인 켬: 믿는 뿌리(Supabase 둘 + Node의 공개 인증 기관) · 서명 · 기한 · 서버 이름까지
 * 주소 모양이 아니면 확인을 켠 쪽으로(닿지 못할 뿐 — 느슨한 쪽으로 떨어지지 않아요).
 */
export function dbSsl(url) {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "";
  }
  if (isLocalDbHost(host)) return false;
  return { ca: [...SUPABASE_ROOT_CAS, ...rootCertificates], rejectUnauthorized: true };
}

/** 인증서 확인에서 난 오류인가(빌드 기록 · 서버 기록에서 까닭을 가를 때) */
export const TLS_VERIFY_CODES = [
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_SIGNATURE_FAILURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
];
