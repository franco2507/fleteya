"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, MapPin, Plus, Zap } from "lucide-react";
import { fetchRoute, reversePlace } from "@/lib/client-api";
import {
  DEFAULT_VEHICLE_LIMITS,
  VEHICLE_LABEL,
  recommendVehicle,
  type VehicleLimits,
  type VehicleType,
  type ShipmentMode,
} from "@/lib/domain";
import { km, money } from "@/lib/format";
import { inZone, type LatLng, type Zone } from "@/lib/geo";
import type { PriceBreakdown } from "@/lib/pricing";
import { AddressField, type PointValue } from "./AddressField";
import type { MapMarker } from "./MapView";
import { ErrorNote, Modal, Spinner, useAction, useNav } from "./client";
import { RouteLines } from "./ui";
import { PackagePhotoPicker } from "./package-photo-picker";
import { VehicleRecommendation } from "./vehicle-recommendation";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="grid h-72 place-items-center rounded-3xl bg-navy/5 text-sm text-navy/50">Cargando mapa…</div>,
});

type Stop = PointValue & { key: string };
type Estimate = { distanceKm: number; durationMin: number; source: "osrm" | "estimate"; geometry: [number, number][]; price: PriceBreakdown };
const EMPTY: PointValue = { address: "", details: "", lat: null, lng: null };
const STEPS = ["Recorrido", "Paquete", "Horario y precio"];

