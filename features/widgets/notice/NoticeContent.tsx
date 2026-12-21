"use client";

/**
 * 흐르는 공지 · 설정 탭 둘(F18 ② · 시안 8-13 오른쪽 패널 "공지" · "모양").
 * - 공지: 공지 글 · 링크(https 또는 홈 안 주소 — 붙여 넣은 이 홈 주소는 홈 안 주소로 다듬어요) · 순서(↑ ↓) · 빼기(묻기 → 빼기 → 되돌리기)
 *   · 공지 사이 기호 · 흐르는 속도 · 흐르는 쪽 · 마우스를 올리면. 공지는 모든 레이아웃이 같이 써요.
 * - 모양: 지금 레이아웃의 글자 크기 · 글꼴 · (바탕화면에 붙이는 공지면) 기울기 · (테이프면) 무늬 · 글자색 · (상단 띠면) 띠 바탕.
 *   레이아웃을 바꾸면 글자 크기 · 글꼴 · 기울기는 그 모양의 처음 값으로 돌아가요(문 — 시안 ly2).
 *   폭은 공통 [레이아웃·크기] 탭의 폭 막대(160 ~ 900)에서 바꿔요.
 */

import { useState, type CSSProperties } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Button } from "@/components/common/Button";
import { DECO_RANGE, NOTICE_LIMITS, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { NOTICE_W } from "@/lib/text/widgetF18b";
import { cleanLink, fixLink } from "@/lib/widgets/content";
import { NOTICE_PLACED, layoutLabel } from "@/lib/widgets/kinds";
import { NOTICE_FONTS, NOTICE_SEPS, noticeLook, readNotice, type NoticeCfg, type NoticeMsg } from "@/lib/widgets/f18bCfg";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, moved, Range, RowTools, Sec, Seg } from "../content/Fields";
import box from "../content/content.module.css";
import styles from "./panel.module.css";

const HEX = /^#[0-9a-f]{6}$/i;

/** 색 한 줄 — 색 고르기 + 코드 칸(시안 crow · 패널 색 줄과 같은 모양) */
export function ColorRow({ label, aria, value, onChange }: { label: string; aria: string; value: string; onChange: (v: string) => void }) {
  const [hex, setHex] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setHex(value);
  }
  const bad = !HEX.test(hex.trim());
  return (
    <>
      <div className={styles.crow}>
        <span>{label}</span>
        <label className={styles.sw} style={{ background: value } as CSSProperties}>
          <input type="color" value={value} aria-label={aria} onChange={(e) => onChange(e.target.value.toLowerCase())} />
        </label>
        <input
          className={styles.hx}
          value={hex}
          aria-label={NOTICE_W.hex(aria)}
          aria-invalid={bad || undefined}
          maxLength={7}
          onChange={(e) => {
            setHex(e.target.value);
            const v = e.target.value.trim();
            if (HEX.test(v)) onChange(v.toLowerCase());
          }}
        />
      </div>
      {bad && <Hint bad>{NOTICE_W.hexBad}</Hint>}
    </>
  );
}

/** 공지 한 줄의 링크 칸(친 그대로 보여 주고 · 다듬은 주소가 맞을 때만 저장) */
function LinkField({ value, index, onChange }: { value: string; index: number; onChange: (v: string) => void }) {
  const [link, setLink] = useState(value);
  const origin = typeof window === "undefined" ? undefined : window.location.origin;
  const fixed = fixLink(link, origin);
  const bad = cleanLink(fixed) === null;
  return (
    <>
      <input
        className={box.text}
        value={link}
        maxLength={WIDGET_CFG_LIMITS.link}
        placeholder={NOTICE_W.linkPh}
        aria-label={NOTICE_W.linkAriaN(index + 1)}
        aria-invalid={bad || undefined}
        inputMode="url"
        onChange={(e) => {
          setLink(e.target.value);
          const v = cleanLink(fixLink(e.target.value, origin));
          if (v !== null) onChange(v);
        }}
      />
      {bad ? <Hint bad>{NOTICE_W.linkBad}</Hint> : fixed !== link.trim() ? <Hint>{NOTICE_W.linkFixed(fixed)}</Hint> : null}
    </>
  );
}

/* ── 공지 탭 ─────────────────────────────────────────── */

