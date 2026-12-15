import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { customerProfiles, driverProfiles, files, notifications, passwordResets, sessions, shipments, users } from "@/db/schema";
import { shipmentCode } from "@/lib/domain";
import {
  baseUrl,
  createResetToken,
  hashPassword,
  hashToken,
  homeFor,
  verifyPassword,
} from "../auth";
import { ActionError, asCustomer, asUser, failGuard, rateLimit, sharedLimit, type Handler } from "../core";
import { emailConfigured, resetEmailHtml, sendEmail } from "../email";
import { notifyAdmins } from "../notify";
import { addHistory } from "../shipments";
import { v } from "../validate";

const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.code === "23505" || x?.cause?.code === "23505";
};
const DUPLICATE = "Ya existe una cuenta con ese correo. Iniciá sesión o recuperá tu contraseña.";

const register: Handler = async (input, ctx) => {
  rateLimit(`register:${ctx.ip}`, sharedLimit(ctx, 10), 15 * 60_000);
  const role = v.oneOf(input.role, "tipo de cuenta", ["customer", "driver"] as const);
  const fullName = v.str(input.fullName, "Nombre y apellido", { min: 3, max: 80 });
  const email = v.email(input.email);
  const phone = v.phone(input.phone);
  const password = v.password(input.password);
  const dni = role === "driver" ? v.dni(input.dni) : null;
  const address = role === "driver" ? v.str(input.address, "Dirección", { min: 5, max: 160 }) : null;

  const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (dup) throw new ActionError(DUPLICATE, 409);
  const passwordHash = await hashPassword(password);

  let userId: number;
  try {
    userId = await db.transaction(async (tx) => {
      const [u] = await tx.insert(users).values({ role, fullName, email, phone, passwordHash }).returning({ id: users.id });
      if (role === "customer") {
        await tx.insert(customerProfiles).values({ userId: u.id, businessName: v.opt(input.businessName, 80) });
      } else {
        await tx.insert(driverProfiles).values({ userId: u.id, dni: dni!, address: address! });
        await notifyAdmins(tx, {
          type: "driver_registered",
          title: "Nuevo repartidor registrado",
          body: `${fullName} creó su cuenta y debe completar vehículo y documentación.`,
          link: `/admin/repartidores/${u.id}`,
        });
      }
      return u.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ActionError(DUPLICATE, 409);
    throw e;
  }
  await ctx.startSession(userId);
  return { redirect: role === "driver" ? "/repartidor/alta" : "/cliente" };
};

const login: Handler = async (input, ctx) => {
  const email = v.email(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  const guard = failGuard(`login:${ctx.ip}:${email}`, 8, 10 * 60_000);
  guard.check();
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = u ? await verifyPassword(password, u.passwordHash) : false;
  if (!u || !ok) {
    guard.fail();
    throw new ActionError("Correo o contraseña incorrectos. Si todavía no creaste tu cuenta, registrate primero.", 401);
  }
  guard.clear();
  if (u.status !== "active") throw new ActionError("Tu cuenta está suspendida. Contactá al soporte de FleteYa.", 403);
  await ctx.startSession(u.id);
  const [d] = await db.select({ id: driverProfiles.userId }).from(driverProfiles).where(eq(driverProfiles.userId, u.id)).limit(1);
  const [c] = await db.select({ id: customerProfiles.userId }).from(customerProfiles).where(eq(customerProfiles.userId, u.id)).limit(1);
  return { redirect: homeFor({ role: u.role, isCustomer: !!c, isDriver: !!d }) };
};

/**
 * Confirma que la cookie de sesión volvió al servidor. Los formularios lo consultan después de ingresar:
 * algunos navegadores bloquean la cookie cuando la app se muestra embebida dentro de otra página.
 */
const me: Handler = async (_input, ctx) => ({
  authenticated: Boolean(ctx.user),
  redirect: ctx.user ? homeFor(ctx.user) : null,
});

const logout: Handler = async (_input, ctx) => {
  await ctx.endSession();
  return { redirect: "/ingresar" };
};

/** Crea el primer administrador. Solo funciona mientras no exista ninguno. */
const setup: Handler = async (input, ctx) => {
  rateLimit(`setup:${ctx.ip}`, sharedLimit(ctx, 10), 10 * 60_000);
  const required = process.env.ADMIN_SETUP_TOKEN;
  if (required && input.setupToken !== required) throw new ActionError("El código de instalación no es correcto.", 403);
  const fullName = v.str(input.fullName, "Nombre y apellido", { min: 3, max: 80 });
  const email = v.email(input.email);
  const phone = v.phone(input.phone);
  const passwordHash = await hashPassword(v.password(input.password));
  let userId: number;
  try {
    userId = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(727001)`);
      const [exists] = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
      if (exists) throw new ActionError("La plataforma ya tiene un administrador. Ingresá con esa cuenta.", 403);
      const [u] = await tx.insert(users).values({ role: "admin", fullName, email, phone, passwordHash }).returning({ id: users.id });
      return u.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ActionError(DUPLICATE, 409);
    throw e;
  }
  await ctx.startSession(userId);
  return { redirect: "/admin" };
};

const forgot: Handler = async (input, ctx) => {
  rateLimit(`forgot:${ctx.ip}`, sharedLimit(ctx, 5), 15 * 60_000);
  const email = v.email(input.email);
  const configured = emailConfigured();
  const [u] = await db
    .select({ id: users.id, fullName: users.fullName, status: users.status })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (u && u.status === "active") {
    const token = await createResetToken(u.id, 60);
    const link = `${await baseUrl()}/restablecer?token=${token}`;
    if (configured) {
      await sendEmail(email, "Restablecé tu contraseña de FleteYa", resetEmailHtml(u.fullName.split(" ")[0], link)).catch((e) =>
        console.error("[FleteYa] No se pudo enviar el correo de recuperación:", e),
      );
    } else {
      // Sin proveedor de correo configurado, el enlace queda solo en el registro del servidor (visible para el operador).
      console.info(`[FleteYa] Enlace de recuperación solicitado para ${email}: ${link}`);
    }
  }
  // Misma respuesta exista o no la cuenta, para no revelar qué correos están registrados.
  return { emailConfigured: configured };
};

const reset: Handler = async (input, ctx) => {
  rateLimit(`reset:${ctx.ip}`, sharedLimit(ctx, 10), 15 * 60_000);
  const token = v.str(input.token, "enlace", { min: 20, max: 200 });
  const password = v.password(input.password, "La nueva contraseña");
  const [r] = await db
    .select()
    .from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  if (!r) throw new ActionError("El enlace no es válido o ya venció. Pedí uno nuevo.");
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, r.userId));
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.userId, r.userId));
    await tx.delete(sessions).where(eq(sessions.userId, r.userId));
  });
  return {};
};

// ---------- Acciones de la cuenta (cualquier usuario autenticado) ----------

const updateProfile = asUser(async (input, user) => {
  const fullName = v.str(input.fullName, "Nombre y apellido", { min: 3, max: 80 });
  const phone = v.phone(input.phone);
  const patch: Partial<typeof users.$inferInsert> = { fullName, phone, updatedAt: new Date() };
  const avatar = v.uuid(input.avatarFileId);
  if (avatar) {
    const [f] = await db
      .select({ id: files.id })
      .from(files)
      .where(and(eq(files.id, avatar), eq(files.ownerId, user.id), eq(files.purpose, "avatar")))
      .limit(1);
    if (!f) throw new ActionError("La foto de perfil no es válida. Volvé a subirla.");
    patch.avatarFileId = avatar;
  }
  await db.update(users).set(patch).where(eq(users.id, user.id));
  // Los datos de cliente solo se tocan cuando el formulario del modo cliente los envía.
  if (user.isCustomer && (typeof input.businessName === "string" || typeof input.address === "string")) {
    await db
      .update(customerProfiles)
      .set({ businessName: v.opt(input.businessName, 80), address: v.opt(input.address, 160) })
      .where(eq(customerProfiles.userId, user.id));
  }
  if (user.isDriver && typeof input.driverAddress === "string") {
    const driverAddress = v.str(input.driverAddress, "Dirección", { min: 5, max: 160 });
    await db.update(driverProfiles).set({ address: driverAddress }).where(eq(driverProfiles.userId, user.id));
  }
  return {};
});

const changePassword = asUser(async (input, user, ctx) => {
  const guard = failGuard(`pw:${user.id}`, 8, 10 * 60_000);
  guard.check();
  const current = typeof input.current === "string" ? input.current : "";
  const next = v.password(input.next, "La nueva contraseña");
  const [u] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1);
  if (!u || !(await verifyPassword(current, u.passwordHash))) {
    guard.fail();
    throw new ActionError("La contraseña actual no es correcta.");
  }
  guard.clear();
  await db.update(users).set({ passwordHash: await hashPassword(next), updatedAt: new Date() }).where(eq(users.id, user.id));
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await ctx.startSession(user.id);
  return {};
});

const readNotifications = asUser(async (input, user) => {
  const one = Number(input.id);
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
        Number.isInteger(one) && one > 0 ? eq(notifications.id, one) : undefined,
      ),
    );
  return {};
});

/** Un cliente solicita sumarse como repartidor: conserva su cuenta de cliente y suma el perfil de repartidor. */
const becomeDriver = asCustomer(async (input, user) => {
  if (user.isDriver) return { redirect: "/repartidor/alta" };
  const dni = v.dni(input.dni);
  const address = v.str(input.address, "Dirección", { min: 5, max: 160 });
  await db.transaction(async (tx) => {
    await tx.insert(driverProfiles).values({ userId: user.id, dni, address }).onConflictDoNothing();
    await notifyAdmins(tx, {
      type: "driver_registered",
      title: "Nuevo repartidor registrado",
      body: `${user.fullName} (cliente) inició su alta como repartidor.`,
      link: `/admin/repartidores/${user.id}`,
    });
  });
  return { redirect: "/repartidor/alta" };
});

const reportIncident = asUser(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const message = v.str(input.message, "Descripción del problema", { min: 5, max: 500 });
  const [s] = await db.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
  if (!s || (s.customerId !== user.id && s.driverId !== user.id)) throw new ActionError("No encontramos ese envío.", 404);
  const asDriver = s.driverId === user.id;
  await db.transaction(async (tx) => {
    await addHistory(tx, s.id, s.status, { id: user.id, role: asDriver ? "driver" : "customer" }, `Incidencia reportada: ${message}`);
    await notifyAdmins(tx, {
      type: "incident",
      title: `Incidencia en ${shipmentCode(s.id)}`,
      body: `${user.fullName} (${asDriver ? "repartidor" : "cliente"}): ${message}`,
      link: `/admin/pedidos/${s.id}`,
    });
  });
  return {};
});

export const authActions: Record<string, Handler> = {
  "auth.register": register,
  "auth.login": login,
  "auth.me": me,
  "auth.logout": logout,
  "auth.setup": setup,
  "auth.forgot": forgot,
  "auth.reset": reset,
  "me.updateProfile": updateProfile,
  "me.changePassword": changePassword,
  "me.readNotifications": readNotifications,
  "me.becomeDriver": becomeDriver,
  "me.reportIncident": reportIncident,
};
