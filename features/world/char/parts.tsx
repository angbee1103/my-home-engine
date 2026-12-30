"use client";
/** 캐릭터 화면이 같이 쓰는 조각 — 머리줄 · 얼굴 · 막대 · 내용 한 장(미리보기와 보기가 같은 모양 · 시안 card()) */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import Link from "@/components/common/Link";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { Icon } from "@/components/icons/Icon";
import type { Fail } from "@/lib/data/types";
import { RULE_LIMITS as R } from "@/lib/world/limits";
import type { CharRules } from "@/lib/world/rules";
import { useCursorAt } from "@/lib/shell/cursorRest";
import type { WorldDesign } from "@/lib/world/design";
import { CT } from "@/lib/world/textChar";
import { WT } from "@/lib/world/text";
import { charPic, type CharPic } from "@/lib/world/char";
import type { Scores, SkillReq } from "@/lib/world/types";
import { introHref } from "../ToList";
import { WorldOff } from "../WorldOff";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import styles from "./char.module.css";

/** 문이 막았을 때 — 세계형이 꺼졌으면 안내 · 그 밖에는 모두 "없는 것처럼"(왜 못 보는지 말하지 않아요) */
export function CharGate({ fail }: { fail: Fail }) {
  if (fail.error === "blocked" && fail.reason === "world_off") return <WorldOff />;
  return (
    <main>
      <DoorGate error={fail.error === "forbidden" ? "forbidden" : "notfound"} />
    </main>
  );
}

export function Frame({ title, boardId, w, children, testId }: { title: string; boardId: string; w: { id: string; name: string; design: WorldDesign }; children: ReactNode; testId: string }) {
  useCursorAt(w.design.cur.at === "home" ? "home" : "rest");
  return (
    <main className={`${styles.place} ${world.themed}`} style={themedStyle(w.design)} data-testid={testId}>
      <header className={styles.head}>
        <Link href={introHref(boardId, w.id)} className={styles.back} aria-label={CT.back}>
          <Icon name="arrowLeft" size={20} />
        </Link>
        <h1>{title}</h1>
        <span className={styles.chip}>{w.name}</span>
      </header>
      {children}
    </main>
  );
}

/** 사진(맞춘 모양대로 · 없으면 이름 첫 글자) */
export function Face({ name, pic, small }: { name: string; pic: CharPic | null; small?: boolean }) {
  const alt = CT.picAlt(name || CT.name);
  return (
    <span className={styles.face} data-small={small ? "1" : undefined} data-pic={pic ? "1" : undefined}>
      {pic ? <CroppedImage img={{ file: pic.file }} ratio={1} crop={pic.crop} alt={alt} className={styles.facePic} /> : <b aria-hidden="true">{[...(name.trim() || "?")][0]}</b>}
    </span>
  );
}

/** 누를 수 있는 사진 — 프로필 창이나 원본이 열려요. 작은 사진도 누르는 자리는 44px */
export function FaceButton({ name, pic, small, label, onOpen }: { name: string; pic: CharPic | null; small?: boolean; label: string; onOpen: () => void }) {
  return (
    <button type="button" className={styles.faceBtn} aria-label={label} title={label} onClick={onOpen} data-testid="face-open">
      <Face name={name} pic={pic} small={small} />
    </button>
  );
}

const SLOT = [{ key: "face", label: CT.pic, ratio: 1 }];
/** 사진 넣기 · 바꾸기 / 맞추기(확대 · 좌우 · 위아래 — 홈의 그림 넣기 창 그대로) / 지우기. 만들기와 보기가 같이 써요 */
export function CharPicButtons({ pic, onPick }: { pic: CharPic | null; onPick: (pic: CharPic | null, how: "pick" | "fit" | "drop") => void }) {
  const [open, setOpen] = useState<"pick" | "fit" | null>(null);
  return (
    <>
      <div className={world.btns}>
        <Button onClick={() => setOpen("pick")} data-testid="char-pic">
          {pic ? CT.picChange : CT.picAdd}
        </Button>
        {pic ? (
          <Button onClick={() => setOpen("fit")} data-testid="char-pic-fit">
            {CT.picFit}
          </Button>
        ) : null}
        {pic ? <Button onClick={() => onPick(null, "drop")}>{CT.picDrop}</Button> : null}
      </div>
      <ImagePicker
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open === "fit" ? WT.set.fitTitle(CT.pic) : CT.pic}
        slots={SLOT}
        value={open === "fit" && pic ? { img: { file: pic.file }, crops: pic.crop ? { face: pic.crop } : {} } : null}
        album={false}
        onPick={(v) => {
          const next = charPic({ ...v.img, crop: v.crops.face });
          if (next) onPick(next, next.file === pic?.file ? "fit" : "pick");
          setOpen(null);
        }}
      />
    </>
  );
}

export type CharBody = { profile: Record<string, string>; stats: Scores; traits: Scores; skill: SkillReq | null };

export function ProfileRows({ v, rules }: { v: CharBody; rules: CharRules }) {
  const rows = rules.pf.filter((f) => v.profile[f.id]);
  if (!rows.length) return <p className={world.small}>{CT.noPf}</p>;
  return (
    <dl className={styles.rows}>
      {rows.map((f) => (
        <div key={f.id} data-ml={f.ml ? "1" : undefined}>
          <dt>{f.n}</dt>
          <dd>{v.profile[f.id]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StatRows({ v, rules }: { v: CharBody; rules: CharRules }) {
  const up = rules.traits.filter((t) => (v.traits[t.id] ?? R.trait.min) > R.trait.min);
  return (
    <>
      <h3>{CT.stat}</h3>
      <ul className={styles.bars}>
        {rules.stats.map((s) => (
          <li key={s.id}>
            <span>
              <b>{s.n}</b>
              {s.d ? <small>{s.d}</small> : null}
            </span>
            <i aria-hidden="true">
              <i style={{ width: `${((v.stats[s.id] ?? 0) / R.stat.max) * 100}%` }} />
            </i>
            <em>{v.stats[s.id]}</em>
          </li>
        ))}
      </ul>
      {rules.traits.length ? (
        <>
          <h3>{CT.trait}</h3>
          {up.length ? (
            <ul className={styles.bars}>
              {up.map((t) => (
                <li key={t.id}>
                  <span>
                    <b>{t.n}</b>
                    {t.d ? <small>{t.d}</small> : null}
                  </span>
                  <em>{v.traits[t.id]}</em>
                </li>
              ))}
            </ul>
          ) : null}
          <p className={world.small}>{CT.traitRest}</p>
        </>
      ) : null}
    </>
  );
}

export function SkillRow({ v }: { v: CharBody }) {
  return v.skill?.n ? (
    <div className={styles.skill}>
      <b>{v.skill.n}</b>
      <p>{v.skill.d}</p>
    </div>
  ) : (
    <p className={world.small}>{CT.noSkill}</p>
  );
}
