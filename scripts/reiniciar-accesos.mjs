// Mantenimiento local. Nunca se importa desde el portal ni desde Cloud Functions.
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { firebaseConfig } from "../src/firebase/config.js";
import { firebasePasswordGateway } from "../functions/access-core.js";

const projectId = "sistema-escolar-1415f";
const usage = "node scripts/reiniciar-accesos.mjs --interactivo | --email CORREO [--apply]";
const pupilFields = ["authUid", "authEmail", "password"];
export class SetupError extends Error {}

async function accounts(auth) {
  const result = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const { uid, email, disabled, emailVerified, metadata } of page.users) {
      result.push({ uid, email, disabled, emailVerified, created: metadata?.creationTime });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return result;
}

// Solo perfiles e índices de V2. No borrar en cascada ni leer expedientes completos.
async function inventory(db) {
  const remove = [], pupils = [];
  for (const name of ["plataforma", "usuarios", "vinculaciones", "alias_acceso", "indice_accesos", "alumnos"]) {
    const pupil = name === "alumnos";
    const school = pupil || name === "usuarios" || name === "indice_accesos";
    const query = school ? db.collectionGroup(name) : db.collection(name);
    const { docs } = await query.select(...(pupil ? pupilFields : [])).get();
    for (const doc of docs) {
      if (school && !/^colegios\/[^/]+\/[^/]+\/[^/]+$/.test(doc.ref.path)) continue;
      if (!pupil) remove.push(doc);
      else if (pupilFields.some(field => doc.get(field) !== undefined)) pupils.push(doc);
    }
  }
  return { remove, pupils };
}

async function checkAdmin(auth, uid, email) {
  const user = await auth.getUser(uid);
  if (user.disabled || user.email?.toLowerCase() !== email || user.uid !== uid ||
    user.providerData.some(provider => provider.providerId !== "password")) {
    throw new SetupError("No se pudo verificar la identidad nueva.");
  }
}

async function installAdmin({ auth, db, verifyPassword, verifyPanel }, previous, email, password) {
  // Reutilizar el UID permitiría a una sesión anterior heredar privilegios.
  let staged, fresh, grant;
  try {
    if (previous) {
      staged = await auth.updateUser(previous.uid, { disabled: true, email: randomUUID() + "@reinicio.invalid" });
    }
    fresh = await auth.createUser({ email, password, disabled: false });
    const verified = await verifyPassword(email, password);
    if (verified.uid !== fresh.uid) throw new SetupError("No se pudo comprobar el acceso nuevo.");
    await checkAdmin(auth, fresh.uid, email);
    grant = await db.doc("plataforma/" + fresh.uid).create({ activo: true });
    if (verifyPanel) await verifyPanel(fresh.uid);
    return fresh.uid;
  } catch (error) {
    // Todavía no se tocó ninguna otra cuenta.
    if (grant) await db.doc("plataforma/" + fresh.uid).delete({lastUpdateTime:grant.writeTime});
    if (fresh) await auth.deleteUser(fresh.uid);
    if (staged) {
      const { disabled, emailVerified } = previous;
      await auth.updateUser(previous.uid, { email, disabled, emailVerified });
    }
    throw error;
  }
}

