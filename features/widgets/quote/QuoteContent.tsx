"use client";

/**
 * 대사 이미지 · 설정 탭 넷(F19 · D4 5-4 "그림 · 대사 · 모션 · 말풍선" · 시안 8-11 오른쪽 패널).
 * - 그림: 그림 바꾸기(배경 투명 PNG — 파일) · 앨범에서 고르기 · 좌우 뒤집기. 크기는 공통 [레이아웃·크기] 탭의 폭 막대(80 ~ 420 — 시안 값).
 * - 대사: 대사 목록(고치기 · ↑ ↓ · 빼기 = 묻기 → 빼기 → 되돌리기) · [+ 대사 추가] · 고르는 방식(무작위 / 차례대로).
 * - 모션: 누를 때 모션 · 평소 움직임(고르면 바로 한 번 보여 줘요 — 시안처럼).
 * - 말풍선: 모양 · 자리 · 보이는 시간 · 색(홈 테마 / 따로: 바탕 · 글자 · 테두리) · [말풍선 미리보기].
 * 시안의 [+ 꺼내기] · [홈에서 빼기]는 위젯 서랍(새 위젯 · 넣어 두기)이 해요.
 */

import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { QUOTE_LIMITS } from "@/lib/config/limits";
import { QUOTE_BUBBLES, QUOTE_IDLE, QUOTE_MOTIONS, QUOTE_POSITIONS } from "@/lib/config/keys";
import { QUOTE_W } from "@/lib/text/widgetF19";
import { QUOTE_DURS, readQuote, type QuoteCfg } from "@/lib/widgets/f19Cfg";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, moved, PickButton, RowTools, Sec, Seg } from "../content/Fields";
import { ColorRow } from "../notice/NoticeContent";
import box from "../content/content.module.css";
import { fireQuote } from "./quoteBus";
import styles from "./panel.module.css";

/* ── 그림 ─────────────────────────────────────────────── */

export function QuotePic({ widget: w }: WidgetBodyProps) {
  const c = useCfg<QuoteCfg>(w, readQuote);
  const st = useImageUrl(c.cfg.img);
  const url = st.status === "ok" ? st.image.url : null;
  return (
    <div data-testid="quote-pic-pane">
      <Hint>{QUOTE_W.hint}</Hint>
      <div className={styles.prev} data-empty={url ? undefined : "1"}>
        {url ? <i style={{ backgroundImage: `url(${JSON.stringify(url)})`, transform: c.cfg.flip ? "scaleX(-1)" : undefined }} /> : <span>{QUOTE_W.picNone}</span>}
      </div>
      <div className={box.btns}>
        <PickButton tone="solid" label={QUOTE_W.picUp} title={QUOTE_W.picTitle} album={false} done={QUOTE_W.picDone} onPick={(img) => c.set((x) => ({ ...x, img }), true)} />
        <PickButton label={QUOTE_W.picAlbum} title={QUOTE_W.picTitle} done={QUOTE_W.picAlbumDone} onPick={(img) => c.set((x) => ({ ...x, img }), true)} />
      </div>
      <Hint>{QUOTE_W.picHint}</Hint>
      <Seg
        label={QUOTE_W.flip}
        value={c.cfg.flip}
        options={[
          [false, QUOTE_W.flipNo],
          [true, QUOTE_W.flipYes],
        ] as const}
        onPick={(v) => c.set((x) => ({ ...x, flip: v }), true)}
      />
    </div>
  );
}

/* ── 대사 ─────────────────────────────────────────────── */

