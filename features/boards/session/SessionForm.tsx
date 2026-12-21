"use client";

/**
 * 세션 등록 · 편집 창(시안 9-1 · 9-2 "+ 세션 등록 창" · D4 4-7) — [+ 세션]과 정보창 [편집]이 같은 창을 써요.
 *
 * 왼쪽: 세션카드 그림(원본 비율 그대로 · 누르거나 끌어다 놓기 · 고르는 순간 올려요 — F4 올리기) · 스포일러 가림 · 공개 범위(F3 칸 ·
 *   세션은 처음 값 "멤버 공개" · "전체 공개"를 고르면 안내 한 줄 — D8 15장 ⑤) · "백업 로그도 이 공개 범위를 따라가요."
 * 오른쪽: 시나리오 제목(꼭) · 룰(쓴 적 있는 룰 추천) · 플레이한 날마다 시간 · 분(합계 저절로 · 하나 이상) · 참여자(쓰고 엔터) ·
 *   태그(쓰고 엔터 · 쓴 적 있는 태그) · 티알방 이름 + 주소 · 타래 이름 + 주소 여러 개 · 백업 로그 연결 · 메모(정보창에만).
 * 아래: [그만두기] · [세션 올리기] / [고친 내용 저장]. 연결을 켜고 올리면 로그 가져오기로(F14).
 *
 * - 쓰던 내용이 있으면 바깥을 눌러도 안 닫히고(D4 3-13), [그만두기] · ×를 누르면 한 번 물어요.
 * - 저장은 F6의 useSaveGuard(못 닿으면 〈저장하지 못했어요〉 · 쓴 것은 그대로). 진짜 검사는 문(session_create · session_update)이 한 번 더.
 * - 편집은 쓴 사람만(문이 막고, 이 창도 쓴 사람이 아니면 열지 않아요).
 */

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { VisibilityField } from "@/components/common/VisibilityField";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useUploader } from "@/components/common/media/useUploader";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Visibility } from "@/lib/config/keys";
import { IMG_TYPES, SESSION_AR, SESSION_LIMITS, TAG_MAX, TITLE_MAX } from "@/lib/config/limits";
import { get_post, session_create, session_update, type BoardItem, type PostDetail } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { clampAr, isDay, readSession } from "@/lib/data/trpg";
import { checkLink } from "@/lib/data/validate";
import { defaultVis } from "@/lib/data/vis";
import { useCan, useDoor } from "@/lib/data/useDoor";
import type { ImageRef } from "@/lib/media/refs";
import { dayKey } from "@/lib/text/date";
import { VIS_FIELD } from "@/lib/text/list";
import { UPLOAD_ERROR_TEXT } from "@/lib/text/media";
import { FORM, LIMIT_TEXT, hmK } from "@/lib/text/session";
import styles from "./session.module.css";

export type FormTarget = { mode: "new" } | { mode: "edit"; id: string };

type DateRow = { d: string; h: string; m: string };
type Fields = {
  title: string;
  rule: string;
  img: ImageRef | null;
  ar: number;
  dates: DateRow[];
  who: string[];
  whoIn: string;
  tags: string[];
  tagIn: string;
  roomN: string;
  room: string;
  th: { n: string; u: string }[];
  memo: string;
  spoil: boolean;
  log: boolean;
  vis: Visibility;
  pw: string;
};

const minOf = (r: DateRow) => (parseInt(r.h, 10) || 0) * 60 + (parseInt(r.m, 10) || 0);

function blank(board: BoardItem): Fields {
  return {
    title: "",
    rule: "",
    img: null,
    ar: SESSION_AR.default,
    dates: [{ d: dayKey(new Date().toISOString()), h: "", m: "" }],
    who: [],
    whoIn: "",
    tags: [],
    tagIn: "",
    roomN: "",
    room: "",
    th: [{ n: "", u: "" }],
    memo: "",
    spoil: false,
    log: false,
    vis: defaultVis("session", board.view),
    pw: "",
  };
}

