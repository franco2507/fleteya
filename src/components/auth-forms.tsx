"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { RpcError, finishSignIn } from "@/lib/client-api";
import { ErrorNote, Spinner, useAction } from "./client";
import { TransportNote } from "./diagnostics";

function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button type="submit" className="btn btn-lime btn-lg w-full" disabled={pending}>
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}

function useFields<T extends Record<string, string>>(initial: T) {
  const [values, setValues] = useState(initial);
  const bind = (name: keyof T) => ({
    name: String(name),
    value: values[name],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value })),
  });
  return { values, bind };
}

type Blocked = { embedded: boolean; url: string } | null;

function detectBlocked(): Blocked {
  let embedded = false;
  try {
    embedded = window.self !== window.top;
  } catch {
    embedded = true;
  }
  return { embedded, url: `${window.location.origin}/ingresar` };
}

/**
 * Cierra un ingreso o registro: confirma que la sesión quedó establecida (por cookie o, si las cookies no
 * funcionan, en modo sin cookies) y recién entonces redirige. Solo queda bloqueado si las cookies fallan y el
 * modo sin cookies está deshabilitado en el servidor.
 */
function useSessionRedirect() {
  const [checking, setChecking] = useState(false);
  const [blocked, setBlocked] = useState<Blocked>(null);
  const [failure, setFailure] = useState<string | null>(null);
  async function go(redirect: string, creds?: { email: string; password: string }) {
    setChecking(true);
    setBlocked(null);
    setFailure(null);
    try {
      await finishSignIn(redirect, creds);
    } catch (e) {
      if (e instanceof RpcError && e.code === "cookies") setBlocked(detectBlocked());
      else setFailure(e instanceof Error ? e.message : "No pudimos completar el ingreso. Intentá de nuevo.");
      setChecking(false);
    }
  }
  return { go, checking, blocked, failure };
}

/**
 * `reason`: "session" = los datos eran correctos pero la sesión no quedó guardada;
 * "cookies" = el navegador no devuelve ninguna cookie, así que ni siquiera se pudo intentar.
 */
function SessionBlockedNote({ blocked, reason = "session" }: { blocked: Blocked; reason?: "session" | "cookies" }) {
  if (!blocked) return null;
  return (
    <div role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
      <p className="font-bold">
        {reason === "session"
          ? "Tus datos son correctos, pero el navegador no guardó la sesión."
          : "El navegador no está guardando las cookies de FleteYa."}
      </p>
      {blocked.embedded ? (
        <>
          <p className="mt-1.5">
            FleteYa se está mostrando dentro de otra página (una vista previa embebida) y este navegador bloquea las cookies en esa
            situación. Abrila en su propia pestaña {reason === "session" ? "e ingresá ahí con el mismo correo y contraseña" : "e intentá de nuevo ahí"}.
          </p>
          <a href={blocked.url} target="_blank" rel="noopener" className="btn btn-navy btn-sm mt-3">
            Abrir FleteYa en una pestaña nueva
          </a>
          <p className="mt-3 text-xs text-amber-900/80">Si el botón no abre nada, copiá esta dirección y pegala en una pestaña nueva:</p>
          <input
            readOnly
            value={blocked.url}
            aria-label="Dirección de FleteYa"
            onFocus={(e) => e.target.select()}
            className="mt-1 w-full rounded-lg border border-amber-900/20 bg-white px-2.5 py-1.5 text-xs text-navy"
          />
        </>
      ) : (
        <p className="mt-1.5">
          Este navegador tiene las cookies deshabilitadas para este sitio. Habilitalas (o salí del modo de navegación que las bloquea) y
          volvé a ingresar.
        </p>
      )}
      <p className="mt-2 text-xs">
        <Link href="/diagnostico" className="font-semibold underline">
          Ver el diagnóstico de conexión
        </Link>
      </p>
    </div>
  );
}

