/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  BarChart3,
  Bell,
  Bike,
  ClipboardList,
  FileText,
  History,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Package,
  Send,
  Tag,
  Upload,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { RpcError, rpc, uploadFile, withToken } from "@/lib/client-api";
import type { FilePurpose } from "@/lib/domain";

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="fy-spin" aria-hidden />;
}

/** Ejecuta una acción del servidor manejando estado de carga y mensaje de error. Devuelve null si falla. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setErrorText] = useState<string | null>(null);
  /** Tipo de fallo de la última acción ("cookies", "network"…), para mostrar una ayuda específica. */
  const [code, setCode] = useState<string | null>(null);
  const run = useCallback(async <T = Record<string, unknown>,>(action: string, input: Record<string, unknown> = {}): Promise<T | null> => {
    setPending(true);
    setErrorText(null);
    setCode(null);
    try {
      return await rpc<T>(action, input);
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "Ocurrió un error inesperado.");
      setCode(e instanceof RpcError ? e.code : null);
      return null;
    } finally {
      setPending(false);
    }
  }, []);
  const setError = useCallback((message: string | null) => {
    setCode(null);
    setErrorText(message);
  }, []);
  return { run, pending, error, code, setError };
}

/**
 * Navegación que conserva la sesión también cuando la app funciona sin cookies (el token viaja en la URL).
 * En modo cookie se comporta igual que el router de Next.
 */
