import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./ui";

/**
 * Estructura común de las pantallas de acceso (ingreso, registro, recuperación).
 * Pantalla de teléfono: encabezado de marca arriba y el formulario debajo.
 */
export function AuthShell({
  title,
  text,
  children,
  footer,
  eyebrow = "Córdoba Capital",
  headline = "Envíos urbanos, cotizados y en camino.",
}: {
  title: string;
  text?: string;
  children: ReactNode;
  footer?: ReactNode;
  eyebrow?: string;
  headline?: string;
}) {
  return (
    <div className="app-stage">
      <div className="app-shell flex flex-col">
        <header className="fy-route-bg relative overflow-hidden rounded-b-[32px] bg-navy px-6 pb-7 pt-[max(1.25rem,env(safe-area-inset-top))] text-white">
          <Link href="/" aria-label="FleteYa, inicio" className="inline-flex">
            <Logo dark />
          </Link>
          <svg viewBox="0 0 120 70" className="pointer-events-none absolute right-4 top-4 w-24" aria-hidden>
            <path d="M8 58 C 40 58, 30 18, 62 20 S 96 50, 112 14" fill="none" stroke="#DFF63A" strokeWidth="2.5" strokeDasharray="1.5 7" strokeLinecap="round" />
            <circle cx="8" cy="58" r="5" fill="#fff" />
            <circle cx="112" cy="14" r="6.5" fill="#DFF63A" />
            <circle cx="112" cy="14" r="2.5" fill="#0E1728" />
          </svg>
          <p className="eyebrow mt-7 text-lime">{eyebrow}</p>
          <p className="mt-2 max-w-[17ch] font-display text-[28px] font-extrabold leading-[1.05] tracking-tight">{headline}</p>
        </header>
        <main className="fy-rise flex-1 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-6">
          <h1 className="text-[26px] font-extrabold">{title}</h1>
          {text ? <p className="mt-2 text-navy/65">{text}</p> : null}
          <div className="card mt-5">{children}</div>
          {footer ? <div className="mt-5 space-y-2 text-center text-sm text-navy/70">{footer}</div> : null}
        </main>
      </div>
    </div>
  );
}

export const authLink = "font-semibold text-navy underline decoration-lime decoration-2 underline-offset-4";