export function LoginForm() {
  const { run, pending, error, code } = useAction();
  const cookiesBlocked = code === "cookies" ? detectBlocked() : null;
  const session = useSessionRedirect();
  const { values, bind } = useFields({ email: "", password: "" });
  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run<{ redirect: string }>("auth.login", values);
    if (res) await session.go(res.redirect, values);
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block">
        <span className="label">Correo electrónico</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="vos@correo.com" required {...bind("email")} />
      </label>
      <label className="block">
        <span className="label">Contraseña</span>
        <input className="input" type="password" autoComplete="current-password" placeholder="Tu contraseña" required {...bind("password")} />
      </label>
      <ErrorNote>{cookiesBlocked ? null : (error ?? session.failure)}</ErrorNote>
      <SessionBlockedNote blocked={session.blocked ?? cookiesBlocked} reason={session.blocked ? "session" : "cookies"} />
      <TransportNote />
      <Submit pending={pending || session.checking}>Ingresar</Submit>
      <p className="text-center text-sm">
        <Link href="/recuperar" className="font-semibold underline decoration-lime decoration-2 underline-offset-4">
          Olvidé mi contraseña
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ role }: { role: "customer" | "driver" }) {
  const { run, pending, error, code, setError } = useAction();
  const cookiesBlocked = code === "cookies" ? detectBlocked() : null;
  const session = useSessionRedirect();
  const { values, bind } = useFields({ fullName: "", email: "", phone: "", businessName: "", dni: "", address: "", password: "", confirm: "" });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (values.password !== values.confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    const res = await run<{ redirect: string }>("auth.register", { ...values, role });
    if (res) await session.go(res.redirect, { email: values.email, password: values.password });
  }
  if (session.blocked || session.failure) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl bg-lime/50 p-4 text-sm font-semibold">Tu cuenta ya quedó creada.</p>
        <SessionBlockedNote blocked={session.blocked} />
        <ErrorNote>{session.failure}</ErrorNote>
        <Link href="/ingresar" className="btn btn-navy w-full">
          Ir a ingresar
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block">
        <span className="label">Nombre y apellido</span>
        <input className="input" autoComplete="name" placeholder="Ej. Lucía Fernández" required {...bind("fullName")} />
      </label>
      {role === "driver" ? (
        <label className="block">
          <span className="label">DNI</span>
          <input className="input" inputMode="numeric" placeholder="Solo números" required {...bind("dni")} />
        </label>
      ) : null}
      <label className="block">
        <span className="label">Correo electrónico</span>
        <input className="input" type="email" autoComplete="email" inputMode="email" placeholder="vos@correo.com" required {...bind("email")} />
      </label>
      <label className="block">
        <span className="label">Teléfono</span>
        <input className="input" type="tel" autoComplete="tel" inputMode="tel" placeholder="351 555 1234" required {...bind("phone")} />
      </label>
      {role === "driver" ? (
        <label className="block">
          <span className="label">Dirección</span>
          <input className="input" autoComplete="street-address" placeholder="Calle, altura y barrio" required {...bind("address")} />
        </label>
      ) : (
        <label className="block">
          <span className="label">Comercio o empresa (opcional)</span>
          <input className="input" autoComplete="organization" placeholder="Si enviás en nombre de un negocio" {...bind("businessName")} />
        </label>
      )}
      <div className="grid gap-4">
        <label className="block">
          <span className="label">Contraseña</span>
          <input className="input" type="password" autoComplete="new-password" placeholder="Mínimo 8 caracteres" required {...bind("password")} />
        </label>
        <label className="block">
          <span className="label">Repetir contraseña</span>
          <input className="input" type="password" autoComplete="new-password" placeholder="Repetila" required {...bind("confirm")} />
        </label>
      </div>
      {role === "driver" ? (
        <p className="rounded-xl bg-navy/5 px-3.5 py-2.5 text-sm text-navy/70">
          En el paso siguiente vas a cargar tu foto, los datos del vehículo y la documentación. Un administrador revisa cada solicitud antes
          de habilitarte.
        </p>
      ) : null}
      <ErrorNote>{cookiesBlocked ? null : error}</ErrorNote>
      <SessionBlockedNote blocked={cookiesBlocked} reason="cookies" />
      <TransportNote />
      <Submit pending={pending || session.checking}>{role === "driver" ? "Crear cuenta y continuar" : "Crear mi cuenta"}</Submit>
    </form>
  );
}

