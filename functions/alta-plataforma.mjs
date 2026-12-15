/**
 * Alta inicial de un gestor existente en Firebase Authentication.
 * El módulo no se importa ni se expone desde las Cloud Functions.
 */
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { validDocumentId } from "./school-core.js";

const projectId = "sistema-escolar-1415f";
const usage = "node functions/alta-plataforma.mjs --uid UID --email CORREO [--apply]";

export async function preparePlatformAdmin({ uid, email, apply = false }, { db, auth }) {
  if (!validDocumentId(uid) || uid.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") ||
    email.toLowerCase().endsWith(".invalid")) throw new Error(usage);

  const user = await auth.getUser(uid);
  if (user.disabled || user.uid !== uid || user.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error("Revisa el UID, el correo y el estado de la cuenta en Authentication.");
  }

  const ref = db.doc(`plataforma/${uid}`);
  return db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    if (existing.exists && existing.data()?.activo === true) return "activo";
    if (existing.exists) throw new Error("La cuenta tiene un registro anterior. Revisa su estado en Firestore.");
    if ((await tx.get(db.doc(`vinculaciones/${uid}`))).exists) {
      throw new Error("Usa una cuenta de plataforma independiente del personal de cada colegio.");
    }
    const managers = await tx.get(db.collection("plataforma").limit(1));
    if (!managers.empty) throw new Error("Ya hay una cuenta de plataforma. Este comando es solo para el alta inicial.");
    if (!apply) return "simulacion";
    tx.create(ref, { activo: true });
    return "creado";
  });
}

async function run() {
  const { values } = parseArgs({ options: {
    uid: { type: "string" }, email: { type: "string" }, apply: { type: "boolean" }, help: { type: "boolean" }
  } });
  if (values.help) return console.log(usage);
  if (!values.uid || !values.email) throw new Error(usage);
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error("Este comando configura el proyecto real. Usa el entorno de pruebas para los emuladores.");
  }
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!file) throw new Error("Indica la ruta privada de credenciales de administración en GOOGLE_APPLICATION_CREDENTIALS.");
  const credentials = JSON.parse(await readFile(file, "utf8"));
  const adc = credentials.type === "authorized_user";
  if ((!adc && credentials.type !== "service_account") || (adc ? credentials.quota_project_id : credentials.project_id) !== projectId) {
    throw new Error(`Las credenciales deben pertenecer a ${projectId}.`);
  }
  const { initializeApp, deleteApp, applicationDefault, cert } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const { getFirestore } = await import("firebase-admin/firestore");
  const app = initializeApp({ projectId, credential: adc ? applicationDefault() : cert(credentials) });
  try {
    const status = await preparePlatformAdmin(values, { db: getFirestore(app), auth: getAuth(app) });
    console.log({
      activo: "La cuenta ya tiene acceso de plataforma.",
      simulacion: "Cuenta comprobada. Sin cambios. Repite el comando con --apply para darla de alta.",
      creado: "Alta inicial completada. Entra por correo con tu cuenta de plataforma."
    }[status]);
  } finally { await deleteApp(app); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    console.error(error.code || error instanceof SyntaxError
      ? "Revisa los argumentos, las credenciales y los permisos de acceso al proyecto. " + usage
      : error.message);
    process.exitCode = 1;
  });
}
