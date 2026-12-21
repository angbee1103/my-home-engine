"use client";

/**
 * 투두 / 위시 항목 한 줄(시안 7-1 · 7-2 · D4 4-6).
 *
 * - 줄: 체크 칸 · (매거진 목차의 번호) · 제목(누르면 펼침 · 화살표) · 링크 표시 · 태그(PC 둘 · 폰 하나 + "+N").
 * - 펼치면: 내용(굵게만) · 링크(새 창 · 안전 설정) · [고치기] [삭제]. 내용이 없으면 "아직 내용이 없어요. 고치기를 눌러 적어요."
 * - [고치기] = 그 게시판에 쓸 수 있는 사람이면 남이 넣은 항목에도(D2 8장 13번) → 제목 · 태그 · 내용 · 링크 + [저장].
 * - [삭제] = 쓴 사람 · 주인 · 공동 작성자(D2 4-2) · 누른 자리 아래 작은 창.
 * - 내용 글씨 크기는 게시판에 하나(제어판 › 게시판 › 목록 모양 · 2026-12-16) — 여기에는 칸이 없어요.
 * - 편집 모드에서는 체크 칸이 고르기 칸이에요(지울 수 없는 항목은 흐림).
 */

import { useState, type MouseEvent } from "react";
import { Button } from "@/components/common/Button";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { RichView } from "@/components/common/editor/RichView";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { TODO_LINKS } from "@/lib/config/limits";
import { todo_update, type PostItem } from "@/lib/data";
import { checkTodoLinks, readTodo, shortLink, splitTags, withScheme } from "@/lib/data/todo";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { isEmptyBlocks, type Blocks } from "@/lib/richtext/blocks";
import { TODO } from "@/lib/text/todo";
import { CheckMark } from "./CheckMark";
import styles from "./todo.module.css";

type Props = {
  item: PostItem;
  no: number;
  open: boolean;
  onFlip: () => void;
  leaving: boolean;
  checkLabel: string;
  onCheck: () => void;
  editing: boolean;
  picked: boolean;
  canPick: boolean;
  onPick: () => void;
  canEdit: boolean;
  canDel: boolean;
  onDelete: (anchor: HTMLElement) => void;
  tagShow: number;
};

