"use client";

/**
 * 가져오기 3단계 — 캐릭터 연결(시안 9-5 · 9-6 ③).
 * 화자마다 얼굴(없으면 [얼굴 올리기]) · 이름 · 줄 수 · 로그 색 · [다음 로그에도 기억] · 역할 여섯 · 이름색 여덟.
 * - 코코포리아 파일 안의 얼굴 그림은 미리보기만(이 브라우저 안) — 가져오기를 끝낼 때 다른 사진처럼 올려서 검사해요.
 * - [HTML 파일에서 얼굴 가져오기](2026-12-15): 올린 로그 파일에 얼굴이 있으면 모두 그 얼굴로 · 없으면(로그 편집 · 얼굴 없는 파일) HTML을 따로 골라
 *   같은 이름의 얼굴만 가져와요(줄은 안 건드림). 캐릭터 하나만 바꾸려면 얼굴 아래 [파일 얼굴로].
 * - [다음 로그에도 기억] = 지금 기억돼 있는가. 끄면 바로 파일 값으로 돌아가고 끝내면 기억을 지워요.
 * - 얼굴은 올린 파일만(앨범에서 고르기 없음 — 로그를 읽는 사람이 그 앨범을 못 볼 수 있어서).
 */

import { useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { LOG_ROLES } from "@/lib/config/keys";
import { LOG_PALETTE } from "@/lib/data/log";
import type { Reach } from "@/lib/data/types";
import type { SpeakerDraft } from "@/lib/log/build";
import { ROLE_LABEL, S3 } from "@/lib/text/log";
import { readOne } from "./StepFiles";
import type { ImportApi } from "./useImport";
import s from "./import.module.css";

/** 화자 얼굴(올린 그림 · 파일 안의 그림 미리보기 · 이름 첫 글자) */
export function CastFace({ sp, size = 36 }: { sp: Pick<SpeakerDraft, "name" | "color" | "face" | "localFace">; size?: number }) {
  const st = { "--c": sp.color, width: size, height: size } as CSSProperties;
  if (sp.face)
    return (
      <span className={s.face} style={st} aria-hidden>
        <CroppedImage img={sp.face.img} ratio={1} crop={sp.face.crop} className={s.faceImg} />
      </span>
    );
  if (sp.localFace)
    return (
      <span className={s.face} style={st} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- 파일 안의 그림 미리보기(data: 주소 · 이 브라우저 안에서만) */}
        <img src={sp.localFace} alt="" className={s.faceImg} />
      </span>
    );
  return (
    <span className={s.face} style={st} data-ini aria-hidden>
      {[...sp.name.replace(/[()\s]/g, "")][0] ?? "?"}
    </span>
  );
}

export function StepCast({ api, reach }: { api: ImportApi; reach: Reach }) {
  const [pick, setPick] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const inFile = Object.keys(api.fileFaces).length;
  /** 1단계에서 올린 로그에 얼굴이 들어 있나 — 없으면(로그 편집 · Roll20 · 붙여넣기) HTML을 따로 골라요 */
  const loaded = inFile > 0 && Object.keys(api.faces).length > 0;
  const fromLoaded = () => {
    const undo = api.applyFaces(api.fileFaces);
    toast.show({ text: S3.fileFacesDone(inFile), onUndo: undo });
  };
  const fromPicked = async (file: File | undefined) => {
    if (!file) return;
    const r = await readOne(file);
    if (typeof r === "string") return toast.show(r);
    const done = api.takeFaceFile(r);
    if (!done) return toast.show(S3.fileFacesNone);
    if (!done.n) return toast.show(S3.fileFacesNoName);
    toast.show({ text: S3.fileFacesDone(done.n), onUndo: done.undo });
  };
  const target = api.speakers.find((x) => x.name === pick) ?? null;
  return (
    <div className={s.stepBody}>
      <div>
        <h3>{S3.head}</h3>
        <p className={s.help}>{S3.help}</p>
      </div>
      {api.recolored.length > 0 && <div className={s.okb}>{S3.recolored(api.recolored)}</div>}
      {api.speakers.length > 0 && (
        <div className={s.row2}>
          <Button onClick={() => (loaded ? fromLoaded() : input.current?.click())}>{S3.fileFaces}</Button>
          <span className={s.help}>{loaded ? S3.fileFacesHelp : S3.fileFacesPick}</span>
          <input ref={input} type="file" accept=".html,.htm,text/html" hidden data-testid="face-file" onChange={(e) => (void fromPicked(e.target.files?.[0]), (e.target.value = ""))} />
        </div>
      )}
      {api.knownCount > 0 && (
        <div className={s.row2}>
          <span className={s.help}>{api.mode === "fix" ? S3.knownFix(api.knownCount) : S3.known(api.knownCount)}</span>
          <Button onClick={api.forgetAll}>{S3.forgetAll}</Button>
        </div>
      )}
      {api.speakers.length === 0 && <p className={s.help}>{S3.none}</p>}
      <div>
        {api.speakers.map((sp) => (
          <div key={sp.name} className={s.spk} data-testid="cast-row">
            <div className={s.fc}>
              <CastFace sp={sp} />
              <button type="button" onClick={() => setPick(sp.name)} aria-label={`${sp.face || sp.localFace ? S3.faceChange : S3.faceUp} · ${sp.name}`}>
                {sp.face || sp.localFace ? S3.faceChange : S3.faceUp}
              </button>
              {sp.fileFace && (sp.face || sp.localFace !== sp.fileFace) && (
                <button type="button" onClick={() => api.applyFaces({ [sp.name]: sp.fileFace! })} aria-label={`${S3.fileFace} · ${sp.name}`}>
                  {S3.fileFace}
                </button>
              )}
            </div>
            <div className={s.spName}>
              <b>{sp.name}</b>
              <span>
                {S3.n(sp.n)} · {S3.orig(sp.orig)}
              </span>
              <button type="button" className={s.rem} aria-pressed={sp.remember} onClick={() => api.setSpeaker(sp.name, { remember: !sp.remember })}>
                <span className={s.bxs} aria-hidden>
                  {sp.remember ? "✓" : ""}
                </span>
                {S3.remember}
              </button>
            </div>
            <div className={s.segs} role="group" aria-label={`${sp.name} 역할`}>
              {LOG_ROLES.map((r) => (
                <button key={r} type="button" className={s.sg} aria-pressed={sp.role === r} onClick={() => api.setSpeaker(sp.name, { role: r })}>
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
            <div className={s.pal} role="group" aria-label={`${sp.name} 이름색`}>
              {LOG_PALETTE.map((c) => (
                <button key={c} type="button" style={{ "--c": c } as CSSProperties} aria-label={S3.color(c)} aria-pressed={sp.color === c} onClick={() => api.setSpeaker(sp.name, { color: c })} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <ImagePicker
        open={!!target}
        onClose={() => setPick(null)}
        title={target ? S3.faceOf(target.name) : S3.faceTitle}
        slots={[{ key: "face", label: S3.faceTitle, ratio: 1 }]}
        value={target?.face ? { img: target.face.img, crops: { face: target.face.crop } } : null}
        album={false}
        reach={reach}
        onPick={(v) => {
          if (target) api.setSpeaker(target.name, { face: { img: v.img, crop: v.crops.face! }, localFace: null });
          setPick(null);
        }}
      />
    </div>
  );
}
