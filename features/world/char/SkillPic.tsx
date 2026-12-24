"use client";
/** 스킬 그림(W7-⑤) — 보기 · (그 캐릭터의 주인만) 넣기 · 바꾸기 · 지우기. 유대 · 스킬창과 캐릭터 보기의 스킬 탭이 같이 써요. 쓸 때 대화방에 같이 떠요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { charPic } from "@/lib/world/char";
import { w_skill_pic } from "@/lib/world/data";
import { UT as T } from "@/lib/world/textBond";
import { useAct } from "../useAct";
import styles from "./char.module.css";

const SLOT = [{ key: "skill", label: T.rows.pic, ratio: null }];
export function SkillPicView({ name, file }: { name: string; file: string | null }) {
  return file ? <CroppedImage img={{ file }} ratio={null} alt={T.picAlt(name)} className={styles.skillPic} /> : null;
}
export function SkillPicButtons({ id, skill, name, file, onDone }: { /** 캐릭터 */ id: string; skill: string; name: string; file: string | null; onDone?: () => void }) {
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const put = async (next: { file: string } | null) => {
    setBusy(true);
    await act(() => w_skill_pic(id, skill, next), next ? T.picDone(name) : T.picGone(name));
    onDone?.();
    setBusy(false);
  };
  return (
    <>
      <div className={styles.skillBtns}>
        <Button data-k="btn" disabled={busy} onClick={() => setOpen(true)} data-testid="skill-pic">
          {file ? T.picChange : T.picPut}
        </Button>
        {file ? (
          <Button data-k="btn" disabled={busy} onClick={() => void put(null)} data-testid="skill-pic-drop">
            {T.picClear}
          </Button>
        ) : null}
      </div>
      <ImagePicker
        open={open}
        onClose={() => setOpen(false)}
        title={T.picAlt(name)}
        slots={SLOT}
        album={false}
        onPick={(v) => {
          setOpen(false);
          const next = charPic(v.img);
          if (next) void put({ file: next.file });
        }}
      />
    </>
  );
}
