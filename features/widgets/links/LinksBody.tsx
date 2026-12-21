"use client";

/**
 * 배너창 위젯의 안(F18 ② · 시안 8-19 · 8-20 · D5 6장 links) — 친구·지인 홈의 배너를 걸어 두는 링크 모음.
 * 레이아웃 셋: 목록(배너 · 이름 · 주소 한 줄씩) · 작은 버튼(88×31 바둑판) · 흐르는 띠(옆으로 천천히 · 올리면 멈춤).
 *
 * - 배너 목록 · 내 배너는 홈 설정이라 모든 테마 · 모든 배너창 위젯이 같이 써요(문이 view.links · view.my_banner로 줘요 — 누구나 읽는 것).
 * - 그림 배너는 그림만(그림 안에 글이 있으니까) · 그림이 없으면 이름이 글자 배너로(바탕색 + 밝기에 맞춘 글자색).
 * - 누르면 새 창(rel="noopener noreferrer") / 이 창에서. 주소를 아직 안 넣은 배너는 눌러도 안 열려요.
 * - 위젯 아래 "MY BANNER" 줄: 내 배너 + [코드 복사] — 손님이 자기 홈에 걸 `<a><img></a>` 코드를 복사해요.
 *   복사가 안 되는 브라우저면 코드를 보여 주고 직접 복사하게 해요.
 * - 흐르는 띠는 기기의 "동작 줄이기"면 멈춰요(대신 옆으로 밀어서 봐요).
 */

import { useState, type CSSProperties } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { myBannerSrc } from "@/lib/data/myBannerSrc";
import { get_home, type HomeInfo } from "@/lib/data";
import type { LinkBannerItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { luminance } from "@/lib/shell/theme";
import { LINKS_W } from "@/lib/text/widgetF18b";
import { bannerCode, bannerHost, flowSeconds, readLinks, readMyBanner, type MyBanner } from "@/lib/widgets/f18bCfg";
import type { WidgetBodyProps } from "../registry";
import { WLink } from "../content/WLink";
import { useHiddenBanners } from "./linksBus";
import styles from "./links.module.css";

type TileItem = Pick<LinkBannerItem, "img" | "name" | "bc">;

/** 배너 한 칸의 그림(그림이 있으면 그림만 · 없으면 이름 글자) */
function TileFace({ b }: { b: TileItem }) {
  const st = useImageUrl(b.img);
  // eslint-disable-next-line @next/next/no-img-element -- 이 홈의 꾸밈 그림 주소(가짜는 blob:)라 next/image를 거치지 않아요
  if (b.img && st.status === "ok") return <img className={styles.img} src={st.image.url} alt="" draggable={false} />;
  return (
    <span className={styles.ov}>
      <i aria-hidden="true" />
      {b.name.replace(/[[\]]/g, "")}
    </span>
  );
}

function tileStyle(bc: string): CSSProperties {
  return { "--bc": bc, "--bt2": luminance(bc) > 0.4 ? "#111111" : "#ffffff" } as CSSProperties;
}

function Tile({ b, off, same, hidden, className }: { b: LinkBannerItem; off: boolean; same: boolean; hidden?: boolean; className?: string }) {
  const cls = `${styles.bn} ${className ?? ""}`;
  if (!b.url) {
    return (
      <span className={cls} style={tileStyle(b.bc)} title={LINKS_W.noUrl(b.name)} role={hidden ? undefined : "img"} aria-label={hidden ? undefined : LINKS_W.noUrl(b.name)} aria-hidden={hidden || undefined}>
        <TileFace b={b} />
      </span>
    );
  }
  return (
    <span className={cls} style={tileStyle(b.bc)} aria-hidden={hidden || undefined}>
      <WLink href={b.url} off={off} same={same} hidden={hidden} className={styles.fill} label={LINKS_W.open(b.name)} title={b.name} testId={hidden ? undefined : "links-banner"}>
        <TileFace b={b} />
      </WLink>
    </span>
  );
}

/** 위젯 아래 "MY BANNER" 줄 */
function Mine({ my, homeName }: { my: MyBanner; homeName: string }) {
  const toast = useToast();
  const pic = useImageUrl(my.img);
  const [code, setCode] = useState<string | null>(null);
  const name = my.name || homeName;
  const imgUrl = my.img && pic.status === "ok" ? pic.image.url : null;
  const copy = async () => {
    const text = bannerCode(`${window.location.origin}/`, myBannerSrc(window.location.origin, imgUrl), my.size, name);
    try {
      await navigator.clipboard.writeText(text);
      setCode(null);
      toast.show(LINKS_W.copied);
    } catch {
      setCode(text);
      toast.show(LINKS_W.copyFail);
    }
  };
  return (
    <div className={styles.mine} data-testid="links-mine">
      <span className={styles.k}>{LINKS_W.my}</span>
      <span className={`${styles.bn} ${my.size === "small" ? styles.sm : styles.wide}`} style={{ "--bc": "var(--ac)", "--bt2": "var(--on)" } as CSSProperties} role="img" aria-label={`${LINKS_W.myAria} · ${name}`} title={name}>
        {imgUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- 이 홈의 꾸밈 그림 주소라 next/image를 거치지 않아요
          <img className={styles.img} src={imgUrl} alt="" draggable={false} />
        ) : (
          <span className={styles.ov}>
            <i aria-hidden="true" />
            {name}
          </span>
        )}
      </span>
      <button type="button" className={styles.cp} onClick={() => void copy()} data-testid="links-copy">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="3.5" y="3.5" width="6.5" height="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M2 8V2h6" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        <span>{my.copy || LINKS_W.copy}</span>
      </button>
      {code && (
        <div className={styles.code}>
          <textarea readOnly value={code} aria-label={LINKS_W.codeAria} rows={3} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className={styles.cp} onClick={() => setCode(null)}>
            {LINKS_W.codeClose}
          </button>
        </div>
      )}
    </div>
  );
}

