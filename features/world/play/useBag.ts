"use client";
/** 고른 캐릭터의 가방 속(W3-①) — 주인 · GM 쪽일 때만 물어요. 내가 쓴 뒤에는 서버의 답을 그대로 넣고, 남이 나에게 쓴 것은 겉이 바뀌었다는 소식이 오면 한 번 새로 받아요 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { Result } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { w_bag } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { BT } from "@/lib/world/textBag";
import type { BagDone, CharBag, FaceNews } from "@/lib/world/types";

/** 내 행동의 소식이 실시간으로 되돌아오는 데 걸리는 끝 — 넘으면 그 소식은 안 온 것으로 쳐요 */
const ECHO_MS = 10_000;

export function useBag(char: string, see: boolean, turn: number, onNews: (n: FaceNews[]) => void) {
  const toast = useToast();
  const client = useQueryClient();
  const q = useDoor("w_bag", [char], () => w_bag(char), see && char !== "", true);
  const bag: CharBag | null = see && q.data?.ok ? q.data.data : null;
  const [busy, setBusy] = useState(false);
  /** 내 행동 하나마다 같은 소식이 실시간으로 하나 되돌아와요(이미 아는 것) — 그 하나만 건너뛰어요. 둘째부터는 남이 한 일이에요 */
  const echo = useRef(0);
  const { refetch } = q;

  // 남이 나에게 쓴 것(겉의 소식이 왔을 때)
  const seen = useRef({ char, turn });
  const cached = q.data !== undefined;
  useEffect(() => {
    const was = seen.current;
    if (was.char === char && was.turn === turn) return;
    seen.current = { char, turn };
    // 다른 캐릭터로 넘어왔어요 — 앞서 본 것이 남아 있으면 그사이 바뀌었을 수 있어서 새로 받아요
    if (was.char !== char) return void (see && cached && refetch());
    let news = turn - was.turn;
    if (news > 0 && Date.now() < echo.current) {
      echo.current = 0;
      news -= 1;
    }
    if (news > 0 && see) void refetch();
  }, [char, turn, see, cached, refetch]);

  // 펫창(W7-④)은 가방의 것(먹이 · 맡아 둔 펫 · 배고픔)을 같이 보여 줘요 — 가방이 바뀌면 열려 있는 펫창도 새로 받아요
  const had = useRef(bag);
  useEffect(() => {
    if (had.current === bag) return;
    const first = had.current === null || had.current.char !== bag?.char;
    had.current = bag;
    if (!first) void client.invalidateQueries({ predicate: (x) => x.queryKey[2] === "w_pet" && x.queryKey[3] === char });
  }, [bag, char, client]);

  const run = useCallback(
    async (job: () => Promise<Result<BagDone | null>>, done?: string | ((d: BagDone) => string | undefined)): Promise<boolean> => {
      setBusy(true);
      echo.current = Date.now() + ECHO_MS;
      const r = await job().catch(() => null);
      setBusy(false);
      if (r?.ok && r.data) {
        const { bag: next, news, stuck } = r.data;
        client.setQueriesData({ predicate: (x) => x.queryKey[2] === "w_bag" && x.queryKey[3] === char }, { ok: true, data: next });
        onNews(news);
        if (stuck) toast.show(BT.stuck);
        else {
          const say = typeof done === "function" ? done(r.data) : done;
          if (say) toast.show(say);
        }
        return !stuck;
      }
      echo.current = 0;
      if (r?.ok) return void (await refetch()), true; // 이미 된 요청의 답(번호표) — 지금 모습만 새로 받아요
      toast.show(whyText(r && !r.ok ? r.reason : undefined, BT.fail));
      await refetch();
      return false;
    },
    [char, client, onNews, refetch, toast],
  );
  return { bag, busy, run, failed: see && !q.isPending && !q.data?.ok, reload: () => void refetch() };
}
