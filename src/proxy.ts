import { NextResponse, type NextRequest } from "next/server";
import { URL_SESSION_HEADER, URL_SESSION_PARAM, validUrlToken } from "@/lib/session-url";

/**
 * Sesión sin cookies: cuando la URL trae el token de sesión (`?fy_s=`), se lo pasa a las páginas del
 * servidor en un encabezado interno. Es la única forma de que layouts y páginas conozcan la sesión cuando
 * el navegador o la vista previa no conservan cookies (ver src/server/auth.ts).
 */
export function proxy(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete(URL_SESSION_HEADER); // nunca se acepta desde afuera
  const token = req.nextUrl.searchParams.get(URL_SESSION_PARAM);
  if (validUrlToken(token)) headers.set(URL_SESSION_HEADER, token);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
