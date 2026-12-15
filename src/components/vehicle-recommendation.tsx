import { VEHICLE_LABEL, type VehicleType } from "@/lib/domain";
import { kg } from "@/lib/format";

/** Ilustraciones vectoriales propias, con la paleta de FleteYa; no se infieren dimensiones de la foto. */
function VehicleArt({ type }: { type: VehicleType }) {
  const wheel = (x: number, y = 43) => <g><circle cx={x} cy={y} r="9" fill="#0E1728" /><circle cx={x} cy={y} r="3.5" fill="#DFF63A" /></g>;
  return (
    <svg viewBox="0 0 96 64" className="h-14 w-20" aria-hidden="true" fill="none" stroke="#0E1728" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {type === "moto" ? <><path d="M26 43 43 26 57 43H26M43 26l9-13h10M57 43l13-17M65 43h8" /><path d="M52 13h9M28 23h18M30 21h10" />{wheel(22)}{wheel(74)}</> : type === "auto" ? <><path d="M9 43V31l10-4 12-13h26l14 13 14 4v12H9Z" fill="#0E1728" /><path d="M25 27 34 18h19l10 9H25Z" fill="#DFF63A" stroke="#DFF63A" /><path d="M47 18v9M13 34h8M76 34h5" stroke="#DFF63A" />{wheel(25)}{wheel(72)}</> : type === "utilitario" ? <><path d="M8 17h48v28H8zM56 26h20l12 13v6H56V26Z" fill="#0E1728" /><path d="M61 29h12l8 9H61z" fill="#DFF63A" stroke="#DFF63A" /><path d="M16 26h29M16 33h29" stroke="#DFF63A" />{wheel(25)}{wheel(73)}</> : <><path d="M8 24h38V14h22l17 18v14H8V24Z" fill="#0E1728" /><path d="M49 18h15l12 13H49V18Z" fill="#DFF63A" stroke="#DFF63A" /><path d="M12 29h28M13 35h24M78 35h4" stroke="#DFF63A" />{wheel(25)}{wheel(72)}</>}
    </svg>
  );
}

export function VehicleRecommendation({ vehicle, weight, hasPhoto }: { vehicle: VehicleType; weight: number; hasPhoto: boolean }) {
  return (
    <div className="rounded-2xl border border-navy/10 bg-navy p-4 text-white" role="status" aria-label="Vehículo recomendado">
      <div className="flex items-center gap-3">
        <span className="grid h-16 w-20 shrink-0 place-items-center rounded-2xl bg-lime"><VehicleArt type={vehicle} /></span>
        <div><p className="eyebrow text-lime">Vehículo recomendado</p><p className="mt-1 font-display text-2xl font-extrabold">{VEHICLE_LABEL[vehicle]}</p><p className="text-xs text-white/65">Peso declarado: {kg(weight)}</p></div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-white/75">La recomendación se calcula por peso. {hasPhoto ? "El repartidor revisará tus fotos para confirmar que el paquete entra y puede transportarlo." : "Subí una foto para que el repartidor pueda confirmar si el paquete entra."}</p>
    </div>
  );
}
