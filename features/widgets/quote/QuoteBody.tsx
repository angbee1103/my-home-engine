"use client";

/**
 * 대사 이미지 위젯의 안(F19 · 시안 8-11 · 8-12 · D5 6장 quote · D4 5-4).
 *
 * - 창 없이 스티커처럼 바탕화면에 붙어요(공통 틀 WidgetWindow가 통째로 끌어 옮김 — 누구나 내 화면에서 · 서랍을 연 동안은 원래 배치).
 * - 그림을 누르면 저장한 대사 가운데 하나가 말풍선으로 떠올랐다가 위로 사라져요 — 무작위(같은 대사 연달아 안 나옴) / 차례대로.
 *   끌어 옮긴 바로 그 누르기는 대사를 띄우지 않아요(data-moved).
 * - 누를 때 모션(무작위는 직전과 다른 모션) · 평소 움직임 · 말풍선 모양 · 자리 · 보이는 시간 · 색(홈 테마 / 따로).
 *   하트 뿅 · 반짝은 그림 위로 작은 하트 · 별이 튀어나와요(포인트 색).
 * - 그림은 보는 사람이 읽을 수 있을 때만(문이 view.quote_img로 — 앨범 글이면 그 글을 읽을 수 있는 사람에게만).
 * - 기기의 "동작 줄이기"면 움직이지 않고 말풍선만 떠요(CSS) · 홈의 "모션 끄기"는 눌렀을 때의 모션을 끄지 않아요(R4-55 ① — 들어올 때 · 올렸을 때만).
 * - 모바일(쌓아서 그림)에서는 말풍선이 늘 그림 위에(오른쪽 · 왼쪽이면 화면 밖으로 넘쳐서).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { QUOTE_W } from "@/lib/text/widgetF19";
import { nextLine, nextMotion, readQuote, type QuoteCfg, type QuoteMotion } from "@/lib/widgets/f19Cfg";
import type { WidgetBodyProps } from "../registry";
import { onQuoteFire } from "./quoteBus";
import styles from "./quote.module.css";

type Pop = { text: string; n: number; mo: QuoteMotion; cfg: QuoteCfg };

function Heart() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 14S1.5 10 1.5 5.6C1.5 3.6 3 2.2 4.9 2.2c1.3 0 2.4.7 3.1 1.7.7-1 1.8-1.7 3.1-1.7 1.9 0 3.4 1.4 3.4 3.4C14.5 10 8 14 8 14z" fill="currentColor" />
    </svg>
  );
}
function Spark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.2c.5 3.6 1.6 4.7 5.2 5.2-3.6.5-4.7 1.6-5.2 5.2-.5-3.6-1.6-4.7-5.2-5.2 3.6-.5 4.7-1.6 5.2-5.2z" fill="currentColor" />
    </svg>
  );
}

export function QuoteBody({ widget: w, mobile }: WidgetBodyProps) {
  const cfg = useMemo(() => readQuote(w.cfg), [w.cfg]);
  const img = w.view?.quote_img ?? null;
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url : null;
  const ar = st.status === "ok" && st.image.w > 0 && st.image.h > 0 ? st.image.w / st.image.h : 1;
  const [pop, setPop] = useState<Pop | null>(null);
  const n = useRef(0);
  const lastLine = useRef<number | null>(null);
  const lastMo = useRef<QuoteMotion | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fire = useCallback(
    (over?: QuoteCfg) => {
      const c = over ?? cfg;
      const i = nextLine(c, lastLine.current);
      const mo = nextMotion(c.mo, lastMo.current);
      lastMo.current = mo;
      const my = ++n.current;
      if (i === null) {
        // 대사가 없으면 모션만(꾸미는 사람이 미리보기를 눌러도 반응이 있게)
        setPop({ text: "", n: my, mo, cfg: c });
      } else {
        lastLine.current = i;
        setPop({ text: c.lines[i]!, n: my, mo, cfg: c });
      }
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (n.current === my) setPop(null);
      }, c.dur * 1000 + 100);
    },
    [cfg],
  );

  useEffect(() => onQuoteFire(w.id, fire), [w.id, fire]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const tap = (e: MouseEvent<HTMLElement>) => {
    // 끌어 옮긴 바로 그 누르기는 대사를 띄우지 않아요
    if ((e.currentTarget as HTMLElement).closest("[data-moved]")) return;
    fire();
  };

  const c = pop?.cfg ?? cfg;
  const mo = pop ? pop.mo : null;
  const g = pop ? String(pop.n % 2) : undefined;
  const pos = mobile ? "top" : c.pos;
  const colors: CSSProperties =
    c.color === "custom"
      ? ({ "--bb": c.cols.bb, "--bt": c.cols.bt, "--bl": c.cols.bl } as CSSProperties)
      : ({ "--bb": "var(--c-sf)", "--bt": "var(--c-tx)", "--bl": "var(--c-tx)" } as CSSProperties);
  const fx = pop && (mo === "heart" || mo === "spark") ? mo : null;

  return (
    <div className={styles.wrap} data-mobile={mobile ? "1" : undefined} style={{ ...colors, "--bd": `${c.dur}s` } as CSSProperties} data-testid="quote">
      <button type="button" className={styles.ch} aria-label={QUOTE_W.aria} onClick={tap} data-testid="quote-pic" data-drag-ok="">
        <span className={styles.idle} data-idle={c.idle}>
          <span className={styles.im} data-mo={mo ?? undefined} data-g={g}>
            {url ? (
              <i className={styles.pic} data-flip={c.flip ? "1" : undefined} style={{ aspectRatio: String(ar), backgroundImage: `url(${JSON.stringify(url)})` }} />
            ) : (
              <span className={styles.none}>
                <Icon name="wQuote" size={26} />
                <span>{QUOTE_W.noImg}</span>
              </span>
            )}
          </span>
        </span>
      </button>
      {fx && (
        <span className={styles.fx} data-g={g} aria-hidden="true">
          {[0, 1, 2, 3].map((k) => (
            <i key={k}>{fx === "heart" ? <Heart /> : <Spark />}</i>
          ))}
        </span>
      )}
      {pop && pop.text && (
        <div key={pop.n} className={styles.bub} data-b={c.bub} data-p={pos} data-g={g} role="status" data-testid="quote-bubble">
          {pop.text}
        </div>
      )}
    </div>
  );
}
