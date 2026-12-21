import type { ReactNode } from "react";
import { AdminRoot } from "@/features/admin/AdminRoot";

/** 제어판의 모든 주소가 같은 "고치는 중" 값을 써요 — 구역을 옮겨도 고친 값이 남아요(F20) */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminRoot>{children}</AdminRoot>;
}