export function QuoteLines({ widget: w }: WidgetBodyProps) {
  const c = useCfg<QuoteCfg>(w, readQuote);
  const del = useDelete();
  const lines = c.cfg.lines;
  const full = lines.length >= QUOTE_LIMITS.lines;
  return (
    <div data-testid="quote-lines">
      <Sec>{QUOTE_W.linesHead(lines.length)}</Sec>
      {lines.length > 0 ? (
        <ol className={box.list}>
          {lines.map((l, i) => (
            <li key={i} className={box.item}>
              <div className={box.itemHead}>
                <input
                  className={box.text}
                  value={l}
                  maxLength={QUOTE_LIMITS.line}
                  aria-label={QUOTE_W.lineAria(i + 1)}
                  onChange={(e) => {
                    const v = e.target.value;
                    c.set((x) => ({ ...x, lines: x.lines.map((y, j) => (j === i ? v : y)) }));
                  }}
                  data-testid="quote-line"
                />
                <RowTools
                  upLabel={QUOTE_W.up}
                  downLabel={QUOTE_W.down}
                  removeLabel={QUOTE_W.lineRemove}
                  onUp={i > 0 ? () => c.set((x) => ({ ...x, lines: moved(x.lines, i, -1) }), true) : undefined}
                  onDown={i < lines.length - 1 ? () => c.set((x) => ({ ...x, lines: moved(x.lines, i, 1) }), true) : undefined}
                  onRemove={(el) => {
                    const after = { ...c.cfg, lines: c.cfg.lines.filter((_, j) => j !== i) };
                    del.ask({
                      kind: "soft",
                      verb: "빼기",
                      anchor: el,
                      question: QUOTE_W.lineRemoveQ,
                      doneText: QUOTE_W.lineRemoved,
                      hide: () => c.preview(after),
                      unhide: () => c.preview(null),
                      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
                    });
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <Hint>{QUOTE_W.noLines}</Hint>
      )}
      <div className={box.btns}>
        <Button disabled={full} onClick={() => c.set((x) => ({ ...x, lines: [...x.lines, QUOTE_W.lineNew] }), true)} data-testid="quote-line-add">
          {QUOTE_W.lineAdd}
        </Button>
      </div>
      {full && <Hint>{QUOTE_W.linesFull(QUOTE_LIMITS.lines)}</Hint>}
      <Seg label={QUOTE_W.ord} value={c.cfg.ord} options={(["rand", "seq"] as const).map((k) => [k, QUOTE_W.ords[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, ord: v }), true)} />
    </div>
  );
}

/* ── 모션 ─────────────────────────────────────────────── */

export function QuoteMotionPane({ widget: w }: WidgetBodyProps) {
  const c = useCfg<QuoteCfg>(w, readQuote);
  const pick = (patch: Partial<QuoteCfg>) => {
    const next = { ...c.cfg, ...patch };
    c.set(next, true);
    fireQuote(w.id, next);
  };
  return (
    <div data-testid="quote-motion">
      <Seg label={QUOTE_W.mo} value={c.cfg.mo} options={QUOTE_MOTIONS.map((k) => [k, QUOTE_W.mos[k]] as const)} onPick={(v) => pick({ mo: v })} />
      <Seg label={QUOTE_W.idle} value={c.cfg.idle} options={QUOTE_IDLE.map((k) => [k, QUOTE_W.idles[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, idle: v }), true)} />
      <Hint>{QUOTE_W.motionNote}</Hint>
    </div>
  );
}

/* ── 말풍선 ───────────────────────────────────────────── */

export function QuoteBubblePane({ widget: w }: WidgetBodyProps) {
  const c = useCfg<QuoteCfg>(w, readQuote);
  const pick = (patch: Partial<QuoteCfg>, show = true) => {
    const next = { ...c.cfg, ...patch };
    c.set(next, true);
    if (show) fireQuote(w.id, next);
  };
  return (
    <div data-testid="quote-bubble-pane">
      <Seg label={QUOTE_W.bub} value={c.cfg.bub} options={QUOTE_BUBBLES.map((k) => [k, QUOTE_W.bubs[k]] as const)} onPick={(v) => pick({ bub: v })} />
      <Seg label={QUOTE_W.pos} value={c.cfg.pos} options={QUOTE_POSITIONS.map((k) => [k, QUOTE_W.poses[k]] as const)} onPick={(v) => pick({ pos: v })} />
      <Hint>{QUOTE_W.mobileNote}</Hint>
      <Seg label={QUOTE_W.dur} value={c.cfg.dur} options={QUOTE_DURS.map((k) => [k, QUOTE_W.durs[k] ?? `${k}초`] as const)} onPick={(v) => pick({ dur: v }, false)} />
      <Seg
        label={QUOTE_W.color}
        value={c.cfg.color}
        options={[
          ["home", QUOTE_W.colorHome],
          ["custom", QUOTE_W.colorCustom],
        ] as const}
        onPick={(v) => pick({ color: v })}
      />
      {c.cfg.color === "custom" &&
        (["bb", "bt", "bl"] as const).map((k) => (
          <ColorRow key={k} label={QUOTE_W.cols[k]} aria={QUOTE_W.colAria(QUOTE_W.cols[k])} value={c.cfg.cols[k]} onChange={(v) => c.set((x) => ({ ...x, cols: { ...x.cols, [k]: v } }))} />
        ))}
      <div className={box.btns}>
        <Button onClick={() => fireQuote(w.id, c.cfg)} data-testid="quote-try">
          {QUOTE_W.tryIt}
        </Button>
      </div>
    </div>
  );
}
