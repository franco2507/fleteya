// Envío de correos transaccionales mediante Resend (https://resend.com).
// Requiere RESEND_API_KEY y EMAIL_FROM (ej. "FleteYa <no-responder@tudominio.com>").

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail(to: string, subject: string, html: string) {
  if (!emailConfigured()) throw new Error("email not configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`email ${res.status}: ${await res.text().catch(() => "")}`);
}

export function resetEmailHtml(name: string, link: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0E1728">
  <h2 style="margin:0 0 12px">Flete<span style="background:#DFF63A;padding:0 6px;border-radius:6px">Ya</span></h2>
  <p>Hola ${name},</p>
  <p>Recibimos un pedido para restablecer tu contraseña. El enlace vence en 60 minutos.</p>
  <p><a href="${link}" style="display:inline-block;background:#DFF63A;color:#0E1728;font-weight:bold;padding:12px 20px;border-radius:12px;text-decoration:none">Crear nueva contraseña</a></p>
  <p style="font-size:13px;color:#555">Si no lo pediste, ignorá este correo.</p>
</div>`;
}
