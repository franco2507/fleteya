import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BecomeDriverForm } from "@/components/client-forms";
import { PageHeader } from "@/components/ui";
import { requireCustomer, withSession } from "@/server/auth";

export const metadata: Metadata = { title: "Convertirme en repartidor" };

export default async function BecomeDriverPage() {
  const user = await requireCustomer();
  if (user.isDriver) redirect(withSession(user, "/repartidor"));
  return (
    <div className="fy-rise space-y-5">
      <PageHeader title="Sumate como repartidor" text="Usás la misma cuenta: vas a poder cambiar entre el modo cliente y el modo repartidor." back={{ href: "/cliente", label: "Inicio" }} />
      <section className="card-navy fy-route-bg">
        <p className="eyebrow text-lime">Cómo es el alta</p>
        <ol className="mt-3 space-y-2 text-sm text-white/80">
          <li>1. Completás tu DNI y dirección.</li>
          <li>2. Cargás tu foto, los datos del vehículo y la documentación.</li>
          <li>3. Administración revisa la solicitud y te habilita para recibir pedidos.</li>
        </ol>
      </section>
      <BecomeDriverForm />
    </div>
  );
}
