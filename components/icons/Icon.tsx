import { ICON_PATHS, type IconName, type IconPath } from "./paths";

type IconProps = {
  name: IconName;
  /** 한 변의 크기(px). 처음 값 20 */
  size?: number;
  /** 선 굵기. 처음 값 1.75 */
  strokeWidth?: number;
  /**
   * 아이콘만 있는 버튼이면 버튼 쪽에 aria-label을 달아요.
   * 아이콘 자체에 뜻을 줄 때만 label을 넣어요(그 밖에는 화면 읽기 도구가 건너뜀).
   */
  label?: string;
  className?: string;
};

/** 공용 아이콘 — 색은 글자색(currentColor)을 따라가요. */
export function Icon({ name, size = 20, strokeWidth = 1.75, label, className }: IconProps) {
  const parts: readonly IconPath[] = ICON_PATHS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {parts.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill ? "currentColor" : undefined} stroke={p.fill ? "none" : undefined} />
      ))}
    </svg>
  );
}
