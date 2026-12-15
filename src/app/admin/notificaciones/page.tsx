import type { Metadata } from "next";
import { NotificationsView } from "@/components/notifications";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function AdminNotificationsPage() {
  const user = await requireAdmin();
  return (
    <div className="fy-rise max-w-3xl">
      <NotificationsView userId={user.id} />
    </div>
  );
}