export function LinksBody({ widget: w, editing }: WidgetBodyProps) {
  const c = readLinks(w.cfg);
  const gone = useHiddenBanners();
  const bans = (w.view?.links ?? []).filter((b) => !gone.has(b.id));
  const my = readMyBanner(w.view?.my_banner);
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const homeName = home.data?.ok ? home.data.data.name : "";
  const same = c.target === "same";
  const n = bans.length;
  const layout = w.layout === "grid" || w.layout === "flow" ? w.layout : "list";
  const empty = n === 0 ? <p className={styles.empty}>{LINKS_W.empty}</p> : null;

  let body;
  if (layout === "grid") {
    body = (
      <div className={styles.grid}>
        {n > 0 && (
          <ul className={styles.gr}>
            {bans.map((b) => (
              <li key={b.id}>
                <Tile b={b} off={editing} same={same} className={styles.btn} />
              </li>
            ))}
          </ul>
        )}
        {empty}
        <div className={styles.ft}>
          <span>
            {n} {LINKS_W.buttons}
          </span>
          <span>{LINKS_W.gridHint}</span>
        </div>
      </div>
    );
  } else if (layout === "flow") {
    const half = (copy: boolean) => (
      <span className={styles.half} aria-hidden={copy || undefined}>
        {bans.map((b) => (
          <Tile key={b.id} b={b} off={editing} same={same} hidden={copy} className={styles.fl} />
        ))}
      </span>
    );
    body = (
      <div className={styles.flow}>
        {n > 0 && (
          <div className={styles.mq}>
            <div className={styles.tr} style={{ "--dur": `${flowSeconds(n, c.speed)}s` } as CSSProperties}>
              {half(false)}
              {half(true)}
            </div>
          </div>
        )}
        {empty}
        <div className={styles.lb}>
          <span>
            {n} {LINKS_W.links} · {LINKS_W.flowHint}
          </span>
          <span>{LINKS_W.friends}</span>
        </div>
      </div>
    );
  } else {
    body = (
      <div className={styles.list}>
        <div className={styles.hd}>
          <span>
            <b>{n}</b> {LINKS_W.links}
          </span>
          <span>{same ? LINKS_W.hintSame : LINKS_W.hintNew}</span>
        </div>
        {n > 0 && (
          <ul className={styles.rows}>
            {bans.map((b) => (
              <li key={b.id} className={styles.rw}>
                <Tile b={b} off={editing} same={same} className={styles.lt} />
                <span className={styles.tx}>
                  <b>{b.name}</b>
                  <span>{b.url ? bannerHost(b.url) : LINKS_W.noUrlSay}</span>
                </span>
                {b.url && (
                  <WLink href={b.url} off={editing} same={same} className={styles.go} label={LINKS_W.open(b.name)}>
                    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M3.5 8.5l5-5M4.5 3.5h4v4" fill="none" stroke="currentColor" strokeWidth="1.4" />
                    </svg>
                  </WLink>
                )}
              </li>
            ))}
          </ul>
        )}
        {empty}
      </div>
    );
  }

  return (
    <div className={styles.wb} data-testid="links-widget" data-layout={layout}>
      {body}
      {my.show && <Mine my={my} homeName={homeName} />}
    </div>
  );
}
