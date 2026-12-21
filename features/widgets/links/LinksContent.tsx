"use client";

/**
 * 배너창 · 설정 탭 둘(F18 ② · 시안 8-19 오른쪽 패널 "배너" · "내 배너").
 *
 * 누가 볼 수 있나 / 못 보나: 이 패널은 위젯 서랍 안이라 주인 · "테마" 맡은 공동 작성자만 열어요.
 * 배너 목록 · 내 배너를 고치는 문(link_banner_* · my_banner_set)도 같은 사람만 통과해요(banner.manage).
 *
 * - 배너: 미리보기 · ↑ ↓ · 빼기(묻기 → 빼기 → 되돌리기) · 이름 · 주소(https만) · 배너 그림 올리기(파일만) / 그림 없이 글자로 · 글자 배너 바탕
 *   · [+ 배너 걸기] · 누르면(새 창 / 이 창) · 흐르는 속도. 배너 목록은 모든 테마 · 모든 배너창 위젯이 같이 써요.
 * - 내 배너: 위젯 아래 보이기 / 숨기기 · 내 배너 그림(파일 올리기 · 빼기) · 크기(200×40 / 88×31) · 이름 · 복사 단추 글자 · 복사되는 코드 미리보기.
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { myBannerSrc } from "@/lib/data/myBannerSrc";
import { useToast } from "@/components/common/toast/ToastProvider";
import { DECO_RANGE, LINK_BANNER_LIMITS, SAVE_WAIT } from "@/lib/config/limits";
import { get_home, link_banner_create, link_banner_delete, link_banner_move, link_banner_update, my_banner_set, type HomeInfo } from "@/lib/data";
import type { LinkBannerItem, Result } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import type { ImageRef } from "@/lib/media/refs";
import { luminance } from "@/lib/shell/theme";
import { LINKS_W } from "@/lib/text/widgetF18b";
import { bannerCode, cleanBannerUrl, readLinks, readMyBanner, type LinksCfg, type MyBanner } from "@/lib/widgets/f18bCfg";
import { fixLink } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, PickButton, Range, RowTools, Sec, Seg } from "../content/Fields";
import { useDrawer } from "../drawer/DrawerProvider";
import { ColorRow } from "../notice/NoticeContent";
import { hideBanner, unhideBanner, useHiddenBanners } from "./linksBus";
import box from "../content/content.module.css";
import styles from "../notice/panel.module.css";

type BannerInput = { img: ImageRef | null; name: string; url: string; bc: string };

function toInput(b: LinkBannerItem): BannerInput {
  return { img: b.img, name: b.name, url: b.url, bc: b.bc };
}

/** 설정 줄의 작은 미리보기(그림 · 글자 배너) */
function Preview({ img, name, bc, small }: { img: ImageRef | null; name: string; bc: string; small?: boolean }) {
  const st = useImageUrl(img);
  return (
    <span className={`${styles.pv} ${small ? styles.sm : ""}`} style={{ "--bc": bc, "--bt2": luminance(bc) > 0.4 ? "#111111" : "#ffffff" } as CSSProperties} aria-hidden="true">
      {img && st.status === "ok" ? (
        // eslint-disable-next-line @next/next/no-img-element -- 이 홈의 꾸밈 그림 주소라 next/image를 거치지 않아요
        <img src={st.image.url} alt="" />
      ) : (
        name.replace(/[[\]]/g, "")
      )}
    </span>
  );
}

/** 저장 결과를 보고 알림 — 됐으면 서랍 · 위젯을 새로 받아요 */
function useSave() {
  const drawer = useDrawer();
  const toast = useToast();
  return async <T,>(p: Promise<Result<T>>, okText?: string): Promise<boolean> => {
    const r = await p.catch(() => null);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.error === "blocked" && "reason" in r && r.reason === "banner_full" ? LINKS_W.full(LINK_BANNER_LIMITS.banners) : r && !r.ok && r.error === "invalid" ? LINKS_W.imageBad : LINKS_W.saveFailed);
      await drawer.refresh();
      return false;
    }
    await drawer.refresh();
    if (okText) toast.show(okText);
    return true;
  };
}

/* ── 배너 한 줄 ─────────────────────────────────────── */

