"use client";

/**
 * 브금 플레이어 위젯 › 설정 › 플레이리스트 탭 · 글자 탭(F18 ① · 시안 8-9 오른쪽 패널 · D4 5-4 · D5 5-3 · 15장 D).
 *
 * - 플리 주소 · 뺀 곡 · 처음 곡 · 반복 · 소리 크기 · 곡마다 그림은 **지금 테마의 칸**(theme.bgm — 테마마다 다른 플리)이라 문 theme_update로 바로 저장해요.
 *   곡 목록은 플레이어에게 물어본 것(브금을 한 번 튼 뒤에만 — 그 전에는 유튜브에 아무것도 안 물어요).
 *   곡 그림은 **직접 올린 그림만**(테마는 손님도 읽어서 앨범 글 사진을 넣지 않아요).
 * - 판 위 사진 · 판 도는 속도 · 플리 이름은 이 위젯 안 설정(useCfg → widget_cfg).
 * 고치는 문은 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만 받아요(theme.manage · widget.manage).
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useBgm } from "@/components/shell/bgm/BgmProvider";
import { DECO_RANGE, SAVE_WAIT, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { theme_update } from "@/lib/data";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { bgmSource } from "@/lib/media/youtube";
import { W_COMMON } from "@/lib/text/widgetContent";
import { BGM_W } from "@/lib/text/widgetF18";

type ThemePatch = Parameters<typeof theme_update>[1];
import type { Fit } from "@/lib/widgets/cfgParts";
import { LOOK_0, readBgm, type BgmCfg, type PicLook } from "@/lib/widgets/f18Cfg";
import type { WidgetBodyProps } from "../registry";
import { useCfg, type CfgApi } from "../content/useCfg";
import { Hint, PickButton, PickThumb, Range, Sec, Seg } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import { dedupeList, ytThumb, useBgmPeek } from "./useBgmView";
import styles from "./bgmPanel.module.css";
import c2 from "../content/content.module.css";

const RPM = DECO_RANGE.bgm;
const VOL_WAIT = SAVE_WAIT.ms;

function useThemeSave() {
  const th = useTheme();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  return async (patch: ThemePatch, ok?: string): Promise<boolean> => {
    const t = th.current;
    if (!t) return false;
    const r = await guard(() => theme_update(t.id, patch));
    if (!r) return false;
    if (!r.ok) {
      toast.show(r.error === "invalid" && r.fields?.includes("bgm_url") ? BGM_W.urlBad : W_COMMON.saveFailed);
      return false;
    }
    await refresh();
    if (ok) toast.show(ok);
    return true;
  };
}

export function BgmContent({ widget: w }: WidgetBodyProps) {
  const th = useTheme();
  const t = th.current;
  const save = useThemeSave();
  const c = useCfg(w, readBgm);
  const bgm = useBgm();
  const toast = useToast();
  const peek = useBgmPeek();
  const [url, setUrl] = useState(t?.bgm.url ?? "");
  const [urlBad, setUrlBad] = useState(false);
  const [vol, setVol] = useState(t?.bgm.vol ?? 60);
  // 제어판(F20 ② 고침)에서 이 테마의 브금을 바꾸면 이 칸도 따라가요(열어 둔 채여도)
  const savedUrl = t?.bgm.url ?? "";
  const savedVol = t?.bgm.vol ?? 60;
  const [seen, setSeen] = useState({ url: savedUrl, vol: savedVol });
  if (seen.url !== savedUrl || seen.vol !== savedVol) {
    setSeen({ url: savedUrl, vol: savedVol });
    if (seen.url !== savedUrl) {
      setUrl(savedUrl);
      setUrlBad(false);
    }
    if (seen.vol !== savedVol) setVol(savedVol);
  }
  const volTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (volTimer.current) clearTimeout(volTimer.current);
  }, []);
  if (!t) return null;
  const skip = new Set(t.bgm.skip);
  const covers = t.bgm.covers ?? {};
  const list = dedupeList(peek?.list ?? []).map((x) => x.vid);

  const load = async () => {
    const v = url.trim();
    if (v && !bgmSource(v)) {
      setUrlBad(true);
      return;
    }
    setUrlBad(false);
    // 같은 주소면 저장할 것 없이 다시 불러와요(앞에서 못 불러왔을 때 — 테마를 바꿨다 돌아오지 않아도 · 확인 7장)
    if (v && v === (t.bgm.url ?? "")) {
      bgm.reload();
      toast.show(BGM_W.reloaded);
      return;
    }
    if (!(await save({ bgm_url: v }, v ? BGM_W.loaded : BGM_W.cleared))) return;
    // [불러오기]는 누른 것이니 바로 틀어요(멈춰 두었어도) — 편집 중에도 위젯 · 아래 결과 줄에서 바로 확인
    if (v) bgm.play();
  };
  const toggleSkip = (vid: string) => {
    const next = new Set(skip);
    if (next.has(vid)) next.delete(vid);
    else next.add(vid);
    void save({ bgm_skip: [...next] });
  };
  const onVol = (n: number) => {
    setVol(n);
    if (volTimer.current) clearTimeout(volTimer.current);
    volTimer.current = setTimeout(() => void save({ bgm_vol: n }), VOL_WAIT);
  };

  return (
    <div data-testid="bgm-content">
      <Hint>{BGM_W.homeNote}</Hint>
      <p className={styles.themeOf} data-testid="bgm-theme-of">
        {BGM_W.themeOf(t.name)}
      </p>
      <Sec>{BGM_W.urlLabel}</Sec>
      <div className={styles.urlRow}>
        <input
          className={c2.text}
          value={url}
          placeholder={BGM_W.urlPh}
          aria-label={BGM_W.urlAria}
          aria-invalid={urlBad || undefined}
          inputMode="url"
          onChange={(e) => {
            setUrl(e.target.value);
            setUrlBad(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void load();
          }}
        />
        <Button onClick={() => void load()}>{BGM_W.load}</Button>
      </div>
      {urlBad && <Hint bad>{BGM_W.urlBad}</Hint>}
      {!!t.bgm.url && !urlBad && <LoadState count={list.length} />}

      <Sec>{BGM_W.tracksLabel}</Sec>
      <Hint>{BGM_W.tracksHint}</Hint>
      {list.length === 0 ? (
        <Hint>{BGM_W.tracksWait}</Hint>
      ) : (
        <ol className={styles.tracks}>
          {list.map((vid, i) => {
            const cover = covers[vid] ?? null;
            const name = peek?.known[vid]?.title ?? BGM_W.unknownTrack(i + 1);
            return (
              <li key={`${i}-${vid}`} className={styles.track} data-skip={skip.has(vid) ? "1" : undefined}>
                <PickThumb
                  className={c2.thumb}
                  label={`${BGM_W.coverPick} · ${name}`}
                  title={BGM_W.coverTitle(i + 1)}
                  album={false}
                  done={BGM_W.coverSet}
                  onPick={(img) => void save({ bgm_covers: { [vid]: img } })}
                >
                  {cover ? <WidgetPic img={cover} className={styles.pic} /> : <i className={styles.pic} style={{ backgroundImage: `url(${JSON.stringify(ytThumb(vid) ?? "")})` }} />}
                </PickThumb>
                <span className={styles.tname}>
                  <b>{i + 1}.</b> {name}
                </span>
                {cover && (
                  <button type="button" className={styles.sm} onClick={() => void save({ bgm_covers: { [vid]: null } }, BGM_W.coverReset)}>
                    {BGM_W.coverYt}
                  </button>
                )}
                <button type="button" className={styles.sm} aria-pressed={skip.has(vid)} onClick={() => toggleSkip(vid)}>
                  {skip.has(vid) ? BGM_W.unskip : BGM_W.skip}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <Seg
        label={BGM_W.discLabel}
        value={c.cfg.disc}
        options={(["track", "mine", "none"] as const).map((k) => [k, BGM_W.disc[k]] as const)}
        onPick={(v) => c.set((x) => ({ ...x, disc: v }), true)}
      />
      {c.cfg.disc === "mine" && <DiscPhoto c={c} />}
      <Seg
        label={BGM_W.rpmLabel}
        value={(RPM.rpmPresets as readonly number[]).includes(c.cfg.rpm) ? c.cfg.rpm : 0}
        options={[...RPM.rpmPresets.map((n) => [n, BGM_W.rpmPresets[n] ?? String(n)] as const), [0, BGM_W.rpmFree] as const]}
        onPick={(v) => v && c.set((x) => ({ ...x, rpm: v }), true)}
      />
      <Range label={BGM_W.rpmAria} value={c.cfg.rpm} min={RPM.rpm.min} max={RPM.rpm.max} unit="" onChange={(n) => c.set((x) => ({ ...x, rpm: n }))} />

      <Seg label={BGM_W.startLabel} value={t.bgm.start} options={(["first", "rand"] as const).map((k) => [k, BGM_W.start[k]] as const)} onPick={(v) => void save({ bgm_start: v })} />
      <Hint>{BGM_W.startHint}</Hint>
      <Seg label={BGM_W.repLabel} value={t.bgm.rep} options={(["all", "one", "off"] as const).map((k) => [k, BGM_W.repOpt[k]] as const)} onPick={(v) => void save({ bgm_rep: v })} />
      <Hint>{BGM_W.playerNote}</Hint>
      <Range label={BGM_W.vol} value={vol} min={0} max={100} unit="" onChange={onVol} />
    </div>
  );
}

/** 글자 탭 — 플리 이름(기본 판 가운데에도 나와요) */
export function BgmText({ widget: w }: WidgetBodyProps) {
  const c = useCfg(w, readBgm);
  return (
    <label className={styles.txt}>
      <span>{BGM_W.plNameLabel}</span>
      <input
        className={c2.text}
        value={c.cfg.tx.plName ?? ""}
        placeholder={BGM_W.plDefault}
        aria-label={BGM_W.plNameAria}
        maxLength={WIDGET_CFG_LIMITS.tx}
        onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, plName: e.target.value } }))}
      />
      <Hint>{BGM_W.textNote}</Hint>
    </label>
  );
}

