"use client";

/**
 * 올리기 화면에서 고른 사진들 — 아직 서버에 안 갔어요(이 기기 안에서만). [N장 올리기]를 누르면 그때 한 장씩 올라가요.
 *
 * - 고를 때 이 기기에서 먼저 봐요: 형식 · 크기(F4 precheck — 〈사진이 너무 커요〉) · 사진으로 읽히는지(가로 · 세로를 앎).
 *   걸린 파일은 줄에 넣지 않고 까닭만 알려요. 진짜 검사는 문이 한 번 더 해요(D8 3-2).
 * - 한 번에 ALBUM_UPLOAD_MAX장까지. 넘는 것은 빼고 알려요.
 * - 사진마다: 목록 미리보기 영역(정방형 — 처음은 가운데) · 태그 · 설명.
 * - 화면을 떠나면 이 기기에 만든 미리보기 주소를 돌려줘요(메모리).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { precheck } from "@/components/common/media/useUploader";
import { ALBUM_UPLOAD_MAX } from "@/lib/config/limits";
import { DEFAULT_CROP, type Crop } from "@/lib/media/refs";
import { UPLOAD } from "@/lib/text/album";
import { UPLOAD_ERROR_TEXT } from "@/lib/text/media";

export type LocalPhoto = {
  key: string;
  file: File;
  /** 이 기기 안에서만 쓰는 미리보기 주소 */
  url: string;
  w: number;
  h: number;
  thumb: Crop;
  desc: string;
  tags: string[];
};

let seq = 0;

/** 사진으로 읽히는지 · 가로 세로 — 못 읽으면 null */
function measure(url: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function useLocalPhotos() {
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const set = urls.current;
    return () => {
      for (const u of set) URL.revokeObjectURL(u);
      set.clear();
    };
  }, []);

  /** 파일을 더해요 — 걸린 파일의 까닭 글을 돌려줘요 */
  const add = useCallback(async (list: File[] | FileList, room: number): Promise<string[]> => {
    const problems: string[] = [];
    const ok: LocalPhoto[] = [];
    const files = Array.from(list);
    let cut = 0;
    for (const file of files) {
      const err = precheck(file);
      if (err) {
        problems.push(UPLOAD.rejected(file.name, UPLOAD_ERROR_TEXT[err]));
        continue;
      }
      if (ok.length >= room) {
        cut++;
        continue;
      }
      const url = URL.createObjectURL(file);
      const size = await measure(url);
      if (!size) {
        URL.revokeObjectURL(url);
        problems.push(UPLOAD.rejected(file.name, UPLOAD.unreadable));
        continue;
      }
      urls.current.add(url);
      ok.push({ key: `l${++seq}`, file, url, w: size.w, h: size.h, thumb: { ...DEFAULT_CROP }, desc: "", tags: [] });
    }
    if (cut) problems.push(UPLOAD.cut(cut));
    if (ok.length) setPhotos((cur) => [...cur, ...ok].slice(0, ALBUM_UPLOAD_MAX));
    return problems;
  }, []);

  const remove = useCallback((key: string) => {
    setPhotos((cur) => {
      const gone = cur.find((p) => p.key === key);
      if (gone) {
        URL.revokeObjectURL(gone.url);
        urls.current.delete(gone.url);
      }
      return cur.filter((p) => p.key !== key);
    });
  }, []);

  const patch = useCallback((key: string, p: Partial<LocalPhoto>) => {
    setPhotos((cur) => cur.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }, []);

  /** from 자리의 사진을 to 자리로 */
  const move = useCallback((from: number, to: number) => {
    setPhotos((cur) => {
      if (from === to || from < 0 || to < 0 || from >= cur.length || to >= cur.length) return cur;
      const next = [...cur];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x!);
      return next;
    });
  }, []);

  const addTagsToAll = useCallback((tags: string[]) => {
    setPhotos((cur) => cur.map((x) => ({ ...x, tags: [...new Set([...x.tags, ...tags])] })));
  }, []);

  const clear = useCallback(() => {
    setPhotos((cur) => {
      for (const p of cur) {
        URL.revokeObjectURL(p.url);
        urls.current.delete(p.url);
      }
      return [];
    });
  }, []);

  return { photos, add, remove, patch, move, addTagsToAll, clear };
}
