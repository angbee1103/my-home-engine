"use client";
/** 사진 · 영상 보내기(시안 10-9 더 보기) — 사진 여러 장(MSG_PHOTOS까지) 또는 영상 하나 + 같이 보낼 글. 올린 파일은 보낼 때 그 글에 붙어요(안 보내고 닫으면 하루 안에 지워져요) */
import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { PhotoChips } from "@/components/common/media/PhotoChips";
import { UploadList } from "@/components/common/media/UploadList";
import { useUploader } from "@/components/common/media/useUploader";
import { VIDEO_ACCEPT, uploadVideo, videoNote } from "@/components/common/media/video";
import { Icon } from "@/components/icons/Icon";
import { IMG_TYPES } from "@/lib/config/limits";
import { MSG_PHOTOS } from "@/lib/world/limits";
import { tooLong } from "@/lib/world/play";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import type { LineMedia } from "@/lib/world/types";
import world from "../world.module.css";
import lines from "./lines.module.css";
import styles from "./play.module.css";

type Props = { who: string; onClose: () => void; onSend: (media: LineMedia[], text: string) => Promise<boolean> };

export function PhotoSay({ who, onClose, onSend }: Props) {
  const [list, setList] = useState<LineMedia[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "video" | "send">("");
  const pic = useRef<HTMLInputElement>(null);
  const vid = useRef<HTMLInputElement>(null);
  const up = useUploader((item) => {
    const r = item.result;
    if (r && "file" in r.ref) {
      const { file } = r.ref;
      setList((a) => [...a.filter((m) => m.t === "img"), { t: "img" as const, file, w: r.w, h: r.h }].slice(0, MSG_PHOTOS));
    }
  });
  const video = list.some((m) => m.t === "video");
  const room = video ? 0 : MSG_PHOTOS - list.length;
  const working = up.busy || busy !== "";
  const photos = (files: FileList | null) => {
    if (!files?.length || working) return;
    const all = Array.from(files);
    const take = all.slice(0, room);
    setNote(take.length < all.length ? PT.photoCut(take.length) : "");
    up.clear();
    if (take.length) up.add(take);
  };
  const clip = async (file: File | undefined) => {
    if (!file || working) return;
    setNote("");
    setBusy("video");
    const r = await uploadVideo(file).catch(() => ({ err: PT.sendFail }));
    setBusy("");
    if ("err" in r) return setNote(r.err);
    if ("file" in r.ref) setList([{ t: "video", file: r.ref.file, w: r.w, h: r.h }]);
  };
  const go = async () => {
    if (!list.length) return setNote(PT.photoNeed);
    if (tooLong(text)) return setNote(PT.tooLong);
    setNote("");
    setBusy("send");
    if (await onSend(list, text.replace(/\s+$/, ""))) onClose();
    else setBusy("");
  };
  return (
    <Dialog
      open
      onClose={onClose}
      keepOnOutside={list.length > 0 || working || text !== ""}
      title={`${PT.photo} · ${who}`}
      testId="photo-say"
      footer={
        <>
          <Button onClick={onClose}>{WT.close}</Button>
          <Button tone="solid" disabled={working || !list.length} onClick={() => void go()} data-testid="photo-send">
            {busy === "send" ? PT.sending : PT.send}
          </Button>
        </>
      }
    >
      <p className={world.small}>{PT.photoHelp}</p>
      <div className={lines.pickRow}>
        <Button disabled={working || room <= 0} onClick={() => pic.current?.click()}>
          <Icon name="image" size={18} /> {PT.photoPick}
        </Button>
        <Button disabled={working || list.length > 0} onClick={() => vid.current?.click()}>
          <Icon name="video" size={18} /> {PT.videoPick}
        </Button>
        <input ref={pic} type="file" accept={IMG_TYPES.join(",")} multiple hidden onChange={(e) => (photos(e.target.files), (e.target.value = ""))} data-testid="photo-file" />
        <input ref={vid} type="file" accept={VIDEO_ACCEPT} hidden onChange={(e) => (void clip(e.target.files?.[0]), (e.target.value = ""))} data-testid="video-file" />
      </div>
      <p className={world.small}>{videoNote()}</p>
      <UploadList items={up.items} brief />
      {busy === "video" ? <p role="status">{PT.videoUp}</p> : null}
      {video ? (
        <div className={lines.pickRow}>
          <span>
            <Icon name="check" size={16} /> {PT.videoReady}
          </span>
          <Button onClick={() => setList([])}>{PT.videoDrop}</Button>
        </div>
      ) : list.length ? (
        <PhotoChips imgs={list.map((m) => ({ file: m.file }))} onChange={(order) => setList(order.map((i) => list[i]!))} />
      ) : null}
      <label className={styles.lab}>
        {PT.photoText}
        <textarea className={styles.area} rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="photo-text" />
      </label>
      {note ? (
        <p className={styles.bad} role="alert">
          {note}
        </p>
      ) : null}
    </Dialog>
  );
}