export function NoticeMsgs({ widget: w }: WidgetBodyProps) {
  const c = useCfg<NoticeCfg>(w, readNotice);
  const del = useDelete();
  const msgs = c.cfg.msgs;
  const full = msgs.length >= NOTICE_LIMITS.msgs;
  const put = (i: number, patch: Partial<NoticeMsg>, now = false) => c.set((cfg) => ({ ...cfg, msgs: cfg.msgs.map((m, j) => (j === i ? { ...m, ...patch } : m)) }), now);
  const SP = DECO_RANGE.notice.speed;

  return (
    <div data-testid="notice-content">
      <Sec>{NOTICE_W.msgsHead(msgs.length)}</Sec>
      <Hint>{NOTICE_W.shareNote}</Hint>
      {msgs.length > 0 && (
        <ol className={box.list}>
          {msgs.map((m, i) => (
            <li key={i} className={box.item}>
              <div className={box.itemHead}>
                <input className={box.text} value={m.t} maxLength={NOTICE_LIMITS.text} aria-label={NOTICE_W.msgAria(i + 1)} onChange={(e) => put(i, { t: e.target.value })} data-testid="notice-msg" />
                <RowTools
                  upLabel={NOTICE_W.up}
                  downLabel={NOTICE_W.down}
                  removeLabel={NOTICE_W.remove}
                  onUp={i > 0 ? () => c.set((cfg) => ({ ...cfg, msgs: moved(cfg.msgs, i, -1) }), true) : undefined}
                  onDown={i < msgs.length - 1 ? () => c.set((cfg) => ({ ...cfg, msgs: moved(cfg.msgs, i, 1) }), true) : undefined}
                  onRemove={(el) => {
                    const before = c.cfg;
                    const after = { ...before, msgs: before.msgs.filter((_, j) => j !== i) };
                    del.ask({
                      kind: "soft",
                      verb: "빼기",
                      anchor: el,
                      question: NOTICE_W.removeQ,
                      doneText: NOTICE_W.removed,
                      hide: () => c.preview(after),
                      unhide: () => c.preview(null),
                      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
                    });
                  }}
                />
              </div>
              <div className={styles.fields}>
                <LinkField key={`${i}-${m.link}`} value={m.link} index={i} onChange={(v) => put(i, { link: v })} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className={box.btns}>
        <Button disabled={full} onClick={() => c.set((cfg) => ({ ...cfg, msgs: [...cfg.msgs, { t: NOTICE_W.addText, link: "" }] }), true)} data-testid="notice-add">
          {NOTICE_W.add}
        </Button>
      </div>
      {full && <Hint>{NOTICE_W.full(NOTICE_LIMITS.msgs)}</Hint>}
      <Seg label={NOTICE_W.sep} value={c.cfg.sep} options={NOTICE_SEPS.map((s) => [s, s || NOTICE_W.sepNone] as const)} onPick={(v) => c.set((cfg) => ({ ...cfg, sep: v }), true)} />
      <Range label={NOTICE_W.speed} value={c.cfg.speed} min={SP.min} max={SP.max} unit="" onChange={(v) => c.set((cfg) => ({ ...cfg, speed: v }))} />
      <Seg label={NOTICE_W.dir} value={c.cfg.dir} options={(["left", "right", "stop"] as const).map((d) => [d, NOTICE_W.dirs[d]] as const)} onPick={(v) => c.set((cfg) => ({ ...cfg, dir: v }), true)} />
      <Seg label={NOTICE_W.hover} value={c.cfg.hover_pause} options={[[true, NOTICE_W.hoverPause], [false, NOTICE_W.hoverGo]] as const} onPick={(v) => c.set((cfg) => ({ ...cfg, hover_pause: v }), true)} />
      <Hint>{NOTICE_W.motionNote}</Hint>
    </div>
  );
}

/* ── 모양 탭 ─────────────────────────────────────────── */

export function NoticeLook({ widget: w }: WidgetBodyProps) {
  const c = useCfg<NoticeCfg>(w, readNotice);
  const cfg = c.cfg;
  const layout = w.layout;
  const look = noticeLook(cfg, layout);
  const placed = (NOTICE_PLACED as readonly string[]).includes(layout);
  const FS = DECO_RANGE.notice.fontPx;
  const ROT = DECO_RANGE.notice.rotateDeg;
  const changed = cfg.fs !== null || cfg.font !== null || cfg.rot !== null;

  return (
    <div data-testid="notice-look">
      <Sec>{NOTICE_W.tabLook}</Sec>
      <Hint>{NOTICE_W.layoutNow(layoutLabel("notice", layout))}</Hint>
      <Range label={NOTICE_W.fs} value={look.fs} min={FS.min} max={FS.max} unit="px" onChange={(v) => c.set((x) => ({ ...x, fs: v }))} />
      <Seg label={NOTICE_W.font} value={look.font} options={NOTICE_FONTS.map((f) => [f, NOTICE_W.fonts[f]] as const)} onPick={(v) => c.set((x) => ({ ...x, font: v }), true)} />
      {placed && (
        <>
          <Range label={NOTICE_W.rot} value={look.rot} min={ROT.min} max={ROT.max} unit="°" onChange={(v) => c.set((x) => ({ ...x, rot: v }))} />
          <Hint>{NOTICE_W.placedHint}</Hint>
        </>
      )}
      {layout === "bar" && <Hint>{NOTICE_W.bandHint}</Hint>}
      {layout === "tape" && <Seg label={NOTICE_W.tape} value={cfg.tape} options={(["plain", "stripe"] as const).map((t) => [t, NOTICE_W.tapes[t]] as const)} onPick={(v) => c.set((x) => ({ ...x, tape: v }), true)} />}
      {layout !== "bar" && (
        <>
          <Seg label={NOTICE_W.color} value={cfg.color} options={[["home", NOTICE_W.colorHome], ["custom", NOTICE_W.colorCustom]] as const} onPick={(v) => c.set((x) => ({ ...x, color: v }), true)} />
          {cfg.color === "custom" && <ColorRow label={NOTICE_W.color} aria={NOTICE_W.colorAria} value={cfg.color_v} onChange={(v) => c.set((x) => ({ ...x, color_v: v }))} />}
        </>
      )}
      {layout === "bar" && <ColorRow label={NOTICE_W.barBg} aria={NOTICE_W.barBgAria} value={cfg.bar_bg} onChange={(v) => c.set((x) => ({ ...x, bar_bg: v }))} />}
      {layout === "win" && <Hint>{NOTICE_W.winLook}</Hint>}
      <div className={box.btns}>
        <Button disabled={!changed} onClick={() => c.set((x) => ({ ...x, fs: null, font: null, rot: null }), true)}>
          {NOTICE_W.reset}
        </Button>
      </div>
    </div>
  );
}
