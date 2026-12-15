import type { Metadata } from "next";
import { NotificationsView } from "@/components/notifications";
import { requireDriver } from "@/server/auth";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function DriverNotificationsPage() {
  const user = await requireDriver();
  return (
    <div className="fy-rise">
      <NotificationsView userId={user.id} />
    </div>
  );
}