function BannerRow({ b, i, n }: { b: LinkBannerItem; i: number; n: number }) {
  const save = useSave();
  const del = useDelete();
  const [name, setName] = useState(b.name);
  const [url, setUrl] = useState(b.url);
  const [bc, setBc] = useState(b.bc);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const origin = typeof window === "undefined" ? undefined : window.location.origin;
  const fixed = fixLink(url, origin);
  const okUrl = cleanBannerUrl(fixed);
  const put = (patch: Partial<BannerInput>) => save(link_banner_update(b.id, { ...toInput(b), name: name.trim(), url: okUrl ?? b.url, bc, ...patch }));

  return (
    <li className={box.item} data-testid="links-row">
      <div className={box.itemHead}>
        <Preview img={b.img} name={name} bc={bc} />
        <span style={{ flex: 1 }} />
        <RowTools
          upLabel={LINKS_W.up}
          downLabel={LINKS_W.down}
          removeLabel={LINKS_W.remove}
          onUp={i > 0 ? () => void save(link_banner_move(b.id, "up")) : undefined}
          onDown={i < n - 1 ? () => void save(link_banner_move(b.id, "down")) : undefined}
          onRemove={(el) =>
            del.ask({
              kind: "soft",
              verb: "빼기",
              anchor: el,
              question: LINKS_W.removeQ,
              doneText: LINKS_W.removed,
              hide: () => hideBanner(b.id),
              unhide: () => unhideBanner(b.id),
              commit: async () => {
                const r: Result<unknown> = (await link_banner_delete(b.id).catch(() => null)) ?? { ok: false, error: "invalid" };
                // 새 목록을 받은 뒤에 숨김을 풀어요(지운 배너가 잠깐 다시 보이지 않게)
                await save(Promise.resolve(r));
                unhideBanner(b.id);
                return r;
              },
            })
          }
        />
      </div>
      <div className={styles.fields}>
        <input
          className={box.text}
          value={name}
          maxLength={LINK_BANNER_LIMITS.name}
          placeholder={LINKS_W.namePh}
          aria-label={LINKS_W.nameAria}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== b.name && void put({ name: name.trim() })}
        />
        <input
          className={box.text}
          value={url}
          maxLength={LINK_BANNER_LIMITS.url}
          placeholder={LINKS_W.urlPh}
          aria-label={LINKS_W.urlAria}
          aria-invalid={okUrl === null || undefined}
          inputMode="url"
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => okUrl !== null && okUrl !== b.url && void put({ url: okUrl })}
          data-testid="links-url"
        />
        {okUrl === null ? <Hint bad>{LINKS_W.urlBad}</Hint> : fixed !== url.trim() ? <Hint>{LINKS_W.urlFixed(fixed)}</Hint> : null}
        <div className={box.btns}>
          <PickButton label={b.img ? LINKS_W.swapImg : LINKS_W.upImg} title={LINKS_W.picTitle} album={false} done={LINKS_W.saved} onPick={(img) => void put({ img })} />
          <Button disabled={!b.img} onClick={() => void put({ img: null })}>
            {LINKS_W.noImg}
          </Button>
        </div>
        {!b.img && (
          <ColorRow
            label={LINKS_W.bc}
            aria={LINKS_W.bcAria}
            value={bc}
            onChange={(v) => {
              setBc(v);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => void put({ bc: v }), SAVE_WAIT.colorMs);
            }}
          />
        )}
      </div>
    </li>
  );
}

/* ── 배너 탭 ─────────────────────────────────────────── */

export function LinksBanners({ widget: w }: WidgetBodyProps) {
  const c = useCfg<LinksCfg>(w, readLinks);
  const save = useSave();
  const gone = useHiddenBanners();
  const bans = (w.view?.links ?? []).filter((b) => !gone.has(b.id));
  const full = bans.length >= LINK_BANNER_LIMITS.banners;
  const SP = DECO_RANGE.links.speed;
  return (
    <div data-testid="links-content">
      <Sec>{LINKS_W.head(bans.length)}</Sec>
      <Hint>{LINKS_W.picNote}</Hint>
      <Hint>{LINKS_W.shareNote}</Hint>
      {bans.length > 0 && (
        <ol className={box.list}>
          {bans.map((b, i) => (
            <BannerRow key={`${b.id}-${b.name}-${b.url}-${b.bc}`} b={b} i={i} n={bans.length} />
          ))}
        </ol>
      )}
      <div className={box.btns}>
        <Button disabled={full} onClick={() => void save(link_banner_create({ img: null, name: LINKS_W.addName, url: "", bc: "#888888" }), LINKS_W.added)} data-testid="links-add">
          {LINKS_W.add}
        </Button>
      </div>
      {full && <Hint>{LINKS_W.full(LINK_BANNER_LIMITS.banners)}</Hint>}
      <Hint>{LINKS_W.picHint}</Hint>
      <Seg label={LINKS_W.target} value={c.cfg.target} options={(["new", "same"] as const).map((t) => [t, LINKS_W.targets[t]] as const)} onPick={(v) => c.set((x) => ({ ...x, target: v }), true)} />
      {w.layout === "flow" && <Range label={LINKS_W.speed} value={c.cfg.speed} min={SP.min} max={SP.max} unit="" onChange={(v) => c.set((x) => ({ ...x, speed: v }))} />}
    </div>
  );
}

