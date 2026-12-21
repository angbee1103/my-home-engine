"use client";

/**
 * 메모 타래 화면(시안 4-1 PC 가운데 판 · 4-2 모바일 · D4 4-3).
 *
 * 위에서부터: 판 이름 "메모 · #태그 · 공개 범위" · "← 메모 목록" · "메모 N개" · 제목과 타래 버튼(ThreadHead) ·
 * 낱장들(EntryCard · 트위터 타래처럼 아래로) · "새로 이어진 메모 N개 ↓" · 이어 쓰는 칸.
 *
 * - 이어 쓰는 칸 = 그 게시판에 쓸 수 있는 사람(memo.append). 완결된 타래는 칸이 보이되 막혀요 + 까닭(D4 11장 6번).
 * - [메모 잇기] · Ctrl+Enter → 칸이 비워지고 새 낱장으로 내려가요 + 〈새로 이어진 메모로 내려갔어요〉.
 * - "새" = 마지막으로 본 뒤 남이 이은 낱장(seen.ts — 승인된 사람은 사람마다 서버에 · 손님 쪽은 이 기기에) — 열면 본 것으로 적어요.
 * - `?entry=`로 열면 그 낱장으로 내려가 잠깐 표시해요. 지워진 낱장이면 타래 맨 위 + 한 줄 알림(D4 15장 D).
 * - 폰에서 쓰는 동안 이어 쓰는 칸은 자판 위 [B] 줄 바로 위에 붙어요(CSS · 2026-12-06) — 위 메모를 올려 보면서 쓰게.
 *   칸 높이를 html의 `--compose-h`로 재어 두고, 그동안 타래 아래에 그만큼 자리를 두고 알림도 칸 위로 띄워요.
 */

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReasonLine } from "@/components/common/Blocked";
import { useQueryParam } from "@/components/common/list/useListQuery";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Button } from "@/components/common/Button";
import { isOk } from "@/lib/auth/can";
import { list_memo_entries, memo_append, type BoardItem, type MemoEntryItem, type PostDetail } from "@/lib/data";
import { readMemo } from "@/lib/data/memo";
import { postTargetOf } from "@/lib/data/targets";
import { reachOf } from "@/lib/media/reach";
import type { ImageRef } from "@/lib/media/refs";
import { isEmptyBlocks, type Blocks } from "@/lib/richtext/blocks";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { COMPOSE, memoFailText, THREAD } from "@/lib/text/memo";
import { EntryCard } from "./EntryCard";
import { EntryFields } from "./EntryFields";
import { memoListHref } from "./nav";
import { useMarkSeen, useSeen } from "./seen";
import { ThreadHead } from "./ThreadHead";
import styles from "./memo.module.css";
import { scrollMotion } from "@/lib/shell/motion";

type Props = { board: BoardItem; thread: PostDetail; onLeave: () => void };

