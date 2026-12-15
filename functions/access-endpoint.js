import { createAccessLimiter, firebasePasswordGateway, schoolAccess, SchoolAccessError } from "./access-core.js";
import { changeTemporaryPassword } from "./own-password-core.js";
import { resetPasswordWithCode } from "./recovery-password-core.js";
import { resetStudentPassword, StudentPasswordError } from "./student-password-core.js";
import { createSchoolStore, validSchoolId } from "./school-core.js";

// Mismo límite para todos los colegios. Variar el código no reinicia los intentos.
export async function handleAccess(request, { db: root, auth, apiKey, ip, ownPassword = false }) {
  const { colegioId, ...input } = request.data || {};
  const deps = { auth, ...firebasePasswordGateway(apiKey), takeLimit: createAccessLimiter(root, ip) };
  if (!ownPassword && input.accion === "restablecer") {
    // El enlace puede abrirse en un equipo distinto. Nunca resolver su destino
    // con un colegio seleccionado en el navegador o un UID enviado en el cuerpo.
    const resolveStore = async uid => {
      const id = (await root.doc(`vinculaciones/${uid}`).get()).data()?.colegioId;
      if (validSchoolId(id)) return createSchoolStore(root, id);
      if ((await root.doc(`plataforma/${uid}`).get()).data()?.activo === true) return null;
      throw new SchoolAccessError("not-found", "La cuenta no tiene un colegio vinculado.");
    };
    return resetPasswordWithCode(input, { ...deps, db: root, resolveStore });
  }
  if (!ownPassword && input.accion === "recuperar" && !colegioId) {
    // Las cuentas de plataforma acceden por correo, sin alias institucional.
    const email = String(input.login || "").trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith(".invalid")) {
      throw new SchoolAccessError("invalid-argument", "Selecciona tu colegio o usa tu correo de administración.");
    }
    await deps.takeLimit(email, input.accion);
    try {
      const user = await auth.getUserByEmail(email);
      if (!user.disabled && (await root.doc(`plataforma/${user.uid}`).get()).data()?.activo === true) await deps.sendReset(email);
    } catch (error) {
      if (error.code !== "auth/user-not-found") throw error;
    }
    return { ok: true };
  }
  if (!validSchoolId(colegioId)) throw new SchoolAccessError("invalid-argument", "Selecciona un colegio válido.");
  const db = createSchoolStore(root, colegioId);
  if (ownPassword) return changeTemporaryPassword({ auth: request.auth, data: input }, { ...deps, db });
  return schoolAccess(input, { ...deps, db });
}

export function handleStudentReset(request, { db: root, auth }) {
  const { colegioId, ...data } = request.data || {};
  if (!validSchoolId(colegioId)) throw new StudentPasswordError("invalid-argument", "Selecciona un colegio válido.");
  return resetStudentPassword({ auth: request.auth, data }, { db: createSchoolStore(root, colegioId), auth });
}
