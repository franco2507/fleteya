"use client";

import { useRef, useState } from "react";
import { Check, LocateFixed, MapPin, Search, Trash2 } from "lucide-react";
import { reversePlace, searchPlaces } from "@/lib/client-api";
import { inZone, type Place, type Zone } from "@/lib/geo";
import { Spinner } from "./client";

export type PointValue = { address: string; details: string; lat: number | null; lng: number | null };

/**
 * Campo de dirección: búsqueda con sugerencias, geolocalización del dispositivo y corrección manual.
 * La ubicación exacta también puede fijarse tocando el mapa o arrastrando el pin (lo maneja el formulario padre).
 */
export function AddressField({
  label,
  badge,
  badgeClass,
  value,
  onPatch,
  zone,
  active,
  onActivate,
  onRemove,
}: {
  label: string;
  badge: string;
  badgeClass: string;
  value: PointValue;
  onPatch: (patch: Partial<PointValue>) => void;
  zone: Zone;
  active: boolean;
  onActivate: () => void;
  onRemove?: () => void;
}) {
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const located = value.lat != null && value.lng != null;

  async function search(q: string, full: boolean) {
    const id = ++seq.current;
    if (q.trim().length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      const r = await searchPlaces(q.trim(), zone, full);
      if (id !== seq.current) return;
      setResults(r);
      setOpen(r.length > 0);
      setMsg(
        r.length === 0 && full
          ? `No encontramos esa dirección dentro de ${zone.name}. Probá con calle y altura, o tocá el mapa para marcar el punto.`
          : null,
      );
    } catch {
      if (id === seq.current) setMsg("No pudimos buscar la dirección. Tocá el mapa para marcar el punto exacto.");
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }

  function onType(text: string) {
    onPatch({ address: text });
    onActivate();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void search(text, false), 450);
  }

  function pick(p: Place) {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    onPatch({ address: p.label, lat: p.lat, lng: p.lng });
    setOpen(false);
    setResults([]);
    setMsg(null);
  }

  function locate() {
    onActivate();
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMsg("Este dispositivo no permite obtener la ubicación. Buscá la dirección o tocá el mapa.");
      return;
    }
    setBusy(true);
    setMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (!inZone(zone, p)) {
          setBusy(false);
          setMsg(`Tu ubicación actual está fuera de ${zone.name}, la zona habilitada por ahora.`);
          return;
        }
        onPatch({ lat: p.lat, lng: p.lng });
        const addr = await reversePlace(p).catch(() => null);
        onPatch({ address: addr ?? "Mi ubicación actual" });
        setBusy(false);
      },
      () => {
        setBusy(false);
        setMsg("No pudimos acceder a tu ubicación. Revisá el permiso del navegador, buscá la dirección o tocá el mapa.");
      },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  }

  return (
    <div className={`rounded-3xl border-[1.5px] bg-white p-3.5 transition ${active ? "border-navy shadow-[0_0_0_4px_rgb(223_246_58/0.55)]" : "border-navy/10"}`}>
      <div className="flex items-center gap-2.5">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-xs font-extrabold ${badgeClass}`}>{badge}</span>
        <span className="flex-1 text-sm font-bold">{label}</span>
        {onRemove ? (
          <button type="button" onClick={onRemove} aria-label={`Quitar ${label}`} className="grid h-8 w-8 place-items-center rounded-full text-navy/50 hover:bg-red-50 hover:text-red-700">
            <Trash2 size={16} />
          </button>
        ) : null}
      </div>

      <div className="relative mt-2.5">
        <div className="flex gap-2">
          <input
            className="input"
            value={value.address}
            placeholder="Calle y altura, ej. Av. Colón 1200"
            autoComplete="off"
            aria-label={label}
            onChange={(e) => onType(e.target.value)}
            onFocus={() => {
              onActivate();
              if (results.length) setOpen(true);
            }}
            onBlur={() => setTimeout(() => setOpen(false), 180)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (timer.current) clearTimeout(timer.current);
                void search(value.address, true);
              }
            }}
          />
          <button type="button" onClick={() => void search(value.address, true)} aria-label="Buscar dirección" className="btn btn-navy !px-3.5" disabled={busy}>
            {busy ? <Spinner /> : <Search size={18} />}
          </button>
          <button type="button" onClick={locate} aria-label="Usar mi ubicación actual" title="Usar mi ubicación actual" className="btn btn-ghost !px-3.5" disabled={busy}>
            <LocateFixed size={18} />
          </button>
        </div>
        {open && results.length > 0 ? (
          <ul className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-64 overflow-auto rounded-2xl border border-navy/10 bg-white p-1.5 shadow-lift">
            {results.map((p, i) => (
              <li key={`${p.lat},${p.lng},${i}`}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(p)}
                  className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-navy/5"
                >
                  <MapPin size={16} className="mt-0.5 shrink-0 text-navy/50" />
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {msg ? (
        <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          {msg}
        </p>
      ) : (
        <p className={`mt-2 flex items-center gap-1.5 text-xs ${located ? "font-semibold text-navy" : "text-navy/55"}`}>
          {located ? (
            <>
              <span className="grid h-4 w-4 place-items-center rounded-full bg-lime">
                <Check size={11} strokeWidth={3.5} />
              </span>
              Punto marcado. Podés arrastrar el pin para ajustarlo.
            </>
          ) : (
            "Elegí una sugerencia, usá tu ubicación o tocá el mapa para marcar el punto exacto."
          )}
        </p>
      )}

      <input
        className="input mt-2.5 !py-2.5"
        value={value.details}
        maxLength={160}
        placeholder="Piso, depto, local o referencia (opcional)"
        aria-label={`Referencia de ${label}`}
        onChange={(e) => onPatch({ details: e.target.value })}
        onFocus={onActivate}
      />
    </div>
  );
}
