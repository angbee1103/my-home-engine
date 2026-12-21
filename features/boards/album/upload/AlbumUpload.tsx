"use client";

/**
 * 앨범에 사진 올리기(시안 3-3 PC 창 · 3-4 모바일 네 단계 · D4 4-2) — 주소 `/b/<게시판>/write`.
 *
 * | | PC(넓은 화면) | 폰 |
 * |---|---|---|
 * | 1 | 끌어다 놓기 · [파일 고르기] | [사진 고르기] → 고른 사진 · [다음 (N)] |
 * | 2 | 왼쪽 고른 사진(끌어서 순서) + 오른쪽 맞추기 · 태그 · 설명 + 아래 묶음 · 공개 범위 · [N장 올리기] | 미리보기 영역 → 올리기 설정 |
 * | 3 | 올리는 중 · N / M → "N장을 올렸어요" [앨범에서 보기] [더 올리기] | 같음 |
 *
 * - 그 게시판에 쓸 수 있는 사람만(D2 4-2 · 아니면 못 들어가는 화면).
 * - 고른 사진은 [N장 올리기]를 누를 때 **한 장씩 차례로** 올라가요(F4 useUploader — 모바일 메모리 · D8 3-2).
 *   다 올라가면 문(album_upload)이 한 번에 글로 만들어요 — 하나라도 안 되면 통째로 안 만들어요.
 * - 일부 사진이 못 올라가면 올라간 것만 글이 되고, 못 올라간 것은 까닭과 함께 남아요.
 * - 고른 사진이 있는데 나가려 하면 한 번 물어요(아직 안 올린 것이 사라지니까).
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { VisibilityField } from "@/components/common/VisibilityField";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useUploader } from "@/components/common/media/useUploader";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Visibility } from "@/lib/config/keys";
import { ALBUM_UPLOAD_MAX, POSTPW_MIN } from "@/lib/config/limits";
import { album_upload, list_posts, type BoardItem } from "@/lib/data";
import { boardTargetOf } from "@/lib/data/targets";
import { defaultVis } from "@/lib/data/vis";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { UPLOAD } from "@/lib/text/album";
import { VIS_FIELD } from "@/lib/text/list";
import { UPLOAD_ERROR_TEXT } from "@/lib/text/media";
import { NewTag } from "../NewTag";
import { PhotoFields } from "./PhotoFields";
import { PhotoStrip } from "./PhotoStrip";
import { useLocalPhotos, type LocalPhoto } from "./useLocalPhotos";
import styles from "./upload.module.css";
import albumCss from "../album.module.css";

export function AlbumUpload({ board, postId }: { board: BoardItem; postId: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const ask = useCan();
  useDocTitle(UPLOAD.title);
  // 앨범 사진은 크게 보기에서 고쳐요(D4 4-2 · R2-52 ②) — 고치기 주소로 오면 그 사진으로
  useEffect(() => {
    if (postId) router.replace(ROUTES.post(board.id, postId));
  }, [postId, board.id, router]);
  if (postId) return null;
  if (!isOk(ask("post.create", boardTargetOf(board)))) {
    return (
      <main>
        <DoorGate error="forbidden" next={pathname ?? ROUTES.write(board.id)} />
      </main>
    );
  }
  return <Uploader key={board.id} board={board} />;
}

type Step = "pick" | "crop" | "set" | "up";
type Sent = { status: "sending" } | { status: "done"; ok: number } | { status: "fail" };

function Uploader({ board }: { board: BoardItem }) {
  const router = useRouter();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const local = useLocalPhotos();
  const uploader = useUploader();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("pick");
  const [cur, setCur] = useState(0);
  const [bundle, setBundle] = useState(false);
  const [vis, setVis] = useState<Visibility>(defaultVis("album", board.view));
  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState<string | undefined>();
  const [newTags, setNewTags] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  // 올리는 한 번: 올리기 줄의 열쇠(useUploader — 고른 차례 그대로) + 그때의 사진들(태그 · 설명 · 영역)
  const [batch, setBatch] = useState<{ keys: string[]; photos: LocalPhoto[] } | null>(null);

  // 이 게시판의 태그(읽을 수 있는 글에서 센 것 — 문이 걸러 줘요)
  const tagQ = useDoor("list_posts", [board.id, "tags"], () => list_posts(board.id, { all: true }));
  const boardTags = [...new Set([...(tagQ.data?.ok ? tagQ.data.data.tags.map((t) => t.name) : []), ...newTags])];

  const photos = local.photos;
  const n = photos.length;
  const current = photos[Math.min(cur, Math.max(0, n - 1))];
  const curIndex = Math.min(cur, Math.max(0, n - 1));
  // 넓은 화면은 맞추기 · 설정이 한 화면 · 폰은 단계로(시안 3-4)
  const view: "pick" | "crop" | "set" | "edit" | "up" = step === "up" ? "up" : narrow ? (step === "pick" || n === 0 ? "pick" : step) : n === 0 ? "pick" : "edit";

  async function addFiles(list: FileList | File[] | null) {
    if (!list || list.length === 0) return;
    const room = ALBUM_UPLOAD_MAX - n;
    const bad = await local.add(list, Math.max(0, room));
    setProblems(bad);
    if (bad.length) toast.show(bad.length === 1 ? bad[0]! : `${bad[0]} 외 ${bad.length - 1}개`);
  }

  function start() {
    if (n === 0) return;
    if (vis === "password" && [...pw].length < POSTPW_MIN) {
      setPwErr(VIS_FIELD.pwShort);
      if (narrow) setStep("set");
      return;
    }
    setPwErr(undefined);
    uploader.clear();
    // "모든 사진에 같은 태그"(폰 설정 단계)는 올리기 직전에 더해요
    const list: LocalPhoto[] = allTags.length ? photos.map((p) => ({ ...p, tags: [...new Set([...p.tags, ...allTags])] })) : photos;
    if (allTags.length) local.addTagsToAll(allTags);
    setBatch({ keys: uploader.add(list.map((p) => p.file)).map((x) => x.key), photos: list });
    setSent(null);
    setStep("up");
  }

  // 다 올라가면(못 올라간 것은 빼고) 문이 한 번에 글로 만들어요
  const settled = step === "up" && !!batch && batch.keys.length > 0 && batch.keys.every((k) => uploader.items.some((x) => x.key === k && (x.status === "done" || x.status === "error")));
  const sending = useRef<object | null>(null); // 같은 한 번을 두 번 보내지 않게
  useEffect(() => {
    if (!settled || sent || !batch || sending.current === batch) return;
    sending.current = batch;
    void (async () => {
      const items = batch.keys.map((k, i) => ({ up: uploader.items.find((x) => x.key === k), photo: batch.photos[i] }));
      const done = items.filter((x) => x.up?.status === "done" && x.up.result && x.photo);
      if (done.length === 0) {
        setSent({ status: "fail" });
        return;
      }
      setSent({ status: "sending" });
      const res = await guard(() =>
        album_upload(board.id, {
          vis,
          password: vis === "password" ? pw : undefined,
          group: bundle && done.length > 1,
          items: done.map((x) => ({ img: x.up!.result!.ref, thumb: x.photo!.thumb, desc: x.photo!.desc, tags: x.photo!.tags })),
        }),
      );
      if (res?.ok) {
        setSent({ status: "done", ok: res.data.ids.length });
        refresh();
      } else setSent({ status: "fail" });
    })();
  }, [settled, sent, batch, uploader.items, board.id, vis, pw, bundle, guard, refresh]);

  const toList = () => router.push(ROUTES.board(board.id));
  const askLeave = () => (n > 0 && step !== "up" ? setLeaving(true) : toList());
  const again = () => {
    local.clear();
    uploader.clear();
    setBatch(null);
    setSent(null);
    setProblems([]);
    setAllTags([]);
    setCur(0);
    setStep("pick");
  };

  const fileInputEl = (
    <input
      ref={fileInput}
      type="file"
      accept="image/jpeg,image/png,image/gif,image/webp"
      multiple
      hidden
      data-testid="upload-input"
      onChange={(e) => {
        void addFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );
  const pick = () => fileInput.current?.click();

  /* ── 머리줄(폰 단계 · PC 창 제목) ── */
  const head = (title: string, left: ReactNode, right?: ReactNode) => (
    <div className={styles.head}>
      {left}
      <strong className={styles.headTitle}>{title}</strong>
      {right}
    </div>
  );
  const closeBtn = (
    <button type="button" className={styles.iconBtn} aria-label={UPLOAD.close} onClick={askLeave} data-testid="upload-close">
      <Icon name="close" />
    </button>
  );
  const backBtn = (to: Step) => (
    <button type="button" className={styles.iconBtn} aria-label={UPLOAD.back} onClick={() => setStep(to)}>
      <Icon name="arrowLeft" />
    </button>
  );

  const dropZone = (
    <div
      className={styles.drop}
      data-over={dragOver ? "1" : "0"}
      data-testid="upload-drop"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void addFiles(e.dataTransfer.files);
      }}
    >
      <Icon name="image" size={48} />
      <p className={styles.dropText}>{UPLOAD.drop}</p>
      <Button tone="solid" onClick={pick}>
        {UPLOAD.pick}
      </Button>
      <p className={styles.soft}>
        {UPLOAD.dropNote1}
        <br />
        {UPLOAD.dropNote2}
      </p>
    </div>
  );

  const problemList = problems.length > 0 && (
    <ul className={styles.problems} role="alert">
      {problems.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );

  const visField = (look: "radio" | "seg") => (
    <VisibilityField kind="album" board={boardTargetOf(board)} value={vis} onChange={setVis} password={pw} onPassword={(v) => (setPw(v), setPwErr(undefined))} look={look} pwError={pwErr} />
  );
  const bundleBox = (short: boolean) => (
    <label className={styles.bundle}>
      <input type="checkbox" checked={bundle} onChange={(e) => setBundle(e.target.checked)} disabled={n < 2} />
      <span className={styles.bundleText}>
        <span>{UPLOAD.bundle}</span>
        <span className={styles.soft}>{bundle && n > 1 ? (short ? UPLOAD.bundleOnShort(n) : UPLOAD.bundleOn(n)) : UPLOAD.bundleOff}</span>
      </span>
    </label>
  );
  const fields = current && (
    <PhotoFields
      photo={current}
      index={curIndex}
      tags={boardTags}
      narrow={narrow}
      onPatch={(p) => local.patch(current.key, p)}
      onNewTag={(t) => setNewTags((s) => (s.includes(t) ? s : [...s, t]))}
      onTagsToAll={(tags) => {
        local.addTagsToAll(tags);
        toast.show(UPLOAD.tagsAdded);
      }}
    />
  );

  let body: ReactNode;
  if (view === "up") {
    body = (
      <>
        {head(UPLOAD.steps.up, <span className={styles.iconGap} />)}
        <Progress photos={batch?.photos ?? []} order={batch?.keys ?? []} items={uploader.items} sent={sent} onAlbum={toList} onAgain={again} onRetry={() => {
            sending.current = null;
            setSent(null);
          }} />
      </>
    );
  } else if (view === "pick") {
    body = (
      <>
        {narrow
          ? head(UPLOAD.steps.pick, closeBtn, <Button tone="solid" className={styles.next} disabled={n === 0} onClick={() => setStep("crop")}>{UPLOAD.nextN(n)}</Button>)
          : head(UPLOAD.title, <span className={styles.iconGap} />, closeBtn)}
        <div className={styles.scroll}>
          {n === 0 ? (
            dropZone
          ) : (
            <div className={styles.picked}>
              <p className={styles.soft}>{UPLOAD.pickedHead(n)}</p>
              <PhotoStrip photos={photos} current={curIndex} onSelect={setCur} onRemove={local.remove} onMove={local.move} draggable={false} look="grid" />
              {n < ALBUM_UPLOAD_MAX && <Button onClick={pick}>{UPLOAD.pickMore}</Button>}
            </div>
          )}
          {problemList}
        </div>
      </>
    );
  } else if (view === "crop") {
    body = (
      <>
        {head(UPLOAD.steps.crop, backBtn("pick"), <Button tone="solid" className={styles.next} onClick={() => setStep("set")}>{UPLOAD.next}</Button>)}
        <div className={styles.scroll}>
          {fields}
          <div className={styles.stripBox}>
            <span className={styles.lab}>{UPLOAD.strip(curIndex + 1, n)}</span>
            <PhotoStrip photos={photos} current={curIndex} onSelect={setCur} onMove={local.move} draggable={false} look="row" />
          </div>
        </div>
      </>
    );
  } else if (view === "set") {
    body = (
      <>
        {head(UPLOAD.steps.set, backBtn("crop"))}
        <div className={[styles.scroll, styles.setBody].join(" ")}>
          <div>
            <span className={styles.lab}>{UPLOAD.setPhotos(n)}</span>
            <div className={styles.mini}>
              {photos.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 미리보기
                <img key={p.key} src={p.url} alt="" className={styles.miniImg} />
              ))}
            </div>
          </div>
          {bundleBox(true)}
          <div>
            <span className={styles.lab}>{UPLOAD.allTags}</span>
            <div className={albumCss.tagPicks} role="group" aria-label={UPLOAD.allTags}>
              {boardTags.map((t) => (
                <button key={t} type="button" className={albumCss.tagPick} aria-pressed={allTags.includes(t)} onClick={() => setAllTags((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>
                  #{t}
                </button>
              ))}
              <NewTag
                onAdd={(t) => {
                  setNewTags((s) => (s.includes(t) ? s : [...s, t]));
                  setAllTags((s) => (s.includes(t) ? s : [...s, t]));
                }}
              />
            </div>
            <p className={styles.soft}>{UPLOAD.allTagsNote}</p>
          </div>
          {visField("radio")}
          <p className={styles.soft}>{UPLOAD.setNote}</p>
        </div>
        <div className={styles.foot}>
          <Button tone="solid" className={styles.wideBtn} onClick={start}>
            {UPLOAD.go(n)}
          </Button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {head(UPLOAD.title, <span className={styles.iconGap} />, closeBtn)}
        <div className={styles.edit}>
          <div
            className={styles.left}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void addFiles(e.dataTransfer.files);
            }}
          >
            <div className={styles.labRow}>
              <span className={styles.lab}>{UPLOAD.count(n)}</span>
              {n < ALBUM_UPLOAD_MAX && (
                <button type="button" className={styles.lnk} onClick={pick}>
                  {UPLOAD.more}
                </button>
              )}
            </div>
            <PhotoStrip photos={photos} current={curIndex} onSelect={setCur} onRemove={local.remove} onMove={local.move} draggable look="grid" />
            {problemList}
          </div>
          <div className={styles.right}>{fields}</div>
        </div>
        <div className={styles.footBar}>
          <div className={styles.footSet}>
            {bundleBox(false)}
            <div className={styles.footVis}>{visField("seg")}</div>
          </div>
          <div className={styles.footBtns}>
            <Button onClick={askLeave}>{UPLOAD.cancel}</Button>
            <Button tone="solid" onClick={start} data-testid="upload-go">
              {UPLOAD.go(n)}
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <main className={styles.page} data-testid="album-upload" data-view={view}>
      <section className={styles.panel} aria-label={UPLOAD.title}>
        {body}
      </section>
      {fileInputEl}
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={UPLOAD.leaveAsk}
        alert
        testId="upload-leave"
        footer={
          <>
            <Button onClick={() => setLeaving(false)}>{UPLOAD.leaveNo}</Button>
            <Button tone="danger" onClick={toList}>
              {UPLOAD.leaveYes}
            </Button>
          </>
        }
      >
        <p>{UPLOAD.leaveLine}</p>
      </Dialog>
    </main>
  );
}