export function ForgotForm() {
  const { run, pending, error } = useAction();
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ emailConfigured: boolean } | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run<{ emailConfigured: boolean }>("auth.forgot", { email });
    if (res) setResult(res);
  }
  if (result) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-navy/5 p-4 text-sm leading-relaxed">
          {result.emailConfigured ? (
            <>
              Si <strong>{email}</strong> está registrado, en unos minutos vas a recibir un correo con el enlace para crear una nueva
              contraseña. El enlace vence en 60 minutos.
            </>
          ) : (
            <>
              Registramos tu pedido, pero <strong>el envío automático de correos todavía no está activado</strong> en esta instalación.
              Escribile al equipo de FleteYa: un administrador puede generarte un enlace de recuperación al instante.
            </>
          )}
        </div>
        <Link href="/ingresar" className="btn btn-navy w-full">
          Volver a ingresar
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block">
        <span className="label">Correo electrónico de tu cuenta</span>
        <input className="input" type="email" autoComplete="email" placeholder="vos@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <Submit pending={pending}>Enviar enlace de recuperación</Submit>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const { run, pending, error, setError } = useAction();
  const { values, bind } = useFields({ password: "", confirm: "" });
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (values.password !== values.confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    const res = await run("auth.reset", { token, password: values.password });
    if (res) setDone(true);
  }
  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-2xl bg-lime/50 p-4 text-sm font-medium">Tu contraseña se actualizó. Ya podés ingresar con la nueva.</p>
        <Link href="/ingresar" className="btn btn-navy w-full">
          Ingresar
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block">
        <span className="label">Nueva contraseña</span>
        <input className="input" type="password" autoComplete="new-password" placeholder="Mínimo 8 caracteres" required {...bind("password")} />
      </label>
      <label className="block">
        <span className="label">Repetir contraseña</span>
        <input className="input" type="password" autoComplete="new-password" required {...bind("confirm")} />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <Submit pending={pending}>Guardar nueva contraseña</Submit>
    </form>
  );
}

export function SetupForm({ needsToken }: { needsToken: boolean }) {
  const { run, pending, error, code, setError } = useAction();
  const cookiesBlocked = code === "cookies" ? detectBlocked() : null;
  const session = useSessionRedirect();
  const { values, bind } = useFields({ fullName: "", email: "", phone: "", password: "", confirm: "", setupToken: "" });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (values.password !== values.confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    const res = await run<{ redirect: string }>("auth.setup", values);
    if (res) await session.go(res.redirect, { email: values.email, password: values.password });
  }
  if (session.blocked || session.failure) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl bg-lime/50 p-4 text-sm font-semibold">La cuenta de administración ya quedó creada.</p>
        <SessionBlockedNote blocked={session.blocked} />
        <ErrorNote>{session.failure}</ErrorNote>
        <Link href="/ingresar" className="btn btn-navy w-full">
          Ir a ingresar
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {needsToken ? (
        <label className="block">
          <span className="label">Código de instalación</span>
          <input className="input" type="password" placeholder="Valor de ADMIN_SETUP_TOKEN" required {...bind("setupToken")} />
        </label>
      ) : null}
      <label className="block">
        <span className="label">Nombre y apellido</span>
        <input className="input" autoComplete="name" required {...bind("fullName")} />
      </label>
      <label className="block">
        <span className="label">Correo electrónico</span>
        <input className="input" type="email" autoComplete="email" required {...bind("email")} />
      </label>
      <label className="block">
        <span className="label">Teléfono</span>
        <input className="input" type="tel" autoComplete="tel" placeholder="351 555 1234" required {...bind("phone")} />
      </label>
      <div className="grid gap-4">
        <label className="block">
          <span className="label">Contraseña</span>
          <input className="input" type="password" autoComplete="new-password" placeholder="Mínimo 8 caracteres" required {...bind("password")} />
        </label>
        <label className="block">
          <span className="label">Repetir contraseña</span>
          <input className="input" type="password" autoComplete="new-password" required {...bind("confirm")} />
        </label>
      </div>
      <ErrorNote>{cookiesBlocked ? null : error}</ErrorNote>
      <SessionBlockedNote blocked={cookiesBlocked} reason="cookies" />
      <TransportNote />
      <Submit pending={pending || session.checking}>Crear administrador</Submit>
    </form>
  );
}
