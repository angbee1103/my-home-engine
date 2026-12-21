"use client";

/**
 * 제어판 › 홈 · 테마 › 바탕 · 효과(F20 · 시안 12-1 p_home_wall).
 *
 * - 바탕화면: 고치는 테마 · 바탕 무늬(모눈 · 점 · 단색 · 사진) · 사진(여러 장이면 WALL_SLIDE마다 넘김 · 직접 올린 그림만 — 테마는 손님도 읽어서).
 * - 효과 · 브금 · 공지 · 위젯: 지금 값만 보이고 [바꾸러 가기] — 화면 효과 · 커서는 제어판 안의 그 화면(?theme=), 브금 · 공지 · 위젯 배치는
 *   위젯 서랍(고치는 테마를 내 화면에서 연 뒤 서랍을 열어요 — 서랍은 홈에서만 열려서). 저장 안 한 것이 있으면 먼저 물어요(LeaveGuard).
 * - 클릭 효과음: 기본 10개 + 내 음원(SfxCard).
 */

import Link from "@/components/common/Link";
import { useRef, useState } from "react";
import { Button, cls } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useDrawer } from "@/features/widgets/drawer/DrawerProvider";
import { BACKGROUNDS, type Background } from "@/lib/config/keys";
import { WALL_PHOTOS_MAX } from "@/lib/config/limits";
import { list_widgets } from "@/lib/data";
import type { WidgetsResult } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { readCursor, readScreenFx } from "@/lib/effects/config";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { ROUTES } from "@/lib/routes";
import { setThemeView } from "@/lib/shell/themeView";
import { ADMIN } from "@/lib/text/admin";
import { FX_FILTER_LABEL, FX_PARTICLE_LABEL } from "@/lib/text/editor";
import { EFFECTS } from "@/lib/text/effects";
import { useAdminDraft, type ThemeEdit } from "../draft";
import { useLeaveGuard } from "../LeaveGuard";
import { ThemePicker } from "./LookTab";
import { Card, Row, Segs } from "./parts";
import { BgmCard } from "./BgmCard";
import { SfxCard } from "./SfxCard";
import { WallAdjustDialog } from "./WallAdjust";
import { WallScreen } from "./WallScreen";
import { uploadImage } from "./upload";
import styles from "./home.module.css";
import ls from "./look.module.css";

const T = ADMIN.wall;
/** 링크를 단추 모양으로(공용 버튼과 같은 모양) */
const linkBtn = cls("plain");

function Photo({ img, i, n, onMove, onDel, onAdj }: { img: ImageRef; i: number; n: number; onMove: (d: -1 | 1) => void; onDel: () => void; onAdj: () => void }) {
  const u = useImageUrl(img);
  return (
    <div className={ls.ph}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 그림 주소(가짜) · 서명 주소(진짜) */}
      {u.status === "ok" ? <img className={ls.phImg} src={u.image.url} alt="" /> : <span className={ls.phImg} />}
      <div className={ls.phBtns}>
        <button type="button" className={ls.ib} disabled={i === 0} aria-label={T.photoUp(i + 1)} onClick={() => onMove(-1)}>
          ←
        </button>
        <button type="button" className={ls.ib} disabled={i === n - 1} aria-label={T.photoDown(i + 1)} onClick={() => onMove(1)}>
          →
        </button>
        <button type="button" className={ls.ib} aria-label={T.photoDel(i + 1)} onClick={onDel}>
          ×
        </button>
      </div>
      <button type="button" className={ls.phAdj} aria-label={T.photoAdj(i + 1)} onClick={onAdj} data-testid="admin-wall-adj-open">
        {T.photoAdjShort}
      </button>
    </div>
  );
}

function Photos({ th, set, onAdj }: { th: ThemeEdit; set: (p: ImageRef[]) => void; onAdj: (i: number) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const list = th.wallPhotos;
  const move = (i: number, dir: -1 | 1) => {
    const a = [...list];
    const [x] = a.splice(i, 1);
    a.splice(i + dir, 0, x!);
    set(a);
  };
  return (
    <Row label={T.kinds.photo} hint={T.photoHint}>
      {list.length ? (
        <div className={ls.photos} data-testid="admin-wall-photos">
          {list.map((img, i) => (
            <Photo
              key={refKey(img)}
              img={img}
              i={i}
              n={list.length}
              onMove={(dir) => move(i, dir)}
              onDel={() => set(list.filter((_, j) => j !== i))}
              onAdj={() => onAdj(i)}
            />
          ))}
        </div>
      ) : (
        <p className={styles.hint}>{T.photoNone}</p>
      )}
      <div className={styles.lk}>
        <Button
          className={styles.btnSm}
          disabled={busy || list.length >= WALL_PHOTOS_MAX}
          onClick={() => ref.current?.click()}
          data-testid="admin-wall-add"
        >
          {T.photoAdd}
        </Button>
        {list.length >= WALL_PHOTOS_MAX ? <span className={styles.hint}>{T.photoMax}</span> : null}
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        hidden
        multiple
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (!files.length) return;
          setBusy(true);
          let next = [...list];
          for (const f of files) {
            if (next.length >= WALL_PHOTOS_MAX) {
              toast.show(T.photoMax);
              break;
            }
            const r = await uploadImage(f);
            if (!r.ok) {
              toast.show(r.why === "fail" ? ADMIN.info.upFailed : ADMIN.info.upBad);
              continue;
            }
            next = [...next, r.value];
            set(next);
          }
          setBusy(false);
        }}
      />
    </Row>
  );
}

