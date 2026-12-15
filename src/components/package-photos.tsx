"use client";

import { useState } from "react";
import { Eye, Image as ImageIcon, X } from "lucide-react";
import { withToken } from "@/lib/client-api";

export function PackagePhotosGallery({
  photos,
  title = "Fotos del paquete",
  subtitle = "Tocar para ampliar e inspeccionar tamaño y forma",
}: {
  photos: string[];
  title?: string;
  subtitle?: string;
}) {
  const [activePhoto, setActivePhoto] = useState<string | null>(null);

  if (!photos || photos.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-navy flex items-center gap-1.5">
          <ImageIcon size={14} className="text-navy/70" />
          {title} ({photos.length} foto{photos.length === 1 ? "" : "s"})
        </span>
        <span className="text-[11px] text-navy/60 font-medium">{subtitle}</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {photos.map((photoId, idx) => (
          <button
            key={photoId}
            type="button"
            onClick={() => setActivePhoto(photoId)}
            className="group relative aspect-square overflow-hidden rounded-2xl border-2 border-navy/10 bg-navy/5 transition hover:border-navy focus:outline-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withToken(`/api/files/${photoId}`)}
              alt={`Fotografía ${idx + 1} del paquete`}
              className="h-full w-full object-cover transition group-hover:scale-105"
              loading="lazy"
            />
            <span className="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-lg bg-navy/80 text-white opacity-0 transition group-hover:opacity-100">
              <Eye size={12} />
            </span>
            <span className="absolute left-1.5 top-1.5 rounded-md bg-navy/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {idx + 1}
            </span>
          </button>
        ))}
      </div>

      {/* Modal visor en alta resolución */}
      {activePhoto ? (
        <div
          className="fixed inset-0 z-[2500] flex items-center justify-center bg-navy/85 p-4 backdrop-blur-sm"
          onClick={() => setActivePhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de la fotografía del paquete"
        >
          <div
            className="relative max-h-[90vh] max-w-lg overflow-hidden rounded-3xl bg-white p-3 shadow-lift text-navy"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-navy/10 pb-2 mb-2 px-1">
              <div>
                <p className="font-bold text-sm">Fotografía del paquete</p>
                <p className="text-[11px] text-navy/60">Referencia visual de volumen y dimensiones</p>
              </div>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                aria-label="Cerrar vista"
                className="grid h-8 w-8 place-items-center rounded-full bg-navy/5 text-navy hover:bg-navy/10 transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl bg-black flex items-center justify-center max-h-[70vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={withToken(`/api/files/${activePhoto}`)}
                alt="Fotografía ampliada del paquete"
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>

            <p className="mt-2 text-center text-xs text-navy/60">
              Verificá que el paquete no tenga formas irregulares o volumen excesivo para tu vehículo.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
