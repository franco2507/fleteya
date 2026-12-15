// Sesión sin cookies: nombres compartidos por el servidor, el navegador y src/proxy.ts.

/** Parámetro de URL que lleva la sesión cuando el navegador o la vista previa no conservan cookies. */
export const URL_SESSION_PARAM = "fy_s";

/** Encabezado interno: lo escribe src/proxy.ts a partir de la URL y nunca se acepta desde afuera. */
export const URL_SESSION_HEADER = "x-fy-url-session";

/** Los tokens son 32 bytes aleatorios en base64url (43 caracteres). */
export const validUrlToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(t);
