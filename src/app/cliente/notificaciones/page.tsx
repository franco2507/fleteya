import type { Metadata } from "next";
import { NotificationsView } from "@/components/notifications";
import { requireCustomer } from "@/server/auth";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function ClientNotificationsPage() {
  const user = await requireCustomer();
  return (
    <div className="fy-rise">
      <NotificationsView userId={user.id} />
    </div>
  );
}
