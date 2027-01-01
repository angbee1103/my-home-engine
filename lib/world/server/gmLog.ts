import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import type { GmLogWhat } from "../keys";

/** 손댄 기록 한 줄(W2-③ · W9-⑤) — 그 일을 한 거래 안에서만 불러서, 일이 안 되면 이 줄도 없어요. 지운 글의 내용은 안 적어요. 보는 화면은 GM 도구(doors/toolLog.ts) */
export async function gmLog(tx: Tx, world: string, actor: string | null, at: Date, what: GmLogWhat, data: Record<string, unknown>): Promise<void> {
  await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${world}, ${at}::timestamptz, ${actor}, ${what}, ${tx.json(data as never)})`;
}
