/**
 * 진짜 눈(사진 · 영상 겹치기) 올리기 — 사진이면 그림 올리기 세 걸음, 영상(mp4 · webm)이면 F12 ② uploadVideo(30MB · 1분).
 * 올린 파일은 아직 아무 데도 안 붙은 내 파일이고, 테마에 저장할 때 문이 꾸밈 그림(공개 통)으로 옮겨요.
 */

import { precheck } from "@/components/common/media/useUploader";
import { uploadVideo } from "@/components/common/media/video";
import { put_file, upload_begin, upload_finish } from "@/lib/data";
import { videoMimeOf } from "@/lib/media/sniff";
import { EFFECTS } from "@/lib/text/effects";

export async function uploadImageOrVideo(file: File): Promise<{ file: string } | { err: string }> {
  if (videoMimeOf(file.type, file.name)) {
    const v = await uploadVideo(file);
    if ("err" in v) return v;
    return "file" in v.ref ? { file: v.ref.file } : { err: EFFECTS.ovlFail };
  }
  if (precheck(file)) return { err: EFFECTS.ovlBad };
  const t = await upload_begin({ name: file.name, type: file.type, bytes: file.size });
  if (!t.ok) return { err: EFFECTS.ovlBad };
  const put = await put_file(t.data.put_url, file);
  if (!put.ok) return { err: EFFECTS.ovlFail };
  const fin = await upload_finish(t.data.upload_id);
  if (!fin.ok || !("file" in fin.data.ref)) return { err: EFFECTS.ovlBad };
  return { file: fin.data.ref.file };
}
