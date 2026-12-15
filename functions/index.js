import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { generarConGemini, validarAccesoInforme, validarAccesoInicial } from "./informe-core.js";
import { generarCriteriosGemini, validarAccesoActividad, validarBorradorCriterios } from "./criterios-core.js";
import { StudentPasswordError } from "./student-password-core.js";
import { SchoolAccessError } from "./access-core.js";
import { handleAccess, handleStudentReset } from "./access-endpoint.js";
import { createSchoolStore, ownsAccount, validSchoolId, validDocumentId } from "./school-core.js";

initializeApp();
const apiKey = defineSecret("GEMINI_API_KEY");
const model = defineString("GEMINI_MODEL");
const root = getFirestore();
const firebaseWebApiKey = defineString("SCHOOL_WEB_API_KEY", { default: "AIzaSyBKV8AhkYLFOAGbvB2zkdc4OtMlfwmxwU0" });
const accessOptions = (request, ownPassword = false) => ({
  db: root, auth: getAuth(), apiKey: firebaseWebApiKey.value(), ip: request.rawRequest.ip, ownPassword
});

async function schoolForTeacher(input, uid) {
  if (!validSchoolId(input?.colegioId)) throw new HttpsError("invalid-argument", "Selecciona un colegio válido.");
  const db = createSchoolStore(root, input.colegioId);
  if (!(await ownsAccount(db, uid))) throw new HttpsError("permission-denied", "No perteneces al colegio seleccionado.");
  return db;
}

