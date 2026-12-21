"use client";

import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { SAVE_FAILED } from "@/lib/text/login";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { DraftBanner } from "@/components/common/DraftBanner";
import { VisibilityField, defaultVis } from "@/components/common/VisibilityField";
import { replaceQuery } from "@/components/common/list/useListQuery";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDraft } from "@/components/common/useDraft";
import type { Visibility } from "@/lib/config/keys";
import { post_create, post_update, type BoardItem, type PostItem } from "@/lib/data";
import type { ListKind } from "@/lib/data/sort";
import { boardTargetOf } from "@/lib/data/targets";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { stampText } from "@/lib/text/date";
import { VIS_FIELD } from "@/lib/text/list";
import styles from "./check.module.css";

/** 본문에서 글자만(확인용 — 서식 글은 F4) */
function plainBody(p: PostItem): string {
  const d = p.data as { body?: { blocks?: { c?: { text?: string }[] }[] }; memo?: unknown };
  if (d.body?.blocks) return d.body.blocks.map((b) => (b.c ?? []).map((c) => c.text ?? "").join("")).join("\n");
  return typeof d.memo === "string" ? d.memo : "";
}

const FIELD_NAME: Record<string, string> = { title: "제목", body: "본문", tags: "태그", vis: "공개 범위", password: "글 비밀번호" };

type Fields = { title: string; tags: string; body: string; vis: Visibility };

export function DevWriter({ board, post, kind: k }: { board: BoardItem; post: PostItem | null; kind?: ListKind }) {
  const kind = k ?? ((board.kind ?? "posting") as ListKind);
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const draft = useDraft(board.id, post?.id ?? null);
  const start: Fields = post
    ? { title: post.title, tags: post.tags.join(" "), body: plainBody(post), vis: post.vis }
    : { title: "", tags: "", body: "", vis: defaultVis(kind, board.view) };
  const [f, setF] = useState<Fields>(start);
  const [pw, setPw] = useState("");
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState("");
  const [pwError, setPwError] = useState<string | undefined>();

  const set = (patch: Partial<Fields>) => {
    setF((x) => ({ ...x, ...patch }));
    setDirty(true);
  };
  const tags = () => f.tags.split(/[\s,]+/).filter(Boolean);

  async function saveDraft() {
    const ok = await draft.save({ title: f.title, vis: f.vis, tags: tags(), body: f.body });
    if (ok) setDirty(false);
    else toast.show(SAVE_FAILED);
  }

  async function submit() {
    setProblem("");
    setPwError(undefined);
    const input = { title: f.title, vis: f.vis, tags: tags(), body: f.body, password: pw };
    const res = await guard(() => (post ? post_update(post.id, input) : post_create(board.id, input)));
    if (!res) return; // 서버에 못 닿음 — 알림은 guard가 · 쓰던 내용은 그대로
    if (res.ok) {
      toast.show(post ? "고친 내용을 저장했어요" : "글을 올렸어요");
      refresh();
      replaceQuery({ tab: "list", board: board.id, open: res.data.id, edit: null });
      return;
    }
    if (res.error === "invalid") {
      if (res.fields?.includes("password")) setPwError(VIS_FIELD.pwShort);
      setProblem(`고칠 곳: ${(res.fields ?? []).map((x) => FIELD_NAME[x] ?? x).join(", ")}`);
    } else setProblem("올리지 못했어요 · 권한이 없거나 글을 찾을 수 없어요");
  }

  const mode = post ? "edit" : "new";
  return (
    <section className={styles.box} aria-labelledby="writer-title" data-testid="dev-writer" data-mode={mode}>
      {draft.pending && (
        <DraftBanner
          mode={mode}
          savedAt={draft.pending.saved_at}
          onResume={() => {
            const d = draft.resume();
            if (!d) return;
            setF({ title: d.title, tags: d.tags.join(" "), body: d.body, vis: d.vis ?? f.vis });
          }}
          onDiscard={() => void draft.discard()}
        />
      )}
      <h2 id="writer-title" className={styles.h2}>
        {post ? `고치기 · ${post.title}` : `${board.name}에 새 글`}
      </h2>
      {post && <p className={styles.note}>이미 올린 글을 고치는 중이에요. [고친 내용 저장]을 누르기 전까지 올라가 있는 글은 그대로예요.</p>}

      <label className={styles.label}>
        제목
        <input className={styles.input} value={f.title} onChange={(e) => set({ title: e.target.value })} onBlur={() => dirty && void saveDraft()} />
      </label>
      <label className={styles.label}>
        태그(띄어쓰기로 여러 개)
        <input className={styles.input} value={f.tags} onChange={(e) => set({ tags: e.target.value })} onBlur={() => dirty && void saveDraft()} />
      </label>
      <label className={styles.label}>
        본문
        <textarea className={styles.input} rows={4} value={f.body} onChange={(e) => set({ body: e.target.value })} onBlur={() => dirty && void saveDraft()} />
      </label>
      <VisibilityField
        kind={kind}
        board={boardTargetOf(board)}
        value={f.vis}
        onChange={(vis) => set({ vis })}
        password={pw}
        onPassword={(x) => {
          setPw(x);
          setPwError(undefined);
        }}
        mode={mode}
        savedVis={post?.vis}
        look={kind === "card" ? "seg" : "radio"}
        pwError={pwError}
      />

      {problem && (
        <p className={styles.warn} role="alert">
          {problem}
        </p>
      )}
      {/* 저장한 때 줄은 늘 자리를 잡아 둬요(글자가 생길 때 아래 버튼이 밀려 엉뚱한 곳이 눌리지 않게) */}
      <p className={styles.saved} aria-live="polite" data-testid="draft-saved">
        {draft.savedAt ? `${stampText(draft.savedAt)}에 임시저장됨` : ""}
      </p>
      <div className={styles.row}>
        <span className={styles.push} />
        <Button onClick={() => void saveDraft()}>임시저장</Button>
        {post && <Button onClick={() => replaceQuery({ edit: null })}>고치지 않고 돌아가기</Button>}
        <Button tone="solid" onClick={() => void submit()}>
          {post ? "고친 내용 저장" : "올리기"}
        </Button>
      </div>
    </section>
  );
}