function fxText(th: { fx: unknown }): string {
  const f = readScreenFx(th.fx);
  const parts = [f.p !== "none" ? FX_PARTICLE_LABEL[f.p] : "", f.f !== "none" ? FX_FILTER_LABEL[f.f] : ""].filter(Boolean);
  return parts.length ? parts.join(" + ") : T.fxOff;
}

function cursorText(th: { cursor?: unknown }): string {
  const c = readCursor(th.cursor);
  const parts = [c.shape_on ? EFFECTS.shapes[c.sh.n] : "", c.trail_on ? EFFECTS.trails[c.tr] : "", c.click_on ? EFFECTS.clicks[c.ck] : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : T.cursorOff;
}

export function WallTab() {
  const d = useAdminDraft();
  const t = useTheme();
  const drawer = useDrawer();
  const leave = useLeaveGuard();
  const th = d.theme(d.edId);
  const row = t.themes.find((x) => x.id === d.edId) ?? null;
  const w = useDoor<WidgetsResult>("list_widgets", [d.edId], () => list_widgets(d.edId), !!d.edId);
  const [adjAt, setAdjAt] = useState<number | null>(null);
  if (!th || !row) return null;
  const set = (p: Partial<ThemeEdit>) => d.setTheme(d.edId, p);
  const widgets = w.data?.ok ? w.data.data.widgets : [];
  const out = widgets.filter((x) => x.out);
  const line = ADMIN.look.editingLine(th.name || row.name, d.edId === d.main);
  const openDrawer = () =>
    leave.guard(() => {
      setThemeView(d.edId === t.mainId ? null : d.edId);
      drawer.open();
    });
  const rows: { key: string; label: string; val: string; href?: string; onGo?: () => void }[] = [
    { key: "fx", label: T.rows.fx, val: fxText(row), href: `${ROUTES.admin("fx")}?theme=${encodeURIComponent(d.edId)}` },
    { key: "cursor", label: T.rows.cursor, val: cursorText(row), href: `${ROUTES.admin("cursor")}?theme=${encodeURIComponent(d.edId)}` },
    { key: "bgm", label: T.rows.bgm, val: row.bgm.url ? T.bgmSet : T.bgmNone, onGo: openDrawer },
    { key: "notice", label: T.rows.notice, val: T.noticeN(out.filter((x) => x.kind === "notice").length), onGo: openDrawer },
    { key: "widgets", label: T.rows.widgets, val: T.widgetsN(out.length), onGo: openDrawer },
  ];

  return (
    <div className={styles.g2} data-testid="admin-wall">
      <Card title={T.card}>
        <ThemePicker id="wall" />
        <Row label={T.kindLab} hint={T.kindTxt[th.wallKind]}>
          <Segs label={T.kindLab} items={BACKGROUNDS.map((b) => [b, T.kinds[b]] as [Background, string])} value={th.wallKind} onPick={(k) => set({ wallKind: k })} testId="admin-wall-kind" />
        </Row>
        {th.wallKind === "photo" ? <Photos th={th} set={(wallPhotos) => set({ wallPhotos })} onAdj={setAdjAt} /> : null}
        <WallScreen th={th} set={set} />
      </Card>
      <Card title={T.linksCard}>
        <p className={styles.hint} style={{ marginBottom: 6 }}>
          {T.linksHint(line)}
        </p>
        {rows.map((r) => (
          <div key={r.key} className={ls.fxr} data-testid={`admin-go-${r.key}`}>
            <div style={{ minWidth: 0 }}>
              <b>{r.label}</b>
              <small className={ls.fv}>{T.now(r.val)}</small>
            </div>
            {r.href ? (
              <Link className={`${styles.btnSm} ${linkBtn}`} href={r.href} aria-label={T.goAria(r.label)}>
                {T.go}
              </Link>
            ) : (
              <Button className={styles.btnSm} aria-label={T.goAria(r.label)} onClick={r.onGo}>
                {T.go}
              </Button>
            )}
          </div>
        ))}
        <p className={styles.hint} style={{ marginTop: 8 }}>
          {T.drawerOnlyMain}
        </p>
      </Card>
      <BgmCard className={styles.full} th={th} set={set} line={line} />
      <SfxCard className={styles.full} line={line} />
      <WallAdjustDialog th={th} index={adjAt} onApply={(wallLook) => set({ wallLook })} onClose={() => setAdjAt(null)} />
    </div>
  );
}