function fromPost(p: PostDetail): Fields {
  const s = readSession(p.data);
  return {
    title: p.title,
    rule: s.rule,
    img: s.card.img,
    ar: s.card.ar,
    dates: s.dates.length ? s.dates.map((x) => ({ d: x.d, h: String(Math.floor(x.min / 60)), m: String(x.min % 60) })) : [{ d: "", h: "", m: "" }],
    who: s.who,
    whoIn: "",
    tags: p.tags,
    tagIn: "",
    roomN: s.room.name,
    room: s.room.url,
    th: s.threads.length ? s.threads.map((t) => ({ n: t.n, u: t.u })) : [{ n: "", u: "" }],
    memo: s.memo,
    spoil: s.spoiler,
    log: false,
    vis: p.vis,
    pw: "",
  };
}

type Props = {
  board: BoardItem;
  target: FormTarget;
  onClose: () => void;
  /** 저장됨 — 세션 번호 · 로그 가져오기로 갈지 · 알림 글(주소가 바뀐 뒤에 띄워요) */
  onSaved: (id: string, goLog: boolean, text: string) => void;
  /** 편집할 수 없는 세션이었어요(쓴 사람이 아님 · 없음 — 고치기 주소로 왔을 때) */
  onDenied?: () => void;
  usedTags: string[];
  usedRules: string[];
};

export function SessionForm(props: Props) {
  const { target, board } = props;
  const ask = useCan();
  const q = useDoor<PostDetail>("get_post", [target.mode === "edit" ? target.id : ""], () => get_post(target.mode === "edit" ? target.id : ""), target.mode === "edit");
  const post = target.mode === "edit" && q.data?.ok && q.data.data.kind === "session" && q.data.data.board_id === board.id ? q.data.data : null;
  const editable = post ? isOk(ask("post.edit", postTargetOf(post, board))) : false;
  const denied = target.mode === "edit" && !!q.data && (!post || !editable);
  const { onDenied } = props;
  useEffect(() => {
    if (denied) onDenied?.();
  }, [denied, onDenied]);

  if (target.mode === "new") {
    if (!isOk(ask("post.create", boardTargetOf(board)))) return null;
    return <FormBody {...props} start={blank(board)} post={null} />;
  }
  if (!post || !editable) return null;
  return <FormBody key={post.id} {...props} start={fromPost(post)} post={post} />;
}

