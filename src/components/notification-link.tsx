"use client";

import type { ReactNode } from "react";
import { rpc } from "@/lib/client-api";
import { useNav } from "./client";

/** Notificación del listado: al tocarla se marca como leída y lleva a la pantalla relacionada. */
export function NotificationLink({ id, href, unread, children }: { id: number; href: string | null; unread: boolean; children: ReactNode }) {
  const router = useNav();
  return (
    <button
      type="button"
      onClick={async () => {
        if (unread) await rpc("me.readNotifications", { id }).catch(() => null);
        if (href) router.push(href);
        router.refresh();
      }}
      className={`card flex w-full items-start gap-3 !p-4 text-left transition hover:shadow-lift ${unread ? "" : "opacity-80"}`}
    >
      {children}
    </button>
  );
}