/* ── 내 배너 탭 ──────────────────────────────────────── */

export function LinksMine({ widget: w }: WidgetBodyProps) {
  const save = useSave();
  const server = readMyBanner(w.view?.my_banner);
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const homeName = home.data?.ok ? home.data.data.name : "";
  const [name, setName] = useState(server.name);
  const [copy, setCopy] = useState(server.copy);
  const pic = useImageUrl(server.img);
  const put = (patch: Partial<MyBanner>, okText?: string) => save(my_banner_set({ ...server, name: name.trim(), copy: copy.trim(), ...patch }), okText);
  const imgUrl = server.img && pic.status === "ok" ? pic.image.url : null;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const code = bannerCode(`${origin}/`, myBannerSrc(origin, imgUrl), server.size, name.trim() || homeName);
  // 미리보기에서는 이 기기 안의 긴 그림 주소(data: · blob:)를 줄여서 보여 줘요(복사되는 코드는 그대로)
  const shown = imgUrl && !/^https?:/i.test(imgUrl) ? code.replace(`src="${imgUrl}"`, `src="${LINKS_W.localSrc}"`) : code;

  return (
    <div data-testid="links-mine-tab">
      <Sec>{LINKS_W.tabMine}</Sec>
      <Hint>{LINKS_W.mineShare}</Hint>
      <Seg label={LINKS_W.mineShow} value={server.show} options={[[true, LINKS_W.mineOn], [false, LINKS_W.mineOff]] as const} onPick={(v) => void put({ show: v }, v ? undefined : LINKS_W.hiddenNote)} />
      <Hint>{LINKS_W.mineNote}</Hint>
      <Sec>{LINKS_W.minePic}</Sec>
      <div className={box.itemHead}>
        <Preview img={server.img} name={name.trim() || homeName} bc="#888888" small={server.size === "small"} />
      </div>
      <div className={box.btns}>
        <PickButton label={server.img ? LINKS_W.mineSwap : LINKS_W.mineUp} title={LINKS_W.minePic} album={false} done={LINKS_W.saved} onPick={(img) => void put({ img })} />
        <Button disabled={!server.img} onClick={() => void put({ img: null }, LINKS_W.mineNoPicDone)}>
          {LINKS_W.mineNoPic}
        </Button>
      </div>
      <Seg label={LINKS_W.size} value={server.size} options={[["wide", "200×40"], ["small", "88×31"]] as const} onPick={(v) => void put({ size: v })} />
      <label className={box.label}>
        <span>{LINKS_W.mineName}</span>
        <input className={box.text} value={name} maxLength={LINK_BANNER_LIMITS.myName} placeholder={LINKS_W.mineNamePh(homeName)} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== server.name && void put({})} />
      </label>
      <label className={box.label}>
        <span>{LINKS_W.copyLabel}</span>
        <input className={box.text} value={copy} maxLength={LINK_BANNER_LIMITS.copy} placeholder={LINKS_W.copy} onChange={(e) => setCopy(e.target.value)} onBlur={() => copy.trim() !== server.copy && void put({})} />
      </label>
      <Sec>{LINKS_W.codeHead}</Sec>
      <p className={styles.code} data-testid="links-code">
        {shown}
      </p>
      {/* 이 기기 안의 그림 주소를 줄여 보여 줄 때만(가짜 자료) — 진짜 홈의 코드는 고정 길(/api/my-banner)이라 안내가 필요 없어요(B12) */}
      {shown !== code && <Hint>{LINKS_W.codeNote}</Hint>}
    </div>
  );
}