export function ThreadView({ board, thread, onLeave }: Props) {
  const router = useRouter();
  const ask = useCan();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const entryParam = useQueryParam("entry");
  const q = useDoor<MemoEntryItem[]>("list_memo_entries", [thread.id], () => list_memo_entries(thread.id));
  const entries = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const t = postTargetOf(thread, board);
  const append = ask("memo.append", t);

  // "새" — 처음 받은 때의 "본 곳"을 붙잡아 두고(그 뒤로 본 것으로 적어도 이번에는 새 표시가 남게)
  const seenOf = useSeen();
  const markSeen = useMarkSeen();
  const serverSeen = thread.memo?.seen; // 승인된 사람이면 문이 실어 준 본 곳(없으면 손님 쪽 — 이 기기)
  const [seenBefore, setSeenBefore] = useState<string | null | undefined>(undefined);
  const [jumped, setJumped] = useState(false);
  if (q.data?.ok && seenBefore === undefined) setSeenBefore(seenOf(thread.id, serverSeen));
  useEffect(() => {
    const last = entries.at(-1);
    if (last && seenBefore !== undefined) markSeen(thread.id, last.created_at, serverSeen);
  }, [entries, seenBefore, thread.id, markSeen, serverSeen]);
  const isFresh = (e: MemoEntryItem) => !!seenBefore && e.created_at > seenBefore && (e.author_id === null || e.author_id !== me.id);
  const freshList = entries.filter(isFresh);

  // 이어 쓰는 칸
  const [body, setBody] = useState<Blocks | null>(null);
  const [photos, setPhotos] = useState<ImageRef[]>([]);
  const [bg, setBg] = useState<string | null | undefined>(undefined);
  const [editorKey, setEditorKey] = useState(0);
  const [busy, setBusy] = useState(false);
  // 바탕의 처음 값 = 이 타래에서 내가 마지막으로 쓴 낱장의 바탕(시안 4-1 "작성자 기본 바탕"의 뜻을 이 타래 안에서)
  const myLastBg = useMemo(() => [...entries].reverse().find((e) => me.id !== null && e.author_id === me.id)?.bg ?? null, [entries, me.id]);
  const curBg = bg === undefined ? myLastBg : bg;

  const boxRef = useRef<HTMLDivElement>(null);
  const composeRef = useRef<HTMLDivElement>(null);
  const canWrite = append.result === "ok";
  useEffect(() => {
    const el = composeRef.current;
    const html = document.documentElement;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => html.style.setProperty("--compose-h", `${Math.ceil(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      html.style.removeProperty("--compose-h");
    };
  }, [canWrite]);
  const scrollTo = (id: string, flash = false) => {
    const el = boxRef.current?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: narrow ? "center" : "nearest", behavior: scrollMotion() });
    if (flash) {
      el.dataset.flash = "1";
      window.setTimeout(() => delete el.dataset.flash, 2000);
    }
  };

  // ?entry= — 그 낱장으로(한 번만)
  const entryDone = useRef<string | null>(null);
  useEffect(() => {
    if (!entryParam || !q.data?.ok || entryDone.current === entryParam) return;
    entryDone.current = entryParam;
    if (entries.some((e) => e.id === entryParam)) window.setTimeout(() => scrollTo(entryParam, true), 50);
    else {
      boxRef.current?.scrollTo({ top: 0 });
      toast.show(THREAD.entryGone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 주소의 낱장 번호가 바뀌었을 때 한 번만
  }, [entryParam, q.data]);

  async function submit() {
    if (busy || !isOk(append)) return;
    if ((!body || isEmptyBlocks(body)) && photos.length === 0) {
      toast.show(COMPOSE.empty);
      return;
    }
    setBusy(true);
    const res = await guard(() => memo_append(thread.id, { body: body ?? { v: 1, blocks: [] }, photos, bg: curBg }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      toast.show(memoFailText(res));
      return;
    }
    setBody(null);
    setPhotos([]);
    setEditorKey((k) => k + 1);
    await refresh();
    window.setTimeout(() => scrollTo(res.data.id), 30);
    toast.show(COMPOSE.added);
  }

  const reach = reachOf(board.view, thread.vis);
  return (
    <main className={styles.threadPage} data-testid="memo-thread">
      <section className={styles.thread} aria-label={thread.title}>
        <ThreadHead
          board={board}
          thread={thread}
          count={entries.length}
          narrow={narrow}
          onLeave={() => {
            onLeave();
          }}
          onBack={() => router.push(memoListHref(board.id))}
        />

        <div ref={boxRef} className={styles.entries} data-testid="memo-entries">
          {!q.data ? (
            <p className={styles.loading} role="status">
              불러오는 중…
            </p>
          ) : (
            entries.map((e) => <EntryCard key={e.id} entry={e} board={board} thread={thread} fresh={isFresh(e)} narrow={narrow} onLeave={onLeave} />)
          )}
          {freshList.length > 0 && !jumped && (
            <button
              type="button"
              className={styles.jump}
              onClick={() => {
                setJumped(true);
                scrollTo(freshList[0]!.id, true);
                toast.show(THREAD.jumped);
              }}
            >
              {THREAD.jump(freshList.length)}
            </button>
          )}
        </div>

        {append.result === "ok" && (
          <div ref={composeRef} className={styles.compose} data-testid="memo-compose">
            <EntryFields
              editorKey={editorKey}
              initial={null}
              onBody={setBody}
              photos={photos}
              onPhotos={setPhotos}
              bg={curBg}
              onBg={setBg}
              reach={reach}
              label={COMPOSE.label}
              placeholder={narrow ? COMPOSE.placeholderShort : COMPOSE.placeholder}
              onSubmit={() => void submit()}
              compact={narrow}
              align={readMemo(thread.data).align}
              testId="memo-compose-fields"
            />
            <div className={styles.composeEnd}>
              <span className={styles.hint}>{COMPOSE.hint}</span>
              {/* 누르는 순간 글 칸의 초점을 뺏지 않아요 — 폰에서 글자 꾸미기 줄이 내려가며 단추가 밀려 헛누르는 일이 없게(자판도 그대로 · 이어서 또 쓰기 좋게) */}
              <Button tone="solid" onMouseDown={(e) => e.preventDefault()} onClick={() => void submit()} disabled={busy} className={styles.addBtn}>
                {narrow ? COMPOSE.submitShort : COMPOSE.submit}
              </Button>
            </div>
          </div>
        )}
        {append.result === "blocked" && (
          <div className={styles.composeBlocked} data-testid="memo-compose-blocked" aria-disabled="true">
            <ReasonLine reason={append.reason} />
          </div>
        )}
      </section>
    </main>
  );
}
