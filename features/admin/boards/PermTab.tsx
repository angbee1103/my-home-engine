"use client";

/**
 * 제어판 › 게시판 › 권한(시안 12-3 "누가 보고 쓰나" · "볼 권한이 없는 글은 목록에서").
 *
 * - 누가: 주인 · "게시판 설정" + "게시판 권한 · 지우기"를 맡은 공동 작성자(board.perm — 이 탭 자체가 그 사람에게만 보여요 · 문이 한 번 더 봐요).
 * - 볼 수 있는 사람을 "공동 작성자부터"로 좁히면 쓸 수 있는 사람도 "공동 작성자까지"로 따라 좁아져요(볼 수 없는 사람은 쓸 수도 없어서).
 * - 글의 공개 범위는 게시판보다 넓게 못 열어요(줄 그은 칩 — 글쓰기 화면의 공개 범위 칸과 같은 규칙 · D4 3-5).
 * - 권한 없는 글 표시: 비밀번호 글 · 멤버 공개 글(게시판이 "누구나"일 때만) 각각 잠금 표시 / 숨기기 + 미리보기 + [모든 게시판을 이 표시 방법으로].
 * - 투두 / 위시는 글마다 공개 범위가 없어서 표시 칸이 없어요(R7-52).
 */

import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Card, Row, Segs } from "@/features/admin/home/parts";
import type { BoardView, BoardWrite } from "@/lib/config/keys";
import { hasComments, hasLockShow, writeAllowed, writeFor } from "@/lib/data/boards";
import type { AdminBoardItem } from "@/lib/data/types";
import { visLabel } from "@/lib/text/labels";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { WT } from "@/lib/world/text";
import { useBoardDraft } from "./boardDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./boards.module.css";

const VIEWS: BoardView[] = ["all", "member", "co"];
const WRITES: BoardWrite[] = ["owner", "co", "member"];

/** 이 게시판의 글에서 고를 수 있는 공개 범위(시안 12-3 VIS) — [이름, 고를 수 있나] */
function visRule(view: BoardView): [string, boolean][] {
  if (view === "all") return [[visLabel("all"), true], [visLabel("member"), true], [visLabel("password"), true], [visLabel("private"), true]];
  if (view === "member") return [[visLabel("all"), false], [visLabel("member"), true], [visLabel("password"), true], [visLabel("private"), true]];
  return [[visLabel("all"), false], [visLabel("member"), false], [visLabel("all", "co"), true], [visLabel("password"), true], [visLabel("private"), true]];
}

export function PermTab({ board: b }: { board: AdminBoardItem }) {
  const d = useBoardDraft();
  const toast = useToast();
  if (b.t === "link") return <p className={home.hint}>{T.noPermLink}</p>;
  const view = b.view;
  const lockShow = hasLockShow(b.kind);
  const memOk = view === "all";
  const pv = [
    { t: T.pvOpen, lock: false, show: true },
    { t: T.pvPw, lock: true, show: b.show_pw === "lock" },
    { t: T.pvMem, lock: true, show: memOk && b.show_member === "lock" },
    { t: T.pvOpen2, lock: false, show: true },
  ].filter((r) => r.show);
  const hidden = (b.show_pw === "hide" ? 1 : 0) + (memOk && b.show_member === "hide" ? 1 : 0) + 1;

  const sameAll = () => {
    for (const x of d.list) if (x.t === "board" && hasLockShow(x.kind)) d.set(x.id, { show_pw: b.show_pw, show_member: b.show_member });
    toast.show(T.sameAllDone);
  };

  return (
    <div className={styles.g2}>
      <Card title={T.permCard} testId="board-perm">
        <Row label={T.viewLab} hint={T.viewNote}>
          <Segs label={T.viewLab} items={VIEWS.map((v) => [v, T.viewOpts[v]] as [BoardView, string])} value={view} onPick={(v) => d.set(b.id, { view: v, write: writeFor(v, b.write) })} testId="board-view" />
        </Row>
        {b.kind === "world" ? null : (
        <Row label={T.writeLab} hint={view === "co" ? T.writeNA : undefined}>
          <Segs label={T.writeLab} items={WRITES.map((w) => [w, T.writeOpts[w]] as [BoardWrite, string])} value={b.write} disabled={(w) => !writeAllowed(view, w)} onPick={(w) => d.set(b.id, { write: w })} testId="board-write" />
        </Row>
        )}
        {hasComments(b.kind) ? (
          <Row label={T.cmtLab} hint={T.cmtNote}>
            <Segs
              label={T.cmtLab}
              items={[
                ["off", T.cmtOpts.off],
                ["on", T.cmtOpts.on],
              ]}
              value={b.comments}
              onPick={(v) => d.set(b.id, { comments: v })}
              testId="board-comments"
            />
          </Row>
        ) : null}
        {lockShow ? (
          <Row label={T.visLab} hint={`${T.visTxt[view]} ${T.visTail}`}>
            <div className={styles.vr} data-testid="board-vis-rule">
              {visRule(view).map(([l, ok]) => (
                <span key={l} className={styles.chip} data-no={ok ? undefined : "1"}>
                  {l}
                </span>
              ))}
            </div>
          </Row>
        ) : (
          <p className={home.hint}>{b.kind === "world" ? WT.admin.boardPermNote : T.todoPerm}</p>
        )}
        <p className={home.hint}>{T.narrowNote}</p>
      </Card>
      {lockShow ? (
        <Card title={T.lockCard} testId="board-lock">
          <Row label={T.pwLab}>
            <Segs
              label={T.pwLab}
              items={[
                ["lock", T.showOpts.lock],
                ["hide", T.showOpts.hide],
              ]}
              value={b.show_pw}
              onPick={(v) => d.set(b.id, { show_pw: v })}
              testId="board-show-pw"
            />
          </Row>
          <Row label={T.memLab} hint={memOk ? undefined : T.memNA(view)}>
            <Segs
              label={T.memLab}
              items={[
                ["lock", T.showOpts.lock],
                ["hide", T.showOpts.hide],
              ]}
              value={b.show_member}
              disabled={() => !memOk}
              onPick={(v) => d.set(b.id, { show_member: v })}
              testId="board-show-member"
            />
          </Row>
          <Row label={T.privLab}>
            <p className={home.hint} style={{ margin: 0 }}>
              {T.privNote}
            </p>
          </Row>
          <Row label={T.pvLab} hint={T.pvHidden(hidden)}>
            <div className={styles.pvl} data-testid="board-lock-preview">
              {pv.map((r) => (
                <div key={r.t} data-lock={r.lock ? "1" : undefined}>
                  {r.t}
                </div>
              ))}
            </div>
          </Row>
          <div>
            <Button onClick={sameAll} data-testid="board-same-all">
              {T.sameAll}
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
