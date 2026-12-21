"use client";

/**
 * 로그 묶음 나눠 받기(24 문서 8장 ⑤ · 백엔드 B9 · D10-B9) — 로그 보기 화면이 써요.
 *
 * - 처음에는 get_log이 준 앞쪽 묶음만 있어요. 내려가면(more) 다음 묶음 · 목차의 장으로 가면(upTo) 그 장까지 ·
 *   찾기 · [맨 아래로]는 남은 묶음을 다(all) 받아요(24 문서 8장 ⑤ "처음 찾을 때 나머지 묶음을 받아서 브라우저에서 찾아요").
 * - 받는 일은 하나씩 차례로(겹쳐 부르지 않게 — 같은 묶음을 두 번 받지 않아요). 한 번에 LOG_CHUNK.perCall개까지.
 * - 그 사이 로그를 다시 가져와 판이 바뀌면 문이 "다시 불러와요"(stale)로 답해요 → 화면의 자료를 새로 받아 처음부터.
 * - 그릴 줄은 "빈틈없이 그릴 수 있는 끝"까지만(lib/log/parts.ts visibleLines — 잡담 묶음이 아직 안 왔는데 메인만 앞서 나가지 않게).
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { LOG_CHUNK } from "@/lib/config/limits";
import { get_log_parts, type LogDetail } from "@/lib/data";
import type { LogLine, LogView } from "@/lib/data/log";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { frontierOf, nextKeys, visibleLines } from "@/lib/log/parts";

type Got = { keys: Set<string>; lines: LogLine[] };

export function useLogParts(postId: string, log: LogDetail, chat: LogView["chat"]) {
  const refresh = useRefreshDoors();
  const [got, setGot] = useState<Got>(() => ({ keys: new Set(log.loaded), lines: log.lines }));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // 받는 일을 하나씩 차례로 — 지금까지 받은 묶음은 ref에도(다음 계산이 바로 봐요)
  const have = useRef<Set<string>>(new Set(log.loaded));
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** 조건이 맞을 때까지 다음 묶음을 받아요(opt: budget = 한 번만 · upTo = 그 차례까지) */
  const load = useCallback(
    (opt: { budget?: number; upTo?: number }) => {
      const job = async () => {
        for (;;) {
          const keys = nextKeys(log.parts, have.current, chat, opt);
          if (!keys.length) return;
          setBusy(true);
          const r = await get_log_parts(postId, log.rev, keys);
          if (!r.ok) {
            setBusy(false);
            if (r.error === "blocked" && r.reason === "stale") void refresh();
            else setFailed(true);
            return;
          }
          const more = r.data.parts.flatMap((p) => p.lines);
          for (const p of r.data.parts) have.current.add(p.key);
          setGot((g) => ({ keys: new Set([...g.keys, ...r.data.parts.map((p) => p.key)]), lines: [...g.lines, ...more] }));
          setFailed(false);
          setBusy(false);
          if (opt.upTo === undefined) return; // 내려갈 때는 한 번만
        }
      };
      queue.current = queue.current.then(job, job);
      return queue.current;
    },
    [postId, log.parts, log.rev, chat, refresh],
  );

  const more = useCallback(() => load({ budget: LOG_CHUNK.first }), [load]);
  const upTo = useCallback((ord: number) => load({ upTo: ord }), [load]);
  const all = useCallback(() => load({ upTo: Infinity }), [load]);

  const lines = useMemo(() => visibleLines(got.lines, log.parts, got.keys, log.toc, chat), [got, log.parts, log.toc, chat]);
  const complete = useMemo(() => frontierOf(log.parts, got.keys, chat) === Infinity, [log.parts, got.keys, chat]);
  return { lines, complete, busy, failed, more, upTo, all };
}
