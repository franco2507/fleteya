import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Bike, MapPin, MessagesSquare, PackageCheck, ShieldCheck, Wallet } from "lucide-react";
import { InstallApp } from "@/components/pwa";
import { Logo } from "@/components/ui";
import { money } from "@/lib/format";
import { getSessionUser, homeFor, withSession } from "@/server/auth";
import { getSettings } from "@/server/settings";

/** Pantalla de bienvenida de la app, para quien todavía no ingresó. */
export default async function WelcomePage() {
  const user = await getSessionUser();
  if (user) redirect(withSession(user, homeFor(user)));
  const s = await getSettings();

  const steps = [
    { icon: MapPin, title: "Publicá tu envío", text: "Marcá retiro y entrega en el mapa, describí el paquete y elegí si es inmediato o programado." },
    { icon: MessagesSquare, title: "Compará cotizaciones", text: "Los repartidores habilitados te envían su precio y tiempos. Vos elegís la que más te conviene." },
    { icon: PackageCheck, title: "Seguilo hasta la entrega", text: "Mirá al repartidor en el mapa y recibí cada cambio de estado, con la confirmación de entrega." },
  ];
  const driver = [
    { icon: ShieldCheck, title: "Registro verificado", text: "Cargás tu vehículo y documentación. Administración aprueba cada alta." },
    { icon: Bike, title: "Vos ponés el precio", text: "Ves los pedidos compatibles con tu vehículo y cotizás lo que querés cobrar." },
    { icon: Wallet, title: "Ganancias claras", text: "Cada servicio muestra importe, comisión y neto, con lo pendiente y lo liquidado." },
  ];

  return (
    <div className="app-stage">
      <div className="app-shell">
        <header className="flex items-center justify-between px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
          <Logo />
          <Link href="/ingresar" className="btn btn-ghost btn-sm">
            Ingresar
          </Link>
        </header>

        <main className="space-y-7 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
          <section className="fy-route-bg fy-rise overflow-hidden rounded-[32px] bg-navy px-6 py-9 text-white">
            <p className="eyebrow text-lime">Logística urbana · {s.zoneName}</p>
            <h1 className="mt-3 text-[40px] font-extrabold leading-none">
              ¿A dónde va tu próximo <span className="rounded-xl bg-lime px-1.5 text-navy">envío</span>?
            </h1>
            <p className="mt-4 text-white/70">
              Publicás el pedido, recibís cotizaciones de repartidores en moto, auto o utilitario y lo seguís en tiempo real.
            </p>
            <div className="mt-7 flex flex-col gap-3">
              <Link href="/registro" className="btn btn-lime btn-lg">
                Quiero enviar <ArrowRight size={18} />
              </Link>
              <Link href="/registro/repartidor" className="btn btn-lg bg-white/10 text-white hover:bg-white/15">
                Quiero repartir
              </Link>
              <Link href="/ingresar" className="py-1.5 text-center text-sm font-semibold text-white/85 underline decoration-lime decoration-2 underline-offset-4">
                Ya tengo cuenta
              </Link>
            </div>
          </section>

          <InstallApp />

          <section className="card">
            <p className="eyebrow text-navy/50">Tarifa de referencia vigente</p>
            <div className="mt-2 flex items-end justify-between gap-3">
              <p className="font-display text-5xl font-extrabold tracking-tight">{money(s.basePrice)}</p>
              <p className="pb-1 text-right text-sm text-navy/60">
                hasta {s.includedKm} km
                <br />y {s.includedKg} kg
              </p>
            </div>
            <dl className="mt-4 space-y-2 border-t border-navy/8 pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-navy/60">Cada km adicional</dt>
                <dd className="font-semibold">{money(s.pricePerExtraKm)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-navy/60">Cada kg adicional</dt>
                <dd className="font-semibold">{money(s.pricePerExtraKg)}</dd>
              </div>
            </dl>
            <p className="mt-4 rounded-xl bg-navy/5 p-3 text-xs leading-relaxed text-navy/65">
              El valor es orientativo: cada repartidor envía su propia cotización y vos elegís.
            </p>
          </section>

          <section>
            <p className="eyebrow px-1 text-navy/50">Cómo funciona</p>
            <ol className="mt-3 space-y-3">
              {steps.map((st, i) => (
                <li key={st.title} className="card flex gap-4 !p-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lime">
                    <st.icon size={21} />
                  </span>
                  <div>
                    <h2 className="text-base font-bold">
                      {i + 1}. {st.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-navy/65">{st.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="card">
            <p className="eyebrow text-navy/50">Para repartidores</p>
            <h2 className="mt-2 text-2xl font-extrabold">Tu vehículo, tus horarios, tu precio.</h2>
            <ul className="mt-5 space-y-4">
              {driver.map((d) => (
                <li key={d.title} className="flex gap-3.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy text-lime">
                    <d.icon size={19} />
                  </span>
                  <div>
                    <h3 className="text-base font-bold">{d.title}</h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-navy/65">{d.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/registro/repartidor" className="btn btn-navy mt-6 w-full">
              Sumarme como repartidor <ArrowRight size={17} />
            </Link>
          </section>

          <p className="text-center text-xs text-navy/50">Envíos dentro de {s.zoneName}.</p>
        </main>
      </div>
    </div>
  );
}