/** 올리는 중 · 다 올렸어요(시안 3-3 · 3-4 마지막 단계) */
type ProgressProps = { photos: LocalPhoto[]; order: string[]; items: ReturnType<typeof useUploader>["items"]; sent: Sent | null; onAlbum: () => void; onAgain: () => void; onRetry: () => void };

function Progress({ photos, order, items, sent, onAlbum, onAgain, onRetry }: ProgressProps) {
  const rows = order.map((k, i) => ({ up: items.find((x) => x.key === k), photo: photos[i] }));
  const total = rows.length;
  const okUp = rows.filter((r) => r.up?.status === "done").length;
  const failed = rows.filter((r) => r.up?.status === "error");
  const finished = sent?.status === "done" || sent?.status === "fail";
  const pct = total ? Math.round((rows.reduce((s, r) => s + (r.up?.status === "done" || r.up?.status === "error" ? 1 : (r.up?.progress ?? 0)), 0) / total) * 100) : 0;
  const title =
    sent?.status === "done" ? (failed.length ? UPLOAD.partly(sent.ok, failed.length) : UPLOAD.uploaded(sent.ok)) : sent?.status === "fail" ? UPLOAD.noneUp : UPLOAD.uploading(okUp + failed.length, total);
  const state = (s: string | undefined) => (s === "done" ? UPLOAD.stateDone : s === "error" ? UPLOAD.stateFail : s === "up" || s === "check" ? UPLOAD.stateUp : UPLOAD.stateWait);
  return (
    <div className={styles.up} data-testid="upload-progress">
      <strong className={styles.upTitle} role="status" aria-live="polite">
        {title}
      </strong>
      <span className={styles.bar} role="progressbar" aria-label={UPLOAD.steps.up} aria-valuemin={0} aria-valuemax={100} aria-valuenow={finished ? 100 : pct}>
        <span style={{ width: `${finished ? 100 : pct}%` }} />
      </span>
      <ol className={styles.upGrid}>
        {rows.map((r, i) => (
          <li key={order[i]} className={styles.upItem} data-status={r.up?.status ?? "wait"}>
            {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 미리보기 */}
            {r.photo && <img src={r.photo.url} alt="" className={styles.upImg} />}
            <span className={styles.upState}>{state(r.up?.status)}</span>
          </li>
        ))}
      </ol>
      {failed.length > 0 && (
        <ul className={styles.problems}>
          {failed.map((r, i) => (
            <li key={i}>{UPLOAD.rejected(r.up?.name ?? "", r.up?.error ? UPLOAD_ERROR_TEXT[r.up.error] : UPLOAD.noneUp)}</li>
          ))}
        </ul>
      )}
      {finished && (
        <div className={styles.upBtns}>
          {sent?.status === "done" && (
            <Button tone="solid" onClick={onAlbum} data-testid="upload-to-album">
              {UPLOAD.toAlbum}
            </Button>
          )}
          {/* 사진은 올라갔는데 글로 만들지 못했을 때(못 닿음 등) — 올린 사진 그대로 한 번 더 */}
          {sent?.status === "fail" && okUp > 0 && (
            <Button tone="solid" onClick={onRetry}>
              {UPLOAD.retry}
            </Button>
          )}
          <Button onClick={onAgain}>{UPLOAD.again}</Button>
        </div>
      )}
    </div>
  );
}
