import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PriceCalculator } from "@/components/client-forms";
import { PageHeader } from "@/components/ui";
import { money } from "@/lib/format";
import { calcPrice } from "@/lib/pricing";
import { requireCustomer } from "@/server/auth";
import { getSettings, pricingOf } from "@/server/settings";

export const metadata: Metadata = { title: "Tarifas" };

export default async function PricingPage() {
  await requireCustomer();
  const s = await getSettings();
  const pricing = pricingOf(s);
  const example = calcPrice(pricing, { distanceKm: 9, weightKg: 7 });
  const rules = [
    { label: "Precio base", value: money(s.basePrice), hint: `Incluye hasta ${s.includedKm} km y ${s.includedKg} kg` },
    { label: "Km adicional", value: money(s.pricePerExtraKm), hint: "Por cada kilómetro o fracción" },
    { label: "Kg adicional", value: money(s.pricePerExtraKg), hint: "Por cada kilo o fracción" },
  ];
  const extras = [
    s.urgentSurchargePct > 0 ? `Envío inmediato: +${s.urgentSurchargePct}%` : null,
    s.nightSurchargePct > 0 ? `Horario nocturno (${s.nightStartHour} a ${s.nightEndHour} h): +${s.nightSurchargePct}%` : null,
    s.sizeSurchargeMedium > 0 ? `Paquete mediano: +${money(s.sizeSurchargeMedium)}` : null,
    s.sizeSurchargeLarge > 0 ? `Paquete grande: +${money(s.sizeSurchargeLarge)}` : null,
    s.sizeSurchargeXl > 0 ? `Paquete muy grande: +${money(s.sizeSurchargeXl)}` : null,
    s.vehicleMultAuto !== 1 ? `Auto: x${s.vehicleMultAuto}` : null,
    s.vehicleMultUtilitario !== 1 ? `Utilitario: x${s.vehicleMultUtilitario}` : null,
    s.vehicleMultMoto !== 1 ? `Moto: x${s.vehicleMultMoto}` : null,
  ].filter(Boolean) as string[];

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title="Tarifas" text="Así se calcula el precio de referencia de cada envío." />

      <section className="grid gap-3">
        {rules.map((r) => (
          <div key={r.label} className="card !p-4">
            <p className="text-xs font-medium text-navy/55">{r.label}</p>
            <p className="mt-1 font-display text-3xl font-extrabold tracking-tight">{r.value}</p>
            <p className="mt-1 text-xs text-navy/55">{r.hint}</p>
          </div>
        ))}
      </section>

      <PriceCalculator pricing={pricing} />

      <section className="card">
        <h2 className="text-lg font-bold">Ejemplo: 9 km y 7 kg</h2>
        <ul className="mt-3 space-y-1.5 text-sm">
          {example.lines.map((l) => (
            <li key={l.label} className="flex justify-between gap-3">
              <span className="text-navy/65">{l.label}</span>
              <span className="font-semibold">{money(l.amount)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 border-t border-navy/8 pt-2 font-bold">
            <span>Precio de referencia</span>
            <span>{money(example.total)}</span>
          </li>
        </ul>
        {extras.length ? (
          <div className="mt-4 rounded-2xl bg-navy/5 p-4 text-sm">
            <p className="font-semibold">Ajustes vigentes</p>
            <ul className="mt-1 list-inside list-disc text-navy/70">
              {extras.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card">
        <h2 className="text-lg font-bold">El precio final lo elegís vos</h2>
        <p className="mt-2 text-sm leading-relaxed text-navy/65">
          El valor calculado es orientativo. Cuando publicás un pedido, los repartidores envían sus propias cotizaciones —pueden ser
          mayores o menores— y vos comparás precio, tiempos y reputación antes de decidir. El pago se acuerda directamente con el
          repartidor al momento de la entrega.
        </p>
        <Link href="/cliente/enviar" className="btn btn-lime mt-4 w-full">
          Cotizar un envío <ArrowRight size={17} />
        </Link>
      </section>
    </div>
  );
}
