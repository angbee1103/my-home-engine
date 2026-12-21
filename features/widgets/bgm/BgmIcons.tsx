/** 브금 플레이어 위젯의 단추 그림(시안 8-9의 선 그림 그대로 — 이모지 없음) */

const P = { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": true } as const;

export const IcPrev = () => (
  <svg {...P}>
    <path d="M8 3.5v9L2.5 8zM14 3.5v9L8.5 8z" fill="currentColor" />
  </svg>
);
export const IcNext = () => (
  <svg {...P}>
    <path d="M8 3.5v9L13.5 8zM2 3.5v9L7.5 8z" fill="currentColor" />
  </svg>
);
export const IcPrevBar = () => (
  <svg {...P}>
    <path d="M3.5 3h1.6v10H3.5zM13 3.2v9.6L6 8z" fill="currentColor" />
  </svg>
);
export const IcNextBar = () => (
  <svg {...P}>
    <path d="M11 3h1.6v10H11zM3 3.2v9.6L10 8z" fill="currentColor" />
  </svg>
);
export const IcPlay = () => (
  <svg {...P}>
    <path d="M5 3.2v9.6L13 8z" fill="currentColor" />
  </svg>
);
export const IcPause = () => (
  <svg {...P}>
    <path d="M4.5 3h2.6v10H4.5zM8.9 3h2.6v10H8.9z" fill="currentColor" />
  </svg>
);
export const IcList = () => (
  <svg {...P}>
    <path d="M2.5 4h8M2.5 8h8M2.5 12h5M12.5 9.5v4M10.8 11.6l1.7 1.9 1.7-1.9" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const IcRep = ({ one }: { one?: boolean }) => (
  <svg {...P}>
    <path d="M3 7V6a2 2 0 0 1 2-2h7.5M10.6 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H3.5M5.4 14l-2-2 2-2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    {one && <path d="M7.4 6.6L8.4 6v4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />}
  </svg>
);
export const IcShuffle = () => (
  <svg {...P}>
    <path d="M2 4.5h2.6c1.4 0 2.2.6 3 1.8l1.3 2c.8 1.2 1.6 1.8 3 1.8H14M2 11.5h2.6c1.1 0 1.8-.4 2.4-1.1M9.5 5.6c.6-.7 1.3-1.1 2.4-1.1H14M12 2.6l2 1.9-2 1.9M12 8.2l2 1.9-2 1.9" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const IcHeart = ({ on }: { on: boolean }) => (
  <svg {...P}>
    <path d="M8 13.5S2.5 10.2 2.5 6.4C2.5 4.6 3.8 3.4 5.4 3.4c1.1 0 2 .6 2.6 1.4.6-.8 1.5-1.4 2.6-1.4 1.6 0 2.9 1.2 2.9 3 0 3.8-5.5 7.1-5.5 7.1z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
export const IcYt = () => (
  <svg {...P}>
    <rect x="1.5" y="3.5" width="13" height="9" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M6.6 6v4L10 8z" fill="currentColor" />
  </svg>
);
export const IcEq = ({ on }: { on: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" data-on={on ? "1" : undefined}>
    <rect className="eq1" x="2" y="5" width="2.4" height="9" fill="currentColor" />
    <rect className="eq2" x="6.8" y="2" width="2.4" height="12" fill="currentColor" />
    <rect className="eq3" x="11.6" y="7" width="2.4" height="7" fill="currentColor" />
  </svg>
);
