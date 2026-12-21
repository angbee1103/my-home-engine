"use client";

/**
 * 올리기 줄 — 여러 장은 **한 장씩 차례로** 올려요(모바일 사파리 메모리 초과 막기 — CLAUDE.md 4장).
 * 차례(D8 3-2): 형식 · 크기를 먼저 보고(〈사진이 너무 커요〉) → 문에 올릴 자리를 받고 → 저장소에 바로 올리고(진행률)
 * → 문이 진짜 내용을 확인. 확인을 못 받은 파일은 쓸 수 없어요.
 * 지금은 가짜 문이라 "저장소"가 이 브라우저 안(IndexedDB)이에요.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { UPLOAD_MAX } from "@/lib/config/limits";
import { put_file, upload_begin, upload_cancel, upload_finish } from "@/lib/data";
import type { UploadDone } from "@/lib/data/types";
import { acceptableType } from "@/lib/media/sniff";
import type { UploadError } from "@/lib/text/media";

export type UploadItem = {
  key: string;
  name: string;
  bytes: number;
  status: "wait" | "up" | "check" | "done" | "error";
  /** 0 ~ 1 */
  progress: number;
  error?: UploadError;
  result?: UploadDone;
};

/** 올리기 전에 이 기기에서 먼저 보는 것(진짜 검사는 문이 한 번 더) */
export function precheck(file: { type: string; size: number }): UploadError | null {
  if (!acceptableType(file.type)) return "type";
  if (file.size > UPLOAD_MAX.imageBytes) return "too_big";
  return null;
}

let seq = 0;

export function useUploader(onDone?: (item: UploadItem) => void) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const files = useRef(new Map<string, File>());
  const running = useRef(false);
  const alive = useRef(true);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patch = useCallback((key: string, p: Partial<UploadItem>) => {
    if (!alive.current) return;
    setItems((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }, []);

  const runOne = useCallback(
    async (item: UploadItem): Promise<UploadItem> => {
      const file = files.current.get(item.key);
      if (!file) return { ...item, status: "error", error: "failed" };
      patch(item.key, { status: "up", progress: 0 });
      const t = await upload_begin({ name: file.name, type: file.type, bytes: file.size });
      if (!t.ok) {
        const error: UploadError = t.error === "forbidden" ? "login" : t.error === "blocked" ? "too_big" : t.error === "invalid" ? (t.fields?.includes("type") ? "type" : "failed") : "failed";
        return { ...item, status: "error", error };
      }
      const put = await put_file(t.data.put_url, file, (r) => patch(item.key, { progress: r }));
      if (!put.ok) {
        void upload_cancel(t.data.upload_id);
        return { ...item, status: "error", error: "failed" };
      }
      patch(item.key, { status: "check", progress: 1 });
      const fin = await upload_finish(t.data.upload_id);
      if (!fin.ok) return { ...item, status: "error", error: fin.error === "invalid" ? "check" : "failed" };
      return { ...item, status: "done", progress: 1, result: fin.data };
    },
    [patch],
  );

  const pump = useCallback(
    async (queue: UploadItem[]) => {
      if (running.current) return;
      running.current = true;
      try {
        for (const item of queue) {
          if (item.status !== "wait") continue;
          let out: UploadItem;
          try {
            out = await runOne(item);
          } catch {
            out = { ...item, status: "error", error: "failed" };
          }
          files.current.delete(item.key);
          patch(item.key, out);
          if (out.status === "done") onDoneRef.current?.(out);
        }
      } finally {
        running.current = false;
      }
    },
    [patch, runOne],
  );

  /** 파일을 줄에 더하고 차례로 올려요. 미리 걸린 파일은 줄에 오류로만 남아요 */
  const add = useCallback(
    (list: File[] | FileList) => {
      const arr = Array.from(list);
      const next: UploadItem[] = arr.map((f) => {
        const key = `u${++seq}`;
        const err = precheck(f);
        if (!err) files.current.set(key, f);
        return { key, name: f.name, bytes: f.size, status: err ? "error" : "wait", progress: 0, ...(err ? { error: err } : {}) };
      });
      setItems((cur) => [...cur, ...next]);
      void pump(next);
      return next;
    },
    [pump],
  );

  /** 올리기 전에 이 기기에서 걸린 파일(커서 파일 바꾸기 실패 같은 것)을 줄에 오류로만 남겨요 */
  const fail = useCallback((f: { name: string; size: number }, error: UploadError) => {
    setItems((cur) => [...cur, { key: `u${++seq}`, name: f.name, bytes: f.size, status: "error", progress: 0, error }]);
  }, []);

  const clear = useCallback(() => {
    if (!running.current) setItems([]);
  }, []);

  return { items, add, fail, clear, busy: items.some((x) => x.status === "wait" || x.status === "up" || x.status === "check") };
}
