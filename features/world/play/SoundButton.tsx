"use client";
/**
 * 플레이 화면 머리줄의 소리 버튼(시안 10-9 ~ 10-20 · 21 문서 5장 · W4-②) — 지금 곡 · 어디서 왔는지 · 브금 끄기 · 클릭 효과음 끄기(이 기기에서만).
 * 대화창에는 브금 카드가 안 떠요(몰입) — 바뀌면 여기 곡 이름만 바뀌어요. Esc · 바깥 누르기로 닫혀요.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useBgmOrNull } from "@/components/shell/bgm/BgmProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import type { BgmPick } from "@/lib/world/bgm";
import { HT } from "@/lib/world/textHappen";
import styles from "./play.module.css";

const S = HT.sound;
/** 소리 창의 너비 · 화면 가장자리와의 틈 · 단추 아래 틈(px) */
const EDGE = { w: 280, gap: 12, below: 6 } as const;

export function SoundButton({ pick }: { pick: BgmPick }) {
  const [open, setOpen] = useState(false);
  const bgm = useBgmOrNull();
  const bgmOff = useDevicePref("bgmOff");
  const sfxOff = useDevicePref("sfxOff");
  const box = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const flip = (k: "bgmOff" | "sfxOff", was: boolean) => {
    setDevicePref(k, !was);
    toast.show(
      k === "bgmOff"
        ? was
          ? S.did.bgmOn
          : S.did.bgmOff
        : was
          ? S.did.sfxOn
          : S.did.sfxOff,
    );
  };
  const btn = useRef<HTMLButtonElement>(null);
  // 창은 화면에 고정해 단추 아래에 두고, 화면 밖으로 나가지 않게 좌우를 맞춰요(폰에서 단추가 머리줄 가운데쯤이어도)
  const [at, setAt] = useState<CSSProperties | undefined>(undefined);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(EDGE.w, window.innerWidth - EDGE.gap * 2);
      const left = Math.max(
        EDGE.gap,
        Math.min(r.right - w, window.innerWidth - w - EDGE.gap),
      );
      setAt({
        position: "fixed",
        top: r.bottom + EDGE.below,
        left,
        right: "auto",
        width: w,
        maxHeight: window.innerHeight - r.bottom - EDGE.below - EDGE.gap,
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node))
        setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const title = pick.url
    ? pick.title ||
      bgm?.title ||
      (bgm?.status === "loading"
        ? S.loading
        : bgm?.status === "waiting"
          ? S.waiting
          : "")
    : S.nothing;
  return (
    <div className={styles.sound} ref={box}>
      <button
        type="button"
        className={styles.ib}
        aria-label={S.btn}
        title={S.btn}
        aria-expanded={open}
        ref={btn}
        onClick={() => setOpen(!open)}
        data-off={bgmOff || undefined}
        data-testid="world-sound"
      >
        <Icon name={bgmOff ? "speakerOff" : "music"} size={20} />
      </button>
      {open ? (
        <div
          className={styles.soundBox}
          style={at}
          role="dialog"
          aria-label={S.title}
          data-testid="world-sound-box"
        >
          <p className={styles.soundNow}>
            <small>{S.now}</small>
            <b data-testid="world-sound-title">{title}</b>
            <small data-testid="world-sound-from">
              {bgmOff ? S.mine : S.from[pick.from](pick.by)}
            </small>
          </p>
          <button
            type="button"
            aria-pressed={bgmOff}
            onClick={() => flip("bgmOff", bgmOff)}
            data-testid="world-sound-bgm"
          >
            <Icon name={bgmOff ? "speaker" : "speakerOff"} size={16} />
            <span>
              <b>{bgmOff ? S.bgmOn : S.bgmOff}</b>
              <small>{S.bgmSub}</small>
            </span>
          </button>
          <button
            type="button"
            aria-pressed={sfxOff}
            onClick={() => flip("sfxOff", sfxOff)}
            data-testid="world-sound-sfx"
          >
            <Icon name={sfxOff ? "speaker" : "speakerOff"} size={16} />
            <span>
              <b>{sfxOff ? S.sfxOn : S.sfxOff}</b>
              <small>{S.sfxSub}</small>
            </span>
          </button>
          <p className={styles.soundNote}>{S.phone}</p>
        </div>
      ) : null}
    </div>
  );
}