export async function resetAccess({ email, apply = false, password, preview }, deps) {
  const { auth, db, deleteField } = deps;
  const {FIRESTORE_EMULATOR_HOST: fsHost, FIREBASE_AUTH_EMULATOR_HOST: authHost, GCLOUD_PROJECT} = process.env;
  const local = (host) => /^127\.0\.0\.1:\d+$/.test(host || "");
  const target = fsHost || authHost ? "demo-reinicio" : projectId;
  if (target !== projectId && (!local(fsHost) || !local(authHost) || GCLOUD_PROJECT !== target)) {
    throw new SetupError("El ensayo exige ambos emuladores locales de demo-reinicio.");
  }
  if (db.projectId !== target || auth.app.options.projectId !== target) throw new SetupError("Proyecto incorrecto.");
  email = email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith(".invalid")) throw new SetupError(usage);
  if (apply && (typeof password !== "string" || password.length < 6 || password.length > 128 || /[\r\n]/.test(password))) {
    throw new SetupError("Revisa la contraseña de administración.");
  }
  const lock = db.doc("mantenimiento/reiniciar_accesos");
  const lease = apply && await lock.create({ inicio: new Date() });
  try {
    const old = await accounts(auth);
    const { remove, pupils } = await inventory(db);
    const report = { proyecto: target, cuentasAnteriores: old.length, perfilesEIndices: remove.length, alumnosADesvincular: pupils.length };
    const fingerprint = createHash("sha256").update(JSON.stringify([
      old.map(u => JSON.stringify(u)).sort(),
      [...remove,...pupils].map(d => d.ref.path + "@" + d.updateTime).sort()
    ])).digest("hex");
    if (!apply) return Object.defineProperty({...report, estado:"Simulación sin cambios"}, "fingerprint", {value:fingerprint});
    if (preview && preview.fingerprint !== fingerprint) throw new SetupError("Los accesos cambiaron desde la simulación. Vuelve a comprobarlos.");
    const previous = old.find(user => user.email?.toLowerCase() === email);
    const uid = await installAdmin(deps, previous, email, password);
    const role = db.doc("plataforma/" + uid);
    if ((await role.get()).get("activo") !== true) throw new SetupError("No se pudo comprobar la administración de plataforma.");
    const current = new Map((await accounts(auth)).map(user => [user.uid, user.created]));
    if (current.size !== old.length + 1 || !current.has(uid) || old.some(user => !current.has(user.uid) || current.get(user.uid) !== user.created)) {
      throw new SetupError("Las cuentas cambiaron durante el proceso. Revisa el estado antes de continuar.");
    }

    // Invalidar permisos de sesiones antiguas antes de eliminar las identidades.
    // Un cambio concurrente invalida el lote en vez de pisar los cambios.
    const changes = [...remove, ...pupils];
    const clear = Object.fromEntries(pupilFields.map(field => [field, deleteField()]));
    for (let i = 0; i < changes.length; i += 400) {
      const batch = db.batch();
      changes.slice(i, i + 400).forEach((doc, j) => {
        const guard = { lastUpdateTime: doc.updateTime };
        if (i + j < remove.length) batch.delete(doc.ref, guard);
        else batch.update(doc.ref, clear, guard);
      });
      await batch.commit();
    }
    await checkAdmin(auth, uid, email);
    for (let i = 0; i < old.length; i += 1000) {
      const result = await auth.deleteUsers(old.slice(i, i + 1000).map(user => user.uid));
      if (result.failureCount) throw new SetupError("Quedaron cuentas pendientes de eliminación.");
    }
    const remaining = await accounts(auth);
    const final = await inventory(db);
    if (remaining.length !== 1 || remaining[0].uid !== uid || final.pupils.length ||
        final.remove.length !== 1 || final.remove[0].ref.path !== role.path || (await role.get()).get("activo") !== true) {
      throw new SetupError("La limpieza quedó incompleta. Revisa Authentication y Firestore.");
    }
    await checkAdmin(auth, uid, email);
    return { ...report, estado: "Comprobado un solo administrador activo" };
  } finally {
    if (lease) await lock.delete({ lastUpdateTime: lease.writeTime });
  }
}

export async function preguntar(pregunta, ocultar = false) {
  const input = process.stdin;
  if (!input.isTTY || !process.stdout.isTTY) throw new SetupError("Abre una terminal interactiva.");
  const output = ocultar ? new Writable({write(_chunk, _encoding, done) { done(); }}) : process.stdout;
  const rl = createInterface({input, output, terminal: true, historySize: 0});
  const controller = new AbortController();
  rl.once("SIGINT", () => controller.abort());
  try {
    process.stdout.write(pregunta + " ");
    return await rl.question("", {signal:controller.signal});
  } finally {
    rl.close();
    if (ocultar) process.stdout.write("\n");
  }
}