export function TodoItem({ item, no, open, onFlip, leaving, checkLabel, onCheck, editing, picked, canPick, onPick, canEdit, canDel, onDelete, tagShow }: Props) {
  const data = readTodo(item.data);
  const [form, setForm] = useState<{ title: string; tags: string; body: Blocks; links: string[]; link: string } | null>(null);
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const [busy, setBusy] = useState(false);

  const startEdit = () => setForm({ title: item.title, tags: item.tags.join(" "), body: data.body, links: [...data.links], link: "" });
  async function save() {
    if (!form || busy) return;
    if (!form.title.trim()) return toast.show(TODO.titleEmpty);
    setBusy(true);
    const res = await guard(() => todo_update(item.id, { title: form.title, tags: splitTags(form.tags), body: form.body, links: form.links }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) return toast.show(res.error === "invalid" && res.fields?.includes("links") ? TODO.linkBad : "저장하지 못했어요 · 다시 해 주세요");
    setForm(null);
    toast.show(TODO.saved);
    await refresh();
  }
  function addLink() {
    if (!form) return;
    const v = form.link.trim();
    if (!v) return;
    if (form.links.length >= TODO_LINKS) return toast.show(TODO.linkFull);
    const c = checkTodoLinks([withScheme(v)]);
    if (!c.ok) return toast.show(TODO.linkBad);
    setForm({ ...form, links: [...new Set([...form.links, ...c.value])], link: "" });
  }

  const tags = item.tags.slice(0, tagShow);
  const more = item.tags.length - tags.length;
  const opened = open && !editing;
  return (
    <div className={styles.it} data-open={opened ? "true" : "false"} data-sel={editing && picked ? "true" : "false"} data-leaving={leaving ? "1" : "0"} data-testid="todo-item">
      <div className={styles.ihd}>
        {editing ? (
          <button type="button" className={styles.ck} role="checkbox" aria-checked={picked} aria-label={TODO.pick(item.title)} onClick={onPick} disabled={!canPick} data-pick="1">
            <CheckMark checked={picked} pick />
          </button>
        ) : (
          <button type="button" className={styles.ck} role="checkbox" aria-checked={leaving} aria-label={checkLabel} onClick={onCheck} disabled={!canEdit || leaving}>
            <CheckMark checked={leaving} />
          </button>
        )}
        <span className={styles.no} aria-hidden="true">
          {String(no).padStart(2, "0")}
        </span>
        <button type="button" className={styles.ttl} aria-expanded={opened} onClick={editing ? (canPick ? onPick : undefined) : onFlip}>
          <span className={styles.tt}>{item.title}</span>
          {!editing && <Icon name="chevronDown" size={14} className={styles.chev} />}
        </button>
        {data.links.length > 0 && (
          <span className={styles.hasl} aria-label={TODO.linkHas} role="img">
            <Icon name="link" size={13} />
          </span>
        )}
        <span className={styles.tgs}>
          {tags.map((t) => (
            <span key={t} className={styles.tg}>
              #{t}
            </span>
          ))}
          {more > 0 && <span className={[styles.tg, styles.tmore].join(" ")}>+{more}</span>}
        </span>
      </div>
      {opened && (
        <div className={styles.ibd}>
          {form === null ? (
            <>
              {isEmptyBlocks(data.body) ? <p className={styles.soft}>{TODO.noBody}</p> : <RichView value={data.body} mode="bold" className={styles.body} baseLineHeight={1.85} />}
              {data.links.length > 0 && (
                <div className={styles.links}>
                  {data.links.map((u) => (
                    <a key={u} className={styles.lchip} href={u} target="_blank" rel="noopener noreferrer nofollow" title={TODO.linkOpen} onClick={() => toast.show(TODO.linkOpen)}>
                      <Icon name="link" size={13} />
                      <span>{shortLink(u)}</span>
                    </a>
                  ))}
                </div>
              )}
              {(canEdit || canDel) && (
                <div className={styles.acts}>
                  {canEdit && (
                    <button type="button" className={styles.lnk} onClick={startEdit}>
                      {TODO.edit}
                    </button>
                  )}
                  {canDel && (
                    <button type="button" className={styles.lnk} onClick={(e: MouseEvent<HTMLButtonElement>) => onDelete(e.currentTarget)}>
                      {TODO.del}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <form
              className={styles.ed}
              data-testid="todo-edit"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div className={styles.lrow}>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label={TODO.titleLabel} />
                <label className={[styles.tgin, styles.edTag].join(" ")}>
                  <span aria-hidden="true">#</span>
                  <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder={TODO.editTagPh} aria-label={TODO.tagLabel} />
                </label>
              </div>
              <p className={styles.hint}>{TODO.boldHint}</p>
              <div className={styles.edBody}>
                <RichEditor value={data.body} onChange={(b) => setForm((f) => (f ? { ...f, body: b } : f))} mode="bold" label={TODO.bodyLabel} />
              </div>
              {form.links.map((u) => (
                <div key={u} className={[styles.lchip, styles.lchipEdit].join(" ")}>
                  <Icon name="link" size={13} />
                  <span>{shortLink(u)}</span>
                  <button type="button" className={styles.xb} aria-label={TODO.linkRemove} onClick={() => setForm({ ...form, links: form.links.filter((x) => x !== u) })}>
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
              <div className={styles.lrow}>
                <input
                  value={form.link}
                  onChange={(e) => setForm({ ...form, link: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addLink();
                    }
                  }}
                  placeholder={TODO.linkPh}
                  aria-label={TODO.linkLabel}
                  inputMode="url"
                />
                <Button onClick={addLink}>{TODO.linkAdd}</Button>
              </div>
              <div className={styles.edBtns}>
                <Button onClick={() => setForm(null)}>{TODO.cancel}</Button>
                {/* 누르는 순간 글 칸의 초점을 뺏지 않아요 — 폰에서 글자 꾸미기 줄이 내려가며 단추가 밀려 첫 누름이 헛도는 일이 없게(메모 잇기와 같은 생각) */}
                <Button tone="solid" type="submit" onMouseDown={(e) => e.preventDefault()} disabled={busy}>
                  {TODO.save}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
