"use client";

/**
 * 제어판 › 커서 이펙트(/admin/cursor) · 화면 효과(/admin/fx) — F19 ② · 시안 8-23 ~ 8-26.
 *
 * - 시안은 "창이 없는 테마 설정 · 제어판 테마 설정 안에 들어가요"예요. 제어판 › 홈 · 테마 › 바탕 · 효과의 [바꾸러 가기]가
 *   이 주소를 가리켜요(F20 — 고치던 테마를 ?theme=로 넘김). 위 "← 제어판"은 바탕 · 효과 탭으로 돌아가요.
 * - 누가: 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(theme.manage) — 그 밖의 공동 작성자 · 멤버에게는 까닭 한 줄(손님 · 승인 대기는 제어판 자체가 막혀요).
 *   문(theme_update)도 같은 권한을 한 번 더 봐요.
 * - 왼쪽(폰은 위) 미리보기 판에서 바로 시험해요. 판 안의 커서는 판이 따로 그려요([data-fx-own] — 홈 전체의 커서와 겹치지 않게).
 */

import Link from "@/components/common/Link";
import { useRef, useState } from "react";
import { useReducedMotion } from "@/lib/shell/motion";
import { useToast } from "@/components/common/toast/ToastProvider";
import { CursorFx } from "@/components/effects/CursorFx";
import { ScreenFx, type FxColors } from "@/components/effects/ScreenFx";
import { Icon } from "@/components/icons/Icon";
import type { CursorCfg, ScreenFxCfg } from "@/lib/effects/config";
import { ROUTES } from "@/lib/routes";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { EFFECTS as T } from "@/lib/text/effects";
import type { ThemeRow } from "@/lib/data/types";
import { CursorPanel } from "./CursorPanel";
import { FxPanel, type FxWhereKey } from "./FxPanel";
import { Segs } from "./parts";
import { useEffectDraft } from "./useEffectDraft";
import styles from "./effects.module.css";

export function EffectsPage({ kind }: { kind: "cursor" | "fx" }) {
  const title = kind === "cursor" ? T.cursorTitle : T.fxTitle;
  useDocTitle(title);
  return (
    <main className={styles.page} data-testid={`admin-${kind}`}>
      <Link className={styles.back} href={`${ROUTES.admin("home")}?tab=wall`}>
        <Icon name="arrowLeft" size={16} />
        {T.back}
      </Link>
      <h1 className={styles.h1}>{title}</h1>
      {kind === "cursor" ? <CursorBody /> : <FxBody />}
    </main>
  );
}

function Head({ themes, theme, pick, lead }: { themes: ThemeRow[]; theme: ThemeRow; pick: (id: string) => void; lead: string }) {
  return (
    <>
      <p className={styles.sub}>{lead}</p>
      <p className={styles.sub}>{T.later}</p>
      <div className={styles.themeRow}>
        <p className={styles.lab}>{T.theme}</p>
        <Segs items={themes.map((t) => [t.id, t.name])} value={theme.id} onPick={pick} testId="fx-theme" />
        <p className={styles.hint}>{T.themeHint(theme.name)}</p>
      </div>
    </>
  );
}

function Blocked() {
  return (
    <p className={styles.sub} role="status">
      {T.blocked}
    </p>
  );
}

function CursorBody() {
  const d = useEffectDraft("cursor");
  const narrow = useNarrow();
  const reduced = useReducedMotion();
  if (!d.canManage) return <Blocked />;
  if (!d.theme || !d.value) return null;
  const colors = d.colors ?? FALLBACK_COLORS;
  return (
    <>
      <Head themes={d.themes} theme={d.theme} pick={d.pickTheme} lead={T.cursorLead} />
      <div className={styles.layout}>
        <CursorStage cfg={d.value} colors={colors} mobile={narrow} />
        <aside className={styles.panel} aria-label={T.settingsAria(T.cursorTitle)}>
          {reduced && <p className={styles.hint}>{T.reduced}</p>}
          <CursorPanel value={d.value} set={d.set} colors={colors} mobile={narrow} />
        </aside>
      </div>
    </>
  );
}

function FxBody() {
  const d = useEffectDraft("fx");
  const narrow = useNarrow();
  const reduced = useReducedMotion();
  const [nudge, setNudge] = useState(0);
  const [where, setWhere] = useState<FxWhereKey>("home");
  if (!d.canManage) return <Blocked />;
  if (!d.theme || !d.value) return null;
  const colors = d.colors ?? FALLBACK_COLORS;
  return (
    <>
      <Head themes={d.themes} theme={d.theme} pick={d.pickTheme} lead={T.fxLead} />
      <div className={styles.layout}>
        <FxStage cfg={d.value} colors={colors} wall={d.theme.wall} mobile={narrow} nudge={nudge} where={where} />
        <aside className={styles.panel} aria-label={T.settingsAria(T.fxTitle)}>
          {reduced && <p className={styles.hint}>{T.reduced}</p>}
          <FxPanel value={d.value} set={d.set} onNow={() => setNudge((n) => n + 1)} where={where} onWhere={setWhere} />
        </aside>
      </div>
    </>
  );
}

