"use client";
/**
 * [내 세계](시안 없음 · D4 3-7 "[내 세계로]") — 나와 이어진 세계(GM · 공동 GM · 참여 · 초대받음)만 모아 보여요.
 * 세계 전용 멤버는 "멤버부터" 게시판이 메뉴에 안 보여서, 초대받은 세계로 가는 길이 여기예요(초대받은 세계는 늘 들어가요 — 20 문서 6장).
 */
import Link from "@/components/common/Link";
import { DoorGate } from "@/components/common/Gate";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_mine } from "@/lib/world/data";
import { STATUS_NAME, WT } from "@/lib/world/text";
import { WorldOff } from "./WorldOff";
import styles from "./world.module.css";

export function MyWorlds() {
  const q = useDoor("w_mine", [], w_mine, true, true);
  useDocTitle(WT.tabs.mine);
  if (!q.data) return null;
  if (!q.data.ok) {
    if (q.data.error === "blocked") return <WorldOff />;
    return (
      <main>
        <DoorGate error="forbidden" next={ROUTES.myWorlds} />
      </main>
    );
  }
  const list = q.data.data;
  return (
    <main className={`${styles.place} ${styles.mine}`} data-testid="my-worlds">
      <section className={styles.list} aria-labelledby="my-worlds-title">
        <header className={styles.head}>
          <h1 id="my-worlds-title">{WT.tabs.mine}</h1>
        </header>
        {list.length ? (
          <ul className={styles.mineList}>
            {list.map((w) => (
              <li key={w.id}>
                <Link href={ROUTES.world(w.board, w.id)}>
                  <b>{w.name}</b>
                  <small>
                    {WT.tag[w.seat]} · {STATUS_NAME[w.status]}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>{WT.mineEmpty}</p>
        )}
      </section>
    </main>
  );
}