export async function interactivo(email, deps) {
  const preview = await resetAccess({email}, deps);
  console.log(preview);
  if (preview.cuentasAnteriores || preview.perfilesEIndices || preview.alumnosADesvincular) {
    console.log("Se eliminarán TODAS las cuentas de Authentication de " + projectId +
      " y los permisos de V2. Solo quedará el nuevo gestor " + email + ".");
    console.log("Se conservan colegios, matrículas, notas y asistencia. Cierra las demás sesiones antes de continuar.");
    if (await preguntar("Escribe REINICIAR para continuar o pulsa Intro para conservar las cuentas.") !== "REINICIAR") {
      console.log("Se conservaron las cuentas existentes.");
      return false;
    }
  }
  const password = await preguntar("Nueva contraseña del gestor (oculta)", true);
  if (password !== await preguntar("Repite la contraseña", true)) throw new SetupError("Las contraseñas no coinciden.");
  console.log(await resetAccess({email, password, apply:true, preview}, deps));
  return true;
}

async function run() {
  const { values } = parseArgs({ options: { email: { type: "string" }, apply: { type: "boolean" }, interactivo: { type: "boolean" }, help: { type: "boolean" } } });
  if (values.help) return console.log(usage);
  const env = process.env;
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || firebaseConfig.projectId !== projectId ||
      [env.GOOGLE_CLOUD_PROJECT, env.GCLOUD_PROJECT].some(id => id && id !== projectId)) {
    throw new SetupError("Comprueba el contexto del proyecto " + projectId + ".");
  }
  if (values.interactivo) {
    if (values.apply) throw new SetupError(usage);
    console.log("Preparación de accesos de " + projectId + ". No compartas el archivo JSON ni la contraseña.");
    values.email = values.email || (await preguntar("Correo del único administrador")).trim();
    if (!env.GOOGLE_APPLICATION_CREDENTIALS) {
      const ruta = (await preguntar("Ruta del JSON privado de Firebase Admin (Intro si ya tienes credenciales de aplicación)")).trim();
      if (ruta) env.GOOGLE_APPLICATION_CREDENTIALS = ruta.replace(/^"|"$/g,"");
    }
  }
  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    const json = JSON.parse(await readFile(env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
    if (json.type === "service_account" ? json.project_id !== projectId :
      json.type !== "authorized_user" || (json.quota_project_id && json.quota_project_id !== projectId)) {
      throw new SetupError("Comprueba las credenciales administrativas del proyecto " + projectId + ".");
    }
  }
  if (!values.email) throw new SetupError(usage);
  if (values.apply) {
    if (process.stdin.isTTY) throw new SetupError("Usa la entrada protegida del lanzador para la contraseña.");
    values.password = (await text(process.stdin)).replace(/\r?\n$/, "");
  }
  const require = createRequire(new URL("../functions/package.json", import.meta.url));
  const { initializeApp, deleteApp, applicationDefault } = require("firebase-admin/app");
  const { getAuth } = require("firebase-admin/auth");
  const { getFirestore, FieldValue } = require("firebase-admin/firestore");
  const app = initializeApp({ projectId, credential: applicationDefault() });
  try {
    const { verifyPassword } = firebasePasswordGateway(firebaseConfig.apiKey);
    const deps = {auth: getAuth(app), db: getFirestore(app), deleteField: FieldValue.delete, verifyPassword};
    if (values.interactivo) await interactivo(values.email,deps);
    else console.log(await resetAccess(values,deps));
  } finally { await deleteApp(app); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    console.error(error instanceof SetupError ? error.message :
      "Operación interrumpida. Comprueba los permisos, Authentication y Firestore. Código " +
      String(error.code || "desconocido").replace(/[^a-zA-Z0-9_/-]/g, "").slice(0, 48));
    process.exitCode = 1;
  });
}
