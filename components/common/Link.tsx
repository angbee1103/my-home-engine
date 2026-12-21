import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * 홈 안의 링크 하나(B16 · 확정 2026-12-14 · D10-B16 "미리 받기 끄기").
 *
 * Next의 Link는 화면에 보이는 링크의 다음 화면을 **누르기 전에 미리 받아요**(prefetch). 홈 하나를 열 때 누르지도 않은 게시판 화면을
 * 20개쯤 받아서, 진짜 서버로 재 보니 Vercel 요청 수(한 달 100만 번 한도)의 절반이 이것이었어요(D10-B16 한 달 계산표).
 * 그래서 이 홈의 링크는 처음 값을 "미리 받지 않음"으로 해요 — 누르는 순간 그 화면만 받아요. 화면 모양 · 옮기는 법은 그대로예요.
 * `next/link`를 바로 쓰지 말고 이것을 써요(tests/unit/link-prefetch.test.ts가 막아요).
 */
export default function Link({ prefetch = false, ...rest }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...rest} />;
}
