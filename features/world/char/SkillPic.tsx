"use client";
/** 스킬 그림(W7-⑤) — 보기 · (그 캐릭터의 주인만) 넣기 · 바꾸기 · 지우기. 유대 · 스킬창과 캐릭터 보기의 스킬 탭이 같이 써요. 쓸 때 대화방에 같이 떠요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { charPic } from "@/lib/world/char";
import { w_skill_pic } from "@/lib/world/data";
import { DEFAULT_CROP } from "@/lib/media/refs";
import { SHOT_SHAPES, shotOf, shotRatio, type Shot } from "@/lib/world/fit";
import { SHAPE_NAME, WT } from "@/lib/world/text";
import { UT as T } from "@/lib/world/textBond";
import { FitPic } from "../FitPic";
import { Segs } from "../set/parts";
import { useAct } from "../useAct";
import styles from "./char.module.css";

export function SkillPicView({ name, file, fit }: { name: string; file: string | null; fit?: Shot }) {
  return file ? <FitPic file={file} fit={fit} max={200} alt={T.picAlt(name)} /> : null;
}
type Props = { /** 캐릭터 */ id: string; skill: string; name: string; file: string | null; fit?: Shot; onDone?: () => void };
export function SkillPicButtons({ id, skill, name, file, fit, onDone }: Props) {
  const act = useAct();
  const [open, setOpen] = useState<"pick" | "fit" | null>(null);
  const [busy, setBusy] = useState(false);
  const shape = fit?.shape ?? "orig";
  const ratio = shotRatio(fit);
  const put = async (next: { file: string; fit?: Shot } | null, said: string) => {
    setBusy(true);
    await act(() => w_skill_pic(id, skill, next), said);
    onDone?.();
    setBusy(false);
  };
  return (
    <>
      <div className={styles.skillBtns}>
        {file && ratio ? (
          <Button data-k="btn" disabled={busy} onClick={() => setOpen("fit")} data-testid="skill-pic-fit">
            {WT.set.fit}
          </Button>
        ) : null}
        <Button data-k="btn" disabled={busy} onClick={() => setOpen("pick")} data-testid="skill-pic">
          {file ? T.picChange : T.picPut}
        </Button>
        {file ? (
          <Button data-k="btn" disabled={busy} onClick={() => void put(null, T.picGone(name))} data-testid="skill-pic-drop">
            {T.picClear}
          </Button>
        ) : null}
      </div>
      {file ? <Segs label={WT.set.shapeOf(T.picAlt(name))} items={SHOT_SHAPES.map((x) => [x, SHAPE_NAME[x]] as const)} value={shape} off={() => busy} onPick={(x) => x !== shape && void put({ file, fit: shotOf({ shape: x }) }, T.picDone(name))} testId="skill-pic-shape" /> : null}
      <ImagePicker
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open === "fit" ? WT.set.fitTitle(T.picAlt(name)) : T.picAlt(name)}
        slots={[{ key: "skill", label: T.rows.pic, ratio }]}
        value={open === "fit" && file ? { img: { file }, crops: { skill: fit?.crop ?? DEFAULT_CROP } } : null}
        album={false}
        onPick={(v) => {
          setOpen(null);
          const next = charPic(v.img);
          if (next) void put({ file: next.file, fit: shotOf({ shape, crop: v.crops.skill }) }, T.picDone(name));
        }}
      />
    </>
  );
}