export function ShipmentWizard({ zone, minDate, vehicleLimits = DEFAULT_VEHICLE_LIMITS }: { zone: Zone; minDate: string; vehicleLimits?: VehicleLimits }) {
  const router = useNav();
  const [step, setStep] = useState(1);
  const [origin, setOrigin] = useState<PointValue>(EMPTY);
  const [dest, setDest] = useState<PointValue>(EMPTY);
  const [stops, setStops] = useState<Stop[]>([]);
  const [active, setActive] = useState("origin");
  const [mapMsg, setMapMsg] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ geometry: [number, number][]; distanceKm: number } | null>(null);
  const [f, setF] = useState({
    recipientName: "",
    recipientPhone: "",
    packageDescription: "",
    weightKg: "",
    notes: "",
    mode: "immediate" as ShipmentMode,
    scheduledDate: minDate,
    scheduledTime: "",
    instantAccept: false,
    customerPrice: "",
  });
  const [packagePhotos, setPackagePhotos] = useState<string[]>([]);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const est = useAction();
  const pub = useAction();
  const stopSeq = useRef(0);
  const set = <K extends keyof typeof f>(k: K, val: (typeof f)[K]) => setF((cur) => ({ ...cur, [k]: val }));

  const patch = useCallback((key: string, p: Partial<PointValue>) => {
    if (key === "origin") setOrigin((cur) => ({ ...cur, ...p }));
    else if (key === "dest") setDest((cur) => ({ ...cur, ...p }));
    else setStops((list) => list.map((s) => (s.key === key ? { ...s, ...p } : s)));
  }, []);

  /** Fija un punto exacto desde el mapa (toque o arrastre) y completa la dirección. */
  const setPoint = useCallback(
    async (key: string, p: LatLng) => {
      if (!inZone(zone, p)) {
        setMapMsg(`Ese punto está fuera de ${zone.name}. Por ahora FleteYa solo opera dentro de la zona marcada en el mapa.`);
        patch(key, {}); // fuerza a redibujar el pin en su posición anterior
        return;
      }
      setMapMsg(null);
      patch(key, { lat: p.lat, lng: p.lng });
      const addr = await reversePlace(p).catch(() => null);
      patch(key, { address: addr ?? "Punto marcado en el mapa" });
      if (key === "origin" && dest.lat == null) setActive("dest");
    },
    [zone, patch, dest.lat],
  );

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [];
    if (origin.lat != null && origin.lng != null) {
      list.push({
        id: "origin",
        kind: "origin",
        lat: origin.lat,
        lng: origin.lng,
        draggable: true,
        title: "Punto A · Lugar de retiro",
      });
    }
    stops.forEach((s, i) => {
      if (s.lat != null && s.lng != null) {
        list.push({
          id: s.key,
          kind: "stop",
          label: String(i + 1),
          lat: s.lat,
          lng: s.lng,
          draggable: true,
          title: `Parada intermedia ${i + 1}`,
        });
      }
    });
    if (dest.lat != null && dest.lng != null) {
      list.push({
        id: "dest",
        kind: "dest",
        lat: dest.lat,
        lng: dest.lng,
        draggable: true,
        title: "Punto B · Lugar de entrega",
      });
    }
    return list;
  }, [origin, dest, stops]);

  // Recorrido por calles para mostrar en el mapa mientras se arma el envío.
  const routeKey = useMemo(() => {
    const pts = [origin, ...stops, dest];
    return pts.every((p) => p.lat != null && p.lng != null) ? pts.map((p) => `${p.lat},${p.lng}`).join(";") : "";
  }, [origin, dest, stops]);

  useEffect(() => {
    if (!routeKey) {
      setPreview(null);
      return;
    }
    let off = false;
    const t = setTimeout(() => {
      const pts = routeKey.split(";").map((s) => {
        const [lat, lng] = s.split(",").map(Number);
        return { lat, lng };
      });
      fetchRoute(pts)
        .then((r) => !off && setPreview({ geometry: r.geometry, distanceKm: r.distanceKm }))
        .catch(() => {});
    }, 350);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [routeKey]);

  const weight = Number(f.weightKg.replace(",", "."));
  const recommended: VehicleType | null = Number.isFinite(weight) && weight > 0 && weight <= vehicleLimits.camioneta ? recommendVehicle(weight, vehicleLimits) : null;

  const payload = useCallback(
    () => ({
      origin: { ...origin },
      dest: { ...dest },
      stops: stops.map(({ address, details, lat, lng }) => ({ address, details, lat, lng })),
      recipientName: f.recipientName,
      recipientPhone: f.recipientPhone,
      packageDescription: f.packageDescription,
      weightKg: f.weightKg,
      packagePhotos,
      requiredVehicle: recommended ?? "any",
      notes: f.notes,
      mode: f.mode,
      scheduledDate: f.scheduledDate,
      scheduledTime: f.scheduledTime,
      instantAccept: f.instantAccept,
      customerPrice: f.customerPrice,
    }),
    [origin, dest, stops, f, packagePhotos, recommended],
  );

  // En el último paso, el precio de referencia se recalcula cuando cambia la modalidad o el horario.
  const { run: runEstimate } = est;
  useEffect(() => {
    if (step !== 3) return;
    if (f.mode === "scheduled" && !f.scheduledTime) {
      setEstimate(null);
      return;
    }
    let off = false;
    runEstimate<Estimate>("client.estimate", payload()).then((r) => {
      if (off) return;
      setEstimate(r);
      if (r) setF((cur) => (cur.customerPrice ? cur : { ...cur, customerPrice: String(r.price.total) }));
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, f.mode, f.scheduledDate, f.scheduledTime]);

  function next() {
    setStepError(null);
    if (step === 1) {
      const missing =
        origin.lat == null ? "el punto de retiro" : dest.lat == null ? "el punto de entrega" : stops.some((s) => s.lat == null) ? "todas las paradas (o quitá las vacías)" : null;
      if (missing) return setStepError(`Falta marcar ${missing} en el mapa.`);
      if (origin.address.trim().length < 3 || dest.address.trim().length < 3) return setStepError("Completá las direcciones de retiro y entrega.");
    }
    if (step === 2) {
      if (f.recipientName.trim().length < 2) return setStepError("Indicá el nombre de la persona que recibe.");
      if (f.recipientPhone.replace(/\D/g, "").length < 8) return setStepError("Ingresá un teléfono de contacto válido, con código de área.");
      if (!Number.isFinite(weight) || weight <= 0) return setStepError("Indicá el peso del paquete en kilos.");
      if (weight > vehicleLimits.camioneta) return setStepError(`El peso máximo configurado es ${vehicleLimits.camioneta} kg.`);
      if (photosBusy) return setStepError("Esperá a que termine de subir la fotografía.");
      if (packagePhotos.length === 0) {
        setStepError("Subí al menos una fotografía del paquete para continuar.");
        document.getElementById("package-photos")?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function publish() {
    if (photosBusy || packagePhotos.length === 0) {
      pub.setError("Subí al menos una fotografía del paquete antes de publicar.");
      return;
    }
    const res = await pub.run<{ id: number }>("client.createShipment", payload());
    if (res) {
      router.push(`/cliente/envios/${res.id}`);
      router.refresh();
    }
  }

  const fieldFor = (key: string): { label: string; short: string } =>
    key === "origin" ? { label: "Retiro", short: "el retiro" } : key === "dest" ? { label: "Entrega", short: "la entrega" } : { label: "Parada", short: "la parada" };

  return (
    <div>
      {/* Indicador de pasos */}
      <ol className="mb-5 flex gap-2" aria-label="Pasos">
        {STEPS.map((label, i) => (
          <li key={label} className="flex-1">
            <span className={`block h-1.5 rounded-full ${i + 1 <= step ? "bg-navy" : "bg-navy/10"}`} />
            <span className={`mt-1.5 block text-xs ${i + 1 === step ? "font-bold" : "text-navy/50"}`}>
              {i + 1}. {label}
            </span>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="space-y-4">
          {/* 1. ¿Dónde retiramos? (Punto A) */}
          <AddressField
            label="¿Dónde retiramos? (Punto A)"
            badge="A"
            badgeClass="bg-lime text-navy ring-2 ring-navy font-black"
            value={origin}
            onPatch={(p) => patch("origin", p)}
            zone={zone}
            active={active === "origin"}
            onActivate={() => setActive("origin")}
          />

          {/* 2. ¿Dónde entregamos? (Punto B) */}
          <AddressField
            label="¿Dónde entregamos? (Punto B)"
            badge="B"
            badgeClass="bg-navy text-white ring-2 ring-white/30 font-black"
            value={dest}
            onPatch={(p) => patch("dest", p)}
            zone={zone}
            active={active === "dest"}
            onActivate={() => setActive("dest")}
          />

          {/* Paradas intermedias opcionales (si se agregaron) */}
          {stops.map((s, i) => (
            <AddressField
              key={s.key}
              label={`Parada intermedia ${i + 1}`}
              badge={String(i + 1)}
              badgeClass="bg-white text-navy ring-2 ring-navy font-bold"
              value={s}
              onPatch={(p) => patch(s.key, p)}
              zone={zone}
              active={active === s.key}
              onActivate={() => setActive(s.key)}
              onRemove={() => {
                setStops((list) => list.filter((x) => x.key !== s.key));
                setActive("dest");
              }}
            />
          ))}

          {/* 3. Botón para agregar parada intermedia */}
          {stops.length < 5 ? (
            <button
              type="button"
              className="btn btn-outline w-full text-sm font-semibold"
              onClick={() => {
                const key = `stop-${++stopSeq.current}`;
                setStops((list) => [...list, { ...EMPTY, key }]);
                setActive(key);
              }}
            >
              <Plus size={17} /> Agregar parada intermedia (opcional)
            </button>
          ) : null}

          {/* 4. Mapa interactivo debajo de todos los campos */}
          <div className="space-y-2 pt-1">
            {/* Cabecera / Selector interactivo para marcar al tocar el mapa */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-bold text-navy flex items-center gap-1.5">
                <MapPin size={15} className="text-navy/70" />
                Mapa interactivo
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-navy/60 text-[11px]">Marcar al tocar:</span>
                <button
                  type="button"
                  onClick={() => setActive("origin")}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition ${
                    active === "origin"
                      ? "bg-lime text-navy ring-2 ring-navy shadow-sm"
                      : "bg-navy/5 text-navy/70 hover:bg-navy/10"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-lime border border-navy shadow-sm" />
                  Punto A (Retiro)
                </button>
                <button
                  type="button"
                  onClick={() => setActive("dest")}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition ${
                    active === "dest"
                      ? "bg-navy text-white ring-2 ring-lime shadow-sm"
                      : "bg-navy/5 text-navy/70 hover:bg-navy/10"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-navy border border-white/60 shadow-sm" />
                  Punto B (Entrega)
                </button>
                {stops.map((s, i) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setActive(s.key)}
                    className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold transition ${
                      active === s.key
                        ? "bg-white text-navy ring-2 ring-navy shadow-sm"
                        : "bg-navy/5 text-navy/70 hover:bg-navy/10"
                    }`}
                  >
                    Parada {i + 1}
                  </button>
                ))}
              </div>
            </div>

            {/* Contenedor del Mapa */}
            <div className="relative overflow-hidden rounded-3xl border border-navy/10 shadow-soft">
              <MapView
                zone={zone}
                markers={markers}
                route={preview?.geometry ?? null}
                className="h-80 sm:h-96 w-full"
                onPick={(p) => void setPoint(active, p)}
                onMarkerDrag={(id, p) => {
                  setActive(id);
                  void setPoint(id, p);
                }}
                onMarkerClick={(id) => setActive(id)}
              />

              {/* Indicador flotante: estado / qué punto marcar */}
              <div className="pointer-events-none absolute left-3 top-3 z-[400] flex flex-col gap-1.5">
                <p className="rounded-full bg-navy/90 backdrop-blur px-3 py-1.5 text-xs font-semibold text-white shadow-soft">
                  Tocá el mapa para ubicar:{" "}
                  <strong className={active === "origin" ? "text-lime" : "text-white"}>
                    {fieldFor(active).label} ({active === "origin" ? "Punto A" : active === "dest" ? "Punto B" : "Parada"})
                  </strong>
                </p>

                {preview ? (
                  <p className="w-fit rounded-full bg-lime/95 backdrop-blur px-3 py-1.5 text-xs font-extrabold text-navy shadow-soft">
                    Recorrido: {km(preview.distanceKm)} (~{Math.max(1, Math.round((preview.distanceKm / 24) * 60))} min)
                  </p>
                ) : markers.length === 0 ? (
                  <p className="w-fit rounded-full bg-white/95 backdrop-blur px-3 py-1 text-[11px] font-medium text-navy/75 shadow-soft border border-navy/10">
                    Vista inicial de Córdoba Capital
                  </p>
                ) : null}
              </div>
            </div>

            {/* Leyenda del mapa interactivo */}
            <div className="rounded-2xl bg-white p-3 border border-navy/8 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1.5 font-bold text-navy">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-lime font-display text-[11px] font-black text-navy border border-navy">
                      A
                    </span>
                    Punto A (Retiro)
                  </span>
                  <span className="flex items-center gap-1.5 font-bold text-navy">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-navy font-display text-[11px] font-black text-white border border-white">
                      B
                    </span>
                    Punto B (Entrega)
                  </span>
                  {stops.length > 0 ? (
                    <span className="flex items-center gap-1.5 font-bold text-navy">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-white font-display text-[11px] font-bold text-navy border border-navy">
                        #
                      </span>
                      Paradas intermedias
                    </span>
                  ) : null}
                </div>
                {preview ? (
                  <span className="font-semibold text-navy">
                    Ruta por calles trazada
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-navy/60">
                Podés ingresar las direcciones en los campos, seleccionar sugerencias, tocar el mapa o arrastrar los pines A y B para ajustar la ubicación exacta.
              </p>
            </div>
          </div>

          {mapMsg ? <ErrorNote>{mapMsg}</ErrorNote> : null}
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-5">
          <div className="card space-y-4">
            <h2 className="text-lg font-bold">¿Quién recibe?</h2>
            <div className="grid gap-4">
              <label className="block">
                <span className="label">Nombre de la persona que recibe</span>
                <input className="input" value={f.recipientName} maxLength={80} placeholder="Nombre y apellido" onChange={(e) => set("recipientName", e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Teléfono de contacto</span>
                <input className="input" type="tel" inputMode="tel" value={f.recipientPhone} placeholder="351 555 1234" onChange={(e) => set("recipientPhone", e.target.value)} />
              </label>
            </div>
          </div>

          <div className="card space-y-4">
            <h2 className="text-lg font-bold">¿Qué enviamos?</h2>
            <label className="block">
              <span className="label">Peso del paquete (kg) <span className="text-red-700">*</span></span>
              <input className="input" inputMode="decimal" placeholder="Ej. 5,5" value={f.weightKg} onChange={(e) => set("weightKg", e.target.value.replace(/[^\d.,]/g, ""))} />
              <span className="hint block">Con este peso te recomendamos el vehículo adecuado.</span>
            </label>
            <PackagePhotoPicker value={packagePhotos} onChange={setPackagePhotos} onBusyChange={setPhotosBusy} />
            {recommended ? <VehicleRecommendation vehicle={recommended} weight={weight} hasPhoto={packagePhotos.length > 0} /> : null}
            <label className="block">
              <span className="label">Descripción del paquete (opcional)</span>
              <input className="input" value={f.packageDescription} maxLength={200} placeholder="Ej. caja con ropa, documentación, repuesto…" onChange={(e) => set("packageDescription", e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Observaciones adicionales (opcional)</span>
              <textarea className="input min-h-20" value={f.notes} maxLength={400} placeholder="Ej. frágil, tocar timbre 2B, retirar por portería…" onChange={(e) => set("notes", e.target.value)} />
            </label>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-5">
          <div className="card space-y-4">
            <h2 className="text-lg font-bold">¿Cuándo lo retiramos?</h2>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { v: "immediate", icon: Zap, t: "Inmediato", d: "Lo antes posible" },
                  { v: "scheduled", icon: CalendarClock, t: "Programado", d: "Elegís día y hora" },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  aria-pressed={f.mode === o.v}
                  onClick={() => set("mode", o.v)}
                  className={`rounded-2xl border-[1.5px] p-3.5 text-left transition ${f.mode === o.v ? "border-navy bg-lime/40" : "border-navy/12 bg-white hover:border-navy/30"}`}
                >
                  <o.icon size={20} />
                  <span className="mt-2 block text-sm font-bold">{o.t}</span>
                  <span className="block text-xs text-navy/60">{o.d}</span>
                </button>
              ))}
            </div>
            {f.mode === "scheduled" ? (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="label">Fecha de retiro</span>
                  <input className="input" type="date" min={minDate} value={f.scheduledDate} onChange={(e) => set("scheduledDate", e.target.value)} />
                </label>
                <label className="block">
                  <span className="label">Horario (hora de Córdoba)</span>
                  <input className="input" type="time" value={f.scheduledTime} onChange={(e) => set("scheduledTime", e.target.value)} />
                </label>
              </div>
            ) : null}
          </div>

          <div className="card-navy fy-route-bg">
            <p className="eyebrow text-lime">Precio de referencia</p>
            {est.pending && !estimate ? (
              <p className="mt-3 flex items-center gap-2 text-white/70">
                <Spinner /> Calculando distancia y precio…
              </p>
            ) : estimate ? (
              <>
                <p className="mt-2 font-display text-5xl font-extrabold tracking-tight">{money(estimate.price.total)}</p>
                <p className="mt-1 text-sm text-white/65">
                  {km(estimate.distanceKm)} por calles · {estimate.durationMin} min de viaje aprox.
                  {estimate.source === "estimate" ? " (distancia estimada: el servicio de rutas no respondió)" : ""}
                </p>
                <ul className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-sm">
                  {estimate.price.lines.map((l) => (
                    <li key={l.label} className="flex justify-between gap-3">
                      <span className="text-white/65">{l.label}</span>
                      <span className="font-semibold">{money(l.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 rounded-xl bg-white/8 p-3 text-xs leading-relaxed text-white/70">
                  Es un valor orientativo. Al publicar, los repartidores te envían sus propias cotizaciones y vos elegís la que prefieras.
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-white/70">
                {f.mode === "scheduled" && !f.scheduledTime ? "Elegí el horario del retiro para calcular el precio." : "No pudimos calcular el precio todavía."}
              </p>
            )}
            {est.error ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{est.error}</p> : null}
          </div>

          {estimate ? (
            <div className="card">
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[#0E1728]" checked={f.instantAccept} onChange={(e) => set("instantAccept", e.target.checked)} />
                <span>
                  <span className="block text-sm font-bold">Permitir aceptación directa a mi precio</span>
                  <span className="block text-sm text-navy/60">
                    El primer repartidor habilitado que acepte este precio se queda con el envío, sin esperar a que compares cotizaciones.
                  </span>
                </span>
              </label>
              {f.instantAccept ? (
                <label className="mt-3 block">
                  <span className="label">Precio que ofrezco ($)</span>
                  <input className="input" inputMode="numeric" value={f.customerPrice} onChange={(e) => set("customerPrice", e.target.value.replace(/\D/g, ""))} />
                </label>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {stepError ? (
        <div className="mt-4">
          <ErrorNote>{stepError}</ErrorNote>
        </div>
      ) : null}

      <div className="mt-6 flex gap-3">
        {step > 1 ? (
          <button type="button" className="btn btn-ghost" onClick={() => (setStepError(null), setStep((s) => s - 1))}>
            <ArrowLeft size={17} /> Atrás
          </button>
        ) : null}
        {step < 3 ? (
          <button type="button" className="btn btn-lime btn-lg flex-1" disabled={photosBusy} onClick={next}>
            Continuar <ArrowRight size={18} />
          </button>
        ) : (
          <button type="button" className="btn btn-lime btn-lg flex-1" disabled={!estimate || est.pending} onClick={() => (pub.setError(null), setConfirmOpen(true))}>
            Publicar pedido
          </button>
        )}
      </div>

      <Modal open={confirmOpen} onClose={() => !pub.pending && setConfirmOpen(false)} title="¿Publicamos tu pedido?">
        <p className="mt-2 text-sm text-navy/70">Los repartidores habilitados y conectados van a verlo y podrán enviarte cotizaciones.</p>
        <div className="mt-4 rounded-2xl bg-navy/5 p-4">
          <RouteLines origin={origin.address} dest={dest.address} stops={stops.map((s) => s.address)} />
          <p className="mt-3 border-t border-navy/8 pt-3 text-sm">
            {f.packageDescription || "Paquete"} · {f.weightKg} kg · {recommended ? VEHICLE_LABEL[recommended] : "Vehículo recomendado"} · {packagePhotos.length} foto{packagePhotos.length === 1 ? "" : "s"}
            {estimate ? (
              <>
                {" "}
                · referencia <strong>{money(estimate.price.total)}</strong>
              </>
            ) : null}
          </p>
        </div>
        {pub.error ? (
          <div className="mt-3">
            <ErrorNote>{pub.error}</ErrorNote>
          </div>
        ) : null}
        <div className="mt-5 flex flex-col-reverse gap-2">
          <button type="button" className="btn btn-ghost" disabled={pub.pending} onClick={() => setConfirmOpen(false)}>
            Revisar
          </button>
          <button type="button" className="btn btn-lime" disabled={pub.pending} onClick={publish}>
            {pub.pending ? <Spinner /> : null} Sí, publicar
          </button>
        </div>
      </Modal>
    </div>
  );
}
