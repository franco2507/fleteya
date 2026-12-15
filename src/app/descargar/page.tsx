import type { Metadata } from "next";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import { Download, Smartphone } from "lucide-react";
import { Logo } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Descargar para Android" };

export default async function DownloadPage() {
  const path = join(process.cwd(), "public", "downloads", "fleteya-debug.apk");
  let size: number | null = null;
  let hash: string | null = null;
  try { size = (await stat(path)).size; } catch { /* not built */ }
  try { hash = (await readFile(`${path}.sha256`, "utf8")).split(/\s/)[0]; } catch { /* not built */ }
  return (
    <main className="min-h-dvh bg-cream px-5 py-8 text-navy">
      <div className="mx-auto max-w-md space-y-5">
        <Link href="/" aria-label="FleteYa"><Logo /></Link>
        <section className="card-navy fy-route-bg">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-lime text-navy"><Smartphone size={25} /></span>
          <h1 className="mt-4 text-3xl font-extrabold">FleteYa para Android</h1>
          <p className="mt-2 text-sm text-white/70">APK de prueba · versión 1.0.0 · Android 7 o superior</p>
          {size ? <a href="/api/download/apk" className="btn btn-lime btn-lg mt-6 w-full"><Download size={20} /> Descargar APK ({(size / 1024 / 1024).toFixed(1)} MB)</a> : <p className="mt-5 rounded-xl bg-white/10 p-3 text-sm">El APK todavía no está generado.</p>}
        </section>
        <section className="card space-y-3">
          <h2 className="text-lg font-bold">Cómo instalarla</h2>
          <ol className="list-inside list-decimal space-y-2 text-sm text-navy/70"><li>Descargá el archivo en tu teléfono.</li><li>Abrilo y permití la instalación desde esa fuente si Android lo solicita.</li><li>Ingresá la dirección HTTPS pública de FleteYa al abrir la app.</li></ol>
          <p className="rounded-xl bg-navy/5 p-3 text-xs leading-relaxed text-navy/70">La APK usa el mismo backend que la web: requiere internet y un servidor público. No se conecta a la vista previa privada de Arena. Es una versión de prueba, no una publicación en Google Play.</p>
          {hash ? <p className="break-all text-[11px] text-navy/45">SHA-256: {hash}</p> : null}
        </section>
        <Link href="/ingresar" className="btn btn-outline w-full">Volver a FleteYa</Link>
      </div>
    </main>
  );
}