/**
 * "따로 올린 사진"의 판 사진 칸(F18 ① 확인 6장) — 동그란 미리보기(누르면 바꾸기) · [판 사진 올리기] / [바꾸기] · [빼기](묻기 →
 * 알림 + 되돌리기) · 보이는 부분 맞추기(꽉 채우기 / 전체 보이기 · 확대 · 좌우 · 위아래 — 판 위에서 바로 바뀌어요).
 */
function DiscPhoto({ c }: { c: CfgApi<BgmCfg> }) {
  const del = useDelete();
  const [open, setOpen] = useState(false);
  const img = c.cfg.disc_img;
  const look = c.cfg.disc_look;
  const pick = (next: NonNullable<BgmCfg["disc_img"]>) => c.set((x) => ({ ...x, disc_img: next, disc_look: { ...LOOK_0 } }), true);
  const putLook = (patch: Partial<PicLook>, now = false) => c.set((x) => ({ ...x, disc_look: { ...x.disc_look, ...patch } }), now);
  const remove = (anchor: HTMLElement) => {
    const after: BgmCfg = { ...c.cfg, disc_img: null, disc_look: { ...LOOK_0 } };
    setOpen(false);
    del.ask({
      kind: "soft",
      verb: "빼기",
      anchor,
      question: BGM_W.discRemoveQ,
      doneText: BGM_W.discRemoved,
      hide: () => c.preview(after),
      unhide: () => c.preview(null),
      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
    });
  };
  return (
    <div className={styles.disc} data-testid="bgm-disc">
      <div className={styles.discRow}>
        {img ? (
          <PickThumb className={styles.discPic} label={BGM_W.discThumbAria} title={BGM_W.discUp} done={BGM_W.discPicked} onPick={pick}>
            <WidgetPic img={img} fit={look.fit} zoom={look.zoom} x={look.x} y={look.y} />
          </PickThumb>
        ) : (
          <span className={`${styles.discPic} ${styles.discEmpty}`} aria-hidden="true" />
        )}
        <div className={styles.discSide}>
          <span className={styles.discSay}>{img ? BGM_W.discOn : BGM_W.discNeed}</span>
          <span className={styles.discBtns}>
            <PickButton label={img ? BGM_W.discSwap : BGM_W.discUp} title={BGM_W.discUp} tone={img ? undefined : "solid"} done={BGM_W.discPicked} onPick={pick} />
            {img && (
              <Button aria-label={BGM_W.discRemoveAria} onClick={(e) => remove(e.currentTarget)}>
                {W_COMMON.remove}
              </Button>
            )}
          </span>
        </div>
      </div>
      {img && (
        <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? W_COMMON.fitClose : W_COMMON.fitOpen}
        </button>
      )}
      {img && open && (
        <div className={styles.discFit} data-testid="bgm-disc-fit">
          <Seg<Fit> label={W_COMMON.fitCover + " / " + W_COMMON.fitContain} value={look.fit} options={[["cover", W_COMMON.fitCover], ["contain", W_COMMON.fitContain]]} onPick={(v) => putLook({ fit: v }, true)} />
          <Range label={W_COMMON.zoom} value={look.zoom} min={RPM.discZoomPct.min} max={RPM.discZoomPct.max} onChange={(v) => putLook({ zoom: v })} />
          <Range label={W_COMMON.x} value={look.x} min={0} max={100} onChange={(v) => putLook({ x: v })} />
          <Range label={W_COMMON.y} value={look.y} min={0} max={100} onChange={(v) => putLook({ y: v })} />
          <Hint>{BGM_W.discFitNote}</Hint>
        </div>
      )}
    </div>
  );
}

