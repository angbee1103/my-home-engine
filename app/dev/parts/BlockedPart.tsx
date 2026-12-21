"use client";

import { Blocked, ByAnswer } from "@/components/common/Blocked";
import { useToast } from "@/components/common/toast/ToastProvider";
import { get_home } from "@/lib/data";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { BLOCK_KEYS, reasonText } from "@/lib/text/reasons";
import { ROLE_LABEL } from "@/lib/text/labels";
import { useViewer } from "@/lib/data/useDoor";
import styles from "./parts.module.css";

/** 보이되 막힘 + 까닭(D4 3-8) */
export function BlockedPart() {
  const ask = useCan();
  const toast = useToast();
  const home = useDoor("get_home", [], get_home);
  const viewer = useViewer();
  const role = viewer.data?.ok ? viewer.data.data.role : "guest";
  const mode = home.data?.ok ? home.data.data.join_mode : "open";

  return (
    <div className={styles.grid}>
      <section className={styles.box} aria-labelledby="t-blk">
        <h2 id="t-blk" className={styles.h2}>
          권한 함수의 답대로 그리기
        </h2>
        <p className={styles.note}>
          같은 버튼이 보는 사람에 따라 &ldquo;됨 / 안 보임 / 보이되 막힘&rdquo;으로 그려져요. 지금 보는 사람: {ROLE_LABEL[role]}. 막힌 버튼은 흐리고 옆에 까닭이
          붙어요. 눌러도 일은 안 일어나고 같은 까닭이 알림으로 한 번 더 떠요.
        </p>
        <table className={styles.table}>
          <tbody>
            <tr>
              <th scope="row">가입 신청</th>
              <td data-testid="ans-join">
                <ByAnswer answer={ask("join.apply", { mode })} onClick={() => toast.show("가입 신청 화면은 F6에서 만들어요")}>
                  가입 신청
                </ByAnswer>
                {ask("join.apply", { mode }).result === "hidden" && <span className={styles.small}>(안 보임 — 손님만 신청해요)</span>}
              </td>
            </tr>
            <tr>
              <th scope="row">이 기기로 알림 받기</th>
              <td data-testid="ans-push">
                <ByAnswer answer={ask("push.enable")} onClick={() => toast.show("기기 알림 켜기는 F22에서 만들어요")} place="below">
                  알림 켜기
                </ByAnswer>
                {ask("push.enable").result === "hidden" && <span className={styles.small}>(안 보임 — 로그인한 사람만)</span>}
              </td>
            </tr>
          </tbody>
        </table>
        <p className={styles.small} style={{ marginTop: 8 }}>
          가입 신청은 &ldquo;받지 않음&rdquo;이면 막혀요. 알림 켜기는 &ldquo;이 기기에서 로그인 유지&rdquo; 없이 들어온 사람에게 막혀요(보는 사람 막대의 멤버들은 로그인 유지
          없이 들어온 것으로 쳐요).
        </p>
      </section>

      <section className={styles.box} aria-labelledby="t-blk2">
        <h2 id="t-blk2" className={styles.h2}>
          까닭 글 모두
        </h2>
        <p className={styles.note}>막힌 버튼마다 붙는 까닭 한 줄이에요. 대표 테마 [×]처럼 좁은 자리는 글을 숨기고 누를 때만 알려요.</p>
        <ul className={styles.list} data-testid="reason-list">
          {BLOCK_KEYS.filter((k) => reasonText(k) !== "").map((k) => (
            <li key={k} className={styles.item}>
              <Blocked reason={k}>{k === "theme_main" || k === "theme_last" ? "지우기" : "누르기"}</Blocked>
            </li>
          ))}
          <li className={styles.item}>
            <span className={styles.itemMain}>좁은 자리(글 숨김):</span>
            <Blocked reason="theme_main" quiet>
              ×
            </Blocked>
          </li>
          <li className={styles.item}>
            <span className={styles.itemMain}>고른 것이 없을 때(흐리게만):</span>
            <Blocked reason="none_selected">되살리기</Blocked>
          </li>
        </ul>
      </section>
    </div>
  );
}