const vars = (c: FxColors) =>
  ({ ["--hb" as string]: c.bg, ["--hs" as string]: c.sf, ["--ht" as string]: c.tx, ["--ha" as string]: c.ac }) as React.CSSProperties;

function CursorStage({ cfg, colors, mobile }: { cfg: CursorCfg; colors: FxColors; mobile: boolean }) {
  const area = useRef<HTMLDivElement | null>(null);
  const toast = useToast();
  const tap = () => toast.show(T.sampleTap);
  return (
    <div ref={area} className={styles.stage} data-wall="grid" style={vars(colors)} data-fx-own="" data-shape={cfg.shape_on && !mobile ? "1" : undefined} data-testid="cursor-stage">
      <span className={styles.stageHint}>{mobile ? T.cStageHintMobile : T.cStageHint}</span>
      {!mobile && (
        <div className={styles.icons}>
          {T.sampleFolders.map((n) => (
            <button key={n} type="button" className={styles.ic} onClick={tap}>
              <svg viewBox="0 0 46 40" aria-hidden="true">
                <path d="M2 8h15l4 4h23v25H2z" fill="var(--hs)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="M2 15h42" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <span>{n}</span>
            </button>
          ))}
        </div>
      )}
      <div className={styles.win} data-at="a">
        <div className={styles.winT}>{T.sampleWin}</div>
        <div className={styles.winB}>
          <p>{T.sampleP1}</p>
          <p>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                tap();
              }}
            >
              {T.sampleLink}
            </a>
          </p>
          <div className={styles.winBtns}>
            <button type="button" className={styles.pri} onClick={tap}>
              {T.sampleBtn1}
            </button>
            <button type="button" onClick={tap}>
              {T.sampleBtn2}
            </button>
          </div>
        </div>
      </div>
      {!mobile && (
        <div className={styles.win} data-at="b">
          <div className={styles.winT}>{T.sampleWin}</div>
          <div className={styles.winB}>
            <p>{T.sampleP2}</p>
          </div>
        </div>
      )}
      <span className={styles.scope}>{T.scopeLabel[cfg.scope]}</span>
      <CursorFx cfg={cfg} colors={colors} area={area} />
    </div>
  );
}

function FxStage({ cfg, colors, wall, mobile, nudge, where }: { cfg: ScreenFxCfg; colors: FxColors; wall: ThemeRow["wall"]; mobile: boolean; nudge: number; where: FxWhereKey }) {
  const host = useRef<HTMLDivElement | null>(null);
  const photo = useImageUrl(wall.kind === "photo" ? (wall.photos[0] ?? null) : null);
  const photoUrl = photo.status === "ok" ? photo.image.url : null;
  return (
    <div className={styles.stage} data-wall={wall.kind} style={vars(colors)} data-testid="fx-stage" data-where={where}>
      {photoUrl && <div className={styles.wph} style={{ backgroundImage: `url("${photoUrl.replace(/["\\\n]/g, "")}")` }} aria-hidden="true" />}
      <div ref={host} className={styles.home}>
        {where === "home" ? (
          <>
            <div className={styles.win} data-at="dd">
              <div className={styles.winT}>{T.sampleWidget}</div>
              <div className={styles.winB}>
                <div className={styles.dd}>{T.sampleWidgetBig}</div>
                {T.sampleWidgetSub}
              </div>
            </div>
            <div className={styles.win} data-at="memo">
              <div className={styles.winT}>{T.sampleWin}</div>
              <div className={styles.winB}>{T.sampleMemo}</div>
            </div>
          </>
        ) : (
          <div className={styles.win} data-at="post">
            <div className={styles.winT}>{T.samplePostTitle[where]}</div>
            <div className={styles.winB}>
              <p>{T.samplePostBody}</p>
              <p>{T.samplePostBody2}</p>
            </div>
          </div>
        )}
      </div>
      <ScreenFx cfg={cfg} colors={colors} where="preview" host={host} mobile={mobile} nudge={nudge} />
      <span className={styles.stageHint}>{T.fStageHint}</span>
      <span className={styles.scope}>{T.applied(T.whereLabel[where] ?? "")}</span>
      {mobile && !cfg.mob && <span className={styles.mobOff}>{T.mobOff}</span>}
    </div>
  );
}
