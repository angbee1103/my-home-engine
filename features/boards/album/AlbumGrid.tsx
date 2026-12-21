"use client";

/**
 * 앨범 칸(시안 3-1 PC: 150px 이상씩 채움 · 3-2 폰: 세 줄 · 2px 틈).
 *
 * - 칸 = 정방형 미리보기(올릴 때 고른 부분 — thumb). 누르면 크게 보기(원본 비율 그대로).
 * - 묶음 칸은 왼쪽 위에 겹친 네모 + 장 수. PC는 마우스를 올리면 아래에 태그가 보여요(폰은 크게 보기에서).
 * - 잠금 칸은 F3 부품(LockRowItem tile) — 정방형 칸 하나에 자물쇠 + "비밀번호 글" / 멤버 공개 = 안내 문장(아래 이름 · 날짜 줄은 없음 · 2026-12-02).
 * - 편집 중에는 눌러도 크게 보기로 가지 않고 골라요(D4 3-10). 고를 수 없는 칸(남의 사진 — 멤버)은 아무 일 없음.
 */

import { useRouter } from "next/navigation";
import { LockRowItem } from "@/components/common/LockRow";
import type { ListSelection } from "@/components/common/list/ListShell";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import type { Role } from "@/lib/config/keys";
import type { BoardItem, ListRow, PostItem } from "@/lib/data";
import { readAlbum } from "@/lib/data/album";
import { LIST } from "@/lib/text/album";
import { albumHref, markOpenedFromList } from "./nav";
import styles from "./album.module.css";

type Props = { rows: ListRow[]; sel: ListSelection; board: BoardItem; role: Role; narrow: boolean };

const isLock = (r: ListRow): r is Extract<ListRow, { lock: unknown }> => "lock" in r;

export function AlbumGrid({ rows, sel, board, role, narrow }: Props) {
  const router = useRouter();
  const open = (id: string) => {
    markOpenedFromList();
    router.push(albumHref(board.id, id));
  };
  return (
    <div className={styles.box}>
      <div className={styles.grid} data-testid="album-grid" data-editing={sel.editing ? "1" : "0"}>
        {rows.map((row) =>
          isLock(row) ? (
            <div key={row.id} className={styles.lockCell} data-testid="album-lock">
              <LockRowItem row={row} look="tile" role={role} postHref={albumHref(board.id, row.id)} onUnlocked={open} ratio="1 / 1" caption={false} />
            </div>
          ) : (
            <Cell key={row.id} row={row} sel={sel} narrow={narrow} onOpen={() => open(row.id)} />
          ),
        )}
      </div>
    </div>
  );
}

function Cell({ row, sel, narrow, onOpen }: { row: PostItem; sel: ListSelection; narrow: boolean; onOpen: () => void }) {
  const a = readAlbum(row.data);
  const n = row.group_ids?.length ?? 1;
  const label = LIST.cellLabel(row.title, n, row.tags);
  const can = sel.canSelect(row);
  const picked = sel.editing && sel.isSelected(row.id);
  return (
    <div className={styles.cell} data-picked={picked ? "1" : "0"} data-testid="album-cell" data-id={row.id}>
      <button
        type="button"
        className={styles.cellBtn}
        aria-label={label}
        aria-pressed={sel.editing && can ? picked : undefined}
        disabled={sel.editing && !can}
        onClick={() => (sel.editing ? can && sel.toggle(row.id) : onOpen())}
      >
        <CroppedImage img={a.img} ratio={1} crop={a.thumb} className={styles.cellImg} />
        {row.tags.length > 0 && !narrow && <span className={styles.cap}>{row.tags.map((t) => `#${t}`).join(" ")}</span>}
      </button>
      {n > 1 && (
        <span className={styles.bundle} aria-hidden="true" data-testid="album-bundle">
          <Icon name="stack" size={12} />
          {narrow ? n : LIST.bundle(n)}
        </span>
      )}
      {sel.editing && can && (
        <label className={styles.check}>
          <input type="checkbox" checked={picked} onChange={() => sel.toggle(row.id)} aria-label={LIST.pick(row.title)} />
        </label>
      )}
    </div>
  );
}
