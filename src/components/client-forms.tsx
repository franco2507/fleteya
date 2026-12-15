"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { money } from "@/lib/format";
import { withToken } from "@/lib/client-api";
import { calcPrice, type PricingSettings } from "@/lib/pricing";
import { ErrorNote, FileUpload, LogoutButton, Spinner, useAction, useGentleRefresh, useNav } from "./client";
import { OpenInTab } from "./open-in-tab";
import { InstallApp } from "./pwa";

/** Calculadora del precio de referencia con las tarifas vigentes. */
export function PriceCalculator({ pricing }: { pricing: PricingSettings }) {
  const [distance, setDistance] = useState(9);
  const [weight, setWeight] = useState(7);
  const p = calcPrice(pricing, { distanceKm: distance, weightKg: weight });
  return (
    <div className="card-navy fy-route-bg">
      <p className="eyebrow text-lime">Calculadora</p>
      <div className="mt-4 grid gap-5">
        <label className="block">
          <span className="flex justify-between text-sm">
            <span className="text-white/70">Distancia</span>
            <strong>{distance} km</strong>
          </span>
          <input type="range" min={1} max={35} value={distance} onChange={(e) => setDistance(Number(e.target.value))} className="mt-2 w-full accent-[#DFF63A]" aria-label="Distancia en kilómetros" />
        </label>
        <label className="block">
          <span className="flex justify-between text-sm">
            <span className="text-white/70">Peso</span>
            <strong>{weight} kg</strong>
          </span>
          <input type="range" min={1} max={80} value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="mt-2 w-full accent-[#DFF63A]" aria-label="Peso en kilos" />
        </label>
      </div>
      <ul className="mt-5 space-y-1.5 border-t border-white/10 pt-4 text-sm">
        {p.lines.map((l) => (
          <li key={l.label} className="flex justify-between gap-3">
            <span className="text-white/65">{l.label}</span>
            <span className="font-semibold">{money(l.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-end justify-between gap-3">
        <span className="text-sm text-white/65">Precio de referencia</span>
        <span className="font-display text-4xl font-extrabold tracking-tight text-lime">{money(p.total)}</span>
      </div>
    </div>
  );
}

export function RatingForm({ shipmentId, driverName }: { shipmentId: number; driverName: string }) {
  const router = useNav();
  const { run, pending, error, setError } = useAction();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (stars < 1) return setError("Elegí de 1 a 5 estrellas.");
    const res = await run("client.rate", { shipmentId, stars, comment });
    if (res) router.refresh();
  }
  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <h2 className="text-lg font-bold">¿Cómo fue el servicio de {driverName}?</h2>
        <p className="text-sm text-navy/60">Tu opinión ayuda a otros clientes a elegir.</p>
      </div>
      <div className="flex gap-1.5" role="radiogroup" aria-label="Calificación">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n} estrella${n > 1 ? "s" : ""}`}
            onClick={() => setStars(n)}
            className="grid h-12 w-12 place-items-center rounded-2xl bg-navy/5 transition hover:bg-lime/60"
          >
            <Star size={26} className={n <= stars ? "fill-navy text-navy" : "text-navy/25"} />
          </button>
        ))}
      </div>
      <textarea className="input min-h-20" value={comment} maxLength={400} placeholder="Comentario (opcional)" onChange={(e) => setComment(e.target.value)} aria-label="Comentario" />
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn btn-lime w-full" disabled={pending}>
        {pending ? <Spinner /> : null} Enviar calificación
      </button>
    </form>
  );
}

type ProfileProps = {
  mode: "customer" | "driver" | "admin";
  fullName: string;
  email: string;
  phone: string;
  avatarFileId: string | null;
  businessName?: string | null;
  address?: string | null;
  driverAddress?: string | null;
  switchTo?: { href: string; label: string } | null;
};

/** Edición de datos personales, foto, contraseña y cierre de sesión. */
export function ProfileForm(p: ProfileProps) {
  const refresh = useGentleRefresh();
  const save = useAction();
  const pw = useAction();
  const [saved, setSaved] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);
  const [f, setF] = useState({
    fullName: p.fullName,
    phone: p.phone,
    businessName: p.businessName ?? "",
    address: p.address ?? "",
    driverAddress: p.driverAddress ?? "",
  });
  const [avatar, setAvatar] = useState<string | null>(p.avatarFileId);
  const [pass, setPass] = useState({ current: "", next: "", confirm: "" });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const input: Record<string, unknown> = { fullName: f.fullName, phone: f.phone, avatarFileId: avatar };
    if (p.mode === "customer") Object.assign(input, { businessName: f.businessName, address: f.address });
    else if (p.mode === "driver") Object.assign(input, { driverAddress: f.driverAddress });
    const res = await save.run("me.updateProfile", input);
    if (res) {
      setSaved(true);
      refresh();
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    setPwSaved(false);
    if (pass.next !== pass.confirm) return pw.setError("Las contraseñas nuevas no coinciden.");
    const res = await pw.run("me.changePassword", { current: pass.current, next: pass.next });
    if (res) {
      setPwSaved(true);
      setPass({ current: "", next: "", confirm: "" });
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="card space-y-4">
        <h2 className="text-lg font-bold">Datos personales</h2>
        <FileUpload label="Foto de perfil" purpose="avatar" value={avatar} onChange={setAvatar} accept="image/*" hint="JPG o PNG · se ve en tus envíos" round />
        <label className="block">
          <span className="label">Nombre y apellido</span>
          <input className="input" value={f.fullName} autoComplete="name" onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </label>
        <div className="grid gap-4">
          <label className="block">
            <span className="label">Teléfono</span>
            <input className="input" type="tel" value={f.phone} autoComplete="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Correo electrónico</span>
            <input className="input bg-navy/5 text-navy/60" value={p.email} readOnly aria-readonly />
          </label>
        </div>
        {p.mode === "customer" ? (
          <>
            <label className="block">
              <span className="label">Comercio o empresa (opcional)</span>
              <input className="input" value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Dirección habitual (opcional)</span>
              <input className="input" value={f.address} autoComplete="street-address" onChange={(e) => setF({ ...f, address: e.target.value })} />
            </label>
          </>
        ) : p.mode === "driver" ? (
          <label className="block">
            <span className="label">Dirección</span>
            <input className="input" value={f.driverAddress} autoComplete="street-address" onChange={(e) => setF({ ...f, driverAddress: e.target.value })} />
          </label>
        ) : null}
        <ErrorNote>{save.error}</ErrorNote>
        {saved ? <p className="rounded-xl bg-lime/50 px-3.5 py-2.5 text-sm font-semibold">Datos guardados.</p> : null}
        <button type="submit" className="btn btn-navy w-full" disabled={save.pending}>
          {save.pending ? <Spinner /> : null} Guardar cambios
        </button>
      </form>

      <form onSubmit={submitPassword} className="card space-y-4">
        <h2 className="text-lg font-bold">Cambiar contraseña</h2>
        <label className="block">
          <span className="label">Contraseña actual</span>
          <input className="input" type="password" autoComplete="current-password" value={pass.current} onChange={(e) => setPass({ ...pass, current: e.target.value })} />
        </label>
        <div className="grid gap-4">
          <label className="block">
            <span className="label">Nueva contraseña</span>
            <input className="input" type="password" autoComplete="new-password" placeholder="Mínimo 8 caracteres" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Repetir nueva contraseña</span>
            <input className="input" type="password" autoComplete="new-password" value={pass.confirm} onChange={(e) => setPass({ ...pass, confirm: e.target.value })} />
          </label>
        </div>
        <ErrorNote>{pw.error}</ErrorNote>
        {pwSaved ? <p className="rounded-xl bg-lime/50 px-3.5 py-2.5 text-sm font-semibold">Contraseña actualizada.</p> : null}
        <button type="submit" className="btn btn-outline w-full" disabled={pw.pending}>
          {pw.pending ? <Spinner /> : null} Actualizar contraseña
        </button>
      </form>

      <OpenInTab />
      <InstallApp />

      <div className="card space-y-3">
        {p.switchTo ? (
          <Link href={p.switchTo.href} className="btn btn-outline w-full">
            {p.switchTo.label}
          </Link>
        ) : null}
        <LogoutButton />
      </div>
    </div>
  );
}

export function BecomeDriverForm() {
  const { run, pending, error } = useAction();
  const [dni, setDni] = useState("");
  const [address, setAddress] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run<{ redirect: string }>("me.becomeDriver", { dni, address });
    if (res) window.location.assign(withToken(res.redirect));
  }
  return (
    <form onSubmit={submit} className="card space-y-4">
      <label className="block">
        <span className="label">DNI</span>
        <input className="input" inputMode="numeric" value={dni} placeholder="Solo números" onChange={(e) => setDni(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">Dirección</span>
        <input className="input" value={address} autoComplete="street-address" placeholder="Calle, altura y barrio" onChange={(e) => setAddress(e.target.value)} />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn btn-lime btn-lg w-full" disabled={pending}>
        {pending ? <Spinner /> : null} Continuar con vehículo y documentación
      </button>
    </form>
  );
}
