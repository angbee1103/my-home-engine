"use client";

/**
 * 새 게시판 · 바깥 링크 창(시안 12-3 "새 게시판" 창 · "바깥 링크를 메뉴에 더할까요?").
 *
 * - 새 게시판: 이름(같은 이름 금지) + 종류(일곱 + 세계형을 켠 홈이면 세계형 · 만든 뒤 못 바꿔요) → [만들기] = 바로 만들어 메뉴 맨 아래에(D4 8장).
 * - 바깥 링크: 시안은 "새 링크 · https://"를 먼저 만들고 고치게 했지만, 문이 https가 아닌 주소를 저장하지 않아서
 *   이 창에서 이름 · 주소(https만) · 새 창으로 열기를 받고 [더하기] = 바로 메뉴 맨 아래에(Claude가 다르게 정함 — 23-F20b 2장 ③).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { TextRow, Toggle } from "@/features/admin/home/parts";
import { BOARD_KINDS, BOARD_KINDS_V1, type BoardKind } from "@/lib/config/keys";
import { BOARD_LIMITS } from "@/lib/config/limits";
import { board_create, link_create } from "@/lib/data";
import { cleanBoardName, cleanLinkUrl, sameBoardName } from "@/lib/data/boards";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { KIND_LABEL } from "@/lib/text/shell";
import { useWorldHome } from "@/features/world/useWorldHome";
import { WT } from "@/lib/world/text";
import { useBoardDraft } from "./boardDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./boards.module.css";

type Props = { open: boolean; onClose: () => void; onMade: (id: string) => void };

export function NewBoardDialog({ open, onClose, onMade }: Props) {
  const worldHome = useWorldHome();
  const kinds = worldHome?.on ? BOARD_KINDS : BOARD_KINDS_V1;
  const d = useBoardDraft();
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<BoardKind | null>(null);
  const [busy, setBusy] = useState(false);
  const dup = !!name.trim() && d.list.some((b) => sameBoardName(b.name, name));
  const why = !cleanBoardName(name) ? T.newWhy.name : !kind ? T.newWhy.kind : dup ? T.newWhy.dup : "";
  const close = () => {
    setName("");
    setKind(null);
    onClose();
  };
  const make = async () => {
    if (why || !kind) return;
    setBusy(true);
    const r = await board_create({ name: name.trim(), kind });
    setBusy(false);
    if (!r.ok) {
      toast.show(r.error === "blocked" ? T.full : r.error === "invalid" && r.fields?.includes("name_taken") ? T.nameDup : T.failed);
      return;
    }
    await d.reload();
    toast.show(T.newDone(r.data.name));
    close();
    onMade(r.data.id);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={T.newTitle}
      keepOnOutside={!!name || !!kind}
      testId="board-new"
      footer={
        <>
          {why ? <span className={home.hint}>{why}</span> : null}
          <Button onClick={close}>{T.cancel}</Button>
          <Button tone="solid" disabled={!!why || busy} onClick={() => void make()} data-testid="board-new-ok">
            {T.newOk}
          </Button>
        </>
      }
    >
      <TextRow label={T.newName} value={name} max={BOARD_LIMITS.name} placeholder={T.newPh} err={dup ? T.nameDup : null} onChange={setName} testId="board-new-name" />
      <div className={home.row}>
        <p className={home.lab}>{T.newKind}</p>
        <div className={styles.kg} role="group" aria-label={T.newKind}>
          {kinds.map((k) => (
            <button key={k} type="button" className={home.seg} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        {worldHome && !worldHome.on ? <p className={home.hint}>{WT.admin.boardNewHint}</p> : null}
      </div>
    </Dialog>
  );
}

export function NewLinkDialog({ open, onClose, onMade }: Props) {
  const d = useBoardDraft();
  const toast = useToast();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  const [tab, setTab] = useState(true);
  const [busy, setBusy] = useState(false);
  const dup = !!name.trim() && d.list.some((b) => sameBoardName(b.name, name));
  const urlBad = !cleanLinkUrl(url);
  const why = !cleanBoardName(name) ? T.newWhy.name : dup ? T.newWhy.dup : urlBad ? T.urlErr : "";
  const close = () => {
    setName("");
    setUrl("https://");
    setTab(true);
    onClose();
  };
  const make = async () => {
    if (why) return;
    setBusy(true);
    const r = await link_create({ name: name.trim(), url: url.trim(), new_tab: tab });
    setBusy(false);
    if (!r.ok) {
      toast.show(r.error === "blocked" ? T.full : T.failed);
      return;
    }
    await d.reload();
    toast.show(T.linkDone);
    close();
    onMade(r.data.id);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={T.linkTitle}
      keepOnOutside={!!name || url !== "https://"}
      testId="link-new"
      footer={
        <>
          {why ? <span className={home.hint}>{why}</span> : null}
          <Button onClick={close}>{T.cancel}</Button>
          <Button tone="solid" disabled={!!why || busy} onClick={() => void make()} data-testid="link-new-ok">
            {T.linkOk}
          </Button>
        </>
      }
    >
      <p className={home.hint}>{T.linkBody}</p>
      <TextRow label={T.linkNameLab} value={name} max={BOARD_LIMITS.name} err={dup ? T.nameDup : null} onChange={setName} testId="link-new-name" />
      <div className={home.row}>
        <label className={home.lab} htmlFor="link-new-url">
          {T.urlLab}
        </label>
        <input
          id="link-new-url"
          className={home.inp}
          value={url}
          inputMode="url"
          aria-invalid={urlBad && url !== "https://" ? true : undefined}
          onChange={(e) => setUrl([...e.target.value].slice(0, BOARD_LIMITS.url).join(""))}
          data-testid="link-new-url"
        />
        {urlBad && url !== "https://" ? <p className={home.err}>{T.urlErr}</p> : null}
      </div>
      <Toggle on={tab} onChange={setTab} label={T.newTab} sub={T.newTabHint} />
    </Dialog>
  );
}