export function useNav() {
  const router = useRouter();
  return useMemo(() => ({ push: (href: string) => router.push(withToken(href)), refresh: () => router.refresh() }), [router]);
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
      {children}
    </p>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-navy/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fy-rise max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-left text-navy shadow-lift sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-bold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

type Confirm = { title: string; text?: string; cta?: string; danger?: boolean };
type Ask = { field: string; label: string; placeholder?: string; required?: boolean };

/**
 * Botón que ejecuta una acción real del servidor. Admite confirmación previa y pedir un texto (motivo).
 * Al terminar actualiza la pantalla o redirige.
 */
export function ActionButton({
  action,
  input,
  children,
  className = "btn btn-navy",
  confirm,
  ask,
  redirectTo,
  navigationHref,
  disabled,
}: {
  action: string;
  input?: Record<string, unknown>;
  children: ReactNode;
  className?: string;
  confirm?: Confirm;
  ask?: Ask;
  redirectTo?: string;
  navigationHref?: string;
  disabled?: boolean;
}) {
  const router = useNav();
  const { run, pending, error, setError } = useAction();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const dialog = Boolean(confirm || ask);

  async function go() {
    if (ask?.required && text.trim().length < 3) {
      setError(`Completá: ${ask.label.toLowerCase()}.`);
      return;
    }
    // Open synchronously in the user gesture to avoid popup blockers; close if the action fails.
    const tab = navigationHref ? window.open("about:blank", "_blank") : null;
    if (tab) tab.opener = null;
    const res = await run<{ redirect?: string }>(action, { ...input, ...(ask ? { [ask.field]: text.trim() } : {}) });
    if (!res) { tab?.close(); return; }
    if (tab && navigationHref) tab.location.replace(navigationHref);
    setOpen(false);
    setText("");
    const to = redirectTo ?? res.redirect;
    if (to) router.push(to);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || pending}
        onClick={() => {
          if (!dialog) return void go();
          setError(null);
          setOpen(true);
        }}
      >
        {pending && !dialog ? <Spinner /> : null}
        {children}
      </button>
      {!dialog && error ? (
        <span role="alert" className="mt-1 block w-full text-sm font-medium text-red-700">
          {error}
        </span>
      ) : null}
      {dialog ? (
        <Modal open={open} onClose={() => !pending && setOpen(false)} title={confirm?.title ?? ask?.label ?? "Confirmar"}>
          {confirm?.text ? <p className="mt-2 text-sm text-navy/70">{confirm.text}</p> : null}
          {ask ? (
            <label className="mt-4 block">
              <span className="label">
                {ask.label}
                {ask.required ? "" : " (opcional)"}
              </span>
              <textarea className="input min-h-24" value={text} maxLength={400} placeholder={ask.placeholder} onChange={(e) => setText(e.target.value)} />
            </label>
          ) : null}
          {error ? (
            <div className="mt-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={pending}>
              Volver
            </button>
            <button type="button" className={`btn ${confirm?.danger ? "btn-danger" : "btn-lime"}`} onClick={go} disabled={pending}>
              {pending ? <Spinner /> : null}
              {confirm?.cta ?? "Confirmar"}
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/**
 * ¿Llega al servidor el encabezado que usa Next para actualizar datos sin recargar la página?
 * Algunos proxies y vistas previas descartan encabezados no estándar; en ese caso `router.refresh()` termina
 * recargando la página entera. Se prueba una sola vez por pestaña.
 */
let softRefreshProbe: Promise<boolean> | null = null;
export function softRefreshWorks(): Promise<boolean> {
  if (!softRefreshProbe) {
    softRefreshProbe = (async () => {
      try {
        const cached = window.sessionStorage.getItem("fy_soft_refresh");
        if (cached) return cached === "1";
      } catch {
        /* sin almacenamiento: se prueba igual */
      }
      let works: boolean;
      try {
        const res = await fetch("/ping", { headers: { RSC: "1" }, cache: "no-store", credentials: "same-origin" });
        works = (res.headers.get("content-type") ?? "").includes("text/x-component");
      } catch {
        return true; // sin conexión: no se saca ninguna conclusión
      }
      try {
        window.sessionStorage.setItem("fy_soft_refresh", works ? "1" : "0");
      } catch {
        /* sin almacenamiento */
      }
      return works;
    })();
  }
  return softRefreshProbe;
}

/**
 * Actualiza los datos de la pantalla sin recargarla. Si el entorno no lo permite no hace nada, para no borrar
 * el mensaje de confirmación que el formulario acaba de mostrar (los datos ya quedaron guardados).
 */
export function useGentleRefresh() {
  const router = useRouter();
  return useCallback(() => {
    void softRefreshWorks().then((ok) => {
      if (ok) router.refresh();
    });
  }, [router]);
}

/** Hay algo a medio completar en pantalla (un formulario o un cuadro de confirmación abierto). */
export const editingSomething = () =>
  document.querySelector('input:not([type="hidden"]):not([type="file"]), textarea, select, [role="dialog"]') !== null;

/**
 * Mantiene la pantalla sincronizada con el servidor: vuelve a pedir los datos cada pocos segundos.
 * Si el entorno no permite la actualización sin recarga, recarga la página con menor frecuencia y nunca
 * mientras haya un formulario en pantalla, para no borrar lo que la persona está escribiendo.
 */
export function LiveRefresh({ seconds = 12 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    let soft: boolean | null = null;
    let lastReload = Date.now();
    void softRefreshWorks().then((ok) => {
      soft = ok;
    });
    const tick = () => {
      if (document.visibilityState !== "visible" || soft === null) return;
      if (soft) return router.refresh();
      if (Date.now() - lastReload < Math.max(seconds, 10) * 1000 || editingSomething()) return;
      lastReload = Date.now();
      window.location.reload();
    };
    const id = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}

export function LogoutButton({ className = "btn btn-ghost w-full" }: { className?: string }) {
  const { run, pending } = useAction();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={async () => {
        await run("auth.logout");
        window.location.href = "/ingresar";
      }}
    >
      {pending ? <Spinner /> : <LogOut size={17} />}
      Cerrar sesión
    </button>
  );
}

const ICONS = {
  home: Home,
  send: Send,
  tag: Tag,
  package: Package,
  user: User,
  orders: ClipboardList,
  wallet: Wallet,
  history: History,
  dashboard: LayoutDashboard,
  users: Users,
  bike: Bike,
  chart: BarChart3,
  bell: Bell,
};
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean; badge?: number };

/** Navegación: barra inferior en las apps de cliente y repartidor; menú lateral en administración. */
export function AppNav({ items, variant = "bottom" }: { items: NavItem[]; variant?: "bottom" | "side" }) {
  const path = usePathname();
  const isActive = (it: NavItem) => (it.exact ? path === it.href : path === it.href || path.startsWith(`${it.href}/`));

  if (variant === "bottom") {
    return (
      <nav
        aria-label="Navegación principal"
        className="app-fixed bottom-0 z-40 border-t border-navy/8 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="flex px-1">
          {items.map((it) => {
            const Icon = ICONS[it.icon];
            const active = isActive(it);
            return (
              <li key={it.href} className="flex-1">
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "font-bold text-navy" : "font-medium text-navy/50"}`}
                >
                  <span className={`relative grid h-8 w-14 place-items-center rounded-full transition ${active ? "bg-lime" : ""}`}>
                    <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                    {it.badge ? (
                      <span className="absolute right-1.5 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-navy px-1 text-[10px] font-bold text-lime">
                        {it.badge}
                      </span>
                    ) : null}
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="Secciones de administración" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:px-3 md:pb-0">
      {items.map((it) => {
        const Icon = ICONS[it.icon];
        const active = isActive(it);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              active ? "bg-lime text-navy" : "text-white/70 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon size={18} />
            {it.label}
            {it.badge ? (
              <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? "bg-navy text-lime" : "bg-lime text-navy"}`}>
                {it.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

type Latest = { id: number; title: string; body: string; link: string | null } | null;

/** Campana con contador. Cuando llega una notificación nueva muestra un aviso emergente dentro de la app. */
export function NotificationBell({ href, unread, latest, dark }: { href: string; unread: number; latest: Latest; dark?: boolean }) {
  const seen = useRef<number | null>(null);
  const [toast, setToast] = useState<Latest>(null);
  const latestId = latest?.id ?? 0;

  useEffect(() => {
    if (seen.current === null) {
      seen.current = latestId;
      return;
    }
    if (latest && latestId > seen.current) {
      seen.current = latestId;
      setToast(latest);
      const t = setTimeout(() => setToast(null), 7000);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestId]);

  return (
    <>
      <Link
        href={href}
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"}
        className={`relative grid h-10 w-10 place-items-center rounded-full transition ${dark ? "bg-white/10 text-white hover:bg-white/15" : "bg-white text-navy shadow-soft hover:bg-navy/5"}`}
      >
        <Bell size={19} />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-lime px-1 text-[10px] font-bold text-navy ring-2 ring-navy">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </Link>
      {toast ? (
        <Link
          href={toast.link ?? href}
          onClick={() => setToast(null)}
          role="status"
          className="fy-rise fixed left-1/2 top-3 z-[1900] w-[min(92vw,420px)] -translate-x-1/2 rounded-2xl bg-navy p-4 text-white shadow-lift"
        >
          <span className="flex items-start gap-3">
            <span className="fy-ping mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-lime" />
            <span className="min-w-0">
              <span className="block text-sm font-bold">{toast.title}</span>
              <span className="block text-sm text-white/70">{toast.body}</span>
            </span>
          </span>
        </Link>
      ) : null}
    </>
  );
}

export function MarkAllRead({ disabled }: { disabled?: boolean }) {
  return (
    <ActionButton action="me.readNotifications" className="btn btn-outline btn-sm" disabled={disabled}>
      Marcar todas como leídas
    </ActionButton>
  );
}

/** Subida real de una foto o documento. Devuelve el identificador del archivo guardado. */
export function FileUpload({
  label,
  purpose,
  value,
  onChange,
  accept = "image/*",
  capture,
  hint,
  round,
}: {
  label: string;
  purpose: FilePurpose;
  value: string | null;
  onChange: (id: string) => void;
  accept?: string;
  capture?: "environment" | "user";
  hint?: string;
  round?: boolean;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noPreview, setNoPreview] = useState(false);
  // La dirección se arma en el navegador: en modo sin cookies lleva el token de sesión.
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(value ? withToken(`/api/files/${value}`) : null);
  }, [value]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const fid = await uploadFile(file, purpose);
      setNoPreview(file.type === "application/pdf");
      onChange(fid);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos subir el archivo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`rounded-2xl border-[1.5px] bg-white p-3 ${value ? "border-navy/12" : "border-dashed border-navy/25"}`}>
      <div className="flex items-center gap-3">
        {value && src && !noPreview ? (
          <a href={src} target="_blank" rel="noreferrer" className="shrink-0">
            <img
              src={src}
              alt={label}
              onError={() => setNoPreview(true)}
              className={`h-14 w-14 object-cover ${round ? "rounded-full" : "rounded-xl"}`}
            />
          </a>
        ) : (
          <span className={`grid h-14 w-14 shrink-0 place-items-center bg-navy/5 text-navy/60 ${round ? "rounded-full" : "rounded-xl"}`}>
            {value ? <FileText size={22} /> : <Upload size={20} />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{label}</p>
          <p className="text-xs text-navy/55">
            {busy ? "Subiendo…" : value ? "Archivo cargado correctamente" : (hint ?? "Foto o PDF · máximo 6 MB")}
          </p>
        </div>
        <label htmlFor={id} className={`btn btn-sm ${value ? "btn-outline" : "btn-navy"} ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy ? <Spinner size={14} /> : null}
          {value ? "Cambiar" : "Subir"}
        </label>
        <input id={id} type="file" className="sr-only" accept={accept} capture={capture} onChange={onFile} disabled={busy} />
      </div>
      {error ? <p className="mt-2 text-sm font-medium text-red-700">{error}</p> : null}
    </div>
  );
}

/** Formulario breve para reportar un problema con un envío a administración. */
export function ReportIncident({ shipmentId }: { shipmentId: number }) {
  return (
    <ActionButton
      action="me.reportIncident"
      input={{ shipmentId }}
      className="btn btn-ghost btn-sm"
      ask={{ field: "message", label: "Contanos qué pasó", placeholder: "Ej.: no encuentro la dirección, el paquete está dañado…", required: true }}
      confirm={{ title: "Reportar un problema", text: "El equipo de FleteYa va a recibir tu reporte junto con los datos del envío.", cta: "Enviar reporte" }}
    >
      Reportar un problema
    </ActionButton>
  );
}
