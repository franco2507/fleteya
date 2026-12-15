/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { uploadFile, withToken } from "@/lib/client-api";
import { Spinner } from "./client";

/** Fotos del paquete: cámara, galería, reemplazo y vista previa. Usa el mismo flujo autenticado de uploads. */
export function PackagePhotoPicker({ value, onChange, onBusyChange }: {
  value: string[];
  onChange: (ids: string[]) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const replace = useRef<HTMLInputElement>(null);
  const replaceAt = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const urls = useRef<string[]>([]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (!preview) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setPreview(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [preview]);

  function loading(next: boolean) {
    setBusy(next);
    onBusyChange(next);
  }

  async function add(files: FileList | null, index: number | null = null) {
    if (!files?.length || lock.current) return;
    const selected = Array.from(files);
    const available = index == null ? 3 - value.length : 1;
    if (available <= 0) return setError("Podés subir hasta 3 fotografías.");
    if (index == null && selected.length > available) {
      setError(`Solo podés agregar ${available} foto${available === 1 ? "" : "s"} más (máximo 3).`);
      return;
    }
    if (selected.some((f) => !["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(f.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))) {
      setError("Elegí una fotografía JPG, PNG, WEBP o HEIC.");
      return;
    }
    if (selected.some((f) => f.size === 0 || f.size > 6 * 1024 * 1024)) {
      setError("Cada foto debe pesar menos de 6 MB.");
      return;
    }
    lock.current = true;
    loading(true);
    setError(null);
    const next = [...value];
    try {
      for (const file of selected.slice(0, available)) {
        const photo = await uploadFile(file, "package");
        if (!/heic|heif/i.test(file.type + file.name)) {
          const previewUrl = URL.createObjectURL(file);
          urls.current.push(previewUrl);
          setLocal((old) => ({ ...old, [photo]: previewUrl }));
        }
        if (index != null) next[index] = photo;
        else next.push(photo);
        onChange([...next]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos subir la foto. Intentá de nuevo.");
    } finally {
      lock.current = false;
      loading(false);
      replaceAt.current = null;
    }
  }

  function remove(index: number) {
    const next = value.filter((_, i) => i !== index);
    onChange(next);
    setError(null);
  }

  return (
    <div id="package-photos" className="space-y-3 scroll-mt-24" aria-busy={busy}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Fotografía del paquete <span className="text-red-700">*</span></p>
        <span className="text-xs text-navy/55">{value.length}/3 fotos</span>
      </div>
      <p className="text-xs text-navy/60">Obligatoria: los repartidores verán la foto para comprobar el tamaño y la forma antes de cotizar.</p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-navy flex-1" disabled={busy || value.length >= 3} onClick={() => camera.current?.click()}>
          <Camera size={18} /> Sacar foto
        </button>
        <button type="button" className="btn btn-outline flex-1" disabled={busy || value.length >= 3} onClick={() => gallery.current?.click()}>
          <ImagePlus size={18} /> Elegir de galería
        </button>
      </div>
      <input ref={camera} id={`${id}-camera`} className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Sacar foto del paquete" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} disabled={busy} />
      <input ref={gallery} id={`${id}-gallery`} className="sr-only" type="file" accept="image/*" multiple aria-label="Elegir fotos del paquete de la galería" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} disabled={busy} />
      <input ref={replace} className="sr-only" type="file" accept="image/*" aria-label="Reemplazar foto del paquete" onChange={(e) => { void add(e.target.files, replaceAt.current); e.target.value = ""; }} disabled={busy} />
      {value.length === 0 && !busy ? (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-navy/20 bg-navy/[0.025] p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lime text-navy"><ImagePlus size={20} /></span>
          <div><p className="text-sm font-semibold">Mostrá el paquete completo</p><p className="mt-0.5 text-xs text-navy/60">Podés agregar hasta 3 fotos. JPG, PNG o WEBP · máximo 6 MB cada una.</p></div>
        </div>
      ) : null}
      {value.length > 0 ? <div className="grid grid-cols-3 gap-2">
        {value.map((photo, i) => (
          <div key={photo} className="relative overflow-hidden rounded-2xl border border-navy/10 bg-navy/5">
            <button type="button" onClick={() => setPreview(photo)} className="block aspect-square w-full" aria-label={`Ver foto ${i + 1} del paquete`}>
              <img src={local[photo] ?? withToken(`/api/files/${photo}`)} alt={`Foto ${i + 1} del paquete`} className="h-full w-full object-cover" />
            </button>
            <div className="flex border-t border-navy/10">
              <button type="button" className="flex flex-1 items-center justify-center gap-1 py-2 text-[11px] font-semibold" disabled={busy} aria-label={`Reemplazar foto ${i + 1}`} onClick={() => { replaceAt.current = i; replace.current?.click(); }}><Pencil size={12} /> Cambiar</button>
              <button type="button" className="grid w-9 place-items-center border-l border-navy/10 text-red-700" disabled={busy} aria-label={`Eliminar foto ${i + 1}`} onClick={() => remove(i)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {value.length < 3 ? <button type="button" onClick={() => gallery.current?.click()} disabled={busy} aria-label="Agregar otra foto" className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-navy/20 text-xs text-navy/60"><Plus size={22} /> Otra foto</button> : null}
      </div> : null}
      {busy ? <p className="flex items-center gap-2 text-sm text-navy/65" role="status"><Spinner size={16} /> Subiendo fotografía…</p> : null}
      {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700" role="alert">{error}</p> : null}
      {preview ? <div className="fixed inset-0 z-[2000] grid place-items-center bg-navy/85 p-4" role="dialog" aria-modal="true" aria-label="Vista previa de la foto del paquete" onClick={() => setPreview(null)}>
        <div className="relative max-h-[90dvh] w-full max-w-md overflow-hidden rounded-3xl bg-white p-3" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-navy text-white" aria-label="Cerrar vista previa" onClick={() => setPreview(null)}><X size={20} /></button>
          <img src={local[preview] ?? withToken(`/api/files/${preview}`)} alt="Vista previa del paquete" className="max-h-[75dvh] w-full rounded-2xl object-contain" />
        </div>
      </div> : null}
    </div>
  );
}
