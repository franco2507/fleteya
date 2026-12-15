/* eslint-disable @next/next/no-img-element */
// Componentes de servidor para archivos protegidos (fotos de perfil, fotos de entrega).
import { initials } from "@/lib/format";
import { getSessionUser, withSession } from "@/server/auth";

/**
 * Dirección de un archivo protegido para la sesión actual. Cuando la sesión funciona sin cookies agrega el
 * token, así el navegador puede pedir la imagen autenticado desde el primer intento.
 */
export async function fileUrl(fileId: string) {
  return withSession(await getSessionUser(), `/api/files/${fileId}`);
}

export async function Avatar({ name, fileId, size = 40, className = "" }: { name: string; fileId?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.max(11, size * 0.36) };
  if (fileId) {
    return <img src={await fileUrl(fileId)} alt={`Foto de ${name}`} style={style} className={`shrink-0 rounded-full object-cover ring-2 ring-white ${className}`} />;
  }
  return (
    <span style={style} aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-navy font-display font-bold text-lime ring-2 ring-white ${className}`}>
      {initials(name)}
    </span>
  );
}
