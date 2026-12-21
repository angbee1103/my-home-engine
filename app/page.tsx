import { HomeScreen } from "@/components/shell/home/HomeScreen";

/**
 * 홈(바탕화면 · 모바일 홈) — 시안 1-1 · 1-2(합친 모습 1-3). F5에서 만들었어요.
 * 메뉴줄 · 아래 탭은 맨 바깥 틀(components/shell/AppShell.tsx)에 있어요.
 * 확인용 화면(/dev)은 보는 사람 바꾸기 막대 · 주소로 바로 가요(진짜 홈 화면에는 링크를 두지 않아요).
 */
export default function HomePage() {
  return <HomeScreen />;
}
