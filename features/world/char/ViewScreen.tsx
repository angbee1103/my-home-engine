"use client";
/**
 * 캐릭터 보기(시안 10-7/8)의 주소 — 볼 수 없는 캐릭터(남의 기다림 · 거절 · 만드는 중 · 구경이 막힌 세계)는 없는 주소와 같은 화면이에요.
 * 안의 내용(CharPanel)은 대화 화면의 프로필 창과 같은 것이에요.
 */
import { useDoor } from "@/lib/data/useDoor";
import { useDocTitle } from "@/lib/shell/title";
import { w_char_get } from "@/lib/world/data";
import { CT } from "@/lib/world/textChar";
import type { CharView } from "@/lib/world/types";
import { CharPanel } from "./CharPanel";
import { CharGate, Frame } from "./parts";

export function ViewPlace({ boardId, worldId, charId }: { boardId: string; worldId: string; charId: string }) {
  const q = useDoor("w_char_get", [charId], () => w_char_get(charId), true, true);
  if (!q.data) return null;
  if (!q.data.ok) return <CharGate fail={q.data} />;
  const c = q.data.data;
  // 다른 세계의 주소로 연 것은 없는 것처럼
  if (c.world.id !== worldId || c.world.board !== boardId) return <CharGate fail={{ ok: false, error: "notfound" }} />;
  return <View c={c} />;
}

function View({ c }: { c: CharView }) {
  useDocTitle(`${c.name} · ${c.world.name}`);
  return (
    <Frame title={CT.view} boardId={c.world.board} w={c.world} testId="char-view">
      <CharPanel c={c} />
    </Frame>
  );
}