export const cambiarClaveTemporal = onCall({ region: "us-central1", timeoutSeconds: 30, maxInstances: 2, concurrency: 10 }, async request => {
  try { return await handleAccess(request, accessOptions(request, true)); }
  catch (error) {
    if (error instanceof SchoolAccessError) throw new HttpsError(error.code, error.message);
    throw new HttpsError("unavailable", "No se pudo completar el cambio de clave. Intenta nuevamente.");
  }
});
export const accesoEscolar = onCall({ region: "us-central1", timeoutSeconds: 60, maxInstances: 2, concurrency: 20 }, async (request) => {
  try {
    return await handleAccess(request, accessOptions(request));
  }
  catch (error) {
    if (error instanceof SchoolAccessError) throw new HttpsError(error.code, error.message);
    throw new HttpsError("unavailable", "El servicio de acceso no esta disponible. Intenta mas tarde.");
  }
});
export const restablecerClaveAlumno = onCall({ region: "us-central1", timeoutSeconds: 30, maxInstances: 2, concurrency: 5 }, async (request) => {
  try { return await handleStudentReset(request, { db: root, auth: getAuth() }); }
  catch (error) {
    if (error instanceof StudentPasswordError) throw new HttpsError(error.code, error.message);
    throw new HttpsError("unavailable", "No se pudo confirmar el restablecimiento. Revisa la conexion antes de reintentar.");
  }
});
export const generarCriteriosInicial = onCall({ region: "us-central1", secrets: [apiKey], timeoutSeconds: 90, maxInstances: 2, concurrency: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesion para generar criterios.");
  const input = request.data, uid = request.auth.uid;
  let draft;
  if (input?.borrador) {
    try { draft = validarBorradorCriterios(input.borrador); } catch (error) { throw new HttpsError("invalid-argument", error.message); }
    if (input.actividadId) throw new HttpsError("invalid-argument", "Selecciona un borrador o una actividad guardada.");
  }
  if (!input || !/^20\d{2}$/.test(input.gestionId || "") || !draft && !validDocumentId(input.actividadId)) throw new HttpsError("invalid-argument", "Selecciona una actividad valida.");
  const db = await schoolForTeacher(input, uid);
  const path = `gestiones/${input.gestionId}`;
  const [profile, system, annual, assignment, activity] = await db.getAll(db.doc(`usuarios/${uid}`), db.doc("configuracion/sistema"), db.doc(path), db.doc(`${path}/asignaciones/${uid}`), ...(draft ? [] : [db.doc(`${path}/actividades_inicial/${input.actividadId}`)]));
  try {
    validarAccesoInicial({ uid, input, profile: profile.data(), config: { ...system.data(), gestionHabilitada: annual.data()?.ano === Number(input.gestionId) }, assignment: assignment.data(), year: new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/La_Paz" }).format(new Date()) });
    if (!draft) validarAccesoActividad(activity.data(), uid, input);
  } catch { throw new HttpsError("permission-denied", "No puedes generar criterios para esta actividad."); }
  const limit = db.doc(`usuarios/${uid}/limites_ia/criterios`), now = Date.now(), day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(limit)).data() || {}, count = old.dia === day ? old.cantidad || 0 : 0;
    if (count >= 60 || now - (old.ultimaSolicitud?.toMillis?.() || 0) < 30000) throw new HttpsError("resource-exhausted", "Espera 30 segundos entre solicitudes. Limite diario: 60.");
    tx.set(limit, { dia: day, cantidad: count + 1, ultimaSolicitud: Timestamp.fromMillis(now) });
  });
  try { return await generarCriteriosGemini({ activity: draft || activity.data(), apiKey: apiKey.value(), model: model.value() }); }
  catch { throw new HttpsError("unavailable", "Gemini no pudo proponer criterios. Intenta mas tarde."); }
});
export const generarInformeInicial = onCall({ region: "us-central1", secrets: [apiKey], timeoutSeconds: 90, maxInstances: 2, concurrency: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesion para generar el informe.");
  const input = request.data;
  if (!input || !/^20\d{2}$/.test(input.gestionId || "") || !["inicial", "preinicial"].includes(input.cursoId) || !validDocumentId(input.alumnoId) || !["t1", "t2", "t3"].includes(input.trimestreId)) throw new HttpsError("invalid-argument", "Selecciona curso, alumno y trimestre validos.");
  const uid = request.auth.uid;
  const db = await schoolForTeacher(input, uid);
  const yearPath = `gestiones/${input.gestionId}`;
  const [profile, system, annual, assignment, enrollment] = await db.getAll(db.doc(`usuarios/${uid}`), db.doc("configuracion/sistema"), db.doc(yearPath), db.doc(`${yearPath}/asignaciones/${uid}`), db.doc(`${yearPath}/matriculas/${input.alumnoId}`));
  const year = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/La_Paz" }).format(new Date());
  try { validarAccesoInforme({ uid, input, year, profile: profile.data(), config: { ...system.data(), gestionHabilitada: annual.data()?.ano === Number(input.gestionId) }, assignment: assignment.data(), enrollment: enrollment.data() }); }
  catch (error) { throw new HttpsError(error.message, "No puedes generar informes para esta asignacion."); }
  const rows = await db.collection(`${yearPath}/registros_inicial`).where("docenteUid", "==", uid).where("cursoId", "==", input.cursoId).where("trimestreId", "==", input.trimestreId).where("alumnoId", "==", input.alumnoId).get();
  const records = rows.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => item.alumnoId === input.alumnoId && item.tipo !== "informe");
  if (!records.length) throw new HttpsError("failed-precondition", "Este estudiante aun no tiene registros en el trimestre.");
  const limit = db.doc(`usuarios/${uid}/limites_ia/informe`);
  const now = Date.now();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
  await db.runTransaction(async (transaction) => {
    const previous = (await transaction.get(limit)).data() || {};
    const count = previous.dia === day ? previous.cantidad || 0 : 0;
    if (count >= 60 || now - (previous.ultimaSolicitud?.toMillis?.() || 0) < 30000) throw new HttpsError("resource-exhausted", "Espera 30 segundos entre solicitudes. Limite diario: 60 informes.");
    transaction.set(limit, { dia: day, cantidad: count + 1, ultimaSolicitud: Timestamp.fromMillis(now) });
  });
  try { return await generarConGemini({ records, apiKey: apiKey.value(), model: model.value() }); }
  catch (error) { throw new HttpsError("unavailable", error.message.includes("Gemini") || error.message.includes("informe") || error.message.includes("registros") ? error.message : "No se pudo generar el informe. Intenta de nuevo."); }
});
