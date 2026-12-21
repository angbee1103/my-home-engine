import { AdminPlace } from "@/components/shell/places/AdminPlace";

/** 제어판의 구역(`/admin/home` · `/admin/boards` · … · `/admin/me` = 내 정보) — F20 · F21 */
export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <AdminPlace section={decodeURIComponent(section)} />;
}
