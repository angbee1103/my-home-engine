"use client";
/**
 * 진입 버튼 줄(W4-① · 시안 World-Play) — 입력 칸 바로 위. 이 방에서 누를 수 있는 것(버튼 글 · 남은 횟수 · 잠긴 문구)만 서버가 골라 줘요(P2).
 * - 누구로 누르나: **입력 칸에서 고른 말하는 이**(내 캐릭터면 그 캐릭터 · 시스템 계정이면 GM 쪽 — 조건 · 횟수 · 턴 없이). 따로 고르는 줄은 없어요(고침 2026-12-18).
 * - 한 줄: 버튼은 옆으로 밀어서 봐요(스크롤바 안 보임) · 오른쪽 끝에 늘 [≡ 전체 목록] · [접기]. 접으면 줄이 아예 사라지고 대화 칸 모퉁이에 [펼치기]만.
 * - 잠긴 버튼을 누르면 잠긴 문구 · 진행 중인 방에서 누르면 〈"○○" 진행 중 — 끝나면 누를 수 있어요〉(시안 문구).
 * - GM 쪽에는 "진행 중 · ○○"과 [강제로 끝내기].
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import type { Chip } from "@/lib/world/engine/run";
import { w_entries, w_learn_seen, w_press, w_run_end } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import { TT } from "@/lib/world/textTime";
import { ENTRY_KIND_NAME, RT } from "@/lib/world/textRun";
import type { PlayRoom } from "@/lib/world/types";
import styles from "./lines.module.css";

/** 접어 둔 것은 이 기기에 기억해요(사람마다 다른 자료가 아니라 화면 모양이라 기기에만) */
const FOLD_KEY = "w.ebar.fold";
const readFold = (): boolean => {
  try {
    return localStorage.getItem(FOLD_KEY) === "1";
  } catch {
    return false;
  }
};
const saveFold = (on: boolean) => {
  try {
    if (on) localStorage.setItem(FOLD_KEY, "1");
    else localStorage.removeItem(FOLD_KEY);
  } catch {
    /* 저장이 막힌 브라우저 — 이번 화면에서만 */
  }
};

type Props = {
  room: PlayRoom;
  /** 입력 칸의 말하는 이(캐릭터 번호 · 시스템 계정은 "acct") */
  speaker: string | null;
  onDone: () => Promise<void>;
};

