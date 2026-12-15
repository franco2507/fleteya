import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { BellOff } from "lucide-react";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { timeAgo } from "@/lib/format";
import { MarkAllRead } from "./client";
import { NotificationLink } from "./notification-link";
import { Empty, PageHeader } from "./ui";

/** Datos para la campana del encabezado: cantidad sin leer y última notificación. */
export async function getBell(userId: number) {
  const [[count], [latest]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    db
      .select({ id: notifications.id, title: notifications.title, body: notifications.body, link: notifications.link })
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.id))
      .limit(1),
  ]);
  return { unread: count?.n ?? 0, latest: latest ?? null };
}

/** Listado de notificaciones internas (compartido por las tres interfaces). */
export async function NotificationsView({ userId }: { userId: number }) {
  const rows = await db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.id)).limit(80);
  const unread = rows.filter((r) => !r.readAt).length;
  return (
    <>
      <PageHeader title="Notificaciones" text={unread ? `${unread} sin leer` : "Estás al día"}>
        <MarkAllRead disabled={unread === 0} />
      </PageHeader>
      {rows.length === 0 ? (
        <Empty icon={<BellOff size={22} />} title="Todavía no hay notificaciones" text="Acá vas a ver cada novedad de tus envíos y de tu cuenta." />
      ) : (
        <ul className="space-y-2">
          {rows.map((n) => (
            <li key={n.id}>
              <NotificationLink id={n.id} href={n.link} unread={!n.readAt}>
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.readAt ? "bg-navy/10" : "bg-lime ring-2 ring-navy"}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={`text-sm ${n.readAt ? "font-medium" : "font-bold"}`}>{n.title}</span>
                    <span className="shrink-0 text-xs text-navy/45">{timeAgo(n.createdAt)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-navy/65">{n.body}</span>
                </span>
              </NotificationLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