/** 불러오기 결과 한 줄(F18 ① 확인 7장) — 불러오는 중 · 몇 곡 · 지금 곡 · 못 불러옴(까닭 + 유튜브 오류 번호 + [다시 불러오기]) */
function LoadState({ count }: { count: number }) {
  const bgm = useBgm();
  const toast = useToast();
  const bad = bgm.status === "error";
  const say = bgm.off
    ? BGM_W.stOff
    : bgm.source === "post"
      ? BGM_W.stPost
      : bad
        ? BGM_W.stErr(bgm.errCode ?? 0)
        : bgm.status === "waiting"
          ? BGM_W.stWaiting
          : bgm.status === "loading"
            ? BGM_W.stLoading
            : BGM_W.stLoaded(count);
  const code = bad && bgm.errCode !== null ? BGM_W.stCode(bgm.errCode) : "";
  return (
    <div className={styles.load} role="status" data-testid="bgm-load" data-state={bgm.off ? "off" : bgm.status}>
      <p data-bad={bad ? "1" : undefined}>
        {say}
        {code && <small> ({code})</small>}
      </p>
      {!bad && !bgm.off && bgm.source === "home" && bgm.title && <p className={styles.loadNow}>{BGM_W.stNow(bgm.title)}</p>}
      {bad && (
        <Button
          onClick={() => {
            bgm.reload();
            toast.show(BGM_W.reloaded);
          }}
        >
          {BGM_W.retry}
        </Button>
      )}
    </div>
  );
}
