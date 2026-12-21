"use client";
/** 〈지금은 세계형을 쓰지 않아요〉 — 세계형을 끈 홈의 세계형 주소(O2-off). 무슨 게시판 · 무슨 세계였는지는 말하지 않아요 */
import { ButtonLink } from "@/components/common/Button";
import gate from "@/components/common/gate.module.css";
import { ROUTES } from "@/lib/routes";
import { WT } from "@/lib/world/text";

export function WorldOff() {
  return (
    <main className={gate.gate} data-testid="world-off">
      <section className={gate.card} aria-labelledby="world-off-title">
        <h1 id="world-off-title" className={gate.title}>
          {WT.off}
        </h1>
        <p className={gate.sub}>{WT.offSub}</p>
        <div className={gate.acts}>
          <ButtonLink href={ROUTES.home} tone="solid">
            {WT.home}
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