/** 이미 알린 훈련의 모습(이 화면을 여는 동안) */
const told = new Set<string>();
export function EntryBar({ room, speaker, onDone }: Props) {
  const client = useQueryClient();
  const toast = useToast();
  // 줄 모양이 바뀔 때 새로 받는 것은 Talk가 해요(전투 중에는 이 줄 대신 행동 줄이 떠서)
  const q = useDoor("w_entries", [room.id], () => w_entries(room.id), !room.done_at, true);
  const v = q.data?.ok ? q.data.data : null;
  // 버튼 줄은 자료가 온 뒤에야 그려서(처음 그림은 빈 것) 기기에 적어 둔 값을 바로 읽어도 서버 그림과 안 어긋나요
  const [fold, setFold] = useState(readFold);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const { refetch } = q;
  // PC: 마우스 휠(위아래)로도 버튼 줄이 옆으로 밀려요 — 넘칠 때만 대화 칸이 같이 굴러가지 않게 막아요
  const row = useRef<HTMLDivElement>(null);
  const hasRow = !fold && !!v;
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasRow]);
  // 배울 곳(W10-①-가 · 28 문서 8-7) — 훈련 버튼이 보이면 서버에 한 번 알려요. 무엇이 보이는지는 서버가 다시 봐요. 같은 모습이면 다시 안 알려요
  const spot = v && speaker && v.chars.some((c) => c.id === speaker) ? speaker : v?.chars[0]?.id;
  const train = spot ? (v?.chips[spot] ?? []).filter((c) => c.act?.k === "train").map((c) => `${c.id}${c.name}${c.act!.n}`).join("|") : "";
  useEffect(() => {
    if (!spot || !train) return;
    const key = `${room.id}:${room.place?.id ?? ""}:${spot}:${train}`;
    if (told.has(key)) return;
    told.add(key);
    void w_learn_seen(room.id, spot, null).then(
      // 성장창이 열려 있으면 배울 곳이 바로 늘어나게
      (r) => {
        if (r.ok) void client.invalidateQueries({ predicate: (x) => x.queryKey[2] === "w_growth" });
        else told.delete(key);
      },
      () => void told.delete(key),
    );
  }, [client, room.id, room.place?.id, spot, train]);
  if (!v || (!v.chars.length && !v.gm)) return null;
  // 누구로: 말하는 이가 이 방의 내 캐릭터면 그 캐릭터 · 시스템 계정이면 GM 쪽 · 모르면 첫 캐릭터 → GM
  const actor = speaker && v.chars.some((c) => c.id === speaker) ? speaker : speaker === "acct" && v.gm ? "gm" : (v.chars[0]?.id ?? "gm");
  const chips: Chip[] = actor === "gm" ? (v.gm ?? []) : (v.chips[actor] ?? []);
  const me = v.chars.find((c) => c.id === actor);
  const toggle = (on: boolean) => {
    setFold(on);
    saveFold(on);
  };
  const press = async (c: Chip) => {
    if (c.lock !== null) return toast.show(c.lock || RT.locked);
    if (v.busy) return toast.show(RT.busy(v.busy.name ?? RT.running));
    if (me?.busy) return toast.show(whyText("char_busy", RT.fail));
    setBusy(true);
    setAll(false);
    // 보고 있던 일차를 같이 보내요(일차 +1은 그 일차일 때만 — R7)
    const r = await w_press(room.id, c.id, actor === "gm" ? null : actor, v.day).catch(() => null);
    setBusy(false);
    if (!r?.ok) toast.show(r?.reason === "room_busy" ? RT.busy(c.name) : whyText(r?.reason, RT.fail));
    else if (r.data.stuck) toast.show(RT.stuck);
    await Promise.all([refetch(), onDone()]);
  };
  const end = async () => {
    setAsk(false);
    setBusy(true);
    const r = await w_run_end(room.id).catch(() => null);
    setBusy(false);
    toast.show(r?.ok ? RT.forceDone : whyText(r?.reason, RT.fail));
    await Promise.all([refetch(), onDone()]);
  };
  const chip = (c: Chip, wide = false) => (
    <button
      key={c.id}
      type="button"
      className={styles.chip}
      data-k="chip"
      data-lock={c.lock !== null ? "1" : undefined}
      data-out={c.left === 0 ? "1" : undefined}
      data-wide={wide ? "1" : undefined}
      disabled={busy || c.left === 0}
      aria-disabled={c.lock !== null || !!v.busy || undefined}
      onClick={() => void press(c)}
      data-testid="entry-chip"
    >
      {c.lock !== null ? <Icon name="lock" size={12} /> : null}
      <span>{c.name}</span>
      {c.left !== null ? <small>{c.left === 0 ? RT.gone : c.daily ? RT.leftDay(c.left) : RT.left(c.left)}</small> : null}
      {/* 행동 횟수 소모(W5-③-가 · 시안 "행동 횟수(탐색) 1 소모") */}
      {c.act ? <small data-testid="entry-act">{TT.actTag(c.act.k, c.act.n)}</small> : null}
      {wide ? <small>{ENTRY_KIND_NAME[c.kind]}</small> : null}
      {wide && c.lock ? <small>{c.lock}</small> : null}
    </button>
  );
  return (
    <div className={styles.ebar} data-k="fr ebar" data-fold={fold ? "1" : undefined} data-testid="entry-bar">
      {/* 진행 중 표시 · 강제 종료는 GM 모드(말하는 이 = 시스템)에서만(확정 2026-12-20 · D11-W5-3 14장) */}
      {v.run && actor === "gm" ? (
        <div className={styles.erun} data-k="erun" data-testid="run-face">
          <Icon name="clock" size={14} />
          <span>
            <b>
              {RT.running} · {v.run.name}
            </b>
            <small>
              {v.run.self ? RT.runSelf : RT.runBy(v.run.by)}
              {v.run.wait ? ` · ${RT.runWait[v.run.wait]}` : ""}
            </small>
          </span>
          <Button data-k="btn" disabled={busy} onClick={() => setAsk(true)} data-testid="run-end">
            {RT.forceEnd}
          </Button>
        </div>
      ) : null}
      {fold ? (
        <button type="button" className={styles.eopen} aria-expanded={false} aria-label={RT.unfold} onClick={() => toggle(false)} data-testid="entry-fold">
          <Icon name="chevronUp" size={16} />
        </button>
      ) : (
        <div className={styles.erow}>
          {/* 버튼은 옆으로 밀어서 봐요 — 오른쪽 두 단추와 안 겹치게 이 칸 안에서만 */}
          <div ref={row} className={styles.escroll} data-scroll="x" data-testid="entry-row">
            {chips.length ? chips.map((c) => chip(c)) : <p className={styles.rmu}>{RT.none}</p>}
          </div>
          {chips.length ? (
            <button type="button" className={styles.eside} aria-label={RT.all} onClick={() => setAll(true)} data-testid="entry-all">
              <Icon name="menu" size={18} />
            </button>
          ) : null}
          <button type="button" className={styles.eside} aria-expanded aria-label={RT.fold} onClick={() => toggle(true)} data-testid="entry-fold">
            <Icon name="chevronDown" size={16} />
          </button>
        </div>
      )}
      <Dialog open={all} onClose={() => setAll(false)} title={RT.allTitle}>
        <div className={styles.chipList} data-testid="entry-list">
          {chips.map((c) => chip(c, true))}
        </div>
      </Dialog>
      <Dialog open={ask} onClose={() => setAsk(false)} title={RT.forceEnd}>
        <p>{v.run ? RT.forceAsk(v.run.name) : ""}</p>
        <div className={styles.racts}>
          <Button tone="danger" data-k="btn" onClick={() => void end()} data-testid="run-end-yes">
            {RT.forceEnd}
          </Button>
          <Button data-k="btn" onClick={() => setAsk(false)}>
            {WT.cancel}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