function FormBody({ board, target, onClose, onSaved, usedTags, usedRules, start, post }: Props & { start: Fields; post: PostDetail | null }) {
  const toast = useToast();
  const guard = useSaveGuard();
  const [f, setF] = useState<Fields>(start);
  const [err, setErr] = useState("");
  const [pwErr, setPwErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const editing = target.mode === "edit";
  const s0 = post ? readSession(post.data) : null;
  const set = (patch: Partial<Fields>) => setF((cur) => ({ ...cur, ...patch }));
  const dirty = JSON.stringify(f) !== JSON.stringify(start);

  const up = useUploader((item) => {
    const done = item.result;
    if (!done) return;
    setF((cur) => ({ ...cur, img: done.ref, ar: clampAr(done.h > 0 ? done.w / done.h : SESSION_AR.default) }));
  });
  const last = up.items.at(-1);
  const uploading = up.busy;
  useEffect(() => {
    if (last?.status === "error") toast.show(last.error ? UPLOAD_ERROR_TEXT[last.error] : FORM.imgFail);
  }, [last?.status, last?.error, toast]);
  const pick = (files: FileList | File[] | null) => {
    const one = files ? Array.from(files)[0] : undefined;
    if (one) up.add([one]);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    pick(e.dataTransfer.files);
  };

  const total = f.dates.reduce((a, r) => a + minOf(r), 0);
  const tagSug = useMemo(() => usedTags.filter((t) => !f.tags.includes(t)), [usedTags, f.tags]);
  const listId = `session-rules-${board.id}`;

  const addTo = (key: "who" | "tags", inKey: "whoIn" | "tagIn", max: number, tooMany: string) => {
    const v = f[inKey].trim().replace(/^#/, "");
    if (!v) return;
    if (f[key].includes(v)) return set({ [inKey]: "" } as Partial<Fields>);
    if (f[key].length >= max) return toast.show(tooMany);
    set({ [key]: [...f[key], v], [inKey]: "" } as Partial<Fields>);
  };
  const onEnter = (fn: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    // 한글을 조합하는 중의 Enter는 글자를 끝내는 것이라 넘겨요
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    fn();
  };

  async function save() {
    if (busy || uploading) return;
    const who = f.whoIn.trim() ? [...f.who, f.whoIn.trim()] : f.who;
    const tags = f.tagIn.trim() ? [...f.tags, f.tagIn.trim().replace(/^#/, "")] : f.tags;
    const dates = f.dates.filter((r) => isDay(r.d) && minOf(r) > 0).map((r) => ({ d: r.d, min: Math.min(SESSION_LIMITS.dayMin, minOf(r)) }));
    if (!f.title.trim()) return setErr(FORM.needTitle);
    if (!dates.length) return setErr(FORM.needDate);
    const urls = [f.room, ...f.th.map((t) => t.u)].map((u) => u.trim()).filter(Boolean);
    if (urls.some((u) => !checkLink(u).ok)) return setErr(FORM.badUrl);
    setErr("");
    setPwErr(undefined);
    const body = {
      title: f.title.trim(),
      vis: f.vis,
      password: f.pw,
      tags,
      session: {
        v: 1,
        rule: f.rule.trim(),
        card: { img: f.img, ar: f.ar },
        spoiler: f.spoil,
        dates,
        who,
        room: { name: f.roomN.trim(), url: f.room.trim() },
        threads: f.th.filter((t) => t.u.trim()).map((t) => ({ n: t.n.trim(), u: t.u.trim() })),
        memo: f.memo,
      },
    };
    setBusy(true);
    const res = await guard(() => (editing && post ? session_update(post.id, body) : session_create(board.id, body)));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      const fields = res.error === "invalid" ? (res.fields ?? []) : [];
      if (fields.includes("password")) return setPwErr(VIS_FIELD.pwShort);
      if (fields.includes("title")) return setErr(FORM.needTitle);
      if (fields.includes("dates")) return setErr(FORM.needDate);
      if (fields.includes("room") || fields.includes("threads")) return setErr(FORM.badUrl);
      if (fields.includes("who")) return setErr(LIMIT_TEXT.who);
      return setErr("저장하지 못했어요 · 다시 해 주세요");
    }
    onSaved(res.data.id, !editing && f.log, editing ? FORM.edited : FORM.done(body.title));
  }

  const tryClose = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  return (
    <>
      <Dialog
        open
        onClose={tryClose}
        keepOnOutside={dirty}
        wide
        className={styles.fm}
        testId="session-form"
        title={
          <span className={styles.fmTitle}>
            <b>{editing ? FORM.titleEdit : FORM.titleNew}</b>
            <span>{FORM.sub}</span>
          </span>
        }
        footer={
          <div className={styles.fmFoot}>
            <span className={styles.fmErr} role="alert">
              {err}
            </span>
            <Button onClick={tryClose}>{FORM.cancel}</Button>
            <Button tone="solid" onClick={() => void save()} disabled={busy || uploading} onMouseDown={(e) => e.preventDefault()}>
              {editing ? FORM.saveEdit : FORM.saveNew}
            </Button>
          </div>
        }
      >
        <button type="button" className={styles.fmX} aria-label="닫기" onClick={tryClose}>
          <Icon name="close" size={16} />
        </button>
        <div className={styles.fmBody}>
          <div className={styles.fmLeft}>
            <CardDrop img={f.img} ar={f.ar} uploading={uploading} onPick={() => fileRef.current?.click()} onDrop={onDrop} />
            <input
              ref={fileRef}
              type="file"
              accept={IMG_TYPES.join(",")}
              hidden
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = "";
              }}
            />
            <p className={styles.note}>{f.img ? FORM.noteHas(f.ar >= 1) : FORM.noteEmpty}</p>
            {f.img && (
              <button type="button" className={styles.fmAdd} onClick={() => set({ img: null, ar: SESSION_AR.default })}>
                {FORM.imgRemove}
              </button>
            )}
            <Toggle label={FORM.spoil} sub={FORM.spoilSub} on={f.spoil} onChange={(v) => set({ spoil: v })} />
            <VisibilityField
              kind="session"
              board={boardTargetOf(board)}
              value={f.vis}
              onChange={(vis) => set({ vis })}
              password={f.pw}
              onPassword={(pw) => set({ pw })}
              mode={editing ? "edit" : "new"}
              savedVis={post?.vis}
              pwError={pwErr}
            />
            <p className={styles.note}>{FORM.logVis}</p>
          </div>

          <div className={styles.fmRight}>
            <div className={styles.row2}>
              <label className={styles.f}>
                {FORM.title}
                <input className={styles.t} value={f.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} placeholder={FORM.titlePh} data-autofocus />
              </label>
              <label className={styles.f}>
                {FORM.rule}
                <input className={styles.t} value={f.rule} onChange={(e) => set({ rule: e.target.value })} placeholder={FORM.rulePh} list={listId} maxLength={SESSION_LIMITS.rule} />
              </label>
              <datalist id={listId}>
                {usedRules.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <fieldset className={styles.fs}>
              <legend className={styles.sub}>
                <span>{FORM.dates}</span>
                <span>
                  {FORM.total} <b>{hmK(total)}</b>
                </span>
              </legend>
              {f.dates.map((r, i) => (
                <div className={styles.dr} key={i}>
                  <input type="date" aria-label={FORM.date} value={r.d} onChange={(e) => set({ dates: f.dates.map((x, j) => (j === i ? { ...x, d: e.target.value } : x)) })} />
                  <input type="number" inputMode="numeric" min={0} max={24} aria-label={FORM.hours} value={r.h} onChange={(e) => set({ dates: f.dates.map((x, j) => (j === i ? { ...x, h: e.target.value } : x)) })} />
                  <span>{FORM.hours}</span>
                  <input type="number" inputMode="numeric" min={0} max={59} aria-label={FORM.mins} value={r.m} onChange={(e) => set({ dates: f.dates.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)) })} />
                  <span>{FORM.mins}</span>
                  <button type="button" className={styles.x} aria-label={FORM.dropDate} onClick={() => set({ dates: f.dates.length > 1 ? f.dates.filter((_, j) => j !== i) : [{ d: "", h: "", m: "" }] })}>
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
              <button type="button" className={styles.fmAdd} onClick={() => (f.dates.length >= SESSION_LIMITS.dates ? toast.show(LIMIT_TEXT.dates) : set({ dates: [...f.dates, { d: "", h: "", m: "" }] }))}>
                {FORM.addDate}
              </button>
            </fieldset>

            <div>
              <div className={styles.sub}>
                <span>{FORM.who}</span>
              </div>
              <div className={styles.tg}>
                {f.who.map((w, i) => (
                  <span className={styles.it} key={`${w}-${i}`}>
                    {w}
                    <button type="button" aria-label={`${w} ${FORM.remove}`} onClick={() => set({ who: f.who.filter((_, j) => j !== i) })}>
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                ))}
                <input
                  value={f.whoIn}
                  maxLength={SESSION_LIMITS.field}
                  onChange={(e) => set({ whoIn: e.target.value })}
                  onKeyDown={onEnter(() => addTo("who", "whoIn", SESSION_LIMITS.who, LIMIT_TEXT.who))}
                  placeholder={FORM.whoPh}
                  aria-label={FORM.whoAdd}
                />
              </div>
            </div>

            <div>
              <div className={styles.sub}>
                <span>{FORM.tags}</span>
              </div>
              <div className={styles.tg}>
                {f.tags.map((t, i) => (
                  <span className={styles.it} key={`${t}-${i}`}>
                    #{t}
                    <button type="button" aria-label={`#${t} ${FORM.remove}`} onClick={() => set({ tags: f.tags.filter((_, j) => j !== i) })}>
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                ))}
                <input value={f.tagIn} onChange={(e) => set({ tagIn: e.target.value })} onKeyDown={onEnter(() => addTo("tags", "tagIn", TAG_MAX.perPost, LIMIT_TEXT.tags))} placeholder={FORM.tagsPh} aria-label={FORM.tagAdd} />
              </div>
              {tagSug.length > 0 && (
                <div className={styles.sug}>
                  <span>{FORM.used}</span>
                  {tagSug.map((t) => (
                    <button key={t} type="button" onClick={() => set({ tags: [...f.tags, t] })}>
                      #{t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className={styles.sub}>
                <span>{FORM.room}</span>
              </div>
              <div className={styles.tw}>
                <input value={f.roomN} maxLength={SESSION_LIMITS.field} onChange={(e) => set({ roomN: e.target.value })} placeholder={FORM.roomNamePh} aria-label={FORM.roomNameAria} />
                <input type="url" inputMode="url" value={f.room} onChange={(e) => set({ room: e.target.value })} placeholder={FORM.roomUrlPh} aria-label={FORM.roomUrlAria} />
              </div>
            </div>

            <div>
              <div className={styles.sub}>
                <span>{FORM.threads}</span>
              </div>
              {f.th.map((t, i) => (
                <div className={styles.tw} key={i}>
                  <input value={t.n} maxLength={SESSION_LIMITS.field} onChange={(e) => set({ th: f.th.map((x, j) => (j === i ? { ...x, n: e.target.value } : x)) })} placeholder={FORM.threadNamePh} aria-label={FORM.threadNameAria} />
                  <input type="url" inputMode="url" value={t.u} onChange={(e) => set({ th: f.th.map((x, j) => (j === i ? { ...x, u: e.target.value } : x)) })} placeholder={FORM.threadUrlPh} aria-label={FORM.threadUrlAria} />
                  <button type="button" className={styles.x} aria-label={FORM.dropThread} onClick={() => set({ th: f.th.filter((_, j) => j !== i) })}>
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
              <button type="button" className={styles.fmAdd} onClick={() => (f.th.length >= SESSION_LIMITS.threads ? toast.show(LIMIT_TEXT.threads) : set({ th: [...f.th, { n: "", u: "" }] }))}>
                {FORM.addThread}
              </button>
            </div>

            {editing && s0?.has_log ? (
              <p className={styles.note}>{FORM.logHas}</p>
            ) : (
              <Toggle label={FORM.log} sub={f.log ? FORM.logOn : FORM.logOff} on={f.log} onChange={(v) => set({ log: v })} />
            )}

            <label className={styles.f}>
              {FORM.memo}
              <textarea className={styles.t} value={f.memo} maxLength={SESSION_LIMITS.memo} onChange={(e) => set({ memo: e.target.value })} placeholder={FORM.memoPh} />
            </label>
          </div>
        </div>
      </Dialog>
      <Dialog
        open={asking}
        alert
        onClose={() => setAsking(false)}
        title={FORM.leaveAsk}
        footer={
          <>
            <Button onClick={() => setAsking(false)}>{FORM.leaveNo}</Button>
            <Button tone="danger" onClick={() => {
              setAsking(false);
              onClose();
            }}>
              {FORM.leaveYes}
            </Button>
          </>
        }
      />
    </>
  );
}

/** 세션카드 그림 칸 — 원본 비율 미리보기(자르지 않음) · 누르거나 끌어다 놓기 */
function CardDrop({ img, ar, uploading, onPick, onDrop }: { img: ImageRef | null; ar: number; uploading: boolean; onPick: () => void; onDrop: (e: DragEvent) => void }) {
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url : null;
  return (
    <button type="button" className={styles.drop} onClick={onPick} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} aria-label={FORM.dropLabel} data-has={url ? "1" : "0"}>
      {url ? (
        <span className={styles.pvw} style={{ aspectRatio: String(ar), backgroundImage: `url("${url.replace(/"/g, "%22")}")` }} />
      ) : (
        <>
          <Icon name="image" size={28} />
          <span className={styles.dropText}>{uploading ? FORM.uploading : FORM.drop}</span>
        </>
      )}
      {url && uploading && <span className={styles.dropBusy}>{FORM.uploading}</span>}
    </button>
  );
}

/** 켜고 끄는 칸(시안 .tgl — 글 + 작은 설명 + 스위치) */
function Toggle({ label, sub, on, onChange }: { label: string; sub: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={styles.tgl} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        {label}
        <br />
        <small>{sub}</small>
      </span>
      <i aria-hidden="true" />
    </button>
  );
}
