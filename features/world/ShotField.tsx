"use client";
/** 그림 한 장 + 어떻게 보일지(확정 2026-12-30 "모든 그림에") — 모양 고르기(자리가 정해진 그림이면 없음) · [맞추기]는 홈의 그림 넣기 창 그대로 */
import { DEFAULT_CROP } from "@/lib/media/refs";
import { SHOT_SHAPES, shotOf, shotRatio, type Frame, type Shot, type ShotShape } from "@/lib/world/fit";
import type { Raw } from "@/lib/world/lists/spec";
import { SHAPE_NAME, WT } from "@/lib/world/text";
import { PicField, Segs } from "./set/parts";
import world from "./world.module.css";

/** 그림과 그 옆의 맞춤을 같이 넣어요 — 맞춤이 없으면 칸도 없어요(keep = 줄의 바뀐 칸만 만들 때 · 지울 칸을 undefined로) */
export function withFit(d: Raw, k: string, file: string | null, fit: Shot | undefined, keep = false): Raw {
  const { [`${k}_fit`]: _was, ...rest } = d;
  void _was;
  return { ...rest, [k]: file, ...(fit || keep ? { [`${k}_fit`]: fit } : {}) };
}

type Props = { label: string; hint?: string; empty?: string; file: string | null; fit: unknown; frame?: Frame; set: (file: string | null, fit: Shot | undefined) => void; testId: string };
export function ShotField({ label, hint = "", empty, file, fit: raw, frame = "free", set, testId }: Props) {
  const fit = shotOf(raw, frame);
  const shape: ShotShape = frame === "free" ? (fit?.shape ?? "orig") : frame;
  const S = WT.set;
  return (
    <>
      <PicField
        label={label}
        empty={empty}
        hint={hint}
        value={file ? { file } : null}
        slots={[{ key: "pic", label, ratio: shotRatio(fit, frame) }]}
        crops={{ pic: fit?.crop ?? DEFAULT_CROP }}
        onPick={(img, crops) => "file" in img && set(img.file, shotOf({ shape, crop: crops.pic }, frame))}
        onDrop={() => set(null, undefined)}
        testId={testId}
      />
      {file && frame === "free" ? (
        <>
          <Segs label={S.shapeOf(label)} items={SHOT_SHAPES.map((x) => [x, SHAPE_NAME[x]] as const)} value={shape} onPick={(x) => x !== shape && set(file, shotOf({ shape: x }))} testId={`${testId}-shape`} />
          {shape === "orig" ? <p className={world.small}>{S.shapeOrig}</p> : null}
        </>
      ) : null}
    </>
  );
}
