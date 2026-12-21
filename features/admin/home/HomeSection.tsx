"use client";

/** 제어판 › 홈 · 테마 구역의 탭 내용(F20 · 시안 12-1) */

import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import type { HomeTab } from "../sections";
import { InfoTab } from "./InfoTab";
import { LookTab } from "./LookTab";
import { ThemesTab } from "./ThemesTab";
import { WallTab } from "./WallTab";

export function HomeSection({ tab }: { tab: HomeTab }) {
  const router = useRouter();
  if (tab === "info") return <InfoTab />;
  if (tab === "themes") return <ThemesTab goLook={() => router.replace(`${ROUTES.admin("home")}?tab=look`, { scroll: false })} />;
  if (tab === "look") return <LookTab />;
  return <WallTab />;
}
