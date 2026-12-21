"use client";
/** 세계의 플레이 화면 주소(시안 10-9 PC · 10-10 폰) — 들어갈 수 없는 세계(준비 중 · 구경 안 됨 · 없음)는 모두 없는 주소와 같은 화면이에요 */
import "../fonts";
import { Button } from "@/components/common/Button";
import { useDoor, useSessionVersion } from "@/lib/data/useDoor";
import { useDocTitle } from "@/lib/shell/title";
import { w_play } from "@/lib/world/data";
import { PT } from "@/lib/world/textPlay";
import { CharGate } from "../char/parts";
import { PlayScreen } from "./PlayScreen";
import styles from "./play.module.css";

export function PlayPlace({ boardId, worldId }: { boardId: string; worldId: string }) {
  const version = useSessionVersion();
  const q = useDoor("w_play", [worldId], () => w_play(worldId), true, true);
  useDocTitle(q.data?.ok ? q.data.data.world.name : "");
  if (!q.data)
    return q.isError ? (
      <main className={styles.fail}>
        <p>{PT.loadFail}</p>
        <Button onClick={() => void q.refetch()}>{PT.retry}</Button>
      </main>
    ) : null;
  if (!q.data.ok) return <CharGate fail={q.data} />;
  // 다른 게시판의 주소로 연 것은 없는 것처럼
  if (q.data.data.world.board !== boardId) return <CharGate fail={{ ok: false, error: "notfound" }} />;
  // 보는 사람이 바뀌면 들고 있던 글까지 새로(X1-80)
  return <PlayScreen key={`${version}:${worldId}`} v={q.data.data} reload={() => q.refetch().then(() => undefined)} />;
}
