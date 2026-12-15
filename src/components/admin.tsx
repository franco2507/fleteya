"use client";

import { useState, type FormEvent } from "react";
import { money } from "@/lib/format";
import { calcPrice, type PricingSettings } from "@/lib/pricing";
import { ErrorNote, Spinner, useAction, useGentleRefresh } from "./client";

type ZoneFields = {
  zoneName: string;
  zoneMinLat: number;
  zoneMaxLat: number;
  zoneMinLng: number;
  zoneMaxLng: number;
  scheduledLeadHours: number;
  weightLimitMoto: number;
  weightLimitAuto: number;
  weightLimitUtilitario: number;
  weightLimitCamioneta: number;
};
type Values = Record<keyof PricingSettings | keyof ZoneFields, string>;

function Num({ label, hint, value, onChange, prefix, suffix }: { label: string; hint?: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="relative block">
        {prefix ? <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-navy/50">{prefix}</span> : null}
        <input className={`input ${prefix ? "!pl-8" : ""} ${suffix ? "!pr-12" : ""}`} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ""))} />
        {suffix ? <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-navy/50">{suffix}</span> : null}
      </span>
      {hint ? <span className="hint block">{hint}</span> : null}
    </label>
  );
}

/** Edición de tarifas, comisión, ajustes y zona de cobertura sin tocar el código. */
export function SettingsForm({ initial }: { initial: PricingSettings & ZoneFields }) {
  const refresh = useGentleRefresh();
  const { run, pending, error } = useAction();
  const [saved, setSaved] = useState(false);
  const [f, setF] = useState<Values>(() => Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, String(v)])) as Values);
  const bind = (k: keyof Values) => ({ value: f[k], onChange: (v: string) => (setSaved(false), setF((cur) => ({ ...cur, [k]: v }))) });
  const n = (k: keyof Values) => Number(String(f[k]).replace(",", ".")) || 0;

  const preview: PricingSettings = {
    basePrice: n("basePrice"),
    includedKm: n("includedKm"),
    pricePerExtraKm: n("pricePerExtraKm"),
    includedKg: n("includedKg"),
    pricePerExtraKg: n("pricePerExtraKg"),
    commissionPct: n("commissionPct"),
    vehicleMultMoto: n("vehicleMultMoto") || 1,
    vehicleMultAuto: n("vehicleMultAuto") || 1,
    vehicleMultUtilitario: n("vehicleMultUtilitario") || 1,
    vehicleMultCamioneta: n("vehicleMultCamioneta") || 1.35,
    urgentSurchargePct: n("urgentSurchargePct"),
    sizeSurchargeMedium: n("sizeSurchargeMedium"),
    sizeSurchargeLarge: n("sizeSurchargeLarge"),
    sizeSurchargeXl: n("sizeSurchargeXl"),
    nightSurchargePct: n("nightSurchargePct"),
    nightStartHour: n("nightStartHour"),
    nightEndHour: n("nightEndHour"),
  };
  const example = calcPrice(preview, { distanceKm: 9, weightKg: 7 });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run("admin.updateSettings", f);
    if (res) {
      setSaved(true);
      refresh();
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="card space-y-4">
        <h2 className="text-lg font-bold">Tarifa de referencia</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Num label="Precio base" prefix="$" {...bind("basePrice")} />
          <Num label="Kilómetros incluidos" suffix="km" {...bind("includedKm")} />
          <Num label="Precio por km adicional" prefix="$" {...bind("pricePerExtraKm")} />
          <Num label="Peso incluido" suffix="kg" {...bind("includedKg")} />
          <Num label="Precio por kg adicional" prefix="$" {...bind("pricePerExtraKg")} />
          <Num label="Comisión de la plataforma" suffix="%" hint="Se descuenta del precio acordado en cada envío entregado." {...bind("commissionPct")} />
          <Num
            label="Anticipación de pedidos programados"
            suffix="h"
            hint="Cuántas horas antes del retiro un envío programado se muestra a los repartidores. Antes de eso queda reservado, para que nadie tome un envío lejano y lo deje esperando."
            {...bind("scheduledLeadHours")}
          />
        </div>
        <p className="rounded-2xl bg-navy p-4 text-sm text-white">
          Con estos valores, un envío de <strong>9 km y 7 kg</strong> tiene un precio de referencia de{" "}
          <strong className="text-lime">{money(example.total)}</strong>.
        </p>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-bold">Ajustes por vehículo, urgencia, tamaño y horario</h2>
          <p className="text-sm text-navy/60">Opcionales. Con multiplicador 1 y recargos en 0 no modifican el precio.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Multiplicador moto" suffix="x" {...bind("vehicleMultMoto")} />
          <Num label="Multiplicador auto" suffix="x" {...bind("vehicleMultAuto")} />
          <Num label="Multiplicador utilitario" suffix="x" {...bind("vehicleMultUtilitario")} />
          <Num label="Multiplicador camioneta" suffix="x" {...bind("vehicleMultCamioneta")} />
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-bold">Límites de peso para selección automática de vehículo</h2>
          <p className="text-sm text-navy/60">
            FleteYa recomienda automáticamente el vehículo según el peso declarado por el cliente. Si el paquete supera un límite, pasa a la siguiente categoría.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Moto (hasta kg)" suffix="kg" hint="Por defecto: hasta 5 kg" {...bind("weightLimitMoto")} />
          <Num label="Auto (hasta kg)" suffix="kg" hint="Por defecto: de 5 kg a 30 kg" {...bind("weightLimitAuto")} />
          <Num label="Utilitario (hasta kg)" suffix="kg" hint="Por defecto: de 30 kg a 300 kg" {...bind("weightLimitUtilitario")} />
          <Num label="Camioneta (hasta kg)" suffix="kg" hint="Por defecto: más de 300 kg (hasta 1500 kg)" {...bind("weightLimitCamioneta")} />
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-bold">Recargos opcionales</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Num label="Recargo envío inmediato" suffix="%" {...bind("urgentSurchargePct")} />
          <Num label="Recargo paquete mediano" prefix="$" {...bind("sizeSurchargeMedium")} />
          <Num label="Recargo paquete grande" prefix="$" {...bind("sizeSurchargeLarge")} />
          <Num label="Recargo paquete muy grande" prefix="$" {...bind("sizeSurchargeXl")} />
          <Num label="Recargo nocturno" suffix="%" {...bind("nightSurchargePct")} />
          <div className="grid grid-cols-2 gap-3">
            <Num label="Noche desde" suffix="h" {...bind("nightStartHour")} />
            <Num label="Noche hasta" suffix="h" {...bind("nightEndHour")} />
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-bold">Zona de cobertura</h2>
          <p className="text-sm text-navy/60">Rectángulo geográfico dentro del cual se aceptan retiros y entregas. Ampliarlo permite sumar nuevas áreas.</p>
        </div>
        <label className="block sm:max-w-sm">
          <span className="label">Nombre de la zona</span>
          <input className="input" value={f.zoneName} onChange={(e) => (setSaved(false), setF((cur) => ({ ...cur, zoneName: e.target.value })))} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label="Latitud sur" {...bind("zoneMinLat")} />
          <Num label="Latitud norte" {...bind("zoneMaxLat")} />
          <Num label="Longitud oeste" {...bind("zoneMinLng")} />
          <Num label="Longitud este" {...bind("zoneMaxLng")} />
        </div>
      </section>

      <ErrorNote>{error}</ErrorNote>
      {saved ? <p className="rounded-xl bg-lime/50 px-3.5 py-2.5 text-sm font-semibold">Tarifas guardadas. Se aplican a los próximos envíos.</p> : null}
      <button type="submit" className="btn btn-lime btn-lg" disabled={pending}>
        {pending ? <Spinner /> : null} Guardar cambios
      </button>
    </form>
  );
}

/** Genera un enlace de un solo uso para que el usuario cree una nueva contraseña. */
export function ResetLinkButton({ userId }: { userId: number }) {
  const { run, pending, error } = useAction();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn btn-outline btn-sm"
        disabled={pending}
        onClick={async () => {
          setCopied(false);
          const res = await run<{ path: string }>("admin.resetLink", { userId });
          if (res) setLink(`${window.location.origin}${res.path}`);
        }}
      >
        {pending ? <Spinner size={14} /> : null} Generar enlace de recuperación
      </button>
      <ErrorNote>{error}</ErrorNote>
      {link ? (
        <div className="rounded-2xl bg-navy/5 p-3">
          <p className="text-xs text-navy/60">Enlace válido por 60 minutos y de un solo uso. Enviáselo al usuario por un canal seguro.</p>
          <div className="mt-2 flex gap-2">
            <input className="input !py-2 !text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Enlace de recuperación" />
            <button
              type="button"
              className="btn btn-navy btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => setCopied(true));
              }}
            >
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
