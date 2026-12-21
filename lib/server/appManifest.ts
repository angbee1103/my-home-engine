import "server-only";
import { revalidatePath } from "next/cache";
import type { DoorCtx } from "./door";

/**
 * 웹 앱 설명서(app/manifest.ts)를 **바로** 새로 만들게 해요(확정 2026-12-15 — 정답지 Z40).
 *
 * 왜 있나: 설명서는 요청마다 DB에 묻지 않으려고 만들어 둔 것을 내줘요(10분 ISR). 그런데 ISR은 시간이 지나도 **다음에 온 한 사람에게는
 * 옛것을 주고** 그 뒤에 새로 만들어요. 배포할 때(홈을 설치하기 전) 만들어진 설명서는 엔진 이름 · 엔진 아이콘이라, 설치를 막 마친 홈을
 * 폰에 앱으로 깔면 홈 이름이 아니라 엔진 이름으로 깔렸어요(깐 앱은 기기가 이름 · 아이콘을 따로 들고 있어서 저절로 안 바뀜).
 * → 설명서에 실리는 것(홈 이름 · 앱 이름 · 홈 화면 아이콘 · 로고 그림 · 대표 테마의 포인트 색)을 바꾸는 문이 저장을 마친 뒤 이것을 불러요.
 *
 * 부르는 문: setup_create · home_update · theme_set_main · theme_update(색을 바꿀 때) · backup_import · backup_restore.
 * 실패해도 문의 답은 그대로예요(서버 기록에 한 줄 — 그때는 전처럼 10분 뒤).
 */
export const MANIFEST_PATH = "/manifest.webmanifest";

// 시험(vitest)은 Next 밖에서 문을 불러서 처음에 꺼 둬요 — 불렸는지 보는 시험만 끼워요
let mark: (path: string) => void = process.env.VITEST ? () => {} : (path) => revalidatePath(path);
export function _setManifestMarkForTests(fn: ((path: string) => void) | null): void {
  mark = fn ?? (() => {});
}

export function refreshAppManifest(ctx: Pick<DoorCtx, "afterCommit">): void {
  ctx.afterCommit(async () => {
    mark(MANIFEST_PATH);
  });
}
