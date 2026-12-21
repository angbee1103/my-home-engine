import "server-only";
import type { DoorCtx } from "../door";
import { tmpKey } from "./keys";

/**
 * 멤버를 지우기(탈퇴 · 내보내기) **바로 전에** — 그 사람의 올리는 중 · 올리다 만 기록(uploading)을 지워요(고침 2026-12-17).
 *
 * 왜: 멤버 줄을 지우면 파일의 주인 칸이 비는데, "올리는 중인 파일에는 주인이 있어야 한다"는 DB 규칙(0005)에 걸려서
 *   사진을 올리다 만 사람은 그 기록이 치워질 때까지(TEMP_KEEP) 탈퇴도 내보내기도 서버 오류로 안 됐어요.
 * 멤버 줄을 먼저 잠가요 — 같은 순간에 시작하던 올리기는 먼저 끝나서 여기서 같이 지워지거나, 기다렸다가 없는 사람이라 거절돼요.
 * 글 · 꾸밈에 붙은 파일은 건드리지 않아요(글은 남아요 — D2 2-6). 저장소 임시 자리의 파일은 저장이 끝난 뒤 지워요.
 */
export async function dropOpenUploads(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, memberId: string): Promise<void> {
  await ctx.tx`select 1 from app.members where id = ${memberId} for update`;
  const gone = (await ctx.tx`delete from app.files where owner_id = ${memberId} and state = 'uploading' returning id`) as unknown as { id: string }[];
  const keys = gone.flatMap((r) => tmpKey(r.id) ?? []);
  if (!keys.length) return;
  const store = ctx.store();
  ctx.afterCommit(async () => {
    for (const k of keys) await store.remove(k.bucket, [k.key]).catch(() => undefined); // 못 지운 것은 "떠도는 파일" 정리가 찾아요
  });
}
